use crate::audio_vol;
use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use tauri::AppHandle;

#[derive(Debug, Clone, Serialize)]
pub struct MediaStatePayload {
    pub title: String,
    pub artist: String,
    pub album: String,
    pub cover_data_uri: Option<String>,
    pub is_playing: bool,
    pub position_sec: f64,
    pub duration_sec: f64,
    pub source_app: String,
    pub volume: f32,
    pub muted: bool,
    pub shuffle: bool,
    pub repeat_mode: String, // "off" | "context" | "track"
}

impl Default for MediaStatePayload {
    fn default() -> Self {
        Self {
            title: String::new(),
            artist: String::new(),
            album: String::new(),
            cover_data_uri: None,
            is_playing: false,
            position_sec: 0.0,
            duration_sec: 1.0,
            source_app: "Spotify".to_string(),
            volume: 1.0,
            muted: false,
            shuffle: false,
            repeat_mode: "off".to_string(),
        }
    }
}

#[derive(Clone)]
pub struct SmtcController {
    latest: Arc<Mutex<Option<MediaStatePayload>>>,
    spotify_only: Arc<AtomicBool>,
    media_playing: Arc<AtomicBool>,
}

impl SmtcController {
    pub fn new() -> Self {
        Self {
            latest: Arc::new(Mutex::new(None)),
            spotify_only: Arc::new(AtomicBool::new(true)),
            media_playing: Arc::new(AtomicBool::new(false)),
        }
    }

    pub fn media_playing_flag(&self) -> Arc<AtomicBool> {
        Arc::clone(&self.media_playing)
    }

    pub fn is_playing(&self) -> bool {
        self.media_playing.load(Ordering::Relaxed)
    }

    pub fn latest_state(&self) -> Option<MediaStatePayload> {
        self.latest.lock().ok().and_then(|g| g.clone())
    }

    pub fn current_source_hint(&self) -> String {
        self.latest_state()
            .map(|s| s.source_app)
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "Spotify".to_string())
    }

    pub fn set_spotify_only(&self, only: bool) {
        self.spotify_only.store(only, Ordering::Relaxed);
    }

    pub fn is_spotify_only(&self) -> bool {
        self.spotify_only.load(Ordering::Relaxed)
    }

    pub fn spawn_watcher(&self, app: AppHandle) {
        let latest = Arc::clone(&self.latest);
        let spotify_only = Arc::clone(&self.spotify_only);
        let media_playing = Arc::clone(&self.media_playing);
        std::thread::spawn(move || {
            #[cfg(target_os = "windows")]
            windows_impl::run_watcher_loop(app, latest, spotify_only, media_playing);

            #[cfg(not(target_os = "windows"))]
            {
                let _ = (app, latest, spotify_only, media_playing);
            }
        });
    }

    pub fn toggle_play(&self) -> Result<(), String> {
        #[cfg(target_os = "windows")]
        return windows_impl::toggle_play(self.is_spotify_only());
        #[cfg(not(target_os = "windows"))]
        Ok(())
    }

    pub fn next_track(&self) -> Result<(), String> {
        #[cfg(target_os = "windows")]
        return windows_impl::next_track(self.is_spotify_only());
        #[cfg(not(target_os = "windows"))]
        Ok(())
    }

    pub fn prev_track(&self) -> Result<(), String> {
        #[cfg(target_os = "windows")]
        return windows_impl::prev_track(self.is_spotify_only());
        #[cfg(not(target_os = "windows"))]
        Ok(())
    }

    pub fn seek(&self, position_sec: f64) -> Result<(), String> {
        #[cfg(target_os = "windows")]
        return windows_impl::seek(self.is_spotify_only(), position_sec);
        #[cfg(not(target_os = "windows"))]
        {
            let _ = position_sec;
            Ok(())
        }
    }

    pub fn set_shuffle(&self, active: bool) -> Result<bool, String> {
        #[cfg(target_os = "windows")]
        return windows_impl::set_shuffle(self.is_spotify_only(), active);
        #[cfg(not(target_os = "windows"))]
        {
            let _ = active;
            Ok(false)
        }
    }

    pub fn set_repeat(&self, mode: &str) -> Result<bool, String> {
        #[cfg(target_os = "windows")]
        return windows_impl::set_repeat(self.is_spotify_only(), mode);
        #[cfg(not(target_os = "windows"))]
        {
            let _ = mode;
            Ok(false)
        }
    }

    pub fn set_volume(&self, volume: f32) -> Result<audio_vol::AppAudioState, String> {
        let hint = self.current_source_hint();
        audio_vol::set_app_volume(&hint, volume)
    }

    pub fn set_mute(&self, muted: bool) -> Result<audio_vol::AppAudioState, String> {
        let hint = self.current_source_hint();
        audio_vol::set_app_mute(&hint, muted)
    }
}

