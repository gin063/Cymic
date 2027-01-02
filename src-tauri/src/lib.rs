mod audio_fft;
mod audio_vol;
mod lyrics;
mod net_proxy;
mod single_instance;
mod smtc;
mod spotify_byok;
mod updater;

use lyrics::{LyricsCache, LyricsResult};
use serde::Serialize;
use smtc::{MediaStatePayload, SmtcController};
use spotify_byok::{
    AlbumDetail, ArtistDetail, ArtistReleasesPage, ByokStatus, DeviceItem, PlaylistDetail,
    PlaylistItem, QueueResponse, QueueTrackItem, ReshuffleResult, SearchResultPayload,
    SpotifyByokClient, SpotifyExtraState, TrackSavedProbe,
};
use std::sync::atomic::{AtomicBool, AtomicI32, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Emitter, Manager, State, WebviewWindow, WindowEvent};

fn now_epoch_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// Lock-free cached physical origin & DPI scale of the main overlay window so the 50Hz hover poller
/// and system tray right-click callback NEVER dispatch blocking cross-thread Win32 round-trips.
struct OverlayGeom {
    pos_x: AtomicI32,
    pos_y: AtomicI32,
    scale_bits: AtomicU64,
}

impl OverlayGeom {
    fn new() -> Self {
        Self {
            pos_x: AtomicI32::new(0),
            pos_y: AtomicI32::new(0),
            scale_bits: AtomicU64::new(1.0_f64.to_bits()),
        }
    }

    fn set_pos(&self, x: i32, y: i32) {
        self.pos_x.store(x, Ordering::Relaxed);
        self.pos_y.store(y, Ordering::Relaxed);
    }

    fn set_scale(&self, scale: f64) {
        self.scale_bits.store(scale.max(0.5).to_bits(), Ordering::Relaxed);
    }

    fn load(&self) -> (i32, i32, f64) {
        let x = self.pos_x.load(Ordering::Relaxed);
        let y = self.pos_y.load(Ordering::Relaxed);
        let s = f64::from_bits(self.scale_bits.load(Ordering::Relaxed)).max(0.5);
        (x, y, s)
    }
}

struct IslandBounds {
    left: f64,
    top: f64,
    width: f64,
    height: f64,
    dragging: bool,
    drag_updated_ms: u64,
}

struct AppState {
    smtc: SmtcController,
    lyrics: LyricsCache,
    spotify: SpotifyByokClient,
    updater: Arc<updater::AppUpdater>,
    bounds: Arc<Mutex<IslandBounds>>,
    geom: Arc<OverlayGeom>,
    tray_menu_open: Arc<AtomicBool>,
    tray_menu_acked: Arc<AtomicBool>,
    tray_opened_ms: Arc<AtomicU64>,
    tray_last_closed_ms: Arc<AtomicU64>,
    island_visible: Arc<AtomicBool>,
    builtin_playing: Arc<AtomicBool>,
}

#[derive(Debug, Clone, Serialize)]
struct TrayMenuEventPayload {
    open: bool,
    x: f64,
    y: f64,
    island_visible: bool,
    spotify_only: bool,
}

#[derive(Debug, Serialize)]
struct VolumeReply {
    volume: f32,
    muted: bool,
}

#[derive(Debug, Serialize)]
struct ControlReply {
    applied: bool,
    via: String,
    message: Option<String>,
}

#[tauri::command]
async fn spotify_get_access_token(state: State<'_, AppState>) -> Result<String, String> {
    state.spotify.get_sdk_access_token().await
}

#[tauri::command]
async fn spotify_set_builtin_player(
    state: State<'_, AppState>,
    enabled: bool,
    device_id: Option<String>,
) -> Result<(), String> {
    state.spotify.set_builtin_player(enabled, device_id).await;
    if !enabled {
        state.builtin_playing.store(false, Ordering::Relaxed);
    }
    Ok(())
}

#[tauri::command]
fn media_set_builtin_playing(state: State<'_, AppState>, playing: bool) {
    state.builtin_playing.store(playing, Ordering::Relaxed);
}

#[tauri::command]
fn media_get_state(state: State<'_, AppState>) -> Option<MediaStatePayload> {
    state.smtc.latest_state()
}

