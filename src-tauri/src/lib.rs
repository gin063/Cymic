mod audio_fft;
mod audio_vol;
mod lyrics;
mod smtc;
mod spotify_byok;

use lyrics::{LyricsCache, LyricsResult};
use serde::Serialize;
use smtc::{MediaStatePayload, SmtcController};
use spotify_byok::{
    AlbumDetail, ArtistDetail, ByokStatus, DeviceItem, PlaylistDetail, PlaylistItem,
    QueueTrackItem, SpotifyByokClient, SpotifyExtraState,
};
use std::sync::{Arc, Mutex};
use tauri::menu::{CheckMenuItem, Menu, MenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{Manager, PhysicalPosition, State, WebviewWindow};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

struct IslandBounds {
    width: f64,
    height: f64,
    offset_x: f64,
}

struct AppState {
    smtc: SmtcController,
    lyrics: LyricsCache,
    spotify: SpotifyByokClient,
    bounds: Arc<Mutex<IslandBounds>>,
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
fn media_get_state(state: State<'_, AppState>) -> Option<MediaStatePayload> {
    state.smtc.latest_state()
}

#[tauri::command]
fn media_toggle_play(state: State<'_, AppState>) -> Result<(), String> {
    state.smtc.toggle_play()
}

#[tauri::command]
fn media_next(state: State<'_, AppState>) -> Result<(), String> {
    state.smtc.next_track()
}

#[tauri::command]
fn media_prev(state: State<'_, AppState>) -> Result<(), String> {
    state.smtc.prev_track()
}

#[tauri::command]
fn media_seek(state: State<'_, AppState>, position_sec: f64) -> Result<(), String> {
    state.smtc.seek(position_sec)
}

#[tauri::command]
fn media_set_volume(state: State<'_, AppState>, volume: f32) -> Result<VolumeReply, String> {
    let audio = state.smtc.set_volume(volume)?;
    Ok(VolumeReply {
        volume: audio.volume,
        muted: audio.muted,
    })
}

#[tauri::command]
fn media_set_mute(state: State<'_, AppState>, muted: bool) -> Result<VolumeReply, String> {
    let audio = state.smtc.set_mute(muted)?;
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
async fn spotify_get_queue(state: State<'_, AppState>) -> Result<Vec<QueueTrackItem>, String> {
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
async fn spotify_play_context(
    state: State<'_, AppState>,
    context_uri: String,
    offset_position: Option<u32>,
    offset_uri: Option<String>,
) -> Result<(), String> {
    state
        .spotify
        .play_context(context_uri, offset_position, offset_uri)
        .await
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
) -> Result<(), String> {
    state.spotify.transfer_playback(device_id).await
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
fn set_click_through(window: WebviewWindow, ignore: bool) -> Result<(), String> {
    window
        .set_ignore_cursor_events(ignore)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn set_island_bounds(state: State<'_, AppState>, width: f64, height: f64, offset_x: Option<f64>) {
    if let Ok(mut b) = state.bounds.lock() {
        b.width = width.clamp(100.0, 960.0);
        b.height = height.clamp(14.0, 530.0);
        b.offset_x = offset_x.unwrap_or(0.0).clamp(-320.0, 320.0);
    }
}

fn position_top_center(window: &WebviewWindow) {
    if let Ok(Some(monitor)) = window.primary_monitor() {
        let screen_size = monitor.size();
        let screen_pos = monitor.position();
        if let Ok(win_size) = window.outer_size() {
            let x = screen_pos.x + (screen_size.width as i32 - win_size.width as i32) / 2;
            let y = screen_pos.y;
            let _ = window.set_position(PhysicalPosition::new(x, y));
        }
    }
}

/// Watches cursor position relative to the exact active island rect (scaled by monitor DPI)
/// so clicks outside the pill/drawer always pass straight through to the desktop.
#[cfg(target_os = "windows")]
fn spawn_hover_wake_poller(window: WebviewWindow, bounds: Arc<Mutex<IslandBounds>>) {
    use std::time::Duration;
    use windows::Win32::Foundation::POINT;
    use windows::Win32::UI::WindowsAndMessaging::GetCursorPos;

    std::thread::spawn(move || {
        let mut last_inside = false;
        loop {
            std::thread::sleep(Duration::from_millis(28));
            let mut pt = POINT::default();
            if unsafe { GetCursorPos(&mut pt) }.is_err() {
                continue;
            }
            let (Ok(pos), Ok(size), Ok(scale)) = (
                window.outer_position(),
                window.outer_size(),
                window.scale_factor(),
            ) else {
                continue;
            };

            let (logical_w, logical_h, logical_ox) = bounds
                .lock()
                .map(|b| (b.width, b.height, b.offset_x))
                .unwrap_or((274.0, 42.0, 0.0));

            // Add subtle logical halo for forgiving pointer entry, shifted by logical offset_x
            let active_w = ((logical_w + 12.0) * scale) as i32;
            let active_h = ((logical_h + 18.0) * scale) as i32;
            let shift_x = (logical_ox * scale) as i32;
            let top_pad = (6.0 * scale) as i32;
            let left = pos.x + (size.width as i32 - active_w) / 2 + shift_x;
            let right = left + active_w;
            let top = pos.y + top_pad;
            let bottom = top + active_h;

            let inside = pt.x >= left && pt.x <= right && pt.y >= top && pt.y <= bottom;
            if inside != last_inside {
                last_inside = inside;
                let _ = window.set_ignore_cursor_events(!inside);
            }
        }
    });
}

fn setup_tray(app: &tauri::App) -> tauri::Result<()> {
    let toggle_item = MenuItem::with_id(app, "toggle_vis", "显示 / 隐藏灵动岛", true, None::<&str>)?;
    let spotify_only_item =
        CheckMenuItem::with_id(app, "spotify_only", "仅锁定 Spotify", true, false, None::<&str>)?;
    let quit_item = MenuItem::with_id(app, "quit", "退出 Pulse Island", true, None::<&str>)?;

    let menu = Menu::with_items(app, &[&toggle_item, &spotify_only_item, &quit_item])?;

    let mut builder = TrayIconBuilder::new()
        .menu(&menu)
        .tooltip("Pulse Island")
        .on_menu_event(move |app, event| match event.id().as_ref() {
            "toggle_vis" => {
                if let Some(win) = app.get_webview_window("main") {
                    if win.is_visible().unwrap_or(true) {
                        let _ = win.hide();
                    } else {
                        let _ = win.show();
                    }
                }
            }
            "spotify_only" => {
                let state = app.state::<AppState>();
                let next = !state.smtc.is_spotify_only();
                state.smtc.set_spotify_only(next);
            }
            "quit" => {
                app.exit(0);
            }
            _ => {}
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    let _ = builder.build(app)?;
    Ok(())
}

fn setup_global_shortcuts(app: &tauri::App) {
    let play_sc = Shortcut::new(Some(Modifiers::CONTROL | Modifiers::SHIFT), Code::Space);
    let next_sc = Shortcut::new(Some(Modifiers::CONTROL | Modifiers::SHIFT), Code::ArrowRight);
    let prev_sc = Shortcut::new(Some(Modifiers::CONTROL | Modifiers::SHIFT), Code::ArrowLeft);

    let gs = app.global_shortcut();
    let _ = gs.on_shortcut(play_sc, |app, _sc, ev| {
        if ev.state == ShortcutState::Pressed {
            let _ = app.state::<AppState>().smtc.toggle_play();
        }
    });
    let _ = gs.on_shortcut(next_sc, |app, _sc, ev| {
        if ev.state == ShortcutState::Pressed {
            let _ = app.state::<AppState>().smtc.next_track();
        }
    });
    let _ = gs.on_shortcut(prev_sc, |app, _sc, ev| {
        if ev.state == ShortcutState::Pressed {
            let _ = app.state::<AppState>().smtc.prev_track();
        }
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .setup(|app| {
            let config_dir = app
                .path()
                .app_config_dir()
                .unwrap_or_else(|_| std::env::temp_dir().join("pulse-island"));

            let smtc = SmtcController::new();
            let lyrics = LyricsCache::new();
            let spotify = SpotifyByokClient::new(config_dir);
            let bounds = Arc::new(Mutex::new(IslandBounds {
                width: 300.0,
                height: 48.0,
                offset_x: 0.0,
            }));

            let app_handle = app.handle().clone();
            smtc.spawn_watcher(app_handle.clone());
            audio_fft::spawn_audio_spectrum_worker(app_handle);

            let bounds_for_poller = Arc::clone(&bounds);
            app.manage(AppState {
                smtc,
                lyrics,
                spotify,
                bounds,
            });

            let _ = setup_tray(app);
            setup_global_shortcuts(app);

            if let Some(window) = app.get_webview_window("main") {
                position_top_center(&window);
                let _ = window.set_ignore_cursor_events(true);
                #[cfg(target_os = "windows")]
                spawn_hover_wake_poller(window, bounds_for_poller);
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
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
            spotify_byok_status,
            spotify_byok_connect,
            spotify_byok_disconnect,
            spotify_get_queue,
            spotify_get_extra_state,
            spotify_toggle_like,
            spotify_play_uris,
            spotify_play_context,
            spotify_get_artist_detail,
            spotify_get_album_detail,
            spotify_get_playlists,
            spotify_get_playlist_detail,
            spotify_get_playlist_tail,
            spotify_get_devices,
            spotify_transfer_playback,
            spotify_add_to_playlist,
            spotify_create_playlist,
            set_click_through,
            set_island_bounds,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Pulse Island");
}