#[cfg(target_os = "windows")]
mod windows_impl {
    use super::MediaStatePayload;
    use crate::audio_vol;
    use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::{Arc, Mutex};
    use std::time::Duration;
    use tauri::{AppHandle, Emitter};
    use windows::Media::Control::{
        GlobalSystemMediaTransportControlsSession,
        GlobalSystemMediaTransportControlsSessionManager,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus,
    };
    use windows::Media::MediaPlaybackAutoRepeatMode;
    use windows::Storage::Streams::{DataReader, IRandomAccessStreamReference};

    fn friendly_app_name(aumid: &str) -> String {
        let lower = aumid.to_lowercase();
        if lower.contains("spotify") {
            "Spotify".to_string()
        } else if lower.contains("applemusic") {
            "Apple Music".to_string()
        } else if lower.contains("cloudmusic") {
            "网易云音乐".to_string()
        } else if lower.contains("qqmusic") {
            "QQ音乐".to_string()
        } else if lower.contains("chrome")
            || lower.contains("msedge")
            || lower.contains("firefox")
            || lower.contains("brave")
            || lower.contains("opera")
            || lower.contains("vivaldi")
            || lower.contains("arc")
        {
            "浏览器媒体".to_string()
        } else {
            aumid
                .split(['\\', '!'])
                .next_back()
                .unwrap_or("Media")
                .trim_end_matches(".exe")
                .to_string()
        }
    }

    fn read_thumbnail_bytes(thumb: &IRandomAccessStreamReference) -> Option<Vec<u8>> {
        let stream = thumb.OpenReadAsync().ok()?.get().ok()?;
        let size = stream.Size().ok()? as u32;
        if size == 0 || size > 4 * 1024 * 1024 {
            return None;
        }
        let reader = DataReader::CreateDataReader(&stream).ok()?;
        reader.LoadAsync(size).ok()?.get().ok()?;
        let mut bytes = vec![0u8; size as usize];
        reader.ReadBytes(&mut bytes).ok()?;
        Some(bytes)
    }

    fn encode_thumbnail_data_uri(bytes: &[u8]) -> String {
        let mime = if bytes.starts_with(&[0x89, 0x50, 0x4E, 0x47]) {
            "image/png"
        } else {
            "image/jpeg"
        };
        format!("data:{};base64,{}", mime, BASE64.encode(bytes))
    }

    struct CoverCache {
        data_uri: Option<String>,
        raw_bytes: Option<Vec<u8>>,
        settle_until: Option<std::time::Instant>,
        last_recheck: std::time::Instant,
    }

    impl CoverCache {
        fn new() -> Self {
            Self {
                data_uri: None,
                raw_bytes: None,
                settle_until: None,
                last_recheck: std::time::Instant::now() - Duration::from_secs(5),
            }
        }
    }

    fn session_is_playing(sess: &GlobalSystemMediaTransportControlsSession) -> bool {
        sess.GetPlaybackInfo()
            .ok()
            .and_then(|p| p.PlaybackStatus().ok())
            .map(|s| s == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing)
            .unwrap_or(false)
    }

    fn is_spotify_session(sess: &GlobalSystemMediaTransportControlsSession) -> bool {
        sess.SourceAppUserModelId()
            .ok()
            .map(|aumid| aumid.to_string_lossy().to_lowercase().contains("spotify"))
            .unwrap_or(false)
    }