#[tauri::command]
async fn media_toggle_play(
    state: State<'_, AppState>,
    fallback_context_uri: Option<String>,
    fallback_track_uri: Option<String>,
    fallback_uris: Option<Vec<String>>,
    fallback_position_ms: Option<u64>,
    fallback_shuffle: Option<bool>,
) -> Result<(), String> {
    // If Built-in Player is enabled while Spotify Desktop is closed/paused, start directly on the
    // embedded `"Cymic"` Web Playback SDK device via `PUT /play?device_id=...` (`force_direct_play = true`),
    // NEVER via cold `PUT /v1/me/player` transfer (which leaves cold Widevine EME decoder frozen silent!).
    // (When Desktop is actively playing, still let SMTC pause it immediately in 0ms.)
    let prefer_builtin_start = state.spotify.is_connected().await
        && state.spotify.is_builtin_player_enabled()
        && !state.smtc.is_playing();

    if prefer_builtin_start {
        if state
            .spotify
            .hot_switch_to_builtin(
                None,
                true,
                fallback_context_uri.clone(),
                fallback_uris.clone().unwrap_or_default(),
                fallback_position_ms,
                fallback_shuffle.unwrap_or(false),
                fallback_context_uri
                    .as_deref()
                    .is_some_and(|c| c.starts_with("spotify:playlist:") || c.starts_with("spotify:album:")),
                true,
            )
            .await
            .is_ok()
        {
            return Ok(());
        }
    }

    // Fast path: active SMTC session already exists (0ms)
    if !prefer_builtin_start && state.smtc.toggle_play().is_ok() {
        return Ok(());
    }

    // No active SMTC session (Spotify closed or freshly started):
    // 1. Try native resume (keeps Spotify's exact last playlist/context)
    // 2. If Spotify has no active cloud context after reboot, prefer restoring full playlist context
    //    (so queue never truncates to <=20 tracks), falling back to cached URIs seamlessly!
    if state.spotify.is_connected().await {
        match state.spotify.resume_with_auto_wake().await {
            Ok(()) => return Ok(()),
            Err(resume_err) => {
                if let Some(ctx) = fallback_context_uri {
                    if ctx == "spotify:collection:tracks" {
                        if state
                            .spotify
                            .play_context(ctx, None, fallback_track_uri.clone(), None)
                            .await
                            .is_ok()
                        {
                            return Ok(());
                        }
                    } else if state
                        .spotify
                        .play_context_at_position(ctx, fallback_track_uri, fallback_position_ms)
                        .await
                        .is_ok()
                    {
                        return Ok(());
                    }
                }
                if let Some(uris) = fallback_uris {
                    let valid: Vec<String> = uris
                        .into_iter()
                        .filter(|u| !u.trim().is_empty() && !u.starts_with("spotify:local:"))
                        .collect();
                    if !valid.is_empty() {
                        return state
                            .spotify
                            .play_uris_at_position(valid, fallback_position_ms)
                            .await;
                    }
                }
                return Err(resume_err);
            }
        }
    }

    // Fallback for non-BYOK users: silently launch Spotify minimized and trigger SMTC play once online
    if !spotify_byok::is_spotify_process_running() {
        spotify_byok::launch_spotify_minimized()?;
    }
    for _ in 0..14 {
        tokio::time::sleep(std::time::Duration::from_millis(550)).await;
        if state.smtc.toggle_play().is_ok() {
            return Ok(());
        }
    }
    Err("已在后台启动 Spotify，请稍候再次点击播放或选择歌单".to_string())
}