    fn pick_session(
        manager: &GlobalSystemMediaTransportControlsSessionManager,
        spotify_only: bool,
    ) -> Option<GlobalSystemMediaTransportControlsSession> {
        if spotify_only {
            if let Ok(sessions) = manager.GetSessions() {
                if let Ok(count) = sessions.Size() {
                    for idx in 0..count {
                        if let Ok(sess) = sessions.GetAt(idx) {
                            if is_spotify_session(&sess) {
                                return Some(sess);
                            }
                        }
                    }
                }
            }
            return None;
        }

        // Non-Spotify-only mode:
        // 1. Prefer Windows' active current session when it is actively playing (e.g. YouTube / YT Music)
        if let Ok(cur) = manager.GetCurrentSession() {
            if session_is_playing(&cur) {
                return Some(cur);
            }
        }

        // 2. Otherwise pick any actively playing session (preferring Spotify if multiple play concurrently)
        if let Ok(sessions) = manager.GetSessions() {
            if let Ok(count) = sessions.Size() {
                let mut first_playing: Option<GlobalSystemMediaTransportControlsSession> = None;
                for idx in 0..count {
                    if let Ok(sess) = sessions.GetAt(idx) {
                        if session_is_playing(&sess) {
                            if is_spotify_session(&sess) {
                                return Some(sess);
                            }
                            if first_playing.is_none() {
                                first_playing = Some(sess);
                            }
                        }
                    }
                }
                if let Some(playing) = first_playing {
                    return Some(playing);
                }
            }
        }

        // 3. When all sessions are paused, stay on the most recently active system session
        manager.GetCurrentSession().ok()
    }

    fn snapshot_session(
        session: &GlobalSystemMediaTransportControlsSession,
        last_track_key: &mut String,
        cover_cache: &mut CoverCache,
        cached_audio: &mut audio_vol::AppAudioState,
        last_vol_poll: &mut std::time::Instant,
    ) -> Option<(MediaStatePayload, bool)> {
        let props = session.TryGetMediaPropertiesAsync().ok()?.get().ok()?;
        let title = props.Title().map(|s| s.to_string_lossy()).unwrap_or_default();
        let artist = props.Artist().map(|s| s.to_string_lossy()).unwrap_or_default();
        let album = props.AlbumTitle().map(|s| s.to_string_lossy()).unwrap_or_default();

        let aumid = session
            .SourceAppUserModelId()
            .map(|s| s.to_string_lossy())
            .unwrap_or_default();
        let source_app = friendly_app_name(&aumid);

        let now = std::time::Instant::now();
        let mut cover_changed = false;
        let track_key = format!("{}|{}|{}|{}", source_app, title, artist, album);
        if *last_track_key != track_key {
            *last_track_key = track_key;
            let fresh_bytes = props
                .Thumbnail()
                .ok()
                .and_then(|thumb| read_thumbnail_bytes(&thumb));
            cover_cache.data_uri = fresh_bytes.as_deref().map(encode_thumbnail_data_uri);
            cover_cache.raw_bytes = fresh_bytes;
            // Browsers (Chrome/YT Music) & Spotify update SMTC title/artist BEFORE async
            // artwork image fetch finishes, briefly serving the previous track's cached bitmap.
            // Re-poll Thumbnail() for 6s so late-arriving real cover art replaces stale frames!
            cover_cache.settle_until = Some(now + Duration::from_secs(6));
            cover_cache.last_recheck = now;
            cover_changed = true;
        } else {
            let in_settle_window = cover_cache
                .settle_until
                .map(|until| now <= until)
                .unwrap_or(false);
            let need_recheck = (in_settle_window
                && cover_cache.last_recheck.elapsed() >= Duration::from_millis(350))
                || (cover_cache.data_uri.is_none()
                    && !title.is_empty()
                    && cover_cache.last_recheck.elapsed() >= Duration::from_millis(450));

            if need_recheck {
                cover_cache.last_recheck = now;
                let fresh_bytes = props
                    .Thumbnail()
                    .ok()
                    .and_then(|thumb| read_thumbnail_bytes(&thumb));
                if fresh_bytes.is_some() && fresh_bytes != cover_cache.raw_bytes {
                    cover_cache.data_uri = fresh_bytes.as_deref().map(encode_thumbnail_data_uri);
                    cover_cache.raw_bytes = fresh_bytes;
                    cover_changed = true;
                }
            } else if !in_settle_window {
                cover_cache.settle_until = None;
            }
        }

        let playback = session.GetPlaybackInfo().ok()?;
        let is_playing = playback
            .PlaybackStatus()
            .map(|s| s == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing)
            .unwrap_or(false);

        let shuffle = playback
            .IsShuffleActive()
            .ok()
            .and_then(|r| r.Value().ok())
            .unwrap_or(false);

        let repeat_mode = playback
            .AutoRepeatMode()
            .ok()
            .and_then(|r| r.Value().ok())
            .map(|m| match m {
                MediaPlaybackAutoRepeatMode::Track => "track",
                MediaPlaybackAutoRepeatMode::List => "context",
                _ => "off",
            })
            .unwrap_or("off")
            .to_string();

        let timeline = session.GetTimelineProperties().ok();
        let (position_sec, duration_sec) = if let Some(tl) = timeline {
            let base_pos = tl
                .Position()
                .map(|t| t.Duration as f64 / 10_000_000.0)
                .unwrap_or(0.0);
            let dur = tl
                .EndTime()
                .map(|t| t.Duration as f64 / 10_000_000.0)
                .unwrap_or(1.0)
                .max(1.0);

            // Windows SMTC Position is a snapshot at LastUpdatedTime, NOT a ticking clock.
            // Extrapolate elapsed time while Playing so timeline & synced lyrics stay dead-accurate.
            let mut pos = base_pos;
            if is_playing {
                if let Ok(last_updated) = tl.LastUpdatedTime() {
                    const WINDOWS_TO_UNIX_SECS: f64 = 11_644_473_600.0;
                    let updated_unix =
                        (last_updated.UniversalTime as f64 / 10_000_000.0) - WINDOWS_TO_UNIX_SECS;
                    if let Ok(now_dur) =
                        std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH)
                    {
                        let elapsed = now_dur.as_secs_f64() - updated_unix;
                        if (0.0..=600.0).contains(&elapsed) {
                            pos = base_pos + elapsed;
                        }
                    }
                }
            }
            (pos.clamp(0.0, dur), dur)
        } else {
            (0.0, 1.0)
        };

        // Poll WASAPI per-app volume at ~2Hz instead of 12.5Hz to avoid constant COM/OpenProcess churn
        if cover_changed || last_vol_poll.elapsed() >= Duration::from_millis(480) {
            *cached_audio = audio_vol::get_app_audio_state(&source_app);
            *last_vol_poll = std::time::Instant::now();
        }
        let audio = *cached_audio;

        Some((
            MediaStatePayload {
                title,
                artist,
                album,
                cover_data_uri: cover_cache.data_uri.clone(),
                is_playing,
                position_sec,
                duration_sec,
                source_app,
                volume: audio.volume,
                muted: audio.muted,
                shuffle,
                repeat_mode,
            },
            cover_changed,
        ))
    }

    pub fn run_watcher_loop(
        app: AppHandle,
        latest: Arc<Mutex<Option<MediaStatePayload>>>,
        spotify_only: Arc<AtomicBool>,
        media_playing: Arc<AtomicBool>,
    ) {
        let Ok(manager) = GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
            .and_then(|op| op.get())
        else {
            return;
        };

        let mut last_track_key = String::new();
        let mut cover_cache = CoverCache::new();
        let mut cached_audio = audio_vol::AppAudioState::default();
        let mut last_vol_poll = std::time::Instant::now() - Duration::from_secs(5);
        let mut last_emitted: Option<(MediaStatePayload, std::time::Instant)> = None;
        let mut missing_session_ticks: u8 = 0;

        loop {
            let only = spotify_only.load(Ordering::Relaxed);
            let mut is_playing_now = false;
            let mut is_audible_now = false;
            if let Some(session) = pick_session(&manager, only) {
                missing_session_ticks = 0;
                if let Some((payload, cover_changed)) = snapshot_session(
                    &session,
                    &mut last_track_key,
                    &mut cover_cache,
                    &mut cached_audio,
                    &mut last_vol_poll,
                ) {
                    is_playing_now = payload.is_playing;
                    is_audible_now = payload.is_playing && !payload.muted && payload.volume > 0.01;
                    // Keep full snapshot (including cover) in `latest` for `media_get_state`
                    if let Ok(mut guard) = latest.lock() {
                        *guard = Some(payload.clone());
                    }

                    // Diff-gate IPC emission & omit unchanged base64 cover strings:
                    // Eliminates continuous 3-5 MB/s ExecuteScript JSON floods & V8 Major GC pauses!
                    let now = std::time::Instant::now();
                    let should_emit = match &last_emitted {
                        None => true,
                        Some((prev, prev_at)) => {
                            let elapsed_sec = prev_at.elapsed().as_secs_f64();
                            let expected_pos = if prev.is_playing {
                                (prev.position_sec + elapsed_sec).min(prev.duration_sec)
                            } else {
                                prev.position_sec
                            };
                            cover_changed
                                || prev.title != payload.title
                                || prev.artist != payload.artist
                                || prev.album != payload.album
                                || prev.is_playing != payload.is_playing
                                || prev.muted != payload.muted
                                || prev.shuffle != payload.shuffle
                                || prev.repeat_mode != payload.repeat_mode
                                || prev.source_app != payload.source_app
                                || (prev.volume - payload.volume).abs() > 0.005
                                || (prev.duration_sec - payload.duration_sec).abs() > 0.5
                                || (payload.position_sec - expected_pos).abs() > 0.85
                                || (payload.is_playing && elapsed_sec >= 2.0)
                        }
                    };

                    if should_emit {
                        let send_cover = last_emitted.is_none() || cover_changed;
                        let mut ipc_payload = payload.clone();
                        if !send_cover {
                            ipc_payload.cover_data_uri = None;
                        }
                        let _ = app.emit("media://state", ipc_payload);

                        let mut stored_prev = payload;
                        stored_prev.cover_data_uri = None;
                        last_emitted = Some((stored_prev, now));
                    }
                }
            } else if let Some((prev, prev_at)) = last_emitted.clone() {
                // Media session disappeared (e.g. user closed Spotify Desktop mid-playback):
                // confirm across 2 ticks (~400ms), then immediately halt runaway progress & notify
                // frontend so Built-in Player can seamlessly continue from the exact position!
                missing_session_ticks = missing_session_ticks.saturating_add(1);
                if missing_session_ticks >= 2 {
                    let elapsed_sec = prev_at.elapsed().as_secs_f64();
                    let stopped_pos = if prev.is_playing {
                        (prev.position_sec + elapsed_sec).min(prev.duration_sec)
                    } else {
                        prev.position_sec
                    };
                    let mut stopped_payload = prev.clone();
                    stopped_payload.is_playing = false;
                    stopped_payload.position_sec = stopped_pos;
                    stopped_payload.cover_data_uri = None;
                    if let Ok(mut guard) = latest.lock() {
                        *guard = Some(stopped_payload.clone());
                    }
                    let _ = app.emit("media://state", stopped_payload);
                    if prev.is_playing && prev.source_app == "Spotify" {
                        let _ = app.emit(
                            "app://smtc-spotify-closed",
                            serde_json::json!({
                                "position_sec": stopped_pos,
                                "title": prev.title,
                                "artist": prev.artist,
                            }),
                        );
                    }
                    last_emitted = None;
                    missing_session_ticks = 0;
                }
            }
            media_playing.store(is_audible_now, Ordering::Relaxed);
            std::thread::sleep(Duration::from_millis(if is_playing_now { 120 } else { 220 }));
        }
    }

    fn with_current_session<F, R>(spotify_only: bool, f: F) -> Result<R, String>
    where
        F: FnOnce(&GlobalSystemMediaTransportControlsSession) -> windows::core::Result<R>,
    {
        let manager = GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
            .and_then(|op| op.get())
            .map_err(|e| e.to_string())?;
        let session = pick_session(&manager, spotify_only)
            .ok_or_else(|| "当前没有检测到活跃媒体会话".to_string())?;
        f(&session).map_err(|e| e.to_string())
    }

    pub fn toggle_play(spotify_only: bool) -> Result<(), String> {
        with_current_session(spotify_only, |s| {
            let _ = s.TryTogglePlayPauseAsync()?.get()?;
            Ok(())
        })
    }

    pub fn next_track(spotify_only: bool) -> Result<(), String> {
        with_current_session(spotify_only, |s| {
            let _ = s.TrySkipNextAsync()?.get()?;
            Ok(())
        })
    }

    pub fn prev_track(spotify_only: bool) -> Result<(), String> {
        with_current_session(spotify_only, |s| {
            let _ = s.TrySkipPreviousAsync()?.get()?;
            Ok(())
        })
    }

    pub fn seek(spotify_only: bool, position_sec: f64) -> Result<(), String> {
        let ticks = (position_sec.max(0.0) * 10_000_000.0) as i64;
        with_current_session(spotify_only, |s| {
            let _ = s.TryChangePlaybackPositionAsync(ticks)?.get()?;
            Ok(())
        })
    }

    pub fn set_shuffle(spotify_only: bool, active: bool) -> Result<bool, String> {
        with_current_session(spotify_only, |s| s.TryChangeShuffleActiveAsync(active)?.get())
    }

    pub fn set_repeat(spotify_only: bool, mode: &str) -> Result<bool, String> {
        let target = match mode {
            "track" => MediaPlaybackAutoRepeatMode::Track,
            "context" => MediaPlaybackAutoRepeatMode::List,
            _ => MediaPlaybackAutoRepeatMode::None,
        };
        with_current_session(spotify_only, |s| {
            s.TryChangeAutoRepeatModeAsync(target)?.get()
        })
    }
}