#[tauri::command]
async fn media_next(state: State<'_, AppState>) -> Result<(), String> {
    let smtc = state.smtc.clone();
    tauri::async_runtime::spawn_blocking(move || smtc.next_track())
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn media_prev(state: State<'_, AppState>) -> Result<(), String> {
    let smtc = state.smtc.clone();
    tauri::async_runtime::spawn_blocking(move || smtc.prev_track())
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn media_seek(state: State<'_, AppState>, position_sec: f64) -> Result<(), String> {
    let smtc = state.smtc.clone();
    tauri::async_runtime::spawn_blocking(move || smtc.seek(position_sec))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn media_set_volume(state: State<'_, AppState>, volume: f32) -> Result<VolumeReply, String> {
    let smtc = state.smtc.clone();
    let audio = tauri::async_runtime::spawn_blocking(move || smtc.set_volume(volume))
        .await
        .map_err(|e| e.to_string())??;
    Ok(VolumeReply {
        volume: audio.volume,
        muted: audio.muted,
    })
}

#[tauri::command]
async fn media_set_mute(state: State<'_, AppState>, muted: bool) -> Result<VolumeReply, String> {
    let smtc = state.smtc.clone();
    let audio = tauri::async_runtime::spawn_blocking(move || smtc.set_mute(muted))
        .await
        .map_err(|e| e.to_string())??;
    Ok(VolumeReply {
        volume: audio.volume,
        muted: audio.muted,
    })
}

#[tauri::command]
async fn media_set_shuffle(
    state: State<'_, AppState>,
    active: bool,
) -> Result<ControlReply, String> {
    if state.spotify.is_connected().await {
        match state.spotify.set_shuffle(active).await {
            Ok(()) => {
                return Ok(ControlReply {
                    applied: true,
                    via: "spotify_api".to_string(),
                    message: None,
                });
            }
            Err(e) => {
                return Ok(ControlReply {
                    applied: false,
                    via: "spotify_api".to_string(),
                    message: Some(e),
                });
            }
        }
    }

    match state.smtc.set_shuffle(active) {
        Ok(true) => Ok(ControlReply {
            applied: true,
            via: "smtc".to_string(),
            message: None,
        }),
        Ok(false) => Ok(ControlReply {
            applied: false,
            via: "smtc".to_string(),
            message: Some("Spotify 桌面端屏蔽了系统随机写入，在队列面板绑定个人 Client ID 即可解锁".to_string()),
        }),
        Err(e) => Ok(ControlReply {
            applied: false,
            via: "smtc".to_string(),
            message: Some(e),
        }),
    }
}

#[tauri::command]
async fn media_set_repeat(
    state: State<'_, AppState>,
    mode: String,
) -> Result<ControlReply, String> {
    if state.spotify.is_connected().await {
        match state.spotify.set_repeat(&mode).await {
            Ok(()) => {
                return Ok(ControlReply {
                    applied: true,
                    via: "spotify_api".to_string(),
                    message: None,
                });
            }
            Err(e) => {
                return Ok(ControlReply {
                    applied: false,
                    via: "spotify_api".to_string(),
                    message: Some(e),
                });
            }
        }
    }

    match state.smtc.set_repeat(&mode) {
        Ok(true) => Ok(ControlReply {
            applied: true,
            via: "smtc".to_string(),
            message: None,
        }),
        Ok(false) => Ok(ControlReply {
            applied: false,
            via: "smtc".to_string(),
            message: Some("Spotify 桌面端屏蔽了系统循环写入，在队列面板绑定个人 Client ID 即可解锁".to_string()),
        }),
        Err(e) => Ok(ControlReply {
            applied: false,
            via: "smtc".to_string(),
            message: Some(e),
        }),
    }
}

#[tauri::command]
fn media_set_spotify_only(state: State<'_, AppState>, only: bool) {
    state.smtc.set_spotify_only(only);
}

#[tauri::command]
fn media_get_spotify_only(state: State<'_, AppState>) -> bool {
    state.smtc.is_spotify_only()
}

#[tauri::command]
async fn lyrics_fetch(
    state: State<'_, AppState>,
    title: String,
    artist: String,
    album: String,
    duration_sec: f64,
) -> Result<LyricsResult, String> {
    Ok(state
        .lyrics
        .fetch(&title, &artist, &album, duration_sec)
        .await)
}

#[tauri::command]
fn spotify_set_locale(state: State<'_, AppState>, locale: String) {
    state.spotify.set_locale(&locale);
}

#[tauri::command]
async fn spotify_byok_status(state: State<'_, AppState>) -> Result<ByokStatus, String> {
    Ok(state.spotify.status().await)
}

#[tauri::command]
async fn spotify_byok_connect(
    state: State<'_, AppState>,
    client_id: String,
) -> Result<ByokStatus, String> {
    state.spotify.connect_pkce(client_id).await
}

#[tauri::command]
async fn spotify_byok_disconnect(state: State<'_, AppState>) -> Result<ByokStatus, String> {
    Ok(state.spotify.disconnect().await)
}

#[tauri::command]
async fn spotify_get_queue(state: State<'_, AppState>) -> Result<QueueResponse, String> {
    state.spotify.get_queue().await
}

#[tauri::command]
async fn spotify_get_extra_state(
    state: State<'_, AppState>,
) -> Result<SpotifyExtraState, String> {
    state.spotify.get_extra_state().await
}

#[tauri::command]
async fn spotify_toggle_like(
    state: State<'_, AppState>,
    track_id: String,
    like: bool,
) -> Result<bool, String> {
    state.spotify.toggle_like(&track_id, like).await
}

#[tauri::command]
async fn spotify_play_uris(
    state: State<'_, AppState>,
    uris: Vec<String>,
) -> Result<(), String> {
    state.spotify.play_uris(uris).await
}

#[tauri::command]
async fn spotify_play_queue_track(
    state: State<'_, AppState>,
    queue_index: Option<usize>,
    context_uri: Option<String>,
    target_uri: Option<String>,
    target_title: Option<String>,
    fallback_uris: Vec<String>,
    shuffle: Option<bool>,
) -> Result<(), String> {
    state
        .spotify
        .play_queue_track_preserving_context(
            queue_index,
            context_uri,
            target_uri,
            target_title,
            fallback_uris,
            shuffle,
        )
        .await
}

#[tauri::command]
async fn spotify_replenish_queue(
    state: State<'_, AppState>,
    current_track_uri: Option<String>,
    artist_id: Option<String>,
    shuffle: bool,
    advance_now: bool,
    direction: Option<String>,
) -> Result<bool, String> {
    state
        .spotify
        .replenish_queue_or_continue(
            current_track_uri,
            artist_id,
            shuffle,
            advance_now,
            direction,
        )
        .await
}

#[tauri::command]
async fn spotify_play_context(
    state: State<'_, AppState>,
    context_uri: String,
    offset_position: Option<u32>,
    offset_uri: Option<String>,
    shuffle: Option<bool>,
) -> Result<(), String> {
    state
        .spotify
        .play_context(context_uri, offset_position, offset_uri, shuffle)
        .await
}

#[tauri::command]
async fn spotify_resolve_playlist_shortcut(
    state: State<'_, AppState>,
    raw_input: String,
) -> Result<spotify_byok::PlaylistShortcutMeta, String> {
    state.spotify.resolve_playlist_shortcut(raw_input).await
}

#[tauri::command]
async fn spotify_follow_playlist(
    state: State<'_, AppState>,
    playlist_id: String,
) -> Result<(), String> {
    state.spotify.follow_playlist(playlist_id).await
}

#[tauri::command]
async fn spotify_unfollow_playlist(
    state: State<'_, AppState>,
    playlist_id: String,
) -> Result<(), String> {
    state.spotify.unfollow_playlist(playlist_id).await
}

#[tauri::command]
async fn spotify_update_playlist(
    state: State<'_, AppState>,
    playlist_id: String,
    name: String,
    description: String,
    is_public: bool,
) -> Result<(), String> {
    state
        .spotify
        .update_playlist(playlist_id, name, description, is_public)
        .await
}

#[tauri::command]
async fn spotify_enrich_embed_tracks(
    state: State<'_, AppState>,
    track_ids: Vec<String>,
) -> Result<Vec<spotify_byok::EmbedTrackEnrich>, String> {
    Ok(state.spotify.enrich_embed_tracks(track_ids).await)
}

#[tauri::command]
async fn spotify_get_track_album_id(
    state: State<'_, AppState>,
    track_id: String,
) -> Result<String, String> {
    state.spotify.get_track_album_id(track_id).await
}

#[tauri::command]
async fn spotify_get_artist_detail(
    state: State<'_, AppState>,
    artist_id: String,
    artist_name: String,
) -> Result<ArtistDetail, String> {
    state.spotify.get_artist_detail(artist_id, artist_name).await
}

#[tauri::command]
async fn spotify_get_artist_releases(
    state: State<'_, AppState>,
    artist_id: String,
    group: String,
    offset: u32,
) -> Result<ArtistReleasesPage, String> {
    state
        .spotify
        .get_artist_releases(artist_id, group, offset)
        .await
}

#[tauri::command]
async fn spotify_reshuffle_queue(
    state: State<'_, AppState>,
    currently_shuffled: bool,
    current_track_uri: Option<String>,
    current_position_ms: Option<u64>,
    context_uri: Option<String>,
    has_live_context: bool,
    current_title: Option<String>,
    current_artist: Option<String>,
    queue_probe_uris: Option<Vec<String>>,
) -> Result<ReshuffleResult, String> {
    state
        .spotify
        .reshuffle_queue(
            currently_shuffled,
            current_track_uri,
            current_position_ms,
            context_uri,
            has_live_context,
            current_title,
            current_artist,
            queue_probe_uris.unwrap_or_default(),
        )
        .await
}

#[tauri::command]
async fn spotify_get_album_detail(
    state: State<'_, AppState>,
    album_id: String,
) -> Result<AlbumDetail, String> {
    state.spotify.get_album_detail(album_id).await
}

#[tauri::command]
async fn spotify_get_playlists(
    state: State<'_, AppState>,
) -> Result<Vec<PlaylistItem>, String> {
    state.spotify.get_user_playlists().await
}

#[tauri::command]
async fn spotify_get_playlist_detail(
    state: State<'_, AppState>,
    playlist_id: String,
) -> Result<PlaylistDetail, String> {
    state.spotify.get_playlist_detail(playlist_id).await
}

#[tauri::command]
async fn spotify_get_playlist_tail(
    state: State<'_, AppState>,
    playlist_id: String,
    known_total: u32,
) -> Result<Vec<QueueTrackItem>, String> {
    state
        .spotify
        .get_playlist_tail(playlist_id, known_total)
        .await
}

#[tauri::command]
async fn spotify_get_devices(state: State<'_, AppState>) -> Result<Vec<DeviceItem>, String> {
    state.spotify.get_devices().await
}

#[tauri::command]
async fn spotify_transfer_playback(
    state: State<'_, AppState>,
    device_id: String,
    play: Option<bool>,
) -> Result<(), String> {
    state.spotify.transfer_playback(device_id, play).await
}

#[tauri::command]
async fn spotify_hot_switch_to_desktop(
    state: State<'_, AppState>,
    play: bool,
    exclude_device_id: Option<String>,
    fallback_context_uri: Option<String>,
    fallback_uris: Option<Vec<String>>,
    fallback_position_ms: Option<u64>,
    shuffle: Option<bool>,
    has_live_context: Option<bool>,
) -> Result<String, String> {
    state
        .spotify
        .hot_switch_to_desktop(
            play,
            exclude_device_id,
            fallback_context_uri,
            fallback_uris.unwrap_or_default(),
            fallback_position_ms,
            shuffle.unwrap_or(false),
            has_live_context.unwrap_or(false),
        )
        .await
}

#[tauri::command]
async fn spotify_hot_switch_to_builtin(
    state: State<'_, AppState>,
    device_id: Option<String>,
    play: bool,
    fallback_context_uri: Option<String>,
    fallback_uris: Option<Vec<String>>,
    fallback_position_ms: Option<u64>,
    shuffle: Option<bool>,
    has_live_context: Option<bool>,
) -> Result<(), String> {
    state
        .spotify
        .hot_switch_to_builtin(
            device_id,
            play,
            fallback_context_uri,
            fallback_uris.unwrap_or_default(),
            fallback_position_ms,
            shuffle.unwrap_or(false),
            has_live_context.unwrap_or(false),
            true,
        )
        .await
}

#[tauri::command]
async fn spotify_add_to_playlist(
    state: State<'_, AppState>,
    playlist_id: String,
    track_uri: String,
) -> Result<(), String> {
    state.spotify.add_to_playlist(playlist_id, track_uri).await
}

#[tauri::command]
async fn spotify_create_playlist(
    state: State<'_, AppState>,
    name: String,
    description: String,
    is_public: bool,
    initial_track_uri: Option<String>,
) -> Result<PlaylistItem, String> {
    state
        .spotify
        .create_playlist(name, description, is_public, initial_track_uri)
        .await
}

#[tauri::command]
async fn spotify_remove_from_playlist(
    state: State<'_, AppState>,
    playlist_id: String,
    track_uri: String,
    track_title: Option<String>,
    track_artist: Option<String>,
) -> Result<(), String> {
    state
        .spotify
        .remove_from_playlist(playlist_id, track_uri, track_title, track_artist)
        .await
}

#[tauri::command]
async fn spotify_check_tracks_liked(
    state: State<'_, AppState>,
    track_ids: Vec<String>,
) -> Result<Vec<bool>, String> {
    state.spotify.check_tracks_liked(track_ids).await
}

#[tauri::command]
async fn spotify_check_tracks_saved(
    state: State<'_, AppState>,
    tracks: Vec<TrackSavedProbe>,
) -> Result<Vec<bool>, String> {
    state.spotify.check_tracks_saved_anywhere(tracks).await
}

#[tauri::command]
async fn spotify_find_track_playlists(
    state: State<'_, AppState>,
    track_uri: String,
    track_title: Option<String>,
    track_artist: Option<String>,
) -> Result<Vec<String>, String> {
    state
        .spotify
        .find_playlists_containing_track(track_uri, track_title, track_artist)
        .await
}

#[tauri::command]
async fn spotify_get_recently_played(
    state: State<'_, AppState>,
) -> Result<Vec<QueueTrackItem>, String> {
    state.spotify.get_recently_played().await
}

#[tauri::command]
async fn spotify_search(
    state: State<'_, AppState>,
    query: String,
) -> Result<SearchResultPayload, String> {
    state.spotify.search_catalog(query).await
}

/// Toggles click-through (`WS_EX_TRANSPARENT | WS_EX_LAYERED`) directly on the Win32 HWND while
/// PERMANENTLY enforcing `WS_EX_TOOLWINDOW` (and stripping `WS_EX_APPWINDOW`).
/// Why: `tao`'s `set_ignore_cursor_events()` rewrites `GWL_EXSTYLE` from scratch without
/// `WS_EX_TOOLWINDOW`, causing Chromium's `NativeWindowOcclusionTrackerWin` to treat the full-work-area
/// topmost overlay as a solid occluding window whenever click-through turns off (blanking YouTube /
/// browser videos to grey on hover, drag, or tray open). `WS_EX_TOOLWINDOW` permanently exempts the
/// overlay from native occlusion tracking across Chrome, Edge, Electron, and DWM.
fn set_overlay_click_through(window: &WebviewWindow, ignore: bool) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        let win = window.clone();
        window
            .run_on_main_thread(move || {
                use windows::Win32::Foundation::HWND;
                use windows::Win32::UI::WindowsAndMessaging::{
                    GetWindowLongW, SetWindowLongW, SetWindowPos, GWL_EXSTYLE, SWP_FRAMECHANGED,
                    SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_NOZORDER, WS_EX_APPWINDOW,
                    WS_EX_LAYERED, WS_EX_TOOLWINDOW, WS_EX_TRANSPARENT,
                };
                let Ok(raw_hwnd) = win.hwnd() else {
                    return;
                };
                let hwnd = HWND(raw_hwnd.0 as *mut _);
                unsafe {
                    let cur = GetWindowLongW(hwnd, GWL_EXSTYLE);
                    let passthrough_bits = (WS_EX_TRANSPARENT.0 | WS_EX_LAYERED.0) as i32;
                    let mut next = (cur | WS_EX_TOOLWINDOW.0 as i32) & !(WS_EX_APPWINDOW.0 as i32);
                    if ignore {
                        next |= passthrough_bits;
                    } else {
                        next &= !passthrough_bits;
                    }
                    if next != cur {
                        SetWindowLongW(hwnd, GWL_EXSTYLE, next);
                        let _ = SetWindowPos(
                            hwnd,
                            None,
                            0,
                            0,
                            0,
                            0,
                            SWP_NOMOVE
                                | SWP_NOSIZE
                                | SWP_NOZORDER
                                | SWP_NOACTIVATE
                                | SWP_FRAMECHANGED,
                        );
                    }
                }
            })
            .map_err(|e| e.to_string())
    }
    #[cfg(not(target_os = "windows"))]
    {
        window
            .set_ignore_cursor_events(ignore)
            .map_err(|e| e.to_string())
    }
}

#[tauri::command]
fn set_click_through(window: WebviewWindow, ignore: bool) -> Result<(), String> {
    set_overlay_click_through(&window, ignore)
}

#[tauri::command]
fn set_island_bounds(
    state: State<'_, AppState>,
    left: f64,
    top: f64,
    width: f64,
    height: f64,
) {
    if let Ok(mut b) = state.bounds.lock() {
        b.left = left;
        b.top = top;
        b.width = width.clamp(44.0, 960.0);
        b.height = height.clamp(14.0, 620.0);
        if b.dragging {
            b.drag_updated_ms = now_epoch_ms();
        }
    }
}

#[tauri::command]
fn set_island_dragging(window: WebviewWindow, state: State<'_, AppState>, dragging: bool) {
    if let Ok(mut b) = state.bounds.lock() {
        b.dragging = dragging;
        b.drag_updated_ms = if dragging { now_epoch_ms() } else { 0 };
    }
    if dragging {
        let _ = set_overlay_click_through(&window, false);
    }
}

#[tauri::command]
fn tray_menu_set_open(window: WebviewWindow, state: State<'_, AppState>, open: bool) {
    state.tray_menu_open.store(open, Ordering::Relaxed);
    if open {
        state.tray_menu_acked.store(true, Ordering::Relaxed);
        let _ = set_overlay_click_through(&window, false);
    } else {
        state.tray_menu_acked.store(false, Ordering::Relaxed);
        state
            .tray_last_closed_ms
            .store(now_epoch_ms(), Ordering::Relaxed);
        if !state.island_visible.load(Ordering::Relaxed) {
            let _ = set_overlay_click_through(&window, true);
        }
    }
}

#[tauri::command]
fn tray_action_toggle_island(app: tauri::AppHandle, state: State<'_, AppState>) -> bool {
    let next = !state.island_visible.load(Ordering::Relaxed);
    state.island_visible.store(next, Ordering::Relaxed);
    let _ = app.emit("app://set-island-vis", next);
    next
}

#[tauri::command]
fn tray_action_reset_position(app: tauri::AppHandle, state: State<'_, AppState>) {
    state.island_visible.store(true, Ordering::Relaxed);
    if let Some(win) = app.get_webview_window("main") {
        fit_overlay_to_work_area(&win, &state.geom);
    }
    let _ = app.emit("app://set-island-vis", true);
    let _ = app.emit("app://reset-position", ());
}

#[tauri::command]
fn tray_action_toggle_spotify_only(state: State<'_, AppState>) -> bool {
    let next = !state.smtc.is_spotify_only();
    state.smtc.set_spotify_only(next);
    next
}

#[tauri::command]
fn tray_action_set_locale(app: tauri::AppHandle, state: State<'_, AppState>, pref: String) {
    if pref == "zh-CN" || pref == "en" {
        state.spotify.set_locale(&pref);
    }
    let _ = app.emit("app://locale", pref);
}

#[tauri::command]
fn tray_action_open_support(channel: Option<String>) -> Result<(), String> {
    let url = match channel.as_deref() {
        Some("afdian") => "https://afdian.com/a/gin063",
        _ => "https://ko-fi.com/gin063",
    };
    open::that(url).map_err(|e| e.to_string())
}

#[tauri::command]
async fn updater_check(state: State<'_, AppState>) -> Result<updater::UpdateCheckResult, String> {
    state.updater.check_latest_release().await
}

#[tauri::command]
async fn updater_start_update(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
) -> Result<String, String> {
    state.updater.download_and_stage(&app).await
}

#[tauri::command]
fn updater_cancel_update(state: State<'_, AppState>) {
    state.updater.cancel_download();
}

#[tauri::command]
async fn updater_apply_and_restart(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
) -> Result<(), String> {
    state.updater.apply_and_restart(&app).await
}

#[tauri::command]
fn tray_action_quit(app: tauri::AppHandle) {
    app.exit(0);
}

/// Sizes the transparent click-through overlay to cover the entire monitor work area (never covering
/// the Windows taskbar), so the island drags, snaps, rebounds, and morphs purely on GPU inside
/// one single coordinate space with ZERO Win32 SetWindowPos calls and ZERO 1-frame ghosting!
fn fit_overlay_to_work_area(window: &WebviewWindow, geom: &OverlayGeom) {
    let monitor = window
        .current_monitor()
        .ok()
        .flatten()
        .or_else(|| window.primary_monitor().ok().flatten());
    if let Some(m) = monitor {
        let area = m.work_area();
        let _ = window.set_position(area.position);
        let _ = window.set_size(area.size);
        geom.set_pos(area.position.x, area.position.y);
        geom.set_scale(m.scale_factor());
    } else {
        if let Ok(pos) = window.outer_position() {
            geom.set_pos(pos.x, pos.y);
        }
        if let Ok(scale) = window.scale_factor() {
            geom.set_scale(scale);
        }
    }
}

/// Watches cursor position relative to the exact logical island rect (scaled by monitor DPI)
/// using lock-free cached geometry (ZERO cross-thread Win32 dispatches per tick!) so clicks
/// everywhere outside the island pass straight through without ever saturating the main UI thread.
#[cfg(target_os = "windows")]
fn spawn_hover_wake_poller(
    window: WebviewWindow,
    bounds: Arc<Mutex<IslandBounds>>,
    geom: Arc<OverlayGeom>,
    tray_menu_open: Arc<AtomicBool>,
    tray_menu_acked: Arc<AtomicBool>,
    tray_opened_ms: Arc<AtomicU64>,
    island_visible: Arc<AtomicBool>,
) {
    use std::time::Duration;
    use windows::Win32::Foundation::POINT;
    use windows::Win32::UI::WindowsAndMessaging::GetCursorPos;

    #[link(name = "user32")]
    extern "system" {
        fn GetAsyncKeyState(vkey: i32) -> i16;
    }

    std::thread::spawn(move || {
        let mut last_inside = false;
        let mut drag_btn_released_since: Option<u64> = None;
        loop {
            std::thread::sleep(Duration::from_millis(20));
            if tray_menu_open.load(Ordering::Relaxed) {
                // Deadman watchdog: if the WebView crashed / unmounted and failed to ACK
                // opening the tray menu within 900ms, immediately release click-through so
                // the invisible topmost overlay can NEVER lock the user's desktop.
                let acked = tray_menu_acked.load(Ordering::Relaxed);
                let opened_at = tray_opened_ms.load(Ordering::Relaxed);
                if !acked && opened_at > 0 && now_epoch_ms().saturating_sub(opened_at) > 900 {
                    tray_menu_open.store(false, Ordering::Relaxed);
                    last_inside = false;
                    let _ = set_overlay_click_through(&window, true);
                    continue;
                }
                if !last_inside {
                    last_inside = true;
                    let _ = set_overlay_click_through(&window, false);
                }
                continue;
            }
            if !island_visible.load(Ordering::Relaxed) {
                if last_inside {
                    last_inside = false;
                    let _ = set_overlay_click_through(&window, true);
                }
                continue;
            }
            let mut pt = POINT::default();
            if unsafe { GetCursorPos(&mut pt) }.is_err() {
                continue;
            }
            let (pos_x, pos_y, scale) = geom.load();

            let (b_left, b_top, b_w, b_h, is_dragging) = bounds
                .lock()
                .map(|b| (b.left, b.top, b.width, b.height, b.dragging))
                .unwrap_or((400.0, 10.0, 300.0, 48.0, false));

            if is_dragging {
                // Deadman watchdog: if WebView missed pointerup (e.g., HMR crash mid-drag)
                // and physical VK_LBUTTON (0x01) is up for >400ms, auto-heal dragging state.
                let lbtn_down = (unsafe { GetAsyncKeyState(0x01) } & (0x8000u16 as i16)) != 0;
                if lbtn_down {
                    drag_btn_released_since = None;
                    if !last_inside {
                        last_inside = true;
                        let _ = set_overlay_click_through(&window, false);
                    }
                    continue;
                } else {
                    let now = now_epoch_ms();
                    let since = *drag_btn_released_since.get_or_insert(now);
                    if now.saturating_sub(since) > 400 {
                        drag_btn_released_since = None;
                        if let Ok(mut b) = bounds.lock() {
                            b.dragging = false;
                            b.drag_updated_ms = 0;
                        }
                    } else {
                        if !last_inside {
                            last_inside = true;
                            let _ = set_overlay_click_through(&window, false);
                        }
                        continue;
                    }
                }
            } else {
                drag_btn_released_since = None;
            }

            // Exact screen hitbox of the island + subtle 8px forgiving entry halo
            let halo = 8.0;
            let left = pos_x + ((b_left - halo) * scale).round() as i32;
            let top = pos_y + ((b_top - halo) * scale).round() as i32;
            let right = pos_x + ((b_left + b_w + halo) * scale).round() as i32;
            let bottom = pos_y + ((b_top + b_h + halo) * scale).round() as i32;

            let inside = pt.x >= left && pt.x <= right && pt.y >= top && pt.y <= bottom;
            if inside != last_inside {
                last_inside = inside;
                let _ = set_overlay_click_through(&window, !inside);
            }
        }
    });
}

fn setup_tray(app: &tauri::App) -> tauri::Result<()> {
    let mut builder = TrayIconBuilder::new()
        .tooltip("Cymic")
        .on_tray_icon_event(|tray, event| {
            let app = tray.app_handle();
            match event {
                TrayIconEvent::Click {
                    button: MouseButton::Left,
                    button_state: MouseButtonState::Up,
                    ..
                } => {
                    let state = app.state::<AppState>();
                    let next = !state.island_visible.load(Ordering::Relaxed);
                    state.island_visible.store(next, Ordering::Relaxed);
                    state.tray_menu_open.store(false, Ordering::Relaxed);
                    let _ = app.emit("app://set-island-vis", next);
                    let _ = app.emit(
                        "app://tray-menu",
                        TrayMenuEventPayload {
                            open: false,
                            x: 0.0,
                            y: 0.0,
                            island_visible: next,
                            spotify_only: state.smtc.is_spotify_only(),
                        },
                    );
                }
                TrayIconEvent::Click {
                    button: MouseButton::Right,
                    button_state: MouseButtonState::Up,
                    position,
                    ..
                } => {
                    let state = app.state::<AppState>();
                    let was_open = state.tray_menu_open.load(Ordering::Relaxed);
                    // If menu was just dismissed by MouseDown blur on the tray icon (<260ms ago),
                    // treat this MouseUp as a clean dismiss instead of flickering it back open.
                    let just_closed = !was_open
                        && now_epoch_ms()
                            .saturating_sub(state.tray_last_closed_ms.load(Ordering::Relaxed))
                            < 260;
                    if just_closed {
                        return;
                    }

                    let next_open = !was_open;
                    if next_open {
                        state.tray_menu_acked.store(false, Ordering::Relaxed);
                        state.tray_opened_ms.store(now_epoch_ms(), Ordering::Relaxed);
                    } else {
                        state.tray_menu_acked.store(false, Ordering::Relaxed);
                        state
                            .tray_last_closed_ms
                            .store(now_epoch_ms(), Ordering::Relaxed);
                    }
                    state.tray_menu_open.store(next_open, Ordering::Relaxed);

                    // Lock-free coordinate conversion (zero blocking outer_position/scale_factor calls!)
                    let (pos_x, pos_y, scale) = state.geom.load();
                    let local_x = (position.x - pos_x as f64) / scale;
                    let local_y = (position.y - pos_y as f64) / scale;

                    // Emit event FIRST so React renders on the very next frame without waiting on Win32 focus
                    let _ = app.emit(
                        "app://tray-menu",
                        TrayMenuEventPayload {
                            open: next_open,
                            x: local_x,
                            y: local_y,
                            island_visible: state.island_visible.load(Ordering::Relaxed),
                            spotify_only: state.smtc.is_spotify_only(),
                        },
                    );

                    if let Some(win) = app.get_webview_window("main") {
                        if next_open {
                            let _ = set_overlay_click_through(&win, false);
                            let _ = win.set_focus();
                        } else {
                            let _ = set_overlay_click_through(&win, true);
                        }
                    }
                }
                _ => {}
            }
        });

    if let Ok(tray_img) = tauri::image::Image::from_bytes(include_bytes!("../icons/tray-icon.png"))
    {
        builder = builder.icon(tray_img);
    } else if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    let _ = builder.build(app)?;
    Ok(())
}

/// Prevents Windows 11 Task Scheduler from demoting this always-on-top unfocused overlay
/// into Efficiency Mode (EcoQoS), which otherwise causes periodic multi-second stutters.
#[cfg(target_os = "windows")]
fn disable_windows_ecoqos() {
    use windows::Win32::System::Threading::{
        GetCurrentProcess, ProcessPowerThrottling, SetProcessInformation,
        PROCESS_POWER_THROTTLING_CURRENT_VERSION, PROCESS_POWER_THROTTLING_EXECUTION_SPEED,
        PROCESS_POWER_THROTTLING_STATE,
    };
    let state = PROCESS_POWER_THROTTLING_STATE {
        Version: PROCESS_POWER_THROTTLING_CURRENT_VERSION,
        ControlMask: PROCESS_POWER_THROTTLING_EXECUTION_SPEED,
        StateMask: 0,
    };
    unsafe {
        let _ = SetProcessInformation(
            GetCurrentProcess(),
            ProcessPowerThrottling,
            &state as *const _ as *const std::ffi::c_void,
            std::mem::size_of::<PROCESS_POWER_THROTTLING_STATE>() as u32,
        );
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    if !single_instance::acquire_or_signal_existing() {
        return;
    }

    #[cfg(target_os = "windows")]
    disable_windows_ecoqos();

    tauri::Builder::default()
        .setup(|app| {
            let config_dir = app
                .path()
                .app_config_dir()
                .unwrap_or_else(|_| std::env::temp_dir().join("cymic"));

            // Zero-loss one-time migration of Spotify BYOK credentials from legacy `dev.levi.pulse-island`
            let new_byok = config_dir.join("spotify_byok.json");
            if !new_byok.exists() {
                if let Some(parent) = config_dir.parent() {
                    let legacy_byok = parent.join("dev.levi.pulse-island").join("spotify_byok.json");
                    if legacy_byok.exists() {
                        let _ = std::fs::create_dir_all(&config_dir);
                        let _ = std::fs::copy(&legacy_byok, &new_byok);
                    }
                }
            }

            updater::AppUpdater::cleanup_stale_old_exe();

            let smtc = SmtcController::new();
            let lyrics = LyricsCache::new(Some(config_dir.clone()));
            let spotify = SpotifyByokClient::new(config_dir);
            let updater = updater::AppUpdater::new();
            let bounds = Arc::new(Mutex::new(IslandBounds {
                left: 400.0,
                top: 10.0,
                width: 300.0,
                height: 48.0,
                dragging: false,
                drag_updated_ms: 0,
            }));
            let geom = Arc::new(OverlayGeom::new());
            let tray_menu_open = Arc::new(AtomicBool::new(false));
            let tray_menu_acked = Arc::new(AtomicBool::new(false));
            let tray_opened_ms = Arc::new(AtomicU64::new(0));
            let tray_last_closed_ms = Arc::new(AtomicU64::new(0));
            let island_visible = Arc::new(AtomicBool::new(true));
            let builtin_playing = Arc::new(AtomicBool::new(false));

            let app_handle = app.handle().clone();
            let media_playing = smtc.media_playing_flag();
            smtc.spawn_watcher(app_handle.clone());
            audio_fft::spawn_audio_spectrum_worker(
                app_handle,
                Arc::clone(&island_visible),
                media_playing,
                Arc::clone(&builtin_playing),
            );

            let bounds_for_poller = Arc::clone(&bounds);
            let geom_for_poller = Arc::clone(&geom);
            let geom_for_events = Arc::clone(&geom);
            let tray_for_poller = Arc::clone(&tray_menu_open);
            let tray_acked_for_poller = Arc::clone(&tray_menu_acked);
            let tray_opened_for_poller = Arc::clone(&tray_opened_ms);
            let vis_for_poller = Arc::clone(&island_visible);
            app.manage(AppState {
                smtc,
                lyrics,
                spotify,
                updater,
                bounds,
                geom: Arc::clone(&geom),
                tray_menu_open,
                tray_menu_acked,
                tray_opened_ms,
                tray_last_closed_ms,
                island_visible,
                builtin_playing,
            });

            if let Some(window) = app.get_webview_window("main") {
                fit_overlay_to_work_area(&window, &geom);
                window.on_window_event(move |ev| match ev {
                    WindowEvent::Moved(pos) => geom_for_events.set_pos(pos.x, pos.y),
                    WindowEvent::ScaleFactorChanged { scale_factor, .. } => {
                        geom_for_events.set_scale(*scale_factor);
                    }
                    _ => {}
                });
                let _ = set_overlay_click_through(&window, true);
                #[cfg(target_os = "windows")]
                spawn_hover_wake_poller(
                    window,
                    bounds_for_poller,
                    geom_for_poller,
                    tray_for_poller,
                    tray_acked_for_poller,
                    tray_opened_for_poller,
                    vis_for_poller,
                );
            }

            let _ = setup_tray(app);

            // If the user tries to launch a second Cymic process, unhide the existing island
            // (handy when it was previously hidden from the tray icon).
            let wake_app = app.handle().clone();
            single_instance::spawn_wake_listener(move || {
                let state = wake_app.state::<AppState>();
                state.island_visible.store(true, Ordering::Relaxed);
                state.tray_menu_open.store(false, Ordering::Relaxed);
                let _ = wake_app.emit("app://set-island-vis", true);
                let _ = wake_app.emit(
                    "app://tray-menu",
                    TrayMenuEventPayload {
                        open: false,
                        x: 0.0,
                        y: 0.0,
                        island_visible: true,
                        spotify_only: state.smtc.is_spotify_only(),
                    },
                );
            });

            // Note: Do NOT auto-launch Spotify Desktop on cold boot.
            // With Built-in Player enabled (default), Cymic streams directly inside WebView2
            // with zero Desktop RAM overhead; Desktop is only woken on-demand if Built-in Player
            // is disabled or unavailable.

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            spotify_get_access_token,
            spotify_set_builtin_player,
            media_set_builtin_playing,
            media_get_state,
            media_toggle_play,
            media_next,
            media_prev,
            media_seek,
            media_set_volume,
            media_set_mute,
            media_set_shuffle,
            media_set_repeat,
            media_set_spotify_only,
            media_get_spotify_only,
            lyrics_fetch,
            spotify_set_locale,
            spotify_byok_status,
            spotify_byok_connect,
            spotify_byok_disconnect,
            spotify_get_queue,
            spotify_get_extra_state,
            spotify_toggle_like,
            spotify_play_uris,
            spotify_play_queue_track,
            spotify_replenish_queue,
            spotify_play_context,
            spotify_resolve_playlist_shortcut,
            spotify_follow_playlist,
            spotify_unfollow_playlist,
            spotify_update_playlist,
            spotify_enrich_embed_tracks,
            spotify_get_track_album_id,
            spotify_get_artist_detail,
            spotify_get_artist_releases,
            spotify_reshuffle_queue,
            spotify_get_album_detail,
            spotify_get_playlists,
            spotify_get_playlist_detail,
            spotify_get_playlist_tail,
            spotify_get_devices,
            spotify_transfer_playback,
            spotify_hot_switch_to_desktop,
            spotify_hot_switch_to_builtin,
            spotify_add_to_playlist,
            spotify_create_playlist,
            spotify_remove_from_playlist,
            spotify_check_tracks_liked,
            spotify_check_tracks_saved,
            spotify_find_track_playlists,
            spotify_get_recently_played,
            spotify_search,
            set_click_through,
            set_island_bounds,
            set_island_dragging,
            tray_menu_set_open,
            tray_action_toggle_island,
            tray_action_reset_position,
            tray_action_toggle_spotify_only,
            tray_action_set_locale,
            tray_action_open_support,
            updater_check,
            updater_start_update,
            updater_cancel_update,
            updater_apply_and_restart,
            tray_action_quit,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Cymic");
}
