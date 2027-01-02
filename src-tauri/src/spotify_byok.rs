use crate::net_proxy::{self, ProxySnapshot};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
use rand::RngCore;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::sync::Arc;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;
use tokio::sync::{Mutex, Semaphore};

pub const REDIRECT_URI: &str = "http://127.0.0.1:43821/callback";
const SCOPES: &str =
    "user-read-playback-state user-modify-playback-state user-read-currently-playing user-read-recently-played user-library-read user-library-modify playlist-read-private playlist-read-collaborative playlist-modify-private playlist-modify-public streaming user-read-email user-read-private";

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
struct StoredAuth {
    client_id: String,
    access_token: String,
    refresh_token: String,
    expires_at_unix: u64,
    #[serde(default)]
    last_context_uri: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ByokStatus {
    pub connected: bool,
    pub client_id: String,
    pub redirect_uri: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct TrackArtistRef {
    pub id: String,
    pub name: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct QueueTrackItem {
    pub id: String,
    pub uri: String,
    pub title: String,
    pub artist: String,
    pub artist_id: String,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub artists: Vec<TrackArtistRef>,
    pub album: String,
    pub album_id: String,
    pub cover_url: String,
    pub hd_cover_url: String,
    pub duration_sec: f64,
    pub is_local: bool,
    pub added_at: String,
    pub context_uri: String,
    pub playlist_position: Option<u32>,
}

#[derive(Debug, Clone, Serialize)]
pub struct QueueResponse {
    pub currently_playing: Option<QueueTrackItem>,
    pub queue: Vec<QueueTrackItem>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ReshuffleResult {
    /// Non-empty when Spotify has no live native `context_uri` (e.g. Liked Songs or `uris`-only
    /// batch): returned directly so the frontend displays the newly shuffled queue with ZERO
    /// mid-song `PUT /play` reload/stutter and activates it on Next / Queue Click / Track End.
    pub staged_queue: Option<Vec<QueueTrackItem>>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct TrackSavedProbe {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub uri: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub artist: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct SpotifyExtraState {
    pub track_id: Option<String>,
    pub track_uri: Option<String>,
    pub track_title: Option<String>,
    pub track_artist: Option<String>,
    pub hd_cover_url: Option<String>,
    pub artist_id: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub artists: Vec<TrackArtistRef>,
    pub album_id: Option<String>,
    pub album_uri: Option<String>,
    pub context_uri: Option<String>,
    pub shuffle: bool,
    pub repeat_mode: String,
    pub is_liked: bool,
    pub device_type: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct DeviceItem {
    pub id: String,
    pub name: String,
    pub device_type: String,
    pub is_active: bool,
    pub volume_percent: Option<u32>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ArtistReleaseItem {
    pub id: String,
    pub uri: String,
    pub name: String,
    pub release_date: String,
    pub album_type: String,
    pub cover_url: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub total_tracks: Option<u32>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ArtistReleasesPage {
    pub items: Vec<ArtistReleaseItem>,
    pub total: u32,
    pub offset: u32,
    pub next_offset: u32,
    pub has_more: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct ArtistDetail {
    pub id: String,
    pub uri: String,
    pub name: String,
    pub image_url: String,
    pub genres: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub monthly_listeners: Option<String>,
    pub top_tracks: Vec<QueueTrackItem>,
    pub releases: Vec<ArtistReleaseItem>,
}

#[derive(Debug, Clone, Serialize)]
pub struct AlbumTrackItem {
    pub id: String,
    pub uri: String,
    pub track_number: u32,
    pub title: String,
    pub artist: String,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub artists: Vec<TrackArtistRef>,
    pub duration_sec: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct AlbumDetail {
    pub id: String,
    pub uri: String,
    pub name: String,
    pub artist: String,
    pub artist_id: String,
    pub release_date: String,
    pub total_tracks: u32,
    pub cover_url: String,
    pub tracks: Vec<AlbumTrackItem>,
}

#[derive(Debug, Clone, Serialize)]
pub struct PlaylistItem {
    pub id: String,
    pub uri: String,
    pub name: String,
    pub owner: String,
    pub track_count: u32,
    pub cover_url: String,
    pub is_owner: bool,
    pub description: String,
    pub is_public: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct PlaylistShortcutMeta {
    pub id: String,
    pub uri: String,
    pub name: String,
    pub cover_url: String,
    pub track_count: u32,
}

#[derive(Debug, Clone, Serialize)]
pub struct EmbedTrackEnrich {
    pub id: String,
    pub cover_url: String,
    pub artist_id: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct PlaylistDetail {
    pub id: String,
    pub uri: String,
    pub name: String,
    pub owner: String,
    pub cover_url: String,
    pub tracks: Vec<QueueTrackItem>,
}

#[derive(Debug, Clone, Serialize)]
pub struct SearchArtistItem {
    pub id: String,
    pub uri: String,
    pub name: String,
    pub image_url: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct SearchResultPayload {
    pub tracks: Vec<QueueTrackItem>,
    pub artists: Vec<SearchArtistItem>,
    pub albums: Vec<ArtistReleaseItem>,
}

#[derive(Debug, Deserialize)]
struct TokenResponse {
    access_token: String,
    refresh_token: Option<String>,
    expires_in: u64,
}

const PLAYLIST_INDEX_VERSION: u8 = 2;

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
struct PlaylistIndexEntry {
    snapshot_id: String,
    uris: HashSet<String>,
    #[serde(default)]
    uri_by_key: HashMap<String, String>,
    #[serde(default)]
    version: u8,
}

#[derive(Debug, Clone)]
struct PlaylistSnapshotMeta {
    id: String,
    snapshot_id: String,
    track_count: u32,
}

struct CachedHttpClient {
    client: reqwest::Client,
    proxy: ProxySnapshot,
    checked_at: Instant,
}

#[derive(Clone)]
pub struct SpotifyByokClient {
    config_path: PathBuf,
    index_path: PathBuf,
    error_log_path: PathBuf,
    http_inner: Arc<std::sync::RwLock<Option<CachedHttpClient>>>,
    accept_lang: Arc<std::sync::RwLock<String>>,
    auth: Arc<Mutex<StoredAuth>>,
    last_context_uri: Arc<Mutex<Option<String>>>,
    context_tracks_cache: Arc<Mutex<HashMap<String, Vec<String>>>>,
    context_items_cache: Arc<Mutex<HashMap<String, Vec<QueueTrackItem>>>>,
    playlist_snapshots: Arc<Mutex<(u64, Vec<PlaylistSnapshotMeta>)>>,
    playlist_index: Arc<Mutex<HashMap<String, PlaylistIndexEntry>>>,
    index_sync_lock: Arc<Mutex<()>>,
    cached_user_id: Arc<Mutex<Option<String>>>,
    /// In-memory cache of public embed track metadata: `track_id -> (cover_url, artist_id)` (0 Web API quota)
    embed_track_cache: Arc<Mutex<HashMap<String, (String, String)>>>,
    /// Per-bucket Spotify Web API 429 cooldown deadlines ("playlists" | "liked" | "catalog" | "player")
    /// so a rate limit on one endpoint bucket never blocks unrelated endpoints like Liked Songs.
    rate_limits: Arc<Mutex<HashMap<String, Instant>>>,
    /// Opportunistically cached active Spotify Connect device ID (updated from /me/player, /devices, transfer).
    /// Passed on player mode PUTs (shuffle/repeat) to target the exact device without Connect broadcast ambiguity.
    active_device_id: Arc<Mutex<Option<String>>>,
    /// Built-in Web Playback SDK device ID (when enabled & connected inside Cymic's WebView2).
    builtin_device_id: Arc<Mutex<Option<String>>>,
    /// Whether the built-in lightweight playback engine is enabled (default true).
    builtin_player_enabled: Arc<std::sync::atomic::AtomicBool>,
}

fn build_spotify_http(accept_lang: &str, proxy: &ProxySnapshot) -> reqwest::Client {
    let mut default_headers = reqwest::header::HeaderMap::new();
    if let Ok(val) = reqwest::header::HeaderValue::from_str(accept_lang) {
        default_headers.insert(reqwest::header::ACCEPT_LANGUAGE, val);
    }
    let builder = reqwest::Client::builder()
        .default_headers(default_headers)
        .timeout(Duration::from_secs(10));
    net_proxy::apply_proxy_snapshot(builder, proxy)
        .build()
        .unwrap_or_default()
}

fn now_unix() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// Zero-dependency UTC timestamp formatter (`YYYY-MM-DD HH:MM:SS UTC`) for `cymic_error.log`.
fn format_utc_timestamp(unix_secs: u64) -> String {
    let days = (unix_secs / 86_400) as i64;
    let secs_of_day = unix_secs % 86_400;
    let h = secs_of_day / 3600;
    let m = (secs_of_day % 3600) / 60;
    let s = secs_of_day % 60;
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
    let y = (yoe as i64) + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let mo = if mp < 10 { mp + 3 } else { mp - 9 };
    let yr = if mo <= 2 { y + 1 } else { y };
    format!("{:04}-{:02}-{:02} {:02}:{:02}:{:02} UTC", yr, mo, d, h, m, s)
}

fn extract_spotify_error_msg(body: &str) -> String {
    let Ok(val) = serde_json::from_str::<serde_json::Value>(body) else {
        return String::new();
    };
    let raw = val
        .get("error")
        .and_then(|e| e.get("message").and_then(|m| m.as_str()).or_else(|| e.as_str()))
        .or_else(|| val.get("error_description").and_then(|d| d.as_str()))
        .unwrap_or("")
        .trim();
    raw.chars().take(160).collect()
}

impl SpotifyByokClient {
    pub fn new(config_dir: PathBuf) -> Self {
        let _ = std::fs::create_dir_all(&config_dir);
        let config_path = config_dir.join("spotify_byok.json");
        let index_path = config_dir.join("playlist_index.json");
        let error_log_path = config_dir.join("cymic_error.log");
        let loaded = std::fs::read_to_string(&config_path)
            .ok()
            .and_then(|s| serde_json::from_str::<StoredAuth>(&s).ok())
            .unwrap_or_default();
        let loaded_index = std::fs::read_to_string(&index_path)
            .ok()
            .and_then(|s| serde_json::from_str::<HashMap<String, PlaylistIndexEntry>>(&s).ok())
            .unwrap_or_default();

        let initial_last_ctx = loaded.last_context_uri.clone();
        // Lazy-init reqwest/rustls HTTP client on first API call so app cold-start never blocks on TLS root certs!
        Self {
            config_path,
            index_path,
            error_log_path,
            http_inner: Arc::new(std::sync::RwLock::new(None)),
            accept_lang: Arc::new(std::sync::RwLock::new(
                "zh-CN,zh-HK;q=0.9,zh;q=0.8".to_string(),
            )),
            auth: Arc::new(Mutex::new(loaded)),
            last_context_uri: Arc::new(Mutex::new(initial_last_ctx)),
            context_tracks_cache: Arc::new(Mutex::new(HashMap::new())),
            context_items_cache: Arc::new(Mutex::new(HashMap::new())),
            playlist_snapshots: Arc::new(Mutex::new((0, Vec::new()))),
            playlist_index: Arc::new(Mutex::new(loaded_index)),
            index_sync_lock: Arc::new(Mutex::new(())),
            cached_user_id: Arc::new(Mutex::new(None)),
            embed_track_cache: Arc::new(Mutex::new(HashMap::new())),
            rate_limits: Arc::new(Mutex::new(HashMap::new())),
            active_device_id: Arc::new(Mutex::new(None)),
            builtin_device_id: Arc::new(Mutex::new(None)),
            builtin_player_enabled: Arc::new(std::sync::atomic::AtomicBool::new(true)),
        }
    }

    pub async fn get_sdk_access_token(&self) -> Result<String, String> {
        self.valid_access_token().await
    }

    pub async fn set_builtin_player(&self, enabled: bool, device_id: Option<String>) {
        self.builtin_player_enabled
            .store(enabled, std::sync::atomic::Ordering::Relaxed);
        let clean = device_id
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());
        let mut guard = self.builtin_device_id.lock().await;
        *guard = if enabled { clean } else { None };
    }

    pub fn is_builtin_player_enabled(&self) -> bool {
        self.builtin_player_enabled
            .load(std::sync::atomic::Ordering::Relaxed)
    }

    pub async fn builtin_device_id(&self) -> Option<String> {
        self.builtin_device_id.lock().await.clone()
    }

    pub fn set_locale(&self, locale: &str) {
        let lang = if locale.to_ascii_lowercase().starts_with("en") {
            "en-US,en;q=0.9"
        } else {
            "zh-CN,zh-HK;q=0.9,zh;q=0.8"
        };
        if let Ok(mut lg) = self.accept_lang.write() {
            *lg = lang.to_string();
        }
        if let Ok(mut guard) = self.http_inner.write() {
            // Reset lazily so the next call rebuilds with the new Accept-Language header
            *guard = None;
        }
    }

    fn client(&self) -> reqwest::Client {
        if let Ok(guard) = self.http_inner.read() {
            if let Some(ref entry) = *guard {
                if entry.checked_at.elapsed() < net_proxy::PROXY_POLL_INTERVAL {
                    return entry.client.clone();
                }
            }
        }
        let fresh_proxy = ProxySnapshot::capture();
        if let Ok(mut guard) = self.http_inner.write() {
            if let Some(ref mut entry) = *guard {
                if entry.proxy == fresh_proxy {
                    entry.checked_at = Instant::now();
                    return entry.client.clone();
                }
            }
            let lang = self
                .accept_lang
                .read()
                .map(|g| g.clone())
                .unwrap_or_else(|_| "zh-CN,zh-HK;q=0.9,zh;q=0.8".to_string());
            let built = build_spotify_http(&lang, &fresh_proxy);
            *guard = Some(CachedHttpClient {
                client: built.clone(),
                proxy: fresh_proxy,
                checked_at: Instant::now(),
            });
            return built;
        }
        let lang = self
            .accept_lang
            .read()
            .map(|g| g.clone())
            .unwrap_or_else(|_| "zh-CN,zh-HK;q=0.9,zh;q=0.8".to_string());
        build_spotify_http(&lang, &fresh_proxy)
    }

    fn invalidate_http_client(&self) {
        if let Ok(mut guard) = self.http_inner.write() {
            *guard = None;
        }
    }

    fn handle_network_err(&self, scope: &str, url: &str, err: reqwest::Error) -> String {
        self.invalidate_http_client();
        self.log_error(scope, &format!("url={} network_err={}", url, err));
        net_proxy::format_spotify_network_err(&err)
    }

    async fn save(&self, auth: &StoredAuth) {
        if let Ok(json) = serde_json::to_string_pretty(auth) {
            let _ = std::fs::write(&self.config_path, json);
        }
    }

    async fn save_playlist_index(&self) {
        let snapshot = self.playlist_index.lock().await.clone();
        let path = self.index_path.clone();
        let _ = tokio::task::spawn_blocking(move || {
            if let Ok(json) = serde_json::to_string(&snapshot) {
                let _ = std::fs::write(path, json);
            }
        })
        .await;
    }

    pub async fn status(&self) -> ByokStatus {
        let guard = self.auth.lock().await;
        ByokStatus {
            connected: !guard.refresh_token.is_empty() || !guard.access_token.is_empty(),
            client_id: guard.client_id.clone(),
            redirect_uri: REDIRECT_URI.to_string(),
        }
    }

    pub async fn disconnect(&self) -> ByokStatus {
        let mut guard = self.auth.lock().await;
        let client_id = guard.client_id.clone();
        *guard = StoredAuth {
            client_id,
            access_token: String::new(),
            refresh_token: String::new(),
            expires_at_unix: 0,
            last_context_uri: None,
        };
        self.save(&guard).await;
        drop(guard);
        self.playlist_snapshots.lock().await.1.clear();
        self.playlist_snapshots.lock().await.0 = 0;
        self.playlist_index.lock().await.clear();
        *self.cached_user_id.lock().await = None;
        let _ = std::fs::remove_file(&self.index_path);
        let guard = self.auth.lock().await;
        ByokStatus {
            connected: false,
            client_id: guard.client_id.clone(),
            redirect_uri: REDIRECT_URI.to_string(),
        }
    }

    pub async fn connect_pkce(&self, client_id_raw: String) -> Result<ByokStatus, String> {
        let client_id = client_id_raw.trim().to_string();
        if client_id.len() < 16 {
            return Err("请输入有效的 Spotify Client ID".to_string());
        }

        // Generate PKCE verifier + S256 challenge
        let mut random_bytes = [0u8; 48];
        rand::thread_rng().fill_bytes(&mut random_bytes);
        let verifier = URL_SAFE_NO_PAD.encode(random_bytes);
        let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));

        let listener = TcpListener::bind("127.0.0.1:43821")
            .await
            .map_err(|e| format!("无法监听本地回调端口 43821: {}", e))?;

        let auth_url = format!(
            "https://accounts.spotify.com/authorize?client_id={}&response_type=code&redirect_uri={}&scope={}&code_challenge_method=S256&code_challenge={}",
            urlencoding::encode(&client_id),
            urlencoding::encode(REDIRECT_URI),
            urlencoding::encode(SCOPES),
            urlencoding::encode(&challenge),
        );

        open::that(&auth_url).map_err(|e| format!("打开浏览器失败: {}", e))?;

        // Wait up to 3 minutes for browser callback
        let code = tokio::time::timeout(Duration::from_secs(180), wait_for_oauth_code(listener))
            .await
            .map_err(|_| "等待 Spotify 授权超时，请重试".to_string())??;

        let resp = self
            .client()
            .post("https://accounts.spotify.com/api/token")
            .form(&[
                ("client_id", client_id.as_str()),
                ("grant_type", "authorization_code"),
                ("code", code.as_str()),
                ("redirect_uri", REDIRECT_URI),
                ("code_verifier", verifier.as_str()),
            ])
            .send()
            .await
            .map_err(|e| {
                self.handle_network_err(
                    "token_exchange",
                    "https://accounts.spotify.com/api/token",
                    e,
                )
            })?;

        if !resp.status().is_success() {
            let body = resp.text().await.unwrap_or_default();
            return Err(format!("Spotify 授权换取 Token 失败: {}", body));
        }

        let token: TokenResponse = resp
            .json()
            .await
            .map_err(|e| format!("解析 Token 失败: {}", e))?;

        let mut guard = self.auth.lock().await;
        let prev_ctx = guard.last_context_uri.clone();
        *guard = StoredAuth {
            client_id: client_id.clone(),
            access_token: token.access_token,
            refresh_token: token.refresh_token.unwrap_or_default(),
            expires_at_unix: now_unix() + token.expires_in.saturating_sub(60),
            last_context_uri: prev_ctx,
        };
        self.save(&guard).await;

        Ok(ByokStatus {
            connected: true,
            client_id,
            redirect_uri: REDIRECT_URI.to_string(),
        })
    }

    /// Appends a single timestamped error line to `%APPDATA%\dev.levi.cymic\cymic_error.log`.
    /// Never writes tokens/credentials; auto-rotates at 256 KB so disk usage is strictly bounded.
    fn log_error(&self, scope: &str, detail: &str) {
        use std::io::Write;
        if let Ok(meta) = std::fs::metadata(&self.error_log_path) {
            if meta.len() > 256 * 1024 {
                let backup = self.error_log_path.with_extension("log.old");
                let _ = std::fs::remove_file(&backup);
                let _ = std::fs::rename(&self.error_log_path, &backup);
            }
        }
        if let Ok(mut file) = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(&self.error_log_path)
        {
            let clean = detail.replace(['\r', '\n'], " ");
            let _ = writeln!(file, "[{}] [{}] {}", format_utc_timestamp(now_unix()), scope, clean);
        }
    }

    async fn valid_access_token(&self) -> Result<String, String> {
        self.obtain_access_token(false).await
    }

    async fn force_refresh_access_token(&self) -> Result<String, String> {
        self.obtain_access_token(true).await
    }

    async fn obtain_access_token(&self, force_refresh: bool) -> Result<String, String> {
        let mut guard = self.auth.lock().await;
        if guard.client_id.is_empty()
            || (guard.access_token.is_empty() && guard.refresh_token.is_empty())
        {
            return Err("未连接 Spotify API".to_string());
        }

        if !force_refresh && !guard.access_token.is_empty() && now_unix() < guard.expires_at_unix {
            return Ok(guard.access_token.clone());
        }

        if guard.refresh_token.is_empty() {
            return Err("登录已过期，请重新授权 Spotify".to_string());
        }

        let resp = match self
            .client()
            .post("https://accounts.spotify.com/api/token")
            .form(&[
                ("client_id", guard.client_id.as_str()),
                ("grant_type", "refresh_token"),
                ("refresh_token", guard.refresh_token.as_str()),
            ])
            .send()
            .await
        {
            Ok(r) => r,
            Err(first_err) => {
                // Immediately re-probe system proxy in case user toggled proxy right before refresh
                self.invalidate_http_client();
                self.client()
                    .post("https://accounts.spotify.com/api/token")
                    .form(&[
                        ("client_id", guard.client_id.as_str()),
                        ("grant_type", "refresh_token"),
                        ("refresh_token", guard.refresh_token.as_str()),
                    ])
                    .send()
                    .await
                    .map_err(|e| {
                        let _ = first_err;
                        self.handle_network_err(
                            "token_refresh",
                            "https://accounts.spotify.com/api/token",
                            e,
                        )
                    })?
            }
        };

        if !resp.status().is_success() {
            let status = resp.status();
            let body = resp.text().await.unwrap_or_default();
            let msg = extract_spotify_error_msg(&body);
            self.log_error("token_refresh", &format!("status={} msg={}", status, msg));
            return Err("Spotify Token 刷新失败，请重新连接".to_string());
        }

        let token: TokenResponse = resp.json().await.map_err(|e| {
            self.log_error("token_refresh", &format!("parse error: {}", e));
            format!("解析刷新 Token 失败: {}", e)
        })?;

        guard.access_token = token.access_token.clone();
        if let Some(rt) = token.refresh_token {
            if !rt.is_empty() {
                guard.refresh_token = rt;
            }
        }
        guard.expires_at_unix = now_unix() + token.expires_in.saturating_sub(60);
        self.save(&guard).await;
        Ok(guard.access_token.clone())
    }

    fn bucket_for_url(url: &str) -> &'static str {
        if url.contains("/me/tracks") {
            "liked"
        } else if url.contains("/playlists") {
            "playlists"
        } else if url.contains("/me/player") {
            "player"
        } else {
            "catalog"
        }
    }

    async fn rate_limit_remaining_secs(&self, bucket: &str) -> Option<u64> {
        let mut guard = self.rate_limits.lock().await;
        if let Some(&deadline) = guard.get(bucket) {
            let now = Instant::now();
            if deadline > now {
                let rem = deadline.saturating_duration_since(now).as_secs().max(1);
                return Some(rem);
            }
            guard.remove(bucket);
        }
        None
    }

    async fn record_rate_limit(&self, bucket: &str, raw_retry_after: u64) -> u64 {
        let cool = raw_retry_after.clamp(2, 60);
        let mut guard = self.rate_limits.lock().await;
        let next = Instant::now() + Duration::from_secs(cool);
        let should_update = guard
            .get(bucket)
            .map(|&cur| next > cur)
            .unwrap_or(true);
        if should_update {
            guard.insert(bucket.to_string(), next);
        }
        cool
    }

    /// Resilient GET helper for library/catalog reads:
    /// - 0ms extra overhead on normal 2xx responses
    /// - Isolated per-bucket 429 cooldowns so one penalized endpoint never blocks others
    /// - Auto-refreshes token once on unexpected `401` (e.g. post-sleep token invalidation)
    /// - Retries once on short `429` (`Retry-After <= 3s`) or transient `5xx`; on longer `429`
    ///   stops hammering immediately and returns the real wait time
    /// - Logs any final failure (with Spotify's `error.message`) to `cymic_error.log`
    async fn get_with_retry(&self, scope: &str, url: &str) -> Result<reqwest::Response, String> {
        let bucket = Self::bucket_for_url(url);
        if let Some(rem) = self.rate_limit_remaining_secs(bucket).await {
            return Err(format!("Spotify 接口限流，请 {} 秒后重试", rem));
        }

        let mut token = self.valid_access_token().await?;
        let mut refreshed_on_401 = false;

        for attempt in 0..2 {
            let resp = match self.client().get(url).bearer_auth(&token).send().await {
                Ok(r) => r,
                Err(e) => {
                    if attempt == 0 {
                        self.invalidate_http_client();
                        tokio::time::sleep(Duration::from_millis(350)).await;
                        continue;
                    }
                    return Err(self.handle_network_err(scope, url, e));
                }
            };

            let code = resp.status().as_u16();
            if code == 401 && !refreshed_on_401 {
                refreshed_on_401 = true;
                self.log_error(scope, &format!("url={} status=401 -> force token refresh", url));
                token = self.force_refresh_access_token().await?;
                continue;
            }
            if code == 429 {
                let raw_retry = resp
                    .headers()
                    .get("retry-after")
                    .and_then(|v| v.to_str().ok())
                    .and_then(|s| s.parse::<u64>().ok())
                    .unwrap_or(5);
                let cool = self.record_rate_limit(bucket, raw_retry).await;
                self.log_error(
                    scope,
                    &format!(
                        "bucket={} url={} status=429 raw_retry_after={}s cooldown={}s",
                        bucket, url, raw_retry, cool
                    ),
                );
                if attempt == 0 && raw_retry <= 3 {
                    tokio::time::sleep(Duration::from_secs(raw_retry.max(1))).await;
                    self.rate_limits.lock().await.remove(bucket);
                    continue;
                }
                return Err(format!("Spotify 接口限流，请 {} 秒后重试", cool));
            }
            if (500..=599).contains(&code) && attempt == 0 {
                self.log_error(scope, &format!("url={} status={} -> retry", url, code));
                tokio::time::sleep(Duration::from_millis(450)).await;
                continue;
            }
            return Ok(resp);
        }

        Err("请求重试后仍失败".to_string())
    }

    async fn format_and_log_http_err(
        &self,
        scope: &str,
        url: &str,
        prefix: &str,
        resp: reqwest::Response,
    ) -> String {
        let status = resp.status();
        let body = resp.text().await.unwrap_or_default();
        let detail = extract_spotify_error_msg(&body);
        self.log_error(
            scope,
            &format!("url={} status={} msg={}", url, status, detail),
        );
        if detail.is_empty() {
            format!("{} ({})", prefix, status)
        } else {
            format!("{} ({}: {})", prefix, status, detail)
        }
    }

    pub async fn is_connected(&self) -> bool {
        let guard = self.auth.lock().await;
        !guard.refresh_token.is_empty() || !guard.access_token.is_empty()
    }

    async fn send_player_mode_put(
        &self,
        scope: &str,
        base_url: &str,
        err_label: &str,
    ) -> Result<(), String> {
        let mut token = self.valid_access_token().await?;
        // Always hit the bare active-session endpoint FIRST (matches `put_play_with_auto_wake`):
        // passing `&device_id=` unconditionally on Desktop can trigger Spotify's ~30-40s stale Connect
        // heartbeat delay even when HTTP returns 204. Only fall back to explicit `device_id` on 404/5xx.
        let mut target_dev: Option<String> = None;
        let mut refreshed_on_401 = false;
        let mut retried_device = false;

        for attempt in 0..3 {
            let url = match target_dev.as_deref().filter(|s| !s.is_empty()) {
                Some(dev_id) => format!("{}&device_id={}", base_url, urlencoding::encode(dev_id)),
                None => base_url.to_string(),
            };
            let resp = match self
                .client()
                .put(&url)
                .bearer_auth(&token)
                .header("Content-Length", "0")
                .send()
                .await
            {
                Ok(r) => r,
                Err(e) => {
                    if attempt == 0 {
                        self.invalidate_http_client();
                        continue;
                    }
                    return Err(self.handle_network_err(scope, base_url, e));
                }
            };

            let status = resp.status();
            let code = status.as_u16();
            if status.is_success() || code == 204 {
                return Ok(());
            }
            if code == 401 && !refreshed_on_401 {
                refreshed_on_401 = true;
                self.log_error(scope, &format!("url={} status=401 -> force token refresh", base_url));
                token = self.force_refresh_access_token().await?;
                continue;
            }
            if matches!(code, 404 | 502 | 503 | 504) && !retried_device && attempt < 2 {
                retried_device = true;
                self.log_error(
                    scope,
                    &format!("url={} status={} -> fallback with device_id", base_url, status),
                );
                if matches!(code, 502 | 503 | 504) {
                    tokio::time::sleep(Duration::from_millis(220)).await;
                }
                let cached = self.active_device_id.lock().await.clone();
                let fresh = match cached {
                    Some(id) if !id.is_empty() && code != 404 => Some(id),
                    _ => {
                        let picked = self.pick_best_device_id().await;
                        let mut guard = self.active_device_id.lock().await;
                        *guard = picked.clone();
                        picked
                    }
                };
                if fresh.is_some() {
                    target_dev = fresh;
                    continue;
                }
            }
            let body = resp.text().await.unwrap_or_default();
            let detail = extract_spotify_error_msg(&body);
            self.log_error(
                scope,
                &format!("url={} status={} msg={}", base_url, status, detail),
            );
            return Err(format!("{} ({})", err_label, status));
        }

        Err(format!("{} (重试后仍未生效)", err_label))
    }

    pub async fn set_shuffle(&self, active: bool) -> Result<(), String> {
        let base_url = format!(
            "https://api.spotify.com/v1/me/player/shuffle?state={}",
            if active { "true" } else { "false" }
        );
        self.send_player_mode_put("set_shuffle", &base_url, "Spotify 随机播放切换失败")
            .await
    }

    /// Forces a brand-new uniformly shuffled queue with ZERO audio stutter and NEVER sends `shuffle=false`:
    /// - Resolves the verified full playlist / album / Liked Songs pool (`context_items_cache`, 0ms warm hit),
    ///   uniformly Fisher-Yates shuffles up to 75 tracks excluding the current track, and returns them as
    ///   `staged_queue` so the UI reveals them strictly AFTER the 3D die lands and activates them seamlessly
    ///   on Next Track / Queue Click / End-of-Track (zero mid-song `PUT /play`, zero `set_shuffle(false)`!).
    /// - Only falls back to `set_shuffle(true)` (never `false`) if the active context is an unreadable
    ///   editorial/radio playlist whose track list Dev Mode blocks.
    pub async fn reshuffle_queue(
        &self,
        _currently_shuffled: bool,
        current_track_uri: Option<String>,
        _current_position_ms: Option<u64>,
        context_uri: Option<String>,
        _has_live_context: bool,
        current_title: Option<String>,
        current_artist: Option<String>,
        queue_probe_uris: Vec<String>,
    ) -> Result<ReshuffleResult, String> {
        let cur_clean = current_track_uri
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty() && !s.starts_with("spotify:local:"))
            .map(|s| s.to_string());
        let cur_title_norm = current_title
            .as_deref()
            .map(|s| s.trim().to_lowercase())
            .filter(|s| !s.is_empty());
        let cur_primary_artist = current_artist
            .as_deref()
            .and_then(|s| s.split(',').next())
            .map(|s| s.trim().to_lowercase())
            .filter(|s| !s.is_empty());

        let mut probes: Vec<String> = Vec::with_capacity(1 + queue_probe_uris.len());
        if let Some(ref u) = cur_clean {
            probes.push(u.clone());
        }
        for u in queue_probe_uris.into_iter().take(6) {
            let trimmed = u.trim();
            if !trimmed.is_empty()
                && !trimmed.starts_with("spotify:local:")
                && !probes.iter().any(|p| p == trimmed)
            {
                probes.push(trimmed.to_string());
            }
        }

        let pool_items = self
            .resolve_verified_context_items(
                &context_uri,
                &probes,
                cur_title_norm.as_deref(),
                cur_primary_artist.as_deref(),
            )
            .await;
        let is_current_track = |t: &QueueTrackItem| -> bool {
            if cur_clean.as_deref() == Some(t.uri.as_str()) {
                return true;
            }
            if let (Some(ct), Some(ca)) = (cur_title_norm.as_deref(), cur_primary_artist.as_deref()) {
                let tt = t.title.trim().to_lowercase();
                let ta = t
                    .artist
                    .split(',')
                    .next()
                    .map(|s| s.trim().to_lowercase())
                    .unwrap_or_default();
                if !tt.is_empty() && tt == ct && !ta.is_empty() && ta == ca {
                    return true;
                }
            }
            false
        };
        let mut candidates: Vec<QueueTrackItem> = pool_items
            .into_iter()
            .filter(|t| {
                !t.is_local
                    && !t.uri.is_empty()
                    && !t.uri.starts_with("spotify:local:")
                    && !is_current_track(t)
            })
            .collect();
        if candidates.len() >= 2 {
            let mut rng = rand::thread_rng();
            for i in (1..candidates.len()).rev() {
                let j = (rng.next_u64() as usize) % (i + 1);
                candidates.swap(i, j);
            }
            candidates.truncate(75);
            return Ok(ReshuffleResult {
                staged_queue: Some(candidates),
            });
        }

        // Fallback for unreadable editorial/radio contexts: ensure shuffle stays ON (never send `false`)
        let _ = self.set_shuffle(true).await;
        Ok(ReshuffleResult { staged_queue: None })
    }

    pub async fn set_repeat(&self, mode: &str) -> Result<(), String> {
        let valid_mode = match mode {
            "track" => "track",
            "context" => "context",
            _ => "off",
        };
        let base_url = format!(
            "https://api.spotify.com/v1/me/player/repeat?state={}",
            valid_mode
        );
        self.send_player_mode_put("set_repeat", &base_url, "Spotify 循环模式切换失败")
            .await
    }

    pub async fn get_extra_state(&self) -> Result<SpotifyExtraState, String> {
        let token = self.valid_access_token().await?;
        let resp = self
            .client()
            .get("https://api.spotify.com/v1/me/player")
            .bearer_auth(&token)
            .send()
            .await
            .map_err(|e| {
                self.handle_network_err("get_extra_state", "https://api.spotify.com/v1/me/player", e)
            })?;

        if resp.status().as_u16() == 204 {
            return Ok(SpotifyExtraState {
                track_id: None,
                track_uri: None,
                track_title: None,
                track_artist: None,
                hd_cover_url: None,
                artist_id: None,
                artists: Vec::new(),
                album_id: None,
                album_uri: None,
                context_uri: None,
                shuffle: false,
                repeat_mode: "off".to_string(),
                is_liked: false,
                device_type: None,
            });
        }
        if !resp.status().is_success() {
            return Err(format!("读取 Spotify 播放状态失败 ({})", resp.status()));
        }

        let val: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
        if let Some(dev_id) = val
            .get("device")
            .and_then(|d| d.get("id"))
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
        {
            let mut guard = self.active_device_id.lock().await;
            *guard = Some(dev_id.to_string());
        }
        let device_type = val
            .get("device")
            .and_then(|d| d.get("type"))
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string());
        let shuffle = val
            .get("shuffle_state")
            .and_then(|v| v.as_bool())
            .unwrap_or(false);
        let repeat_mode = val
            .get("repeat_state")
            .and_then(|v| v.as_str())
            .unwrap_or("off")
            .to_string();
        let item = val.get("item");
        let track_id = item
            .and_then(|i| i.get("id"))
            .and_then(|id| id.as_str())
            .map(|s| s.to_string());
        let track_uri = item
            .and_then(|i| i.get("uri"))
            .and_then(|u| u.as_str())
            .map(|s| s.to_string())
            .or_else(|| track_id.as_ref().map(|id| format!("spotify:track:{}", id)));
        let track_title = item
            .and_then(|i| i.get("name"))
            .and_then(|n| n.as_str())
            .map(|s| s.to_string());
        let track_artist = item
            .and_then(|i| i.get("artists"))
            .and_then(|a| a.as_array())
            .map(|arr| {
                arr.iter()
                    .filter_map(|x| x.get("name").and_then(|n| n.as_str()))
                    .collect::<Vec<_>>()
                    .join(", ")
            })
            .filter(|s| !s.is_empty());
        let hd_cover_url = item
            .and_then(|i| i.get("album"))
            .and_then(|a| a.get("images"))
            .and_then(|imgs| imgs.as_array())
            .and_then(|arr| arr.first())
            .and_then(|img| img.get("url"))
            .and_then(|u| u.as_str())
            .map(|s| s.to_string());
        let artists = item.map(parse_track_artists).unwrap_or_default();
        let artist_id = artists
            .first()
            .map(|a| a.id.clone())
            .filter(|s| !s.is_empty());
        let album_id = item
            .and_then(|i| i.get("album"))
            .and_then(|a| a.get("id"))
            .and_then(|id| id.as_str())
            .map(|s| s.to_string());
        let album_uri = item
            .and_then(|i| i.get("album"))
            .and_then(|a| a.get("uri"))
            .and_then(|u| u.as_str())
            .map(|s| s.to_string());
        let context_uri = val
            .get("context")
            .and_then(|c| c.get("uri"))
            .and_then(|u| u.as_str())
            .map(|s| s.to_string());

        if let Some(ref ctx) = context_uri {
            if ctx.starts_with("spotify:playlist:") || ctx.starts_with("spotify:album:") {
                self.persist_last_context(ctx).await;
            }
        }

        let mut is_liked = false;
        if let Some(ref tid) = track_id {
            if let Ok(r) = self
                .client()
                .get(format!(
                    "https://api.spotify.com/v1/me/tracks/contains?ids={}",
                    tid
                ))
                .bearer_auth(&token)
                .send()
                .await
            {
                if let Ok(arr) = r.json::<Vec<bool>>().await {
                    is_liked = arr.first().copied().unwrap_or(false);
                }
            }
        }

        Ok(SpotifyExtraState {
            track_id,
            track_uri,
            track_title,
            track_artist,
            hd_cover_url,
            artist_id,
            artists,
            album_id,
            album_uri,
            context_uri,
            shuffle,
            repeat_mode,
            is_liked,
            device_type,
        })
    }

    pub async fn toggle_like(&self, track_id: &str, like: bool) -> Result<bool, String> {
        let token = self.valid_access_token().await?;
        let url = format!("https://api.spotify.com/v1/me/tracks?ids={}", track_id);
        let req = if like {
            self.client().put(&url)
        } else {
            self.client().delete(&url)
        };
        let resp = req
            .bearer_auth(token)
            .header("Content-Length", "0")
            .send()
            .await
            .map_err(|e| self.handle_network_err("toggle_like", &url, e))?;
        if resp.status().is_success() {
            Ok(like)
        } else {
            Err(format!("收藏操作失败 ({})", resp.status()))
        }
    }

    pub async fn get_queue(&self) -> Result<QueueResponse, String> {
        let token = self.valid_access_token().await?;
        let resp = self
            .client()
            .get("https://api.spotify.com/v1/me/player/queue")
            .bearer_auth(token)
            .send()
            .await
            .map_err(|e| {
                self.handle_network_err("get_queue", "https://api.spotify.com/v1/me/player/queue", e)
            })?;

        if !resp.status().is_success() {
            return Err(format!("获取播放队列失败 ({})", resp.status()));
        }

        let val: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
        let parse_queue_entry = |item: &serde_json::Value| -> Option<QueueTrackItem> {
            let title = item.get("name").and_then(|v| v.as_str()).unwrap_or_default().trim();
            if title.is_empty() {
                return None;
            }
            let id = item
                .get("id")
                .and_then(|v| v.as_str())
                .unwrap_or_default()
                .to_string();
            let uri = item
                .get("uri")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string())
                .unwrap_or_else(|| {
                    if id.is_empty() {
                        String::new()
                    } else {
                        format!("spotify:track:{}", id)
                    }
                });
            let artist = item
                .get("artists")
                .and_then(|a| a.as_array())
                .map(|arr| {
                    arr.iter()
                        .filter_map(|x| x.get("name").and_then(|n| n.as_str()))
                        .collect::<Vec<_>>()
                        .join(", ")
                })
                .unwrap_or_default();
            let artists = parse_track_artists(item);
            let artist_id = artists.first().map(|a| a.id.clone()).unwrap_or_default();
            let album = item
                .get("album")
                .and_then(|a| a.get("name"))
                .and_then(|n| n.as_str())
                .unwrap_or_default()
                .to_string();
            let album_id = item
                .get("album")
                .and_then(|a| a.get("id"))
                .and_then(|n| n.as_str())
                .unwrap_or_default()
                .to_string();
            let images_arr = item
                .get("album")
                .and_then(|a| a.get("images"))
                .and_then(|imgs| imgs.as_array());
            let cover_url = images_arr
                .and_then(|arr| arr.last().or_else(|| arr.first()))
                .and_then(|img| img.get("url"))
                .and_then(|u| u.as_str())
                .unwrap_or_default()
                .to_string();
            let hd_cover_url = images_arr
                .and_then(|arr| arr.first())
                .and_then(|img| img.get("url"))
                .and_then(|u| u.as_str())
                .unwrap_or_default()
                .to_string();
            let duration_sec = item
                .get("duration_ms")
                .and_then(|d| d.as_f64())
                .unwrap_or(0.0)
                / 1000.0;
            let is_local = item
                .get("is_local")
                .and_then(|v| v.as_bool())
                .unwrap_or(false)
                || uri.starts_with("spotify:local:");

            Some(QueueTrackItem {
                id,
                uri,
                title: title.to_string(),
                artist,
                artist_id,
                artists,
                album,
                album_id,
                cover_url,
                hd_cover_url,
                duration_sec,
                is_local,
                added_at: String::new(),
                context_uri: String::new(),
                playlist_position: None,
            })
        };

        let currently_playing = val
            .get("currently_playing")
            .and_then(parse_queue_entry);

        let items = val
            .get("queue")
            .and_then(|q| q.as_array())
            .cloned()
            .unwrap_or_default();

        let mut queue = Vec::new();
        for item in items.into_iter().take(20) {
            if let Some(parsed) = parse_queue_entry(&item) {
                queue.push(parsed);
            }
        }
        Ok(QueueResponse {
            currently_playing,
            queue,
        })
    }

    pub async fn play_uris(&self, uris: Vec<String>) -> Result<(), String> {
        self.play_uris_at_position(uris, None).await
    }

    pub async fn play_uris_at_position(
        &self,
        uris: Vec<String>,
        position_ms: Option<u64>,
    ) -> Result<(), String> {
        let valid: Vec<String> = uris
            .into_iter()
            .filter(|u| !u.trim().is_empty() && !u.starts_with("spotify:local:"))
            .take(75)
            .collect();
        if valid.is_empty() {
            return Err("缺少可播放的曲目 URI".to_string());
        }
        // Always include explicit `offset: { position: 0 }` and ensure native shuffle is OFF
        // on Built-in Web Playback SDK so Spotify plays `valid[0]` verbatim and preserves the
        // exact queue order of `valid[1..]` without randomly picking another track!
        if self.is_builtin_player_enabled() {
            if self.set_shuffle(false).await.is_ok() {
                tokio::time::sleep(Duration::from_millis(120)).await;
            }
        }
        let mut body = serde_json::json!({
            "uris": valid,
            "offset": { "position": 0 }
        });
        if let Some(pos_ms) = position_ms.filter(|&ms| ms > 0) {
            body["position_ms"] = serde_json::json!(pos_ms);
        }
        self.put_play_with_auto_wake(Some(&body), "切换曲目失败")
            .await
    }

    pub async fn play_context(
        &self,
        context_uri: String,
        offset_position: Option<u32>,
        offset_uri: Option<String>,
        shuffle: Option<bool>,
    ) -> Result<(), String> {
        if context_uri.trim().is_empty() {
            return Err("缺少上下文 URI".to_string());
        }
        if context_uri.starts_with("spotify:playlist:")
            || context_uri.starts_with("spotify:album:")
            || context_uri == "spotify:collection:tracks"
        {
            self.persist_last_context(&context_uri).await;
        }

        let clean_uri = offset_uri
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty());
        let is_local_uri = clean_uri
            .map(|u| u.starts_with("spotify:local:"))
            .unwrap_or(false);

        // Spotify Web API CANNOT start local files (`spotify:local:...`).
        // Sending offset.position for a local file silently skips/mis-indexes into a wrong cloud track!
        if is_local_uri {
            return Err("本地曲目请在 Spotify 中播放".to_string());
        }

        // Liked Songs (`spotify:collection:tracks`): Spotify Web API does not accept it as `context_uri`,
        // so play a 75-track batch directly from cached newest-first Liked Songs (sequential or shuffled).
        if context_uri == "spotify:collection:tracks" {
            let pool = self.get_context_cloud_uris(&context_uri).await;
            if !pool.is_empty() {
                let want_shuffle = shuffle.unwrap_or(false);
                let ordered = if want_shuffle {
                    let seed = clean_uri
                        .map(|u| vec![u.to_string()])
                        .unwrap_or_default();
                    Self::extend_uris_from_pool(seed, &pool, true, 75)
                } else {
                    let start_idx = clean_uri
                        .and_then(|u| pool.iter().position(|p| p == u))
                        .unwrap_or(0);
                    let mut seq = Vec::with_capacity(75);
                    for step in 0..pool.len().min(75) {
                        seq.push(pool[(start_idx + step) % pool.len()].clone());
                    }
                    seq
                };
                if !ordered.is_empty() {
                    return self.play_uris(ordered).await;
                }
            }
            return Err("已点赞中暂无可播曲目".to_string());
        }

        // Readable user/followed playlist playback (BOTH sequential & shuffle):
        // - Sequential: follows our newest-added-first (`added_at DESC`) order instead of Spotify's raw oldest-first order.
        // - Shuffle: builds a brand-new uniform Fisher-Yates 75-track batch starting at `clean_uri` (or a random
        //   track if none chosen), preventing Spotify Connect from reverting to its cached/frozen server-side
        //   shuffle seed after the user previously reshuffled or clicked a song inside the playlist!
        // Skip track fetch for Spotify editorial/algorithmic (`37i9d...`) playlists since Dev Mode
        // blocks GET /v1/playlists/{id} with 404, going straight to direct `context_uri` playback.
        let want_shuffle = shuffle.unwrap_or(false);
        let is_spotify_curated = context_uri.starts_with("spotify:playlist:37i9d");
        if !is_spotify_curated && context_uri.starts_with("spotify:playlist:") {
            let pool = self.get_context_cloud_uris(&context_uri).await;
            if !pool.is_empty() {
                let ordered = if want_shuffle {
                    let seed = clean_uri
                        .map(|u| vec![u.to_string()])
                        .unwrap_or_default();
                    Self::extend_uris_from_pool(seed, &pool, true, 75)
                } else {
                    let start_idx = clean_uri
                        .and_then(|u| pool.iter().position(|p| p == u))
                        .unwrap_or(0);
                    let mut seq: Vec<String> = Vec::with_capacity(75);
                    for step in 0..pool.len().min(75) {
                        seq.push(pool[(start_idx + step) % pool.len()].clone());
                    }
                    seq
                };
                if !ordered.is_empty() {
                    return self.play_uris(ordered).await;
                }
            }
        }

        // Shuffle playback on a playlist with no explicit track chosen:
        // Spotify's `PUT /play { context_uri }` ALWAYS starts on track #0 (oldest added) before shuffling!
        // Pick a genuinely random cloud URI from the playlist as `offset.uri` so the very first track
        // is truly random while keeping Spotify's full native playlist context & shuffle intact.
        let mut random_start_uri: Option<String> = None;
        if want_shuffle && !is_spotify_curated && clean_uri.is_none() {
            if let Some(pl_id) = context_uri.strip_prefix("spotify:playlist:") {
                let mut candidates: Vec<String> = {
                    let idx = self.playlist_index.lock().await;
                    idx.get(pl_id)
                        .filter(|entry| entry.version >= PLAYLIST_INDEX_VERSION && !entry.uri_by_key.is_empty())
                        .map(|entry| {
                            entry
                                .uri_by_key
                                .values()
                                .filter(|u| !u.is_empty() && !u.starts_with("spotify:local:"))
                                .cloned()
                                .collect()
                        })
                        .unwrap_or_default()
                };
                if candidates.is_empty() {
                    candidates = self.get_context_cloud_uris(&context_uri).await;
                }
                if !candidates.is_empty() {
                    let mut rng = rand::thread_rng();
                    let pick = (rng.next_u64() as usize) % candidates.len();
                    random_start_uri = Some(candidates.swap_remove(pick));
                }
            }
        }

        let effective_offset_uri = clean_uri.or(random_start_uri.as_deref());

        // Prefer offset.uri for cloud tracks: immune to sorting, local files, or unavailable items!
        let body = if let Some(u) = effective_offset_uri {
            serde_json::json!({
                "context_uri": context_uri,
                "offset": { "uri": u }
            })
        } else if let Some(pos) = offset_position {
            serde_json::json!({
                "context_uri": context_uri,
                "offset": { "position": pos }
            })
        } else {
            serde_json::json!({ "context_uri": context_uri })
        };

        let play_res = self
            .put_play_with_auto_wake(Some(&body), "播放上下文失败")
            .await;
        if play_res.is_err() && random_start_uri.is_some() && clean_uri.is_none() {
            // If a randomly sampled URI from cached playlist_index was removed on another device,
            // fall back cleanly to plain `context_uri` without offset so playback still starts.
            let plain_body = serde_json::json!({ "context_uri": context_uri });
            self.put_play_with_auto_wake(Some(&plain_body), "播放上下文失败")
                .await?;
        } else {
            play_res?;
        }
        // Ensure Spotify Desktop restores native shuffle if the user had logical shuffle ON
        // from a prior managed `uris` batch!
        if want_shuffle {
            let _ = self.set_shuffle(true).await;
        }
        Ok(())
    }

    /// Fetch public playlist metadata & up to 100 tracks from Spotify's official public Embed page
    /// (`https://open.spotify.com/embed/playlist/{id}` — zero Web API quota cost).
    /// NOTE: Intentionally does NOT call batch `GET /v1/tracks?ids=...` because Spotify Dev Mode
    /// heavily rate-limits batch track lookups with multi-hour 429 penalties.
    async fn fetch_public_embed_playlist(&self, playlist_id: &str) -> Option<PlaylistDetail> {
        let embed_url = format!("https://open.spotify.com/embed/playlist/{playlist_id}");
        let resp = self
            .client()
            .get(&embed_url)
            .timeout(Duration::from_millis(4500))
            .send()
            .await
            .ok()?;
        if !resp.status().is_success() {
            return None;
        }
        let html = resp.text().await.ok()?;
        let marker = r#"<script id="__NEXT_DATA__" type="application/json">"#;
        let start = html.find(marker)? + marker.len();
        let rest = &html[start..];
        let end = rest.find("</script>")?;
        let json_str = &rest[..end];
        let parsed: serde_json::Value = serde_json::from_str(json_str).ok()?;
        let entity = parsed.pointer("/props/pageProps/state/data/entity")?;

        let name = entity
            .get("name")
            .or_else(|| entity.get("title"))
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or("Spotify 歌单")
            .to_string();

        let cover_url = entity
            .pointer("/coverArt/sources/0/url")
            .and_then(|v| v.as_str())
            .or_else(|| {
                entity
                    .pointer("/visualIdentity/image")
                    .and_then(|v| v.as_array())
                    .and_then(|arr| arr.last())
                    .and_then(|img| img.get("url"))
                    .and_then(|v| v.as_str())
            })
            .unwrap_or("")
            .trim()
            .to_string();

        let owner = entity
            .pointer("/authors/0/name")
            .and_then(|v| v.as_str())
            .or_else(|| entity.get("subtitle").and_then(|v| v.as_str()))
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or("Spotify")
            .to_string();

        let cached_embed = self.embed_track_cache.lock().await.clone();
        let mut tracks: Vec<QueueTrackItem> = Vec::new();
        if let Some(arr) = entity.get("trackList").and_then(|v| v.as_array()) {
            for (idx, item) in arr.iter().enumerate() {
                let uri = item
                    .get("uri")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .trim()
                    .to_string();
                let id = uri
                    .strip_prefix("spotify:track:")
                    .unwrap_or("")
                    .to_string();
                let title = item
                    .get("title")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .trim()
                    .to_string();
                if title.is_empty() && uri.is_empty() {
                    continue;
                }
                let artist = item
                    .get("subtitle")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .replace('\u{00a0}', " ")
                    .trim()
                    .to_string();
                let duration_sec = item
                    .get("duration")
                    .and_then(|v| v.as_f64())
                    .unwrap_or(0.0)
                    / 1000.0;
                let (track_cover, track_artist_id) = cached_embed
                    .get(&id)
                    .map(|(c, a)| {
                        (
                            if c.is_empty() { cover_url.clone() } else { c.clone() },
                            a.clone(),
                        )
                    })
                    .unwrap_or_else(|| (cover_url.clone(), String::new()));
                tracks.push(QueueTrackItem {
                    id,
                    uri,
                    title,
                    artist,
                    artist_id: track_artist_id,
                    artists: Vec::new(),
                    album: String::new(),
                    album_id: String::new(),
                    cover_url: track_cover,
                    hd_cover_url: String::new(),
                    duration_sec,
                    is_local: false,
                    added_at: String::new(),
                    context_uri: String::new(),
                    playlist_position: Some(idx as u32),
                });
            }
        }

        Some(PlaylistDetail {
            id: playlist_id.to_string(),
            uri: format!("spotify:playlist:{playlist_id}"),
            name,
            owner,
            cover_url,
            tracks,
        })
    }

    /// Resolve individual track album covers & primary artist_id via Spotify's public Embed CDN
    /// (`https://open.spotify.com/embed/track/{id}`) — consumes ZERO Spotify Web API quota!
    pub async fn enrich_embed_tracks(&self, track_ids: Vec<String>) -> Vec<EmbedTrackEnrich> {
        let mut out: Vec<EmbedTrackEnrich> = Vec::new();
        let mut missing: Vec<String> = Vec::new();
        let mut seen: HashSet<String> = HashSet::new();

        {
            let cache = self.embed_track_cache.lock().await;
            for raw in track_ids {
                let id = raw.trim().to_string();
                if id.is_empty() || !seen.insert(id.clone()) {
                    continue;
                }
                if let Some((cover_url, artist_id)) = cache.get(&id) {
                    out.push(EmbedTrackEnrich {
                        id,
                        cover_url: cover_url.clone(),
                        artist_id: artist_id.clone(),
                    });
                } else {
                    missing.push(id);
                }
            }
        }

        if missing.is_empty() {
            return out;
        }

        let sem = Arc::new(Semaphore::new(6));
        let mut set = tokio::task::JoinSet::new();
        for id in missing.into_iter().take(30) {
            let http = self.client();
            let sem_cl = Arc::clone(&sem);
            set.spawn(async move {
                let _permit = sem_cl.acquire().await.ok()?;
                let url = format!("https://open.spotify.com/embed/track/{id}");
                let resp = http
                    .get(&url)
                    .header(
                        "User-Agent",
                        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36",
                    )
                    .timeout(Duration::from_secs(6))
                    .send()
                    .await
                    .ok()?;
                if !resp.status().is_success() {
                    return None;
                }
                let html = resp.text().await.ok()?;
                let marker = r#"<script id="__NEXT_DATA__" type="application/json">"#;
                let start = html.find(marker)? + marker.len();
                let rest = &html[start..];
                let end = rest.find("</script>")?;
                let parsed: serde_json::Value = serde_json::from_str(&rest[..end]).ok()?;
                let entity = parsed.pointer("/props/pageProps/state/data/entity")?;
                // Pick compact thumbnail (~300px) when available, falling back to first/last
                let imgs = entity
                    .pointer("/visualIdentity/image")
                    .and_then(|v| v.as_array());
                let cover_url = imgs
                    .and_then(|arr| {
                        arr.iter()
                            .find(|im| {
                                im.get("maxWidth")
                                    .and_then(|w| w.as_u64())
                                    .is_some_and(|w| w >= 64 && w <= 320)
                            })
                            .or_else(|| arr.last())
                    })
                    .and_then(|im| im.get("url"))
                    .and_then(|u| u.as_str())
                    .unwrap_or("")
                    .trim()
                    .to_string();
                let artist_id = entity
                    .get("artists")
                    .and_then(|a| a.as_array())
                    .and_then(|arr| arr.first())
                    .and_then(|ar| ar.get("uri"))
                    .and_then(|u| u.as_str())
                    .and_then(|u| u.strip_prefix("spotify:artist:"))
                    .unwrap_or("")
                    .trim()
                    .to_string();
                if cover_url.is_empty() && artist_id.is_empty() {
                    return None;
                }
                Some(EmbedTrackEnrich {
                    id,
                    cover_url,
                    artist_id,
                })
            });
        }

        let mut fresh: Vec<EmbedTrackEnrich> = Vec::new();
        while let Some(res) = set.join_next().await {
            if let Ok(Some(item)) = res {
                fresh.push(item);
            }
        }
        if !fresh.is_empty() {
            let mut cache = self.embed_track_cache.lock().await;
            if cache.len() > 600 {
                cache.clear();
            }
            for item in &fresh {
                cache.insert(
                    item.id.clone(),
                    (item.cover_url.clone(), item.artist_id.clone()),
                );
            }
            out.extend(fresh);
        }
        out
    }

    /// Fetch an artist's official Spotify real-time Top 10 tracks (ranked by live streams) via
    /// Spotify's public Embed CDN (`embed/artist/{id}` + concurrent `embed/track/{id}` for covers
    /// and full `artists[]` credits) — consumes ZERO Spotify Web API quota!
    async fn fetch_embed_artist_top_tracks(&self, artist_id: &str) -> Vec<QueueTrackItem> {
        let http = self.client();
        let url = format!("https://open.spotify.com/embed/artist/{artist_id}");
        let Ok(resp) = http
            .get(&url)
            .header(
                "User-Agent",
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36",
            )
            .timeout(Duration::from_secs(6))
            .send()
            .await
        else {
            return Vec::new();
        };
        if !resp.status().is_success() {
            return Vec::new();
        }
        let Ok(html) = resp.text().await else {
            return Vec::new();
        };
        let marker = r#"<script id="__NEXT_DATA__" type="application/json">"#;
        let Some(pos) = html.find(marker) else {
            return Vec::new();
        };
        let rest = &html[pos + marker.len()..];
        let Some(end) = rest.find("</script>") else {
            return Vec::new();
        };
        let Ok(parsed) = serde_json::from_str::<serde_json::Value>(&rest[..end]) else {
            return Vec::new();
        };
        let Some(track_list) = parsed
            .pointer("/props/pageProps/state/data/entity/trackList")
            .and_then(|v| v.as_array())
        else {
            return Vec::new();
        };

        let mut base_tracks: Vec<QueueTrackItem> = Vec::new();
        for item in track_list.iter().take(10) {
            let uri = item
                .get("uri")
                .and_then(|v| v.as_str())
                .unwrap_or_default()
                .trim()
                .to_string();
            let id = uri
                .strip_prefix("spotify:track:")
                .unwrap_or_default()
                .trim()
                .to_string();
            let title = item
                .get("title")
                .and_then(|v| v.as_str())
                .unwrap_or_default()
                .trim()
                .to_string();
            if id.is_empty() || title.is_empty() {
                continue;
            }
            let artist = item
                .get("subtitle")
                .and_then(|v| v.as_str())
                .unwrap_or_default()
                .replace('\u{00a0}', " ")
                .trim()
                .to_string();
            let duration_sec = item
                .get("duration")
                .and_then(|v| v.as_f64())
                .unwrap_or(0.0)
                / 1000.0;
            base_tracks.push(QueueTrackItem {
                id,
                uri,
                title,
                artist,
                artist_id: artist_id.to_string(),
                artists: Vec::new(),
                album: String::new(),
                album_id: String::new(),
                cover_url: String::new(),
                hd_cover_url: String::new(),
                duration_sec,
                is_local: false,
                added_at: String::new(),
                context_uri: String::new(),
                playlist_position: None,
            });
        }

        if base_tracks.is_empty() {
            return base_tracks;
        }

        // Concurrently enrich cover + hd_cover + full artists[] via public embed/track/{id}
        let sem = Arc::new(Semaphore::new(6));
        let mut set = tokio::task::JoinSet::new();
        for tr in &base_tracks {
            let tid = tr.id.clone();
            let http_cl = self.client();
            let sem_cl = Arc::clone(&sem);
            set.spawn(async move {
                let _permit = sem_cl.acquire().await.ok()?;
                let turl = format!("https://open.spotify.com/embed/track/{tid}");
                let resp = http_cl
                    .get(&turl)
                    .header(
                        "User-Agent",
                        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36",
                    )
                    .timeout(Duration::from_secs(5))
                    .send()
                    .await
                    .ok()?;
                if !resp.status().is_success() {
                    return None;
                }
                let html = resp.text().await.ok()?;
                let marker = r#"<script id="__NEXT_DATA__" type="application/json">"#;
                let start = html.find(marker)? + marker.len();
                let rest = &html[start..];
                let end = rest.find("</script>")?;
                let parsed: serde_json::Value = serde_json::from_str(&rest[..end]).ok()?;
                let entity = parsed.pointer("/props/pageProps/state/data/entity")?;
                let imgs = entity
                    .pointer("/visualIdentity/image")
                    .and_then(|v| v.as_array());
                let cover_url = imgs
                    .and_then(|arr| {
                        arr.iter()
                            .find(|im| {
                                im.get("maxWidth")
                                    .and_then(|w| w.as_u64())
                                    .is_some_and(|w| w >= 64 && w <= 320)
                            })
                            .or_else(|| arr.last())
                    })
                    .and_then(|im| im.get("url"))
                    .and_then(|u| u.as_str())
                    .unwrap_or("")
                    .trim()
                    .to_string();
                let hd_cover_url = imgs
                    .and_then(|arr| {
                        arr.iter()
                            .max_by_key(|im| {
                                im.get("maxWidth").and_then(|w| w.as_u64()).unwrap_or(0)
                            })
                    })
                    .and_then(|im| im.get("url"))
                    .and_then(|u| u.as_str())
                    .unwrap_or("")
                    .trim()
                    .to_string();
                let artists: Vec<TrackArtistRef> = entity
                    .get("artists")
                    .and_then(|a| a.as_array())
                    .map(|arr| {
                        arr.iter()
                            .filter_map(|ar| {
                                let name = ar
                                    .get("name")
                                    .and_then(|v| v.as_str())
                                    .unwrap_or("")
                                    .trim()
                                    .to_string();
                                let aid = ar
                                    .get("uri")
                                    .and_then(|v| v.as_str())
                                    .and_then(|u| u.strip_prefix("spotify:artist:"))
                                    .unwrap_or("")
                                    .trim()
                                    .to_string();
                                if aid.is_empty() || name.is_empty() {
                                    None
                                } else {
                                    Some(TrackArtistRef { id: aid, name })
                                }
                            })
                            .collect()
                    })
                    .unwrap_or_default();
                Some((tid, cover_url, hd_cover_url, artists))
            });
        }

        let mut enriched_map: HashMap<String, (String, String, Vec<TrackArtistRef>)> = HashMap::new();
        while let Some(res) = set.join_next().await {
            if let Ok(Some((tid, cov, hd, ars))) = res {
                enriched_map.insert(tid, (cov, hd, ars));
            }
        }

        for tr in &mut base_tracks {
            if let Some((cov, hd, ars)) = enriched_map.remove(&tr.id) {
                if !cov.is_empty() {
                    tr.cover_url = cov;
                }
                if !hd.is_empty() {
                    tr.hd_cover_url = hd;
                }
                if !ars.is_empty() {
                    tr.artist_id = ars[0].id.clone();
                    tr.artist = ars.iter().map(|a| a.name.as_str()).collect::<Vec<_>>().join(", ");
                    tr.artists = ars;
                }
            }
        }

        base_tracks
    }

    /// Single-track on-demand lookup for `album_id` (ONLY called when user clicks "View Album" on an embed track).
    pub async fn get_track_album_id(&self, track_id: String) -> Result<String, String> {
        let clean = track_id.trim();
        if clean.is_empty() {
            return Err("缺少曲目 ID".to_string());
        }
        let url = format!("https://api.spotify.com/v1/tracks/{clean}");
        let resp = self.get_with_retry("get_track_album_id", &url).await?;
        if !resp.status().is_success() {
            return Err(self
                .format_and_log_http_err("get_track_album_id", &url, "读取专辑信息失败", resp)
                .await);
        }
        let val: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
        val.pointer("/album/id")
            .and_then(|v| v.as_str())
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .ok_or_else(|| "未找到专辑信息".to_string())
    }

    /// Follow (save) an external public user playlist into the current user's Spotify library.
    pub async fn follow_playlist(&self, playlist_id: String) -> Result<(), String> {
        let clean = playlist_id.trim();
        if clean.is_empty() {
            return Err("缺少歌单 ID".to_string());
        }
        let token = self.valid_access_token().await?;
        let url = format!("https://api.spotify.com/v1/playlists/{clean}/followers");
        let resp = self
            .client()
            .put(&url)
            .bearer_auth(&token)
            .json(&serde_json::json!({ "public": false }))
            .send()
            .await
            .map_err(|e| self.handle_network_err("follow_playlist", &url, e))?;
        if resp.status().is_success() {
            Ok(())
        } else {
            Err(self
                .format_and_log_http_err("follow_playlist", &url, "收藏歌单失败", resp)
                .await)
        }
    }

    /// Unfollow (remove from library / delete own) a Spotify playlist.
    pub async fn unfollow_playlist(&self, playlist_id: String) -> Result<(), String> {
        let clean = playlist_id.trim();
        if clean.is_empty() || clean == "__liked__" {
            return Err("无法移除该歌单".to_string());
        }
        let token = self.valid_access_token().await?;
        let url = format!("https://api.spotify.com/v1/playlists/{clean}/followers");
        let resp = self
            .client()
            .delete(&url)
            .bearer_auth(&token)
            .send()
            .await
            .map_err(|e| self.handle_network_err("unfollow_playlist", &url, e))?;
        if resp.status().is_success() {
            {
                let mut snaps = self.playlist_snapshots.lock().await;
                snaps.1.retain(|m| m.id != clean);
            }
            {
                let mut idx = self.playlist_index.lock().await;
                if idx.remove(clean).is_some() {
                    drop(idx);
                    self.save_playlist_index().await;
                }
            }
            Ok(())
        } else {
            Err(self
                .format_and_log_http_err("unfollow_playlist", &url, "移出曲库失败", resp)
                .await)
        }
    }

    /// Edit own playlist metadata (name, description, public/private).
    pub async fn update_playlist(
        &self,
        playlist_id: String,
        name: String,
        description: String,
        is_public: bool,
    ) -> Result<(), String> {
        let clean = playlist_id.trim();
        let clean_name = name.trim();
        if clean.is_empty() || clean == "__liked__" {
            return Err("无法编辑该歌单".to_string());
        }
        if clean_name.is_empty() {
            return Err("请输入歌单名称".to_string());
        }
        let token = self.valid_access_token().await?;
        let url = format!("https://api.spotify.com/v1/playlists/{clean}");
        let resp = self
            .client()
            .put(&url)
            .bearer_auth(&token)
            .json(&serde_json::json!({
                "name": clean_name,
                "description": description.trim(),
                "public": is_public
            }))
            .send()
            .await
            .map_err(|e| self.handle_network_err("update_playlist", &url, e))?;
        if resp.status().as_u16() == 403 {
            return Err("缺少歌单写入权限或无权编辑此歌单".to_string());
        }
        if resp.status().is_success() {
            Ok(())
        } else {
            Err(self
                .format_and_log_http_err("update_playlist", &url, "编辑歌单失败", resp)
                .await)
        }
    }

    async fn get_current_user_id(&self, token: &str) -> Option<String> {
        if let Some(id) = self.cached_user_id.lock().await.clone() {
            return Some(id);
        }
        let resp = self
            .client()
            .get("https://api.spotify.com/v1/me")
            .bearer_auth(token)
            .send()
            .await
            .ok()?;
        if !resp.status().is_success() {
            return None;
        }
        let val: serde_json::Value = resp.json().await.ok()?;
        let uid = val
            .get("id")
            .and_then(|v| v.as_str())
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())?;
        *self.cached_user_id.lock().await = Some(uid.clone());
        Some(uid)
    }

    /// Parse any pasted Spotify playlist URL / URI / bare ID and resolve its title, cover &
    /// track count via Spotify's official public Embed page (falling back to oEmbed).
    pub async fn resolve_playlist_shortcut(
        &self,
        raw_input: String,
    ) -> Result<PlaylistShortcutMeta, String> {
        let trimmed = raw_input.trim();
        let id = Self::extract_playlist_id(trimmed)
            .ok_or_else(|| "无法识别歌单链接或 URI".to_string())?;
        let uri = format!("spotify:playlist:{id}");
        let canonical_url = format!("https://open.spotify.com/playlist/{id}");

        let mut name = String::new();
        let mut cover_url = String::new();
        let mut track_count: u32 = 0;

        // 1. Official public Embed page gives title + HD cover + track count (up to 100)
        if let Some(embed) = self.fetch_public_embed_playlist(&id).await {
            if !embed.name.is_empty() && embed.name != "Spotify 歌单" {
                name = embed.name;
            }
            if !embed.cover_url.is_empty() {
                cover_url = embed.cover_url;
            }
            track_count = embed.tracks.len() as u32;
        }

        // 2. Fallback to public oEmbed if embed didn't return title/cover
        if name.is_empty() || cover_url.is_empty() {
            let oembed_url = format!(
                "https://open.spotify.com/oembed?url={}",
                urlencoding::encode(&canonical_url)
            );
            if let Ok(resp) = self
                .client()
                .get(&oembed_url)
                .timeout(Duration::from_millis(3500))
                .send()
                .await
            {
                if resp.status().is_success() {
                    if let Ok(v) = resp.json::<serde_json::Value>().await {
                        if name.is_empty() {
                            if let Some(t) = v.get("title").and_then(|x| x.as_str()) {
                                let clean = t.trim();
                                if !clean.is_empty() && !clean.eq_ignore_ascii_case("spotify") {
                                    name = clean.to_string();
                                }
                            }
                        }
                        if cover_url.is_empty() {
                            if let Some(thumb) = v.get("thumbnail_url").and_then(|x| x.as_str()) {
                                cover_url = thumb.trim().to_string();
                            }
                        }
                    }
                }
            }
        }

        if name.is_empty() {
            let tail: String = id.chars().rev().take(6).collect::<Vec<_>>().into_iter().rev().collect();
            name = format!("Spotify 歌单 · {tail}");
        }

        Ok(PlaylistShortcutMeta {
            id,
            uri,
            name,
            cover_url,
            track_count,
        })
    }

    fn extract_playlist_id(raw: &str) -> Option<String> {
        let clean = raw.trim();
        if clean.is_empty() {
            return None;
        }
        // Match `spotify:playlist:<id>`
        if let Some(idx) = clean.find("spotify:playlist:") {
            let rest = &clean[idx + "spotify:playlist:".len()..];
            let id: String = rest
                .chars()
                .take_while(|c| c.is_ascii_alphanumeric())
                .collect();
            if id.len() >= 15 && id.len() <= 32 {
                return Some(id);
            }
        }
        // Match `https://open.spotify.com/.../playlist/<id>?...`
        if let Some(idx) = clean.find("/playlist/") {
            let rest = &clean[idx + "/playlist/".len()..];
            let id: String = rest
                .chars()
                .take_while(|c| c.is_ascii_alphanumeric())
                .collect();
            if id.len() >= 15 && id.len() <= 32 {
                return Some(id);
            }
        }
        // Match bare Spotify base62 ID (typically 22 chars)
        if clean.len() >= 18
            && clean.len() <= 32
            && clean.chars().all(|c| c.is_ascii_alphanumeric())
        {
            return Some(clean.to_string());
        }
        None
    }

    pub async fn play_context_at_position(
        &self,
        context_uri: String,
        offset_uri: Option<String>,
        position_ms: Option<u64>,
    ) -> Result<(), String> {
        let ctx = context_uri.trim();
        if ctx.is_empty()
            || !(ctx.starts_with("spotify:playlist:")
                || ctx.starts_with("spotify:album:")
                || ctx.starts_with("spotify:artist:"))
        {
            return Err("不支持的上下文 URI".to_string());
        }
        let mut body = serde_json::json!({ "context_uri": ctx });
        if let Some(u) = offset_uri
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty() && !s.starts_with("spotify:local:"))
        {
            body["offset"] = serde_json::json!({ "uri": u });
        }
        if let Some(pos_ms) = position_ms.filter(|&ms| ms > 0) {
            body["position_ms"] = serde_json::json!(pos_ms);
        }
        self.put_play_with_auto_wake(Some(&body), "恢复歌单上下文失败")
            .await
    }

    async fn skip_next_once(&self, token: &str) -> Result<(), String> {
        let resp = self
            .client()
            .post("https://api.spotify.com/v1/me/player/next")
            .bearer_auth(token)
            .header("Content-Length", "0")
            .send()
            .await
            .map_err(|e| {
                self.handle_network_err("skip_next", "https://api.spotify.com/v1/me/player/next", e)
            })?;
        if resp.status().is_success() {
            Ok(())
        } else {
            Err(format!("跳过曲目失败 ({})", resp.status()))
        }
    }

    async fn persist_last_context(&self, ctx: &str) {
        let mut mem = self.last_context_uri.lock().await;
        if mem.as_deref() == Some(ctx) {
            return;
        }
        *mem = Some(ctx.to_string());
        drop(mem);

        let mut auth = self.auth.lock().await;
        if auth.last_context_uri.as_deref() != Some(ctx) {
            auth.last_context_uri = Some(ctx.to_string());
            self.save(&auth).await;
        }
    }

    async fn remember_context(&self, ctx: &Option<String>) -> Option<String> {
        if let Some(c) = ctx.as_deref().map(str::trim).filter(|s| {
            s.starts_with("spotify:playlist:")
                || s.starts_with("spotify:album:")
                || *s == "spotify:collection:tracks"
        }) {
            self.persist_last_context(c).await;
            return Some(c.to_string());
        }
        self.last_context_uri.lock().await.clone()
    }

    /// Cached cloud `QueueTrackItem`s for the active playlist/album/Liked Songs (0ms hit after first fetch).
    /// Also populates `context_tracks_cache` so URI-only callers share the exact same fetch.
    async fn get_context_cloud_items(&self, context_uri: &str) -> Vec<QueueTrackItem> {
        {
            let cache = self.context_items_cache.lock().await;
            if let Some(hit) = cache.get(context_uri) {
                if !hit.is_empty() {
                    return hit.clone();
                }
            }
        }

        let mut items: Vec<QueueTrackItem> = Vec::new();
        if context_uri == "spotify:collection:tracks" {
            if let Ok(detail) = self.get_playlist_detail("__liked__".to_string()).await {
                items = detail
                    .tracks
                    .into_iter()
                    .filter(|t| {
                        !t.is_local && !t.uri.is_empty() && !t.uri.starts_with("spotify:local:")
                    })
                    .collect();
            }
        } else if let Some(pl_id) = context_uri.strip_prefix("spotify:playlist:") {
            if let Ok(detail) = self.get_playlist_detail(pl_id.to_string()).await {
                items = detail
                    .tracks
                    .into_iter()
                    .filter(|t| {
                        !t.is_local && !t.uri.is_empty() && !t.uri.starts_with("spotify:local:")
                    })
                    .collect();
            }
        } else if let Some(alb_id) = context_uri.strip_prefix("spotify:album:") {
            if let Ok(detail) = self.get_album_detail(alb_id.to_string()).await {
                let alb_name = detail.name.clone();
                let alb_id_owned = detail.id.clone();
                let alb_artist_id = detail.artist_id.clone();
                let alb_cover = detail.cover_url.clone();
                items = detail
                    .tracks
                    .into_iter()
                    .filter(|t| !t.uri.is_empty() && !t.uri.starts_with("spotify:local:"))
                    .map(|t| {
                        let first_artist_id = t
                            .artists
                            .first()
                            .map(|a| a.id.clone())
                            .filter(|s| !s.is_empty())
                            .unwrap_or_else(|| alb_artist_id.clone());
                        QueueTrackItem {
                            id: t.id,
                            uri: t.uri,
                            title: t.title,
                            artist: t.artist,
                            artist_id: first_artist_id,
                            artists: t.artists,
                            album: alb_name.clone(),
                            album_id: alb_id_owned.clone(),
                            cover_url: alb_cover.clone(),
                            hd_cover_url: alb_cover.clone(),
                            duration_sec: t.duration_sec,
                            is_local: false,
                            added_at: String::new(),
                            context_uri: context_uri.to_string(),
                            playlist_position: None,
                        }
                    })
                    .collect();
            }
        }

        if !items.is_empty() {
            let uris: Vec<String> = items.iter().map(|t| t.uri.clone()).collect();
            {
                let mut ucache = self.context_tracks_cache.lock().await;
                if ucache.len() > 16 {
                    ucache.clear();
                }
                ucache.insert(context_uri.to_string(), uris);
            }
            {
                let mut icache = self.context_items_cache.lock().await;
                if icache.len() > 16 {
                    icache.clear();
                }
                icache.insert(context_uri.to_string(), items.clone());
            }
        }
        items
    }

    async fn resolve_verified_context_items(
        &self,
        hint_ctx: &Option<String>,
        probe_uris: &[String],
        title_norm: Option<&str>,
        primary_artist_norm: Option<&str>,
    ) -> Vec<QueueTrackItem> {
        let probes: Vec<&str> = probe_uris
            .iter()
            .map(String::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty() && !s.starts_with("spotify:local:"))
            .collect();

        // Match either by exact track URI (current track or any queued track) OR by normalized
        // (title, primary_artist) so Spotify Track Relinking (`linked_from` changing track IDs
        // between playlist storage and regional playback) NEVER breaks playlist verification!
        let matches_probes = |items: &[QueueTrackItem]| -> bool {
            if items.is_empty() {
                return false;
            }
            if probes.is_empty() && title_norm.is_none() {
                return true;
            }
            if probes.iter().any(|u| items.iter().any(|it| it.uri == *u)) {
                return true;
            }
            if let (Some(ct), Some(ca)) = (title_norm, primary_artist_norm) {
                if items.iter().any(|it| {
                    let tt = it.title.trim().to_lowercase();
                    let ta = it
                        .artist
                        .split(',')
                        .next()
                        .map(|s| s.trim().to_lowercase())
                        .unwrap_or_default();
                    !tt.is_empty() && tt == ct && !ta.is_empty() && ta == ca
                }) {
                    return true;
                }
            }
            false
        };

        let hinted = self.remember_context(hint_ctx).await;
        if let Some(ref ctx) = hinted {
            let items = self.get_context_cloud_items(ctx).await;
            if matches_probes(&items) {
                return items;
            }
        }

        if let Ok(extra) = self.get_extra_state().await {
            if let Some(live_ctx) = extra
                .context_uri
                .as_deref()
                .map(str::trim)
                .filter(|s| s.starts_with("spotify:playlist:") || s.starts_with("spotify:album:"))
            {
                if hinted.as_deref() != Some(live_ctx) {
                    let items = self.get_context_cloud_items(live_ctx).await;
                    if matches_probes(&items) {
                        self.persist_last_context(live_ctx).await;
                        return items;
                    }
                }
            }
        }

        Vec::new()
    }

    /// Cached cloud track URIs for the active playlist/album (0ms hit after first fetch).
    /// Reuses `get_context_cloud_items` so URI-only and rich-item callers share one cache.
    async fn get_context_cloud_uris(&self, context_uri: &str) -> Vec<String> {
        {
            let cache = self.context_tracks_cache.lock().await;
            if let Some(hit) = cache.get(context_uri) {
                if !hit.is_empty() {
                    return hit.clone();
                }
            }
        }
        self.get_context_cloud_items(context_uri)
            .await
            .into_iter()
            .map(|t| t.uri)
            .collect()
    }

    /// Verifies that a candidate playlist/album pool actually owns at least one of `probe_uris`.
    /// Prevents stale `contextUri` / `last_context_uri` from EVER stitching another playlist onto
    /// the tail of the current queue when jumping tracks or reaching the end of a short playlist.
    async fn resolve_verified_context_pool(
        &self,
        hint_ctx: &Option<String>,
        probe_uris: &[String],
    ) -> Vec<String> {
        let probes: Vec<&str> = probe_uris
            .iter()
            .map(String::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty() && !s.starts_with("spotify:local:"))
            .collect();

        let matches_probes = |pool: &[String]| -> bool {
            if pool.is_empty() {
                return false;
            }
            if probes.is_empty() {
                return true;
            }
            probes.iter().any(|u| pool.iter().any(|p| p == u))
        };

        // 1. Fast path: check cached/hinted context first (0 extra API calls when context is fresh)
        let hinted = self.remember_context(hint_ctx).await;
        if let Some(ref ctx) = hinted {
            let pool = self.get_context_cloud_uris(ctx).await;
            if matches_probes(&pool) {
                return pool;
            }
        }

        // 2. Context mismatch detected (e.g. user switched playlists inside Spotify Desktop while
        //    frontend still held the previous playlist's contextUri): query live `/v1/me/player`!
        if let Ok(extra) = self.get_extra_state().await {
            if let Some(live_ctx) = extra
                .context_uri
                .as_deref()
                .map(str::trim)
                .filter(|s| s.starts_with("spotify:playlist:") || s.starts_with("spotify:album:"))
            {
                if hinted.as_deref() != Some(live_ctx) {
                    let pool = self.get_context_cloud_uris(live_ctx).await;
                    if matches_probes(&pool) {
                        self.persist_last_context(live_ctx).await;
                        return pool;
                    }
                }
            }
        }

        // 3. Refuse to extend from an unrelated playlist rather than contaminating the queue!
        Vec::new()
    }

    fn extend_uris_from_pool(
        base_uris: Vec<String>,
        pool: &[String],
        shuffle: bool,
        cap: usize,
    ) -> Vec<String> {
        let mut seen: HashSet<String> = HashSet::new();
        let mut out: Vec<String> = Vec::new();

        for u in base_uris {
            if !u.trim().is_empty() && !u.starts_with("spotify:local:") && seen.insert(u.clone()) {
                out.push(u);
                if out.len() >= cap {
                    return out;
                }
            }
        }

        if pool.is_empty() || out.len() >= cap {
            return out;
        }

        if shuffle {
            let mut candidates: Vec<String> = pool
                .iter()
                .filter(|u| !seen.contains(*u))
                .cloned()
                .collect();
            // Fisher-Yates shuffle using rand::thread_rng / OsRng via RngCore
            let mut rng = rand::thread_rng();
            for i in (1..candidates.len()).rev() {
                let j = (rng.next_u64() as usize) % (i + 1);
                candidates.swap(i, j);
            }
            for u in candidates {
                if seen.insert(u.clone()) {
                    out.push(u);
                    if out.len() >= cap {
                        break;
                    }
                }
            }
        } else {
            // Sequential continuation: find the tail track in pool and continue smoothly (with wrap-around).
            // Safety guard: if neither tail nor head of `out` belongs to `pool`, NEVER splice unrelated tracks!
            let anchor_opt = out
                .last()
                .and_then(|last_u| pool.iter().position(|p| p == last_u))
                .map(|i| (i + 1) % pool.len());
            let anchor_idx = match anchor_opt {
                Some(idx) => idx,
                None if out.is_empty() => 0,
                None => {
                    if let Some(head_idx) = out
                        .first()
                        .and_then(|first_u| pool.iter().position(|p| p == first_u))
                    {
                        (head_idx + 1) % pool.len()
                    } else {
                        return out;
                    }
                }
            };
            for step in 0..pool.len() {
                let u = &pool[(anchor_idx + step) % pool.len()];
                if seen.insert(u.clone()) {
                    out.push(u.clone());
                    if out.len() >= cap {
                        break;
                    }
                }
            }
        }

        out
    }

    /// 0ms non-blocking RAM-only verified pool lookup (used by `play_queue_track_preserving_context`
    /// so the very first manual queue jump after cold boot NEVER blocks 2-4s waiting for 300+ playlist tracks!).
    async fn resolve_cached_context_pool_fast(
        &self,
        hint_ctx: &Option<String>,
        probe_uris: &[String],
    ) -> (Vec<String>, Option<String>) {
        let probes: Vec<&str> = probe_uris
            .iter()
            .map(String::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty() && !s.starts_with("spotify:local:"))
            .collect();

        let hinted = self.remember_context(hint_ctx).await;
        if let Some(ref ctx) = hinted {
            let cached = {
                let cache = self.context_tracks_cache.lock().await;
                cache.get(ctx).cloned()
            };
            if let Some(pool) = cached {
                let matched = !pool.is_empty()
                    && (probes.is_empty() || probes.iter().any(|u| pool.iter().any(|p| p == u)));
                if matched {
                    return (pool, None);
                }
            } else {
                // Return context URI so caller can warm cache in the background after starting playback!
                return (Vec::new(), Some(ctx.clone()));
            }
        }
        (Vec::new(), None)
    }

    /// Option B+ — Instant, order-preserving Play Queue jump WITH same-playlist tail extension:
    /// - Index 0 (the immediate next track): single 1-hop `POST /me/player/next` -> instant,
    ///   zero re-shuffle, keeps full playlist context AND handles local files.
    /// - Index >= 1 (jumping over tracks): single 1-hop `PUT /me/player/play { uris }` starting
    ///   with exact remaining visible queue tracks + extended tracks ONLY from the verified SAME active
    ///   playlist/album (up to 75 total) — NEVER pulls from Liked Songs or another playlist,
    ///   and NEVER blocks cold-start playback waiting to paginate a 300-track playlist!
    pub async fn play_queue_track_preserving_context(
        &self,
        queue_index: Option<usize>,
        context_uri: Option<String>,
        target_uri: Option<String>,
        target_title: Option<String>,
        fallback_uris: Vec<String>,
        shuffle: Option<bool>,
    ) -> Result<(), String> {
        let target_uri_clean = target_uri
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string());
        let target_title_clean = target_title
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string());

        // Fast 1-hop path for the immediate next track (index 0): preserves full context & exact queue
        // Also checks `currently_playing` for the local-file case where Spotify Cloud promotes next track there!
        if queue_index == Some(0) {
            if let Ok(live_queue) = self.get_queue().await {
                let candidates = [
                    live_queue.queue.first(),
                    live_queue.currently_playing.as_ref(),
                ];
                let matched_next = candidates.into_iter().flatten().any(|cand| {
                    let uri_match = target_uri_clean
                        .as_deref()
                        .is_some_and(|u| !cand.uri.is_empty() && cand.uri == u);
                    let title_match = target_title_clean
                        .as_deref()
                        .is_some_and(|t| !cand.title.is_empty() && cand.title == t);
                    uri_match || title_match
                });
                if matched_next {
                    let token = self.valid_access_token().await?;
                    return self.skip_next_once(&token).await;
                }
            }
        }

        // Guard: Spotify Web API cannot directly start a local file via `PUT /play { uris }`
        if target_uri_clean
            .as_deref()
            .is_some_and(|u| u.starts_with("spotify:local:"))
        {
            return Err(
                "Spotify API 不支持远程直跳本地导入曲目，请在 Spotify 客户端中直接播放"
                    .to_string(),
            );
        }

        // 0ms non-blocking RAM pool lookup: if cold on first boot, start playback IMMEDIATELY with
        // the visible queue URIs (up to 20 tracks) and warm the full playlist cache in the background!
        let (pool, cold_ctx_to_warm) = self
            .resolve_cached_context_pool_fast(&context_uri, &fallback_uris)
            .await;
        if let Some(ctx_to_warm) = cold_ctx_to_warm {
            let bg = self.clone();
            tokio::spawn(async move {
                let _ = bg.get_context_cloud_items(&ctx_to_warm).await;
            });
        }
        let extended = Self::extend_uris_from_pool(
            fallback_uris,
            &pool,
            shuffle.unwrap_or(false),
            75,
        );

        // Instant single-request jump preserving exact visible queue order + same-playlist continuation
        self.play_uris(extended).await
    }

    /// Continue within the SAME verified playlist/album when reaching an empty queue
    /// (clicking Next, clicking Prev at <=5s, or reaching the end of the final track).
    /// Strictly stays inside the same playlist in newest-added-first order (sequential) or
    /// freshly shuffled (shuffle mode), NEVER calls `POST /me/player/queue`!
    pub async fn replenish_queue_or_continue(
        &self,
        current_track_uri: Option<String>,
        _artist_id: Option<String>,
        shuffle: bool,
        advance_now: bool,
        direction: Option<String>,
    ) -> Result<bool, String> {
        if !advance_now {
            return Ok(false);
        }

        let current_clean = current_track_uri
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string());

        let probes: Vec<String> = current_clean.clone().into_iter().collect();
        let pool = self.resolve_verified_context_pool(&None, &probes).await;
        if pool.is_empty() {
            return Ok(false);
        }

        let is_prev = direction.as_deref() == Some("prev");

        let next_batch: Vec<String> = if shuffle {
            let base = current_clean.clone().into_iter().collect::<Vec<_>>();
            let mut batch = Self::extend_uris_from_pool(base, &pool, true, 75);
            if let Some(ref cur) = current_clean {
                if batch.first().is_some_and(|u| u == cur) {
                    batch.remove(0);
                }
            }
            batch
        } else {
            // Strict newest-added-first sequential wrap-around (forward for Next, backward 1 step for Prev)
            let cur_pos = current_clean
                .as_deref()
                .and_then(|u| pool.iter().position(|p| p == u));
            let Some(idx) = cur_pos else {
                // Current track does not belong to this playlist — refuse to jump into another playlist!
                return Ok(false);
            };
            let start_idx = if is_prev {
                (idx + pool.len() - 1) % pool.len()
            } else {
                (idx + 1) % pool.len()
            };
            let mut batch = Vec::with_capacity(pool.len().min(75));
            for step in 0..pool.len().min(75) {
                batch.push(pool[(start_idx + step) % pool.len()].clone());
            }
            batch
        };

        if next_batch.is_empty() {
            return Ok(false);
        }

        self.play_uris(next_batch).await?;
        Ok(true)
    }

    pub async fn resume_with_auto_wake(&self) -> Result<(), String> {
        self.put_play_with_auto_wake(None, "恢复播放失败").await
    }

    async fn pick_best_device_id(&self) -> Option<String> {
        let builtin_id = if self.is_builtin_player_enabled() {
            self.builtin_device_id().await
        } else {
            None
        };
        let devices = self.get_devices().await.unwrap_or_default();
        if let Some(active) = devices.iter().find(|d| d.is_active) {
            return Some(active.id.clone());
        }
        // Prefer Cymic's built-in lightweight WebView2 player when enabled and online (avoids waking Desktop)
        if let Some(ref bid) = builtin_id {
            return Some(bid.clone());
        }
        devices
            .iter()
            .find(|d| d.device_type.eq_ignore_ascii_case("computer"))
            .or_else(|| devices.first())
            .map(|d| d.id.clone())
    }

    async fn send_play_request(
        &self,
        token: &str,
        device_id: Option<&str>,
        body: Option<&serde_json::Value>,
    ) -> Result<(reqwest::StatusCode, String), String> {
        let url = match device_id {
            Some(id) => format!(
                "https://api.spotify.com/v1/me/player/play?device_id={}",
                urlencoding::encode(id)
            ),
            None => "https://api.spotify.com/v1/me/player/play".to_string(),
        };
        let req = self.client().put(&url).bearer_auth(token);
        let req = match body {
            Some(b) => req.json(b),
            None => req.header("Content-Length", "0"),
        };
        let resp = req
            .send()
            .await
            .map_err(|e| self.handle_network_err("send_play", &url, e))?;
        let status = resp.status();
        if status.is_success() || status.as_u16() == 204 {
            return Ok((status, String::new()));
        }
        let raw = resp.text().await.unwrap_or_default();
        let brief = serde_json::from_str::<serde_json::Value>(&raw)
            .ok()
            .and_then(|v| {
                let msg = v.pointer("/error/message").and_then(|m| m.as_str()).unwrap_or("");
                let reason = v.pointer("/error/reason").and_then(|r| r.as_str()).unwrap_or("");
                if !reason.is_empty() && !msg.is_empty() {
                    Some(format!("{reason}: {msg}"))
                } else if !msg.is_empty() {
                    Some(msg.to_string())
                } else if !reason.is_empty() {
                    Some(reason.to_string())
                } else {
                    None
                }
            })
            .unwrap_or_else(|| raw.chars().take(120).collect());
        Ok((status, brief))
    }

    async fn wake_connect_device(&self, token: &str, dev_id: &str) {
        let body = serde_json::json!({
            "device_ids": [dev_id],
            "play": false
        });
        let _ = self
            .client()
            .put("https://api.spotify.com/v1/me/player")
            .bearer_auth(token)
            .json(&body)
            .send()
            .await;
    }

    /// Execute `/v1/me/player/play`. If Spotify reports 404 (no active device), automatically:
    /// 1. Target an idle online device if one exists;
    /// 2. Otherwise silently launch local `Spotify.exe --minimized` (single-instance safe),
    ///    wait for Connect registration, wake the cold Connect session via `PUT /v1/me/player`,
    ///    and start playback without popping up the Spotify window.
    async fn put_play_with_auto_wake(
        &self,
        body: Option<&serde_json::Value>,
        err_prefix: &str,
    ) -> Result<(), String> {
        let token = self.valid_access_token().await?;

        let (status, first_brief) = self.send_play_request(&token, None, body).await?;
        if status.is_success() || status.as_u16() == 204 {
            return Ok(());
        }
        if status.as_u16() != 404 {
            self.log_error(
                "put_play",
                &format!("status={} msg={}", status, first_brief),
            );
            return Err(format!("{} ({})", err_prefix, status));
        }

        // 404: No active device (or cold idle device). Check if an idle device (or built-in Cymic SDK) is online.
        let mut target_dev = self.pick_best_device_id().await;

        // When Built-in Player is enabled, NEVER silently spawn Spotify Desktop (`Spotify.exe`)!
        // Give the embedded Web Playback SDK up to 8s to finish loading/connecting on cold boot.
        if self.is_builtin_player_enabled() {
            if target_dev.is_none() {
                for _ in 0..40 {
                    tokio::time::sleep(Duration::from_millis(200)).await;
                    if !self.is_builtin_player_enabled() {
                        break;
                    }
                    if let Some(bid) = self.builtin_device_id().await {
                        target_dev = Some(bid);
                        break;
                    }
                }
            }
            if target_dev.is_none() {
                self.log_error(
                    "put_play",
                    &format!(
                        "builtin enabled but no online device after 8s wait (first_msg={})",
                        first_brief
                    ),
                );
                return Err(
                    "内置播放器仍在连接中，请稍候重试，或在托盘关闭「内置播放」使用客户端"
                        .to_string(),
                );
            }
        } else if target_dev.is_none() {
            // Desktop mode explicitly selected: silently launch local Spotify Desktop minimized
            if !is_spotify_process_running() {
                launch_spotify_minimized()?;
            }

            // Wait up to 10s for local Spotify Desktop to register with Spotify Connect
            for _ in 0..20 {
                tokio::time::sleep(Duration::from_millis(500)).await;
                if let Some(dev_id) = self.pick_best_device_id().await {
                    target_dev = Some(dev_id);
                    break;
                }
            }
        }

        let Some(dev_id) = target_dev else {
            self.log_error(
                "put_play",
                &format!("404 no online device after wake (first_msg={})", first_brief),
            );
            return Err("已后台唤醒 Spotify，但暂未检测到在线播放设备，请稍候再试".to_string());
        };

        // Up to 5 attempts across ~4.1s (built-in SDK Connect propagation after cold boot can take
        // 1.5-3.5s after local `ready` fires). Re-checks live `builtin_device_id()` each iteration
        // and issues explicit Connect session wake (`PUT /v1/me/player { device_ids, play: false }`).
        let mut last_status = status;
        let mut last_brief = first_brief;
        let mut cur_dev = dev_id;
        let max_attempts = if self.is_builtin_player_enabled() { 5 } else { 3 };
        for attempt in 0..max_attempts {
            let wait_ms = match attempt {
                0 => 250,
                1 => 550,
                2 => 850,
                3 => 1100,
                _ => 1350,
            };
            tokio::time::sleep(Duration::from_millis(wait_ms)).await;
            if self.is_builtin_player_enabled() {
                if let Some(fresh_bid) = self.builtin_device_id().await {
                    cur_dev = fresh_bid;
                }
            }
            let (retry_status, retry_brief) = self
                .send_play_request(&token, Some(&cur_dev), body)
                .await?;
            if retry_status.is_success() || retry_status.as_u16() == 204 {
                let mut guard = self.active_device_id.lock().await;
                *guard = Some(cur_dev);
                return Ok(());
            }
            last_status = retry_status;
            last_brief = retry_brief;
            if retry_status.as_u16() != 404 && retry_status.as_u16() != 502 {
                self.log_error(
                    "put_play",
                    &format!(
                        "dev={} attempt={} status={} msg={}",
                        cur_dev, attempt, last_status, last_brief
                    ),
                );
                return Err(format!("{} ({})", err_prefix, retry_status));
            }
            if attempt == 0 || attempt == 2 {
                self.wake_connect_device(&token, &cur_dev).await;
            }
        }

        self.log_error(
            "put_play",
            &format!(
                "exhausted retries dev={} status={} msg={}",
                cur_dev, last_status, last_brief
            ),
        );
        Err(format!("{} (设备已上线但尚未就绪，请重试一次)", err_prefix))
    }

    pub async fn get_artist_detail(
        &self,
        artist_id: String,
        artist_name_hint: String,
    ) -> Result<ArtistDetail, String> {
        if let Some(wait_s) = self.rate_limit_remaining_secs("catalog").await {
            return Err(format!("Spotify 接口限流，请 {} 秒后重试", wait_s));
        }

        let artist_url = format!("https://api.spotify.com/v1/artists/{}", artist_id);
        let artist_resp = self
            .get_with_retry("get_artist_detail", &artist_url)
            .await?;
        if !artist_resp.status().is_success() {
            return Err(self
                .format_and_log_http_err(
                    "get_artist_detail",
                    &artist_url,
                    "读取歌手信息失败",
                    artist_resp,
                )
                .await);
        }
        let a_val: serde_json::Value = artist_resp.json().await.map_err(|e| e.to_string())?;
        let token = self.valid_access_token().await?;

        // Always extract canonical artist name FIRST so multi-artist hints like "Eminem, Nate Dogg"
        // NEVER pollute the artist search query!
        let primary_hint = artist_name_hint
            .split(',')
            .next()
            .unwrap_or("")
            .trim()
            .to_string();
        let name = a_val
            .get("name")
            .and_then(|v| v.as_str())
            .map(|s| s.trim())
            .filter(|s| !s.is_empty())
            .unwrap_or(primary_hint.as_str())
            .to_string();
        let clean_hint = name.clone();

        let albums_url = format!(
            "https://api.spotify.com/v1/artists/{}/albums?include_groups=album,single&limit=8",
            artist_id
        );
        let search_url = if !clean_hint.is_empty() {
            let query = format!("artist:\"{}\"", clean_hint);
            Some(format!(
                "https://api.spotify.com/v1/search?q={}&type=track&limit=10",
                urlencoding::encode(&query)
            ))
        } else {
            None
        };

        // Fire albums + canonical-name search + monthly listeners + official embed Top 10 concurrently
        let http_albums = self.client();
        let tok_albums = token.clone();
        let albums_handle = tokio::spawn(async move {
            http_albums.get(&albums_url).bearer_auth(&tok_albums).send().await
        });

        let http_search = self.client();
        let tok_search = token.clone();
        let search_handle = tokio::spawn(async move {
            if let Some(url) = search_url {
                http_search.get(&url).bearer_auth(&tok_search).send().await.ok()
            } else {
                None
            }
        });

        let http_listeners = self.client();
        let aid_listeners = artist_id.clone();
        let listeners_handle = tokio::spawn(async move {
            let url = format!("https://open.spotify.com/artist/{aid_listeners}");
            let resp = http_listeners
                .get(&url)
                .header("User-Agent", "curl/8.5.0")
                .timeout(Duration::from_secs(5))
                .send()
                .await
                .ok()?;
            if !resp.status().is_success() {
                return None;
            }
            let html = resp.text().await.ok()?;
            let lower = html.to_ascii_lowercase();
            let end_idx = lower.find(" monthly listeners")?;
            let token_str = html[..end_idx]
                .rsplit(|c: char| !c.is_ascii_alphanumeric() && c != '.' && c != ',')
                .next()?
                .trim();
            if token_str.is_empty()
                || token_str == "0"
                || !token_str.chars().any(|c| c.is_ascii_digit())
            {
                return None;
            }
            Some(token_str.to_string())
        });

        // `albums_handle`, `search_handle`, and `listeners_handle` all run in parallel on Tokio workers
        let mut embed_top_tracks = self.fetch_embed_artist_top_tracks(&artist_id).await;
        let albums_res = albums_handle.await.map_err(|e| e.to_string())?;
        let search_opt = search_handle.await.ok().flatten();
        let monthly_listeners = listeners_handle.await.ok().flatten();
        let uri = a_val
            .get("uri")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string())
            .unwrap_or_else(|| format!("spotify:artist:{}", artist_id));
        let image_url = a_val
            .get("images")
            .and_then(|i| i.as_array())
            .and_then(|arr| arr.first())
            .and_then(|img| img.get("url"))
            .and_then(|u| u.as_str())
            .unwrap_or_default()
            .to_string();
        let genres = a_val
            .get("genres")
            .and_then(|g| g.as_array())
            .map(|arr| {
                arr.iter()
                    .filter_map(|x| x.as_str().map(|s| s.to_string()))
                    .take(3)
                    .collect::<Vec<_>>()
            })
            .unwrap_or_default();

        // Parse parallel search top tracks (using compact 64px thumbnails for instant list paint).
        // Do NOT blindly follow `tracks.next` (Spotify Dev Mode may return `next: null` on `artist:"..."`
        // after 5 items or emit unsupported query/limit params). Instead, explicitly paginate with
        // `limit=10&offset=N` and fall back to plain unquoted `q={name}` strictly filtered by `artist_id`.
        let mut top_tracks: Vec<QueueTrackItem> = Vec::new();
        let mut seen_track_ids: HashSet<String> = HashSet::new();
        let mut seen_track_titles: HashSet<String> = HashSet::new();

        let ingest_search_val = |s_val: &serde_json::Value,
                                 out: &mut Vec<QueueTrackItem>,
                                 seen_ids: &mut HashSet<String>,
                                 seen_titles: &mut HashSet<String>|
         -> (usize, u64) {
            let tracks_obj = s_val.get("tracks");
            let total = tracks_obj
                .and_then(|t| t.get("total"))
                .and_then(|v| v.as_u64())
                .unwrap_or(0);
            let mut raw_len = 0usize;
            if let Some(arr) = tracks_obj
                .and_then(|t| t.get("items"))
                .and_then(|i| i.as_array())
            {
                raw_len = arr.len();
                for item in arr {
                    if out.len() >= 10 {
                        break;
                    }
                    // Strictly match tracks credited to this artist_id when artist metadata is present
                    if let Some(ar_arr) = item.get("artists").and_then(|a| a.as_array()) {
                        let matches_artist = ar_arr.iter().any(|a| {
                            a.get("id")
                                .and_then(|v| v.as_str())
                                .map(|id| id == artist_id)
                                .unwrap_or(false)
                        });
                        if !ar_arr.is_empty() && !matches_artist {
                            continue;
                        }
                    }
                    let parsed = parse_track_item_compact(item);
                    if parsed.id.is_empty() || !seen_ids.insert(parsed.id.clone()) {
                        continue;
                    }
                    let title_key = parsed.title.trim().to_lowercase();
                    if !title_key.is_empty() && !seen_titles.insert(title_key) {
                        continue;
                    }
                    out.push(parsed);
                }
            }
            (raw_len, total)
        };

        let mut p1_raw = 0usize;
        let mut p1_total = 0u64;
        if let Some(s_resp) = search_opt {
            if s_resp.status().is_success() {
                if let Ok(s_val) = s_resp.json::<serde_json::Value>().await {
                    let (r, tot) = ingest_search_val(
                        &s_val,
                        &mut top_tracks,
                        &mut seen_track_ids,
                        &mut seen_track_titles,
                    );
                    p1_raw = r;
                    p1_total = tot;
                }
            }
        }

        // Prefer Spotify's official real-time stream-ranked Top 10 from Embed CDN whenever available,
        // backfilling album name/id from the parallel search results when matched!
        let final_top_tracks: Vec<QueueTrackItem> = if !embed_top_tracks.is_empty() {
            let by_id: HashMap<String, &QueueTrackItem> =
                top_tracks.iter().map(|t| (t.id.clone(), t)).collect();
            let by_title: HashMap<String, &QueueTrackItem> = top_tracks
                .iter()
                .map(|t| (t.title.trim().to_lowercase(), t))
                .collect();
            for tr in &mut embed_top_tracks {
                let matched = by_id
                    .get(&tr.id)
                    .copied()
                    .or_else(|| by_title.get(&tr.title.trim().to_lowercase()).copied());
                if let Some(m) = matched {
                    if tr.album.is_empty() && !m.album.is_empty() {
                        tr.album = m.album.clone();
                    }
                    if tr.album_id.is_empty() && !m.album_id.is_empty() {
                        tr.album_id = m.album_id.clone();
                    }
                    if tr.cover_url.is_empty() && !m.cover_url.is_empty() {
                        tr.cover_url = m.cover_url.clone();
                    }
                    if tr.hd_cover_url.is_empty() && !m.hd_cover_url.is_empty() {
                        tr.hd_cover_url = m.hd_cover_url.clone();
                    }
                    if tr.artists.is_empty() && !m.artists.is_empty() {
                        tr.artists = m.artists.clone();
                    }
                }
            }
            embed_top_tracks
        } else {
            let canonical_name = if !name.is_empty() {
                name.clone()
            } else {
                clean_hint.clone()
            };

            // Fallback Stage 2: explicit page 2 when embed is unreachable and search < 10
            let mut diag_notes: Vec<String> = vec![format!("p1(raw={},tot={},got={})", p1_raw, p1_total, top_tracks.len())];
            if top_tracks.len() < 10 && !canonical_name.is_empty() {
                let quoted_q = format!("artist:\"{}\"", canonical_name);
                let next_off = if p1_raw > 0 { p1_raw } else { 0 };
                let url = format!(
                    "https://api.spotify.com/v1/search?q={}&type=track&limit=10&offset={}",
                    urlencoding::encode(&quoted_q),
                    next_off
                );
                if let Ok(s_resp) = self.client().get(&url).bearer_auth(&token).send().await {
                    let st = s_resp.status().as_u16();
                    if s_resp.status().is_success() {
                        if let Ok(s_val) = s_resp.json::<serde_json::Value>().await {
                            let (r, tot) = ingest_search_val(
                                &s_val,
                                &mut top_tracks,
                                &mut seen_track_ids,
                                &mut seen_track_titles,
                            );
                            diag_notes.push(format!("p2(off={},st={},raw={},tot={},got={})", next_off, st, r, tot, top_tracks.len()));
                        }
                    } else {
                        diag_notes.push(format!("p2(off={},st={})", next_off, st));
                    }
                }
            }

            if top_tracks.len() < 10 && !canonical_name.is_empty() {
                for plain_off in [0usize, 10usize] {
                    if top_tracks.len() >= 10 {
                        break;
                    }
                    let url = format!(
                        "https://api.spotify.com/v1/search?q={}&type=track&limit=10&offset={}",
                        urlencoding::encode(&canonical_name),
                        plain_off
                    );
                    let Ok(s_resp) = self.client().get(&url).bearer_auth(&token).send().await else {
                        break;
                    };
                    let st = s_resp.status().as_u16();
                    if !s_resp.status().is_success() {
                        diag_notes.push(format!("plain(off={},st={})", plain_off, st));
                        break;
                    }
                    if let Ok(s_val) = s_resp.json::<serde_json::Value>().await {
                        let (r, tot) = ingest_search_val(
                            &s_val,
                            &mut top_tracks,
                            &mut seen_track_ids,
                            &mut seen_track_titles,
                        );
                        diag_notes.push(format!("plain(off={},st={},raw={},tot={},got={})", plain_off, st, r, tot, top_tracks.len()));
                        if r == 0 {
                            break;
                        }
                    }
                }
            }

            if top_tracks.len() < 10 {
                self.log_error(
                    "get_artist_top_tracks",
                    &format!("artist={}({}) {}", canonical_name, artist_id, diag_notes.join(" | ")),
                );
            }
            top_tracks
        };

        // Parse parallel albums & singles
        let mut releases: Vec<ArtistReleaseItem> = Vec::new();
        if let Ok(rel_resp) = albums_res {
            if rel_resp.status().is_success() {
                if let Ok(rel_val) = rel_resp.json::<serde_json::Value>().await {
                    if let Some(arr) = rel_val.get("items").and_then(|i| i.as_array()) {
                        for item in arr.iter().take(8) {
                            let rid = item
                                .get("id")
                                .and_then(|v| v.as_str())
                                .unwrap_or_default()
                                .to_string();
                            let ruri = item
                                .get("uri")
                                .and_then(|v| v.as_str())
                                .map(|s| s.to_string())
                                .unwrap_or_else(|| format!("spotify:album:{}", rid));
                            let rname = item
                                .get("name")
                                .and_then(|v| v.as_str())
                                .unwrap_or_default()
                                .to_string();
                            let release_date = item
                                .get("release_date")
                                .and_then(|v| v.as_str())
                                .unwrap_or_default()
                                .to_string();
                            let album_type = item
                                .get("album_type")
                                .and_then(|v| v.as_str())
                                .unwrap_or("album")
                                .to_string();
                            let cover_url = item
                                .get("images")
                                .and_then(|imgs| imgs.as_array())
                                .and_then(|a| a.get(1).or_else(|| a.first()))
                                .and_then(|img| img.get("url"))
                                .and_then(|u| u.as_str())
                                .unwrap_or_default()
                                .to_string();
                            let total_tracks = item
                                .get("total_tracks")
                                .and_then(|v| v.as_u64())
                                .map(|n| n as u32);
                            releases.push(ArtistReleaseItem {
                                id: rid,
                                uri: ruri,
                                name: rname,
                                release_date,
                                album_type,
                                cover_url,
                                total_tracks,
                            });
                        }
                    }
                }
            }
        }

        Ok(ArtistDetail {
            id: artist_id,
            uri,
            name,
            image_url,
            genres,
            monthly_listeners,
            top_tracks: final_top_tracks,
            releases,
        })
    }

    /// Paginated artist discography by exact release group (`album` or `single`).
    /// Respects Spotify 2026 Development Mode's strict `limit <= 10` per request.
    pub async fn get_artist_releases(
        &self,
        artist_id: String,
        group: String,
        offset: u32,
    ) -> Result<ArtistReleasesPage, String> {
        if let Some(wait_s) = self.rate_limit_remaining_secs("catalog").await {
            return Err(format!("Spotify 接口限流，请 {} 秒后重试", wait_s));
        }

        let clean_group = if group.eq_ignore_ascii_case("single") {
            "single"
        } else {
            "album"
        };
        let url = format!(
            "https://api.spotify.com/v1/artists/{}/albums?include_groups={}&limit=10&offset={}",
            artist_id, clean_group, offset
        );
        let resp = self.get_with_retry("get_artist_releases", &url).await?;
        if !resp.status().is_success() {
            return Err(self
                .format_and_log_http_err(
                    "get_artist_releases",
                    &url,
                    "读取歌手专辑列表失败",
                    resp,
                )
                .await);
        }

        let val: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
        let total = val.get("total").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
        let has_next_url = val
            .get("next")
            .and_then(|v| v.as_str())
            .map(|s| !s.is_empty())
            .unwrap_or(false);

        let mut items: Vec<ArtistReleaseItem> = Vec::new();
        let mut seen: HashSet<String> = HashSet::new();
        let raw_arr = val.get("items").and_then(|i| i.as_array());
        let raw_len = raw_arr.map(|a| a.len() as u32).unwrap_or(0);

        if let Some(arr) = raw_arr {
            for item in arr {
                let rid = item
                    .get("id")
                    .and_then(|v| v.as_str())
                    .unwrap_or_default()
                    .to_string();
                if rid.is_empty() || !seen.insert(rid.clone()) {
                    continue;
                }
                let ruri = item
                    .get("uri")
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string())
                    .unwrap_or_else(|| format!("spotify:album:{}", rid));
                let rname = item
                    .get("name")
                    .and_then(|v| v.as_str())
                    .unwrap_or_default()
                    .to_string();
                let release_date = item
                    .get("release_date")
                    .and_then(|v| v.as_str())
                    .unwrap_or_default()
                    .to_string();
                let album_type = item
                    .get("album_type")
                    .and_then(|v| v.as_str())
                    .unwrap_or(clean_group)
                    .to_string();
                let cover_url = item
                    .get("images")
                    .and_then(|imgs| imgs.as_array())
                    .and_then(|a| a.get(1).or_else(|| a.first()))
                    .and_then(|img| img.get("url"))
                    .and_then(|u| u.as_str())
                    .unwrap_or_default()
                    .to_string();
                let total_tracks = item
                    .get("total_tracks")
                    .and_then(|v| v.as_u64())
                    .map(|n| n as u32);
                items.push(ArtistReleaseItem {
                    id: rid,
                    uri: ruri,
                    name: rname,
                    release_date,
                    album_type,
                    cover_url,
                    total_tracks,
                });
            }
        }

        let next_offset = offset.saturating_add(raw_len);
        let has_more = has_next_url && raw_len > 0 && (total == 0 || next_offset < total);

        Ok(ArtistReleasesPage {
            items,
            total,
            offset,
            next_offset,
            has_more,
        })
    }

    pub async fn get_album_detail(&self, album_id: String) -> Result<AlbumDetail, String> {
        let album_url = format!("https://api.spotify.com/v1/albums/{}", album_id);
        let resp = self.get_with_retry("get_album_detail", &album_url).await?;
        if !resp.status().is_success() {
            return Err(self
                .format_and_log_http_err("get_album_detail", &album_url, "读取专辑信息失败", resp)
                .await);
        }
        let val: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
        let name = val
            .get("name")
            .and_then(|v| v.as_str())
            .unwrap_or_default()
            .to_string();
        let uri = val
            .get("uri")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string())
            .unwrap_or_else(|| format!("spotify:album:{}", album_id));
        let artist = val
            .get("artists")
            .and_then(|a| a.as_array())
            .map(|arr| {
                arr.iter()
                    .filter_map(|x| x.get("name").and_then(|n| n.as_str()))
                    .collect::<Vec<_>>()
                    .join(", ")
            })
            .unwrap_or_default();
        let artist_id = val
            .get("artists")
            .and_then(|a| a.as_array())
            .and_then(|arr| arr.first())
            .and_then(|x| x.get("id"))
            .and_then(|v| v.as_str())
            .unwrap_or_default()
            .to_string();
        let release_date = val
            .get("release_date")
            .and_then(|v| v.as_str())
            .unwrap_or_default()
            .to_string();
        let total_tracks = val
            .get("total_tracks")
            .and_then(|v| v.as_u64())
            .unwrap_or(0) as u32;
        let cover_url = val
            .get("images")
            .and_then(|i| i.as_array())
            .and_then(|arr| arr.first())
            .and_then(|img| img.get("url"))
            .and_then(|u| u.as_str())
            .unwrap_or_default()
            .to_string();

        let mut tracks = Vec::new();
        if let Some(arr) = val
            .get("tracks")
            .and_then(|t| t.get("items"))
            .and_then(|i| i.as_array())
        {
            for item in arr.iter().take(40) {
                let tid = item
                    .get("id")
                    .and_then(|v| v.as_str())
                    .unwrap_or_default()
                    .to_string();
                let turi = item
                    .get("uri")
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string())
                    .unwrap_or_else(|| format!("spotify:track:{}", tid));
                let track_number = item
                    .get("track_number")
                    .and_then(|v| v.as_u64())
                    .unwrap_or((tracks.len() + 1) as u64) as u32;
                let title = item
                    .get("name")
                    .and_then(|v| v.as_str())
                    .unwrap_or("Unknown")
                    .to_string();
                let tartist = item
                    .get("artists")
                    .and_then(|a| a.as_array())
                    .map(|a| {
                        a.iter()
                            .filter_map(|x| x.get("name").and_then(|n| n.as_str()))
                            .collect::<Vec<_>>()
                            .join(", ")
                    })
                    .unwrap_or_default();
                let tartists = parse_track_artists(item);
                let duration_sec = item
                    .get("duration_ms")
                    .and_then(|d| d.as_f64())
                    .unwrap_or(0.0)
                    / 1000.0;
                tracks.push(AlbumTrackItem {
                    id: tid,
                    uri: turi,
                    track_number,
                    title,
                    artist: tartist,
                    artists: tartists,
                    duration_sec,
                });
            }
        }

        Ok(AlbumDetail {
            id: album_id,
            uri,
            name,
            artist,
            artist_id,
            release_date,
            total_tracks,
            cover_url,
            tracks,
        })
    }

    pub async fn get_user_playlists(&self) -> Result<Vec<PlaylistItem>, String> {
        let token = self.valid_access_token().await?;

        // Concurrently fetch Liked Songs total count (`GET /v1/me/tracks?limit=1`) so we can pin "我喜欢" at top
        let http_liked = self.client();
        let tok_liked = token.clone();
        let liked_handle = tokio::spawn(async move {
            let resp = http_liked
                .get("https://api.spotify.com/v1/me/tracks?limit=1")
                .bearer_auth(&tok_liked)
                .send()
                .await
                .ok()?;
            if !resp.status().is_success() {
                return None;
            }
            let val: serde_json::Value = resp.json().await.ok()?;
            val.get("total").and_then(|v| v.as_u64()).map(|n| n as u32)
        });

        // Resolve current user ID once (cached) so we know which playlists are owned/editable
        let me_id = self.get_current_user_id(&token).await;

        let mut out = Vec::new();
        let mut snapshots = Vec::new();
        let mut next_url = Some("https://api.spotify.com/v1/me/playlists?limit=50".to_string());
        let mut pages = 0u32;

        while let Some(url) = next_url.take() {
            if pages >= 4 {
                break;
            }
            pages += 1;

            let resp = self.get_with_retry("get_user_playlists", &url).await?;
            if resp.status().as_u16() == 403 {
                let _ = self
                    .format_and_log_http_err("get_user_playlists", &url, "读取个人歌单受限", resp)
                    .await;
                return Err("缺少歌单读取权限，请断开后重新授权一次 Spotify API".to_string());
            }
            if !resp.status().is_success() {
                let err_msg = self
                    .format_and_log_http_err("get_user_playlists", &url, "读取个人歌单失败", resp)
                    .await;
                if out.is_empty() {
                    return Err(err_msg);
                }
                break;
            }
            let val: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
            if let Some(arr) = val.get("items").and_then(|i| i.as_array()) {
                for item in arr {
                    let id = item
                        .get("id")
                        .and_then(|v| v.as_str())
                        .unwrap_or_default()
                        .to_string();
                    if id.is_empty() {
                        continue;
                    }
                    let uri = item
                        .get("uri")
                        .and_then(|v| v.as_str())
                        .map(|s| s.to_string())
                        .unwrap_or_else(|| format!("spotify:playlist:{}", id));
                    let name = item
                        .get("name")
                        .and_then(|v| v.as_str())
                        .unwrap_or("未命名歌单")
                        .to_string();
                    let owner = item
                        .get("owner")
                        .and_then(|o| o.get("display_name"))
                        .and_then(|v| v.as_str())
                        .unwrap_or_default()
                        .to_string();
                    let owner_id = item
                        .get("owner")
                        .and_then(|o| o.get("id"))
                        .and_then(|v| v.as_str())
                        .unwrap_or_default();
                    let is_owner = me_id
                        .as_deref()
                        .is_some_and(|me| !owner_id.is_empty() && me == owner_id);
                    let description = item
                        .get("description")
                        .and_then(|v| v.as_str())
                        .unwrap_or_default()
                        .to_string();
                    let is_public = item
                        .get("public")
                        .and_then(|v| v.as_bool())
                        .unwrap_or(false);
                    let track_count = item
                        .get("items")
                        .and_then(|t| t.get("total"))
                        .or_else(|| item.get("tracks").and_then(|t| t.get("total")))
                        .and_then(|v| v.as_u64())
                        .unwrap_or(0) as u32;
                    let cover_url = item
                        .get("images")
                        .and_then(|imgs| imgs.as_array())
                        .and_then(|a| a.first())
                        .and_then(|img| img.get("url"))
                        .and_then(|u| u.as_str())
                        .unwrap_or_default()
                        .to_string();
                    let snapshot_id = item
                        .get("snapshot_id")
                        .and_then(|v| v.as_str())
                        .unwrap_or_default()
                        .to_string();
                    snapshots.push(PlaylistSnapshotMeta {
                        id: id.clone(),
                        snapshot_id,
                        track_count,
                    });
                    out.push(PlaylistItem {
                        id,
                        uri,
                        name,
                        owner,
                        track_count,
                        cover_url,
                        is_owner,
                        description,
                        is_public,
                    });
                }
            }
            next_url = val
                .get("next")
                .and_then(|v| v.as_str())
                .filter(|s| !s.is_empty())
                .map(|s| s.to_string());
        }

        {
            let mut snap_guard = self.playlist_snapshots.lock().await;
            *snap_guard = (now_unix(), snapshots);
        }

        if let Ok(Some(liked_total)) = liked_handle.await {
            let is_zh = self
                .accept_lang
                .read()
                .map(|g| g.to_ascii_lowercase().starts_with("zh"))
                .unwrap_or(true);
            out.insert(
                0,
                PlaylistItem {
                    id: "__liked__".to_string(),
                    uri: "spotify:collection:tracks".to_string(),
                    name: if is_zh {
                        "已点赞".to_string()
                    } else {
                        "Liked".to_string()
                    },
                    owner: "Spotify".to_string(),
                    track_count: liked_total,
                    cover_url: String::new(),
                    is_owner: false,
                    description: String::new(),
                    is_public: false,
                },
            );
        }

        Ok(out)
    }

    /// Fast single-request tail fetch: grabs the newest ~100 tracks at the end of a large playlist
    /// so the UI opens and renders the most recently added tracks in ~200ms while full pagination finishes.
    pub async fn get_playlist_tail(
        &self,
        playlist_id: String,
        known_total: u32,
    ) -> Result<Vec<QueueTrackItem>, String> {
        let token = self.valid_access_token().await?;
        if playlist_id == "__liked__" {
            let resp = self
                .client()
                .get("https://api.spotify.com/v1/me/tracks?limit=50&offset=0")
                .bearer_auth(&token)
                .send()
                .await
                .map_err(|e| {
                    self.handle_network_err(
                        "get_playlist_tail",
                        "https://api.spotify.com/v1/me/tracks",
                        e,
                    )
                })?;
            if resp.status().is_success() {
                if let Ok(val) = resp.json::<serde_json::Value>().await {
                    let tracks = extract_playlist_entries(
                        val.get("items").and_then(|i| i.as_array()),
                        0,
                    );
                    return Ok(tracks);
                }
            }
            return Ok(Vec::new());
        }
        let offset = (known_total as usize).saturating_sub(100);
        for kind in ["items", "tracks"] {
            let url = format!(
                "https://api.spotify.com/v1/playlists/{}/{}?limit=100&offset={}",
                playlist_id, kind, offset
            );
            if let Ok(r) = self.client().get(&url).bearer_auth(&token).send().await {
                if r.status().is_success() {
                    if let Ok(page) = r.json::<serde_json::Value>().await {
                        let arr = page.get("items").and_then(|i| i.as_array());
                        let mut tracks = extract_playlist_entries(arr, offset);
                        if !tracks.is_empty() {
                            tracks.sort_by(|a, b| {
                                b.added_at
                                    .cmp(&a.added_at)
                                    .then_with(|| b.playlist_position.cmp(&a.playlist_position))
                            });
                            return Ok(tracks);
                        }
                    }
                }
            }
        }
        Ok(Vec::new())
    }

    pub async fn get_playlist_detail(&self, playlist_id: String) -> Result<PlaylistDetail, String> {
        let token = self.valid_access_token().await?;

        if playlist_id == "__liked__" {
            return self.get_liked_songs_detail(&token).await;
        }

        // Official Spotify editorial/algorithmic playlists (`37i9d...`) are blocked on Dev Mode
        // Web API (/v1/playlists/{id} returns 404). Go straight to Spotify's official public Embed
        // page (zero Web API quota cost).
        if playlist_id.starts_with("37i9d") {
            if let Some(detail) = self.fetch_public_embed_playlist(&playlist_id).await {
                return Ok(detail);
            }
            return Ok(PlaylistDetail {
                id: playlist_id.clone(),
                uri: format!("spotify:playlist:{playlist_id}"),
                name: "Spotify 歌单".to_string(),
                owner: "Spotify".to_string(),
                cover_url: String::new(),
                tracks: Vec::new(),
            });
        }

        // 1. Fetch user/public playlist metadata + first embedded page directly from Spotify Web API
        //    (NEVER fall back to public Embed on 429 for user playlists, because Embed returns
        //     oldest-first ordering & playlist cover instead of newest-first + individual album covers!)
        let meta_url = format!("https://api.spotify.com/v1/playlists/{}", playlist_id);
        let meta_resp = self.get_with_retry("get_playlist_detail", &meta_url).await?;
        let meta_status = meta_resp.status().as_u16();
        if meta_status == 403 || meta_status == 404 {
            if let Some(detail) = self.fetch_public_embed_playlist(&playlist_id).await {
                return Ok(detail);
            }
        }
        if meta_status == 403 {
            let _ = self
                .format_and_log_http_err("get_playlist_detail", &meta_url, "读取歌单受限", meta_resp)
                .await;
            return Err("缺少歌单读取权限或该歌单受限，请断开重连一次授权".to_string());
        }
        if !meta_resp.status().is_success() {
            return Err(self
                .format_and_log_http_err("get_playlist_detail", &meta_url, "读取歌单失败", meta_resp)
                .await);
        }
        let val: serde_json::Value = meta_resp.json().await.map_err(|e| e.to_string())?;
        let name = val
            .get("name")
            .and_then(|v| v.as_str())
            .unwrap_or("歌单")
            .to_string();
        let uri = val
            .get("uri")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string())
            .unwrap_or_else(|| format!("spotify:playlist:{}", playlist_id));
        let owner = val
            .get("owner")
            .and_then(|o| o.get("display_name"))
            .and_then(|v| v.as_str())
            .unwrap_or_default()
            .to_string();
        let cover_url = val
            .get("images")
            .and_then(|imgs| imgs.as_array())
            .and_then(|a| a.first())
            .and_then(|img| img.get("url"))
            .and_then(|u| u.as_str())
            .unwrap_or_default()
            .to_string();

        // Read embedded page from 2026 `items` or legacy `tracks`
        let container = val.get("items").or_else(|| val.get("tracks"));
        let embedded_arr = container
            .and_then(|t| t.get("items"))
            .and_then(|i| i.as_array());
        let embedded_raw_len = embedded_arr.map(|a| a.len()).unwrap_or(0);
        let embedded_total = container
            .and_then(|t| t.get("total"))
            .and_then(|v| v.as_u64())
            .unwrap_or(embedded_raw_len as u64) as usize;
        let embedded_next = container
            .and_then(|t| t.get("next"))
            .and_then(|v| v.as_str())
            .map(|s| s.to_string());

        let mut tracks = extract_playlist_entries(embedded_arr, 0);

        // Determine endpoint path ("items" vs legacy "tracks") for remaining pages
        let mut endpoint_kind = if embedded_next
            .as_deref()
            .map(|s| s.contains("/tracks"))
            .unwrap_or(false)
        {
            "tracks"
        } else {
            "items"
        };

        let mut fetched_raw_offset = embedded_raw_len;
        let mut total_expected = embedded_total;

        // 2. If embedded list was empty, fetch page 0 from `/items` (fallback `/tracks`)
        if embedded_raw_len == 0 {
            for kind in ["items", "tracks"] {
                let url = format!(
                    "https://api.spotify.com/v1/playlists/{}/{}?limit=100&offset=0",
                    playlist_id, kind
                );
                if let Ok(r) = self.client().get(&url).bearer_auth(&token).send().await {
                    if r.status().is_success() {
                        if let Ok(page) = r.json::<serde_json::Value>().await {
                            let arr = page.get("items").and_then(|i| i.as_array());
                            let raw_len = arr.map(|a| a.len()).unwrap_or(0);
                            if raw_len > 0 {
                                endpoint_kind = kind;
                                fetched_raw_offset = raw_len;
                                total_expected = page
                                    .get("total")
                                    .and_then(|v| v.as_u64())
                                    .unwrap_or(raw_len as u64)
                                    as usize;
                                tracks = extract_playlist_entries(arr, 0);
                                break;
                            }
                        }
                    }
                }
            }
        }

        // 3. Concurrently paginate ALL remaining pages (4-way parallel batches to respect
        //    Spotify Dev Mode 30s burst rate limits, up to 2000 tracks)
        let cap_total = total_expected.min(2000);
        if fetched_raw_offset < cap_total {
            let page_size = 100usize;
            let mut offsets: Vec<usize> = Vec::new();
            let mut off = fetched_raw_offset;
            while off < cap_total {
                offsets.push(off);
                off += page_size;
            }

            for chunk in offsets.chunks(4) {
                let mut set = tokio::task::JoinSet::new();
                for &page_offset in chunk {
                    let http = self.client();
                    let tok = token.clone();
                    let pid = playlist_id.clone();
                    let kind = endpoint_kind.to_string();
                    set.spawn(async move {
                        let url = format!(
                            "https://api.spotify.com/v1/playlists/{}/{}?limit={}&offset={}",
                            pid, kind, page_size, page_offset
                        );
                        let resp = http.get(&url).bearer_auth(&tok).send().await.ok()?;
                        if !resp.status().is_success() {
                            return None;
                        }
                        let page: serde_json::Value = resp.json().await.ok()?;
                        let arr = page.get("items").and_then(|i| i.as_array());
                        Some(extract_playlist_entries(arr, page_offset))
                    });
                }
                while let Some(res) = set.join_next().await {
                    if let Ok(Some(mut page_tracks)) = res {
                        tracks.append(&mut page_tracks);
                    }
                }
            }
        }

        // 4. Sort newest-added first (`added_at` descending, tie-broken by original position descending)
        tracks.sort_by(|a, b| {
            b.added_at
                .cmp(&a.added_at)
                .then_with(|| b.playlist_position.cmp(&a.playlist_position))
        });

        // Pre-warm newest-first cloud URI & item caches so instant sequential playback / zero-stutter reshuffle takes 0ms!
        let cloud_items: Vec<QueueTrackItem> = tracks
            .iter()
            .filter(|t| !t.is_local && !t.uri.is_empty() && !t.uri.starts_with("spotify:local:"))
            .cloned()
            .collect();
        let cloud_uris: Vec<String> = cloud_items.iter().map(|t| t.uri.clone()).collect();
        if !cloud_uris.is_empty() {
            {
                let mut cache = self.context_tracks_cache.lock().await;
                if cache.len() > 16 {
                    cache.clear();
                }
                cache.insert(uri.clone(), cloud_uris.clone());
            }
            {
                let mut icache = self.context_items_cache.lock().await;
                if icache.len() > 16 {
                    icache.clear();
                }
                icache.insert(uri.clone(), cloud_items);
            }
        }

        // Also update the persistent membership index for free whenever a playlist detail is loaded
        let detail_snapshot_id = val
            .get("snapshot_id")
            .and_then(|v| v.as_str())
            .unwrap_or_default()
            .to_string();
        if !detail_snapshot_id.is_empty() {
            let uri_set: HashSet<String> = cloud_uris.into_iter().collect();
            let mut key_map: HashMap<String, String> = HashMap::new();
            for tr in &tracks {
                if !tr.is_local && !tr.uri.is_empty() && !tr.uri.starts_with("spotify:local:") {
                    if let Some(k) = normalize_track_key(&tr.title, &tr.artist) {
                        key_map.entry(k).or_insert_with(|| tr.uri.clone());
                    }
                }
            }
            {
                let mut idx = self.playlist_index.lock().await;
                idx.insert(
                    playlist_id.clone(),
                    PlaylistIndexEntry {
                        snapshot_id: detail_snapshot_id,
                        uris: uri_set,
                        uri_by_key: key_map,
                        version: PLAYLIST_INDEX_VERSION,
                    },
                );
            }
            self.save_playlist_index().await;
        }

        Ok(PlaylistDetail {
            id: playlist_id,
            uri,
            name,
            owner,
            cover_url,
            tracks,
        })
    }

    pub async fn get_devices(&self) -> Result<Vec<DeviceItem>, String> {
        let token = self.valid_access_token().await?;
        let resp = self
            .client()
            .get("https://api.spotify.com/v1/me/player/devices")
            .bearer_auth(&token)
            .send()
            .await
            .map_err(|e| {
                self.handle_network_err(
                    "get_devices",
                    "https://api.spotify.com/v1/me/player/devices",
                    e,
                )
            })?;
        if !resp.status().is_success() {
            return Err(format!("获取播放设备失败 ({})", resp.status()));
        }
        let val: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
        let mut out = Vec::new();
        if let Some(arr) = val.get("devices").and_then(|d| d.as_array()) {
            for d in arr {
                let id = d
                    .get("id")
                    .and_then(|v| v.as_str())
                    .unwrap_or_default()
                    .to_string();
                if id.is_empty() {
                    continue;
                }
                let name = d
                    .get("name")
                    .and_then(|v| v.as_str())
                    .unwrap_or("Unknown Device")
                    .to_string();
                let device_type = d
                    .get("type")
                    .and_then(|v| v.as_str())
                    .unwrap_or("Computer")
                    .to_string();
                let is_active = d
                    .get("is_active")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false);
                let volume_percent = d
                    .get("volume_percent")
                    .and_then(|v| v.as_u64())
                    .map(|v| v as u32);
                out.push(DeviceItem {
                    id,
                    name,
                    device_type,
                    is_active,
                    volume_percent,
                });
            }
        }
        if let Some(active) = out.iter().find(|d| d.is_active) {
            let mut guard = self.active_device_id.lock().await;
            *guard = Some(active.id.clone());
        }
        Ok(out)
    }

    pub async fn transfer_playback(
        &self,
        device_id: String,
        play: Option<bool>,
    ) -> Result<(), String> {
        if device_id.trim().is_empty() {
            return Err("缺少目标设备 ID".to_string());
        }
        let token = self.valid_access_token().await?;

        // Preserve live playback state seamlessly across Desktop <-> Phone switches:
        // if caller didn't observe local SMTC playing (e.g. audio was on iPhone), verify cloud is_playing.
        let mut should_play = play.unwrap_or(false);
        if !should_play {
            if let Ok(state_resp) = self
                .client()
                .get("https://api.spotify.com/v1/me/player")
                .bearer_auth(&token)
                .send()
                .await
            {
                if state_resp.status().is_success() && state_resp.status().as_u16() != 204 {
                    if let Ok(v) = state_resp.json::<serde_json::Value>().await {
                        if v.get("is_playing").and_then(|x| x.as_bool()) == Some(true) {
                            should_play = true;
                        }
                    }
                }
            }
        }

        let mut last_status = None;
        let mut last_detail = String::new();
        let retry_delays_ms = [450u64, 650, 850, 1050];
        for attempt in 0..=retry_delays_ms.len() {
            let resp = self
                .client()
                .put("https://api.spotify.com/v1/me/player")
                .bearer_auth(&token)
                .json(&serde_json::json!({
                    "device_ids": [&device_id],
                    "play": should_play
                }))
                .send()
                .await
                .map_err(|e| {
                    self.handle_network_err(
                        "transfer_playback",
                        "https://api.spotify.com/v1/me/player",
                        e,
                    )
                })?;
            let status = resp.status();
            if status.is_success() || status.as_u16() == 204 {
                let mut guard = self.active_device_id.lock().await;
                *guard = Some(device_id);
                return Ok(());
            }
            let raw_body = resp.text().await.unwrap_or_default();
            last_detail = extract_spotify_error_msg(&raw_body);
            last_status = Some(status);
            // Retry on 404 (freshly registered Web Playback SDK device still propagating across
            // Spotify Connect REST nodes) and transient 500/502/503/504 server errors.
            if attempt < retry_delays_ms.len()
                && matches!(status.as_u16(), 404 | 500 | 502 | 503 | 504)
            {
                tokio::time::sleep(std::time::Duration::from_millis(retry_delays_ms[attempt])).await;
                continue;
            }
            break;
        }
        self.log_error(
            "transfer_playback",
            &format!(
                "dev={} status={:?} msg={}",
                device_id, last_status, last_detail
            ),
        );
        Err(format!(
            "切换播放设备失败 ({})",
            last_status
                .map(|s| s.to_string())
                .unwrap_or_else(|| "unknown".to_string())
        ))
    }

    /// Plays `[cur_uri, ...queue_uris]` (or native `context_uri` when live) directly on a specific
    /// `device_id` at `position_ms` — used as a zero-queue-loss fallback when Spotify Connect's
    /// `PUT /v1/me/player` transfer returns `500 Server error` on temporary `uris`-only sessions!
    async fn play_handoff_directly_on_device(
        &self,
        device_id: &str,
        fallback_context_uri: Option<String>,
        fallback_uris: Vec<String>,
        fallback_position_ms: Option<u64>,
        shuffle: bool,
        has_live_context: bool,
    ) -> Result<(), String> {
        let token = self.valid_access_token().await?;
        let clean_uris: Vec<String> = fallback_uris
            .into_iter()
            .filter(|u| !u.trim().is_empty() && !u.starts_with("spotify:local:"))
            .take(75)
            .collect();

        let mut tried_context = false;
        let body = if has_live_context {
            if let Some(ctx) = fallback_context_uri
                .as_deref()
                .map(str::trim)
                .filter(|s| s.starts_with("spotify:playlist:") || s.starts_with("spotify:album:"))
            {
                tried_context = true;
                let mut obj = serde_json::json!({ "context_uri": ctx });
                if let Some(cur_u) = clean_uris.first() {
                    obj["offset"] = serde_json::json!({ "uri": cur_u });
                }
                if let Some(pos) = fallback_position_ms.filter(|&ms| ms > 0) {
                    obj["position_ms"] = serde_json::json!(pos);
                }
                obj
            } else if !clean_uris.is_empty() {
                let mut obj = serde_json::json!({
                    "uris": clean_uris,
                    "offset": { "position": 0 }
                });
                if let Some(pos) = fallback_position_ms.filter(|&ms| ms > 0) {
                    obj["position_ms"] = serde_json::json!(pos);
                }
                obj
            } else {
                return Err("缺少可续播的曲目信息".to_string());
            }
        } else if !clean_uris.is_empty() {
            // Extend remaining queue up to 75 tracks from warm RAM pool so queue stays full & never loops 1 track!
            let (pool, _) = self
                .resolve_cached_context_pool_fast(&fallback_context_uri, &clean_uris)
                .await;
            let extended = Self::extend_uris_from_pool(clean_uris.clone(), &pool, shuffle, 75);
            let mut obj = serde_json::json!({
                "uris": extended,
                "offset": { "position": 0 }
            });
            if let Some(pos) = fallback_position_ms.filter(|&ms| ms > 0) {
                obj["position_ms"] = serde_json::json!(pos);
            }
            obj
        } else {
            return Err("缺少可续播的曲目信息".to_string());
        };

        let mut last_status = reqwest::StatusCode::INTERNAL_SERVER_ERROR;
        let mut last_brief = String::new();
        for attempt in 0..3 {
            if attempt > 0 {
                tokio::time::sleep(Duration::from_millis(350 * attempt as u64)).await;
            }
            let (st, brief) = self
                .send_play_request(&token, Some(device_id), Some(&body))
                .await?;
            if st.is_success() || st.as_u16() == 204 {
                let mut guard = self.active_device_id.lock().await;
                *guard = Some(device_id.to_string());
                if tried_context && shuffle {
                    let _ = self.set_shuffle(true).await;
                }
                return Ok(());
            }
            last_status = st;
            last_brief = brief;
            if !matches!(st.as_u16(), 404 | 500 | 502 | 503 | 504) {
                break;
            }
        }
        // Fallback: if `context_uri + offset` failed (e.g. relinked track URI or editorial playlist
        // rejected offset), immediately launch the same track + cached queue via direct `uris`!
        if tried_context && !clean_uris.is_empty() {
            let (pool, _) = self
                .resolve_cached_context_pool_fast(&fallback_context_uri, &clean_uris)
                .await;
            let extended = Self::extend_uris_from_pool(clean_uris, &pool, shuffle, 75);
            let mut uris_body = serde_json::json!({
                "uris": extended,
                "offset": { "position": 0 }
            });
            if let Some(pos) = fallback_position_ms.filter(|&ms| ms > 0) {
                uris_body["position_ms"] = serde_json::json!(pos);
            }
            let (st2, brief2) = self
                .send_play_request(&token, Some(device_id), Some(&uris_body))
                .await?;
            if st2.is_success() || st2.as_u16() == 204 {
                let mut guard = self.active_device_id.lock().await;
                *guard = Some(device_id.to_string());
                return Ok(());
            }
            last_status = st2;
            last_brief = brief2;
        }
        self.log_error(
            "play_handoff_direct",
            &format!("dev={} status={} msg={}", device_id, last_status, last_brief),
        );
        Err(format!("切换播放设备失败 ({})", last_status))
    }

    /// Seamlessly hot-switches active playback from Spotify Desktop (or any other device) to
    /// Cymic's embedded `"Cymic"` Web Playback SDK device: verifies the device actually appears in
    /// `GET /v1/me/player/devices`, uses native transfer for live contexts, and seamlessly falls
    /// back to direct `PUT /play` (preserving full queue & position) if Spotify Connect 500s.
    pub async fn hot_switch_to_builtin(
        &self,
        device_id: Option<String>,
        play: bool,
        fallback_context_uri: Option<String>,
        fallback_uris: Vec<String>,
        fallback_position_ms: Option<u64>,
        shuffle: bool,
        has_live_context: bool,
        force_direct_play: bool,
    ) -> Result<(), String> {
        let hinted = device_id
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string())
            .or(self.builtin_device_id().await);

        let pick_cymic = |devices: Vec<DeviceItem>, hint: &Option<String>| -> Option<String> {
            if let Some(ref h) = hint {
                if let Some(exact) = devices.iter().find(|d| d.id == *h) {
                    return Some(exact.id.clone());
                }
            }
            devices
                .into_iter()
                .find(|d| d.name.eq_ignore_ascii_case("cymic"))
                .map(|d| d.id)
        };

        let mut verified_id = pick_cymic(self.get_devices().await.unwrap_or_default(), &hinted);
        if verified_id.is_none() {
            for _ in 0..15 {
                tokio::time::sleep(Duration::from_millis(400)).await;
                let fresh_hint = self.builtin_device_id().await.or_else(|| hinted.clone());
                if let Some(found) =
                    pick_cymic(self.get_devices().await.unwrap_or_default(), &fresh_hint)
                {
                    verified_id = Some(found);
                    break;
                }
            }
        }

        let Some(target_id) = verified_id.or(hinted) else {
            return Err("内置播放器尚未就绪，请稍候重试".to_string());
        };
        {
            let mut guard = self.builtin_device_id.lock().await;
            *guard = Some(target_id.clone());
        }

        // Cold-start Built-in Play MUST use direct `PUT /v1/me/player/play?device_id={target_id}`
        // instead of `PUT /v1/me/player` (`transfer_playback`), because Spotify Connect's cold
        // transfer onto a fresh Web Playback SDK device often returns 204 while leaving the Widevine
        // audio decoder frozen at the initial position (0 PCM, 0 spectrum, Pause snaps back to start!).
        let has_playable_fallback = !fallback_uris.is_empty()
            || fallback_context_uri
                .as_deref()
                .map(str::trim)
                .is_some_and(|s| s.starts_with("spotify:playlist:") || s.starts_with("spotify:album:"));
        if play && force_direct_play && has_playable_fallback {
            return self
                .play_handoff_directly_on_device(
                    &target_id,
                    fallback_context_uri,
                    fallback_uris,
                    fallback_position_ms,
                    shuffle,
                    has_live_context,
                )
                .await;
        }

        // For `uris`-only sessions, go straight to queue-preserving direct play (avoids Spotify
        // Connect's 500 Server Error & queue wipe on `PUT /v1/me/player` transfer!).
        if play && !has_live_context && !fallback_uris.is_empty() {
            let _ = self.set_shuffle(false).await;
            tokio::time::sleep(Duration::from_millis(120)).await;
            return self
                .play_handoff_directly_on_device(
                    &target_id,
                    fallback_context_uri,
                    fallback_uris,
                    fallback_position_ms,
                    shuffle,
                    false,
                )
                .await;
        }

        match self.transfer_playback(target_id.clone(), Some(play)).await {
            Ok(()) => Ok(()),
            Err(err) if play && !fallback_uris.is_empty() => {
                let _ = err;
                self.play_handoff_directly_on_device(
                    &target_id,
                    fallback_context_uri,
                    fallback_uris,
                    fallback_position_ms,
                    shuffle,
                    has_live_context,
                )
                .await
            }
            Err(err) => Err(err),
        }
    }

    /// Seamlessly hot-switches active playback from Cymic's built-in Web Playback SDK to local
    /// Spotify Desktop: keeps built-in audio streaming while finding (or silently launching minimized)
    /// `Spotify.exe`, waits until Desktop registers on Spotify Connect, and transfers playback
    /// WITHOUT hitting Spotify Connect's 500-error / queue-wipe bug on `uris`-only sessions!
    pub async fn hot_switch_to_desktop(
        &self,
        play: bool,
        exclude_device_id: Option<String>,
        fallback_context_uri: Option<String>,
        fallback_uris: Vec<String>,
        fallback_position_ms: Option<u64>,
        shuffle: bool,
        has_live_context: bool,
    ) -> Result<String, String> {
        let exclude = exclude_device_id
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string());

        let find_desktop = |devices: Vec<DeviceItem>| -> Option<DeviceItem> {
            devices.into_iter().find(|d| {
                let not_excluded = exclude.as_deref() != Some(d.id.as_str());
                let not_cymic_name = !d.name.eq_ignore_ascii_case("cymic");
                not_excluded && not_cymic_name && d.device_type.eq_ignore_ascii_case("computer")
            })
        };

        let mut desktop = find_desktop(self.get_devices().await.unwrap_or_default());

        if desktop.is_none() {
            if !is_spotify_process_running() {
                launch_spotify_minimized()?;
            }
            for _ in 0..25 {
                tokio::time::sleep(Duration::from_millis(400)).await;
                if let Some(found) = find_desktop(self.get_devices().await.unwrap_or_default()) {
                    desktop = Some(found);
                    break;
                }
            }
        }

        let Some(target) = desktop else {
            return Err("未检测到 Spotify 桌面端上线，请稍候手动在设备列表中切换".to_string());
        };

        // Spotify Connect's `PUT /v1/me/player` reliably crashes with `500 Server error` AND wipes
        // the queue down to 1 looping track when transferring a `uris`-only Web Playback SDK session
        // to Desktop. Send queue-preserving `PUT /play?device_id={desktop}` directly in that case!
        if play && !has_live_context && !fallback_uris.is_empty() {
            self.play_handoff_directly_on_device(
                &target.id,
                fallback_context_uri,
                fallback_uris,
                fallback_position_ms,
                shuffle,
                false,
            )
            .await?;
            return Ok(target.name);
        }

        match self.transfer_playback(target.id.clone(), Some(play)).await {
            Ok(()) => Ok(target.name),
            Err(err) if play && !fallback_uris.is_empty() => {
                let _ = err;
                self.play_handoff_directly_on_device(
                    &target.id,
                    fallback_context_uri,
                    fallback_uris,
                    fallback_position_ms,
                    shuffle,
                    has_live_context,
                )
                .await?;
                Ok(target.name)
            }
            Err(err) => Err(err),
        }
    }

    pub async fn create_playlist(
        &self,
        name: String,
        description: String,
        is_public: bool,
        initial_track_uri: Option<String>,
    ) -> Result<PlaylistItem, String> {
        let clean_name = name.trim().to_string();
        if clean_name.is_empty() {
            return Err("请输入歌单名称".to_string());
        }
        let token = self.valid_access_token().await?;
        let resp = self
            .client()
            .post("https://api.spotify.com/v1/me/playlists")
            .bearer_auth(&token)
            .json(&serde_json::json!({
                "name": clean_name,
                "description": description.trim(),
                "public": is_public
            }))
            .send()
            .await
            .map_err(|e| {
                self.handle_network_err(
                    "create_playlist",
                    "https://api.spotify.com/v1/me/playlists",
                    e,
                )
            })?;

        if resp.status().as_u16() == 403 {
            return Err("缺少歌单写入权限，请断开后重新授权一次 Spotify API".to_string());
        }
        if !resp.status().is_success() {
            return Err(format!("新建歌单失败 ({})", resp.status()));
        }

        let val: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
        let id = val
            .get("id")
            .and_then(|v| v.as_str())
            .unwrap_or_default()
            .to_string();
        let uri = val
            .get("uri")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string())
            .unwrap_or_else(|| format!("spotify:playlist:{}", id));
        let owner = val
            .get("owner")
            .and_then(|o| o.get("display_name"))
            .and_then(|v| v.as_str())
            .unwrap_or_default()
            .to_string();

        let mut track_count = 0u32;
        let mut initial_set: HashSet<String> = HashSet::new();
        if let Some(t_uri) = initial_track_uri.filter(|u| !u.trim().is_empty()) {
            if self.add_to_playlist(id.clone(), t_uri.clone()).await.is_ok() {
                track_count = 1;
                initial_set.insert(t_uri);
            }
        }
        let created_snap = val
            .get("snapshot_id")
            .and_then(|v| v.as_str())
            .unwrap_or_default()
            .to_string();
        if !id.is_empty() {
            let mut idx = self.playlist_index.lock().await;
            idx.entry(id.clone())
                .and_modify(|e| {
                    for u in &initial_set {
                        e.uris.insert(u.clone());
                    }
                    if e.snapshot_id.is_empty() && !created_snap.is_empty() {
                        e.snapshot_id = created_snap.clone();
                    }
                })
                .or_insert(PlaylistIndexEntry {
                    snapshot_id: created_snap,
                    uris: initial_set,
                    uri_by_key: HashMap::new(),
                    version: PLAYLIST_INDEX_VERSION,
                });
            drop(idx);
            self.save_playlist_index().await;
        }

        Ok(PlaylistItem {
            id,
            uri,
            name: clean_name,
            owner,
            track_count,
            cover_url: String::new(),
            is_owner: true,
            description: description.trim().to_string(),
            is_public,
        })
    }

    pub async fn add_to_playlist(
        &self,
        playlist_id: String,
        track_uri: String,
    ) -> Result<(), String> {
        if playlist_id.trim().is_empty() || track_uri.trim().is_empty() {
            return Err("缺少歌单或曲目信息".to_string());
        }
        let token = self.valid_access_token().await?;
        let body = serde_json::json!({ "uris": [track_uri] });

        // Try 2026 `/items` endpoint first, fall back to `/tracks`
        let mut last_status = reqwest::StatusCode::BAD_REQUEST;
        for suffix in ["items", "tracks"] {
            let url = format!(
                "https://api.spotify.com/v1/playlists/{}/{}",
                playlist_id, suffix
            );
            let resp = self
                .client()
                .post(&url)
                .bearer_auth(&token)
                .json(&body)
                .send()
                .await
                .map_err(|e| self.handle_network_err("add_to_playlist", &url, e))?;
            last_status = resp.status();
            if last_status.is_success() {
                let new_snap = resp
                    .json::<serde_json::Value>()
                    .await
                    .ok()
                    .and_then(|v| v.get("snapshot_id").and_then(|s| s.as_str()).map(|s| s.to_string()));
                {
                    let key = format!("spotify:playlist:{}", playlist_id);
                    self.context_tracks_cache.lock().await.remove(&key);
                    self.context_items_cache.lock().await.remove(&key);
                }
                {
                    let mut idx = self.playlist_index.lock().await;
                    if let Some(entry) = idx.get_mut(&playlist_id) {
                        entry.uris.insert(track_uri.clone());
                        if let Some(ref snap) = new_snap {
                            entry.snapshot_id = snap.clone();
                        }
                    }
                }
                if let Some(ref snap) = new_snap {
                    let mut snaps = self.playlist_snapshots.lock().await;
                    if let Some(meta) = snaps.1.iter_mut().find(|m| m.id == playlist_id) {
                        meta.snapshot_id = snap.clone();
                        meta.track_count = meta.track_count.saturating_add(1);
                    }
                }
                self.save_playlist_index().await;
                return Ok(());
            }
            if last_status.as_u16() == 403 {
                return Err("缺少歌单写入权限，请断开后重新授权一次 Spotify API".to_string());
            }
        }
        Err(format!("加入歌单失败 ({})", last_status))
    }

    pub async fn remove_from_playlist(
        &self,
        playlist_id: String,
        track_uri: String,
        track_title: Option<String>,
        track_artist: Option<String>,
    ) -> Result<(), String> {
        if playlist_id.trim().is_empty() || track_uri.trim().is_empty() {
            return Err("缺少歌单或曲目信息".to_string());
        }
        if playlist_id == "__liked__" {
            let track_id = track_uri
                .strip_prefix("spotify:track:")
                .unwrap_or(track_uri.as_str());
            self.toggle_like(track_id, false).await?;
            self.context_tracks_cache
                .lock()
                .await
                .remove("spotify:collection:tracks");
            self.context_items_cache
                .lock()
                .await
                .remove("spotify:collection:tracks");
            return Ok(());
        }

        // Resolve alternate release URI (e.g. Single vs Album edition) stored inside this playlist
        let fallback_key = match (track_title.as_deref(), track_artist.as_deref()) {
            (Some(t), Some(a)) => normalize_track_key(t, a),
            _ => None,
        };
        let mut effective_uri = track_uri.clone();
        {
            let idx = self.playlist_index.lock().await;
            if let Some(entry) = idx.get(&playlist_id) {
                if !entry.uris.contains(&effective_uri) {
                    if let Some(ref k) = fallback_key {
                        if let Some(mapped) = entry.uri_by_key.get(k) {
                            effective_uri = mapped.clone();
                        }
                    }
                }
            }
        }

        let token = self.valid_access_token().await?;
        let mut last_status = reqwest::StatusCode::BAD_REQUEST;
        for (suffix, body) in [
            ("items", serde_json::json!({ "items": [{ "uri": effective_uri }] })),
            ("tracks", serde_json::json!({ "tracks": [{ "uri": effective_uri }] })),
        ] {
            let url = format!(
                "https://api.spotify.com/v1/playlists/{}/{}",
                playlist_id, suffix
            );
            let resp = self
                .client()
                .delete(&url)
                .bearer_auth(&token)
                .json(&body)
                .send()
                .await
                .map_err(|e| self.handle_network_err("remove_from_playlist", &url, e))?;
            last_status = resp.status();
            if last_status.is_success() {
                let new_snap = resp
                    .json::<serde_json::Value>()
                    .await
                    .ok()
                    .and_then(|v| v.get("snapshot_id").and_then(|s| s.as_str()).map(|s| s.to_string()));
                {
                    let key = format!("spotify:playlist:{}", playlist_id);
                    self.context_tracks_cache.lock().await.remove(&key);
                    self.context_items_cache.lock().await.remove(&key);
                }
                {
                    let mut idx = self.playlist_index.lock().await;
                    if let Some(entry) = idx.get_mut(&playlist_id) {
                        entry.uris.remove(&track_uri);
                        entry.uris.remove(&effective_uri);
                        if let Some(ref k) = fallback_key {
                            entry.uri_by_key.remove(k);
                        }
                        entry.uri_by_key.retain(|_, v| v != &effective_uri && v != &track_uri);
                        if let Some(ref snap) = new_snap {
                            entry.snapshot_id = snap.clone();
                        }
                    }
                }
                if let Some(ref snap) = new_snap {
                    let mut snaps = self.playlist_snapshots.lock().await;
                    if let Some(meta) = snaps.1.iter_mut().find(|m| m.id == playlist_id) {
                        meta.snapshot_id = snap.clone();
                        meta.track_count = meta.track_count.saturating_sub(1);
                    }
                }
                self.save_playlist_index().await;
                return Ok(());
            }
            if last_status.as_u16() == 403 {
                return Err("缺少歌单编辑权限，请重连 Spotify".to_string());
            }
        }
        Err(format!("移出歌单失败 ({})", last_status))
    }

    pub async fn check_tracks_liked(&self, track_ids: Vec<String>) -> Result<Vec<bool>, String> {
        let clean: Vec<String> = track_ids
            .into_iter()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .take(50)
            .collect();
        if clean.is_empty() {
            return Ok(Vec::new());
        }
        let token = self.valid_access_token().await?;
        let url = format!(
            "https://api.spotify.com/v1/me/tracks/contains?ids={}",
            urlencoding::encode(&clean.join(","))
        );
        let resp = self
            .client()
            .get(&url)
            .bearer_auth(&token)
            .send()
            .await
            .map_err(|e| self.handle_network_err("check_tracks_liked", &url, e))?;
        if !resp.status().is_success() {
            return Ok(vec![false; clean.len()]);
        }
        let flags: Vec<bool> = resp.json().await.unwrap_or_else(|_| vec![false; clean.len()]);
        Ok(flags)
    }

    /// Instant batch check: returns `true` for each track that already exists in ANY user playlist
    /// (checked in <0.2ms against the in-memory v2 `playlist_index` by URI or normalized `title|artist`)
    /// OR in the user's Liked Songs (single batch `/v1/me/tracks/contains` call).
    pub async fn check_tracks_saved_anywhere(
        &self,
        probes: Vec<TrackSavedProbe>,
    ) -> Result<Vec<bool>, String> {
        if probes.is_empty() {
            return Ok(Vec::new());
        }
        let mut out = vec![false; probes.len()];

        // 1. Check all indexed user playlists in memory (0 network calls)
        {
            let idx = self.playlist_index.lock().await;
            if !idx.is_empty() {
                for (i, p) in probes.iter().enumerate() {
                    let uri = if !p.uri.trim().is_empty() {
                        p.uri.trim().to_string()
                    } else if !p.id.trim().is_empty() {
                        format!("spotify:track:{}", p.id.trim())
                    } else {
                        String::new()
                    };
                    let key = normalize_track_key(&p.title, &p.artist);
                    let in_any = idx.values().any(|entry| {
                        (!uri.is_empty() && entry.uris.contains(&uri))
                            || key
                                .as_ref()
                                .is_some_and(|k| entry.uri_by_key.contains_key(k))
                    });
                    if in_any {
                        out[i] = true;
                    }
                }
            }
        }

        // 2. For tracks not yet matched in playlists, batch-check Liked Songs in 1 single API call
        let mut need_idx: Vec<usize> = Vec::new();
        let mut need_ids: Vec<String> = Vec::new();
        for (i, p) in probes.iter().enumerate() {
            if out[i] {
                continue;
            }
            let tid = if !p.id.trim().is_empty() {
                p.id.trim().to_string()
            } else if let Some(stripped) = p.uri.trim().strip_prefix("spotify:track:") {
                stripped.to_string()
            } else {
                String::new()
            };
            if !tid.is_empty() && need_ids.len() < 50 {
                need_idx.push(i);
                need_ids.push(tid);
            }
        }
        if !need_ids.is_empty() && self.rate_limit_remaining_secs("liked").await.is_none() {
            if let Ok(liked_flags) = self.check_tracks_liked(need_ids).await {
                for (j, flag) in liked_flags.into_iter().enumerate() {
                    if flag {
                        if let Some(&orig_i) = need_idx.get(j) {
                            out[orig_i] = true;
                        }
                    }
                }
            }
        }

        Ok(out)
    }

    /// Snapshot-cached multi-playlist membership lookup:
    /// Returns ALL user playlist IDs that contain `track_uri` (excluding `__liked__`).
    /// - Warm hits (unchanged `snapshot_id`s) resolve in < 2ms with ZERO playlist-page API calls.
    /// - Cold / changed playlists are incrementally synced using lightweight `fields` projections
    ///   with a 4-way concurrency semaphore, automatic `/items` -> `/tracks` fallback, and disk persistence.
    pub async fn find_playlists_containing_track(
        &self,
        track_uri_raw: String,
        track_title: Option<String>,
        track_artist: Option<String>,
    ) -> Result<Vec<String>, String> {
        let trimmed = track_uri_raw.trim();
        let target_uri = if trimmed.is_empty() || trimmed.starts_with("spotify:local:") {
            String::new()
        } else if trimmed.starts_with("spotify:track:") {
            trimmed.to_string()
        } else {
            format!("spotify:track:{}", trimmed)
        };
        let target_key = match (track_title.as_deref(), track_artist.as_deref()) {
            (Some(t), Some(a)) => normalize_track_key(t, a),
            _ => None,
        };
        if target_uri.is_empty() && target_key.is_none() {
            return Ok(Vec::new());
        }

        // Single-flight guard so rapid track clicks share one incremental index sync
        let _sync_guard = self.index_sync_lock.lock().await;

        // Refresh playlist snapshot list if empty or older than 5 minutes (aligned with Library cache;
        // add/remove mutations already update snapshot_id in memory immediately -> <2ms warm lookup!)
        let mut snapshots = {
            let g = self.playlist_snapshots.lock().await;
            if !g.1.is_empty() && now_unix().saturating_sub(g.0) <= 300 {
                g.1.clone()
            } else {
                Vec::new()
            }
        };
        if snapshots.is_empty() {
            let _ = self.get_user_playlists().await?;
            snapshots = self.playlist_snapshots.lock().await.1.clone();
        }
        if snapshots.is_empty() {
            return Ok(Vec::new());
        }

        // Determine which playlists need indexing (missing, schema upgraded, or snapshot_id changed)
        let stale: Vec<PlaylistSnapshotMeta> = {
            let idx = self.playlist_index.lock().await;
            snapshots
                .iter()
                .filter(|meta| {
                    if meta.id.is_empty() || meta.id == "__liked__" {
                        return false;
                    }
                    match idx.get(&meta.id) {
                        Some(entry) => {
                            entry.version < PLAYLIST_INDEX_VERSION
                                || (!meta.snapshot_id.is_empty()
                                    && entry.snapshot_id != meta.snapshot_id)
                        }
                        None => true,
                    }
                })
                .cloned()
                .collect()
        };

        if !stale.is_empty() {
            let token = self.valid_access_token().await?;
            let sem = Arc::new(Semaphore::new(4));
            let mut set = tokio::task::JoinSet::new();

            for meta in stale {
                let http = self.client();
                let tok = token.clone();
                let sem_cl = Arc::clone(&sem);
                set.spawn(async move {
                    let fetched = fetch_playlist_uri_set(&http, &tok, &meta, &sem_cl).await;
                    (meta.id, meta.snapshot_id, fetched)
                });
            }

            let mut dirty = false;
            let active_ids: HashSet<String> = snapshots.iter().map(|m| m.id.clone()).collect();
            while let Some(res) = set.join_next().await {
                if let Ok((pl_id, snap_id, Some((uri_set, key_map)))) = res {
                    let mut idx = self.playlist_index.lock().await;
                    idx.insert(
                        pl_id,
                        PlaylistIndexEntry {
                            snapshot_id: snap_id,
                            uris: uri_set,
                            uri_by_key: key_map,
                            version: PLAYLIST_INDEX_VERSION,
                        },
                    );
                    dirty = true;
                }
            }
            // Prune deleted/unfollowed playlists from local index
            {
                let mut idx = self.playlist_index.lock().await;
                let before = idx.len();
                idx.retain(|k, _| active_ids.contains(k));
                if idx.len() != before {
                    dirty = true;
                }
            }
            if dirty {
                self.save_playlist_index().await;
            }
        }

        let idx = self.playlist_index.lock().await;
        let mut matched = Vec::new();
        for meta in &snapshots {
            if let Some(entry) = idx.get(&meta.id) {
                let by_uri = !target_uri.is_empty() && entry.uris.contains(&target_uri);
                let by_key = target_key
                    .as_ref()
                    .map(|k| entry.uri_by_key.contains_key(k))
                    .unwrap_or(false);
                if by_uri || by_key {
                    matched.push(meta.id.clone());
                }
            }
        }
        Ok(matched)
    }

    pub async fn get_recently_played(&self) -> Result<Vec<QueueTrackItem>, String> {
        let recent_url = "https://api.spotify.com/v1/me/player/recently-played?limit=30";
        let resp = self.get_with_retry("get_recently_played", recent_url).await?;
        if resp.status().as_u16() == 403 {
            let _ = self
                .format_and_log_http_err("get_recently_played", recent_url, "读取最近播放受限", resp)
                .await;
            return Err("NEED_REAUTH_RECENT".to_string());
        }
        if !resp.status().is_success() {
            return Err(self
                .format_and_log_http_err("get_recently_played", recent_url, "读取最近播放失败", resp)
                .await);
        }
        let val: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
        let mut out = Vec::new();
        let mut last_id = String::new();
        if let Some(arr) = val.get("items").and_then(|i| i.as_array()) {
            for entry in arr {
                if let Some(tr) = entry.get("track").filter(|v| v.is_object()) {
                    let mut item = parse_track_item_compact(tr);
                    if item.id.is_empty() || item.id == last_id {
                        continue;
                    }
                    last_id = item.id.clone();
                    item.added_at = entry
                        .get("played_at")
                        .and_then(|v| v.as_str())
                        .unwrap_or_default()
                        .to_string();
                    item.context_uri = entry
                        .get("context")
                        .and_then(|c| c.get("uri"))
                        .and_then(|v| v.as_str())
                        .unwrap_or_default()
                        .to_string();
                    out.push(item);
                }
            }
        }
        Ok(out)
    }

    pub async fn search_catalog(&self, query: String) -> Result<SearchResultPayload, String> {
        let q = query.trim();
        if q.is_empty() {
            return Ok(SearchResultPayload {
                tracks: Vec::new(),
                artists: Vec::new(),
                albums: Vec::new(),
            });
        }
        // Spotify Feb 2026 Web API caps `/v1/search` `limit` at 10 (values > 10 return 400 Bad Request)
        let url = format!(
            "https://api.spotify.com/v1/search?q={}&type=track,artist,album&limit=10",
            urlencoding::encode(q)
        );
        let resp = self.get_with_retry("search_catalog", &url).await?;
        if !resp.status().is_success() {
            return Err(self
                .format_and_log_http_err("search_catalog", &url, "搜索失败", resp)
                .await);
        }
        let val: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;

        let mut tracks = Vec::new();
        if let Some(arr) = val
            .get("tracks")
            .and_then(|t| t.get("items"))
            .and_then(|i| i.as_array())
        {
            for item in arr {
                let parsed = parse_track_item_compact(item);
                if !parsed.id.is_empty() {
                    tracks.push(parsed);
                }
            }
        }

        let mut artists = Vec::new();
        if let Some(arr) = val
            .get("artists")
            .and_then(|a| a.get("items"))
            .and_then(|i| i.as_array())
        {
            for item in arr.iter().take(10) {
                let id = item.get("id").and_then(|v| v.as_str()).unwrap_or_default().to_string();
                let name = item.get("name").and_then(|v| v.as_str()).unwrap_or_default().to_string();
                if id.is_empty() || name.is_empty() {
                    continue;
                }
                let uri = item
                    .get("uri")
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string())
                    .unwrap_or_else(|| format!("spotify:artist:{}", id));
                let image_url = item
                    .get("images")
                    .and_then(|imgs| imgs.as_array())
                    .and_then(|a| a.get(1).or_else(|| a.first()))
                    .and_then(|img| img.get("url"))
                    .and_then(|u| u.as_str())
                    .unwrap_or_default()
                    .to_string();
                artists.push(SearchArtistItem {
                    id,
                    uri,
                    name,
                    image_url,
                });
            }
        }

        let mut albums = Vec::new();
        if let Some(arr) = val
            .get("albums")
            .and_then(|a| a.get("items"))
            .and_then(|i| i.as_array())
        {
            for item in arr.iter().take(10) {
                let id = item.get("id").and_then(|v| v.as_str()).unwrap_or_default().to_string();
                let name = item.get("name").and_then(|v| v.as_str()).unwrap_or_default().to_string();
                if id.is_empty() || name.is_empty() {
                    continue;
                }
                let uri = item
                    .get("uri")
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string())
                    .unwrap_or_else(|| format!("spotify:album:{}", id));
                let release_date = item
                    .get("release_date")
                    .and_then(|v| v.as_str())
                    .unwrap_or_default()
                    .to_string();
                let album_type = item
                    .get("album_type")
                    .and_then(|v| v.as_str())
                    .unwrap_or("album")
                    .to_string();
                let cover_url = item
                    .get("images")
                    .and_then(|imgs| imgs.as_array())
                    .and_then(|a| a.get(1).or_else(|| a.first()))
                    .and_then(|img| img.get("url"))
                    .and_then(|u| u.as_str())
                    .unwrap_or_default()
                    .to_string();
                let total_tracks = item
                    .get("total_tracks")
                    .and_then(|v| v.as_u64())
                    .map(|n| n as u32);
                albums.push(ArtistReleaseItem {
                    id,
                    uri,
                    name,
                    release_date,
                    album_type,
                    cover_url,
                    total_tracks,
                });
            }
        }

        Ok(SearchResultPayload {
            tracks,
            artists,
            albums,
        })
    }

    async fn get_liked_songs_detail(&self, token: &str) -> Result<PlaylistDetail, String> {
        let first_url = "https://api.spotify.com/v1/me/tracks?limit=50&offset=0";
        let first_resp = self.get_with_retry("get_liked_songs", first_url).await?;
        if first_resp.status().as_u16() == 403 {
            let _ = self
                .format_and_log_http_err("get_liked_songs", first_url, "读取已点赞受限", first_resp)
                .await;
            return Err("缺少喜欢曲库读取权限，请重连 Spotify".to_string());
        }
        if !first_resp.status().is_success() {
            return Err(self
                .format_and_log_http_err("get_liked_songs", first_url, "读取已点赞失败", first_resp)
                .await);
        }
        let first_val: serde_json::Value = first_resp.json().await.map_err(|e| e.to_string())?;
        let total = first_val
            .get("total")
            .and_then(|v| v.as_u64())
            .unwrap_or(0) as usize;
        let mut tracks = extract_playlist_entries(
            first_val.get("items").and_then(|i| i.as_array()),
            0,
        );

        // Fetch up to 5 more pages (300 newest liked tracks total) concurrently
        let max_fetch = total.min(300);
        let mut handles = Vec::new();
        let mut offset = 50usize;
        while offset < max_fetch {
            let http = self.client();
            let tok = token.to_string();
            let off = offset;
            handles.push(tokio::spawn(async move {
                let url = format!(
                    "https://api.spotify.com/v1/me/tracks?limit=50&offset={}",
                    off
                );
                let resp = http.get(&url).bearer_auth(&tok).send().await.ok()?;
                if !resp.status().is_success() {
                    return None;
                }
                let val: serde_json::Value = resp.json().await.ok()?;
                Some((
                    off,
                    extract_playlist_entries(val.get("items").and_then(|i| i.as_array()), off),
                ))
            }));
            offset += 50;
        }

        let mut pages: Vec<(usize, Vec<QueueTrackItem>)> = Vec::new();
        for h in handles {
            if let Ok(Some(page)) = h.await {
                pages.push(page);
            }
        }
        pages.sort_by_key(|(off, _)| *off);
        for (_, mut page_tracks) in pages {
            tracks.append(&mut page_tracks);
        }

        let cloud_items: Vec<QueueTrackItem> = tracks
            .iter()
            .filter(|t| !t.is_local && !t.uri.is_empty() && !t.uri.starts_with("spotify:local:"))
            .cloned()
            .collect();
        let cloud_uris: Vec<String> = cloud_items.iter().map(|t| t.uri.clone()).collect();
        if !cloud_uris.is_empty() {
            self.context_tracks_cache
                .lock()
                .await
                .insert("spotify:collection:tracks".to_string(), cloud_uris);
            self.context_items_cache
                .lock()
                .await
                .insert("spotify:collection:tracks".to_string(), cloud_items);
        }

        let is_zh = self
            .accept_lang
            .read()
            .map(|g| g.to_ascii_lowercase().starts_with("zh"))
            .unwrap_or(true);

        Ok(PlaylistDetail {
            id: "__liked__".to_string(),
            uri: "spotify:collection:tracks".to_string(),
            name: if is_zh {
                "已点赞".to_string()
            } else {
                "Liked".to_string()
            },
            owner: "Spotify".to_string(),
            cover_url: String::new(),
            tracks,
        })
    }
}

fn normalize_track_token(s: &str) -> String {
    let trimmed = s.trim();
    let lower = trimmed.to_lowercase();
    let mut base = lower.as_str();
    for sep in [
        " - remaster",
        " (remaster",
        " - 20",
        " (feat.",
        " (with ",
        " [",
    ] {
        if let Some(idx) = base.find(sep) {
            if idx > 1 {
                base = base[..idx].trim();
            }
        }
    }
    base.chars()
        .filter(|c| c.is_alphanumeric())
        .collect()
}

fn normalize_track_key(title: &str, artist: &str) -> Option<String> {
    let t = normalize_track_token(title);
    let primary_artist = artist
        .split([',', '&', '、', '/', ';'])
        .next()
        .unwrap_or(artist);
    let a = normalize_track_token(primary_artist);
    if t.is_empty() || a.is_empty() {
        None
    } else {
        Some(format!("{}|{}", t, a))
    }
}

fn extract_uris_from_page(
    val: &serde_json::Value,
    out_uris: &mut HashSet<String>,
    out_keys: &mut HashMap<String, String>,
) -> usize {
    let Some(items) = val.get("items").and_then(|i| i.as_array()) else {
        return 0;
    };
    for entry in items {
        let candidate = entry
            .get("item")
            .filter(|v| v.is_object())
            .or_else(|| entry.get("track").filter(|v| v.is_object()));
        if let Some(tr) = candidate {
            let resolved_uri = tr
                .get("uri")
                .and_then(|v| v.as_str())
                .filter(|s| !s.is_empty())
                .map(|s| s.to_string())
                .or_else(|| {
                    tr.get("id")
                        .and_then(|v| v.as_str())
                        .filter(|s| !s.is_empty())
                        .map(|id| format!("spotify:track:{}", id))
                });
            if let Some(ref uri) = resolved_uri {
                if !uri.starts_with("spotify:local:") {
                    out_uris.insert(uri.clone());
                    let name = tr.get("name").and_then(|v| v.as_str()).unwrap_or("");
                    let artist = tr
                        .get("artists")
                        .and_then(|a| a.as_array())
                        .and_then(|arr| arr.first())
                        .and_then(|art| art.get("name"))
                        .and_then(|n| n.as_str())
                        .unwrap_or("");
                    if let Some(k) = normalize_track_key(name, artist) {
                        out_keys.entry(k).or_insert_with(|| uri.clone());
                    }
                }
            }
            if let Some(linked) = tr
                .get("linked_from")
                .and_then(|l| l.get("uri"))
                .and_then(|v| v.as_str())
                .filter(|s| !s.is_empty() && !s.starts_with("spotify:local:"))
            {
                out_uris.insert(linked.to_string());
            }
        }
    }
    items.len()
}

async fn fetch_uri_page_with_retry(
    http: &reqwest::Client,
    token: &str,
    url: &str,
    sem: &Arc<Semaphore>,
) -> Result<Option<serde_json::Value>, u16> {
    for attempt in 0..2 {
        let _permit = sem.acquire().await.map_err(|_| 500u16)?;
        let resp = http.get(url).bearer_auth(token).send().await.map_err(|_| 500u16)?;
        let code = resp.status().as_u16();
        if code == 429 && attempt == 0 {
            let wait_sec = resp
                .headers()
                .get("retry-after")
                .and_then(|v| v.to_str().ok())
                .and_then(|s| s.parse::<u64>().ok())
                .unwrap_or(1)
                .clamp(1, 3);
            drop(_permit);
            tokio::time::sleep(Duration::from_secs(wait_sec)).await;
            continue;
        }
        if code == 403 || code == 404 {
            return Err(code);
        }
        if !resp.status().is_success() {
            return Ok(None);
        }
        let val = resp.json::<serde_json::Value>().await.ok();
        return Ok(val);
    }
    Ok(None)
}

async fn fetch_playlist_uri_set(
    http: &reqwest::Client,
    token: &str,
    meta: &PlaylistSnapshotMeta,
    sem: &Arc<Semaphore>,
) -> Option<(HashSet<String>, HashMap<String, String>)> {
    let mut uris = HashSet::new();
    let mut uri_by_key = HashMap::new();
    if meta.track_count == 0 {
        return Some((uris, uri_by_key));
    }

    let fields = "items(item(uri,id,name,artists(name),linked_from(uri)),track(uri,id,name,artists(name),linked_from(uri))),total";
    let mut endpoint_kind: Option<&str> = None;
    let mut use_fields = true;
    let mut total_expected = meta.track_count as usize;
    let mut first_raw_len = 0usize;

    // Probe page 0: try lightweight `fields` first on `/items` then `/tracks`, fallback without `fields`
    for &(kind, with_fields) in &[
        ("items", true),
        ("tracks", true),
        ("items", false),
        ("tracks", false),
    ] {
        let url = if with_fields {
            format!(
                "https://api.spotify.com/v1/playlists/{}/{}?limit=100&offset=0&fields={}",
                meta.id,
                kind,
                urlencoding::encode(fields)
            )
        } else {
            format!(
                "https://api.spotify.com/v1/playlists/{}/{}?limit=100&offset=0",
                meta.id, kind
            )
        };
        match fetch_uri_page_with_retry(http, token, &url, sem).await {
            Err(403) | Err(404) => {
                // Restricted/editorial playlist: cache empty set under its snapshot_id to avoid re-probing
                return Some((HashSet::new(), HashMap::new()));
            }
            Ok(Some(val)) => {
                let before = uris.len();
                let raw_len = extract_uris_from_page(&val, &mut uris, &mut uri_by_key);
                let reported_total = val
                    .get("total")
                    .and_then(|v| v.as_u64())
                    .map(|n| n as usize)
                    .unwrap_or(total_expected);
                // Accept if we extracted URIs or the playlist genuinely has 0 items
                if uris.len() > before || raw_len == 0 || reported_total == 0 {
                    endpoint_kind = Some(kind);
                    use_fields = with_fields;
                    total_expected = reported_total;
                    first_raw_len = raw_len;
                    break;
                }
            }
            _ => continue,
        }
    }

    let Some(kind) = endpoint_kind else {
        return None;
    };

    // Paginate remaining pages (cap 2000 tracks per playlist, bounded by global 4-way semaphore)
    let cap_total = total_expected.min(2000);
    if first_raw_len > 0 && first_raw_len < cap_total {
        let mut set = tokio::task::JoinSet::new();
        let mut off = first_raw_len;
        while off < cap_total {
            let page_off = off;
            let http_cl = http.clone();
            let tok_cl = token.to_string();
            let pid = meta.id.clone();
            let sem_cl = Arc::clone(sem);
            let k = kind.to_string();
            let url = if use_fields {
                format!(
                    "https://api.spotify.com/v1/playlists/{}/{}?limit=100&offset={}&fields={}",
                    pid,
                    k,
                    page_off,
                    urlencoding::encode(fields)
                )
            } else {
                format!(
                    "https://api.spotify.com/v1/playlists/{}/{}?limit=100&offset={}",
                    pid, k, page_off
                )
            };
            set.spawn(async move {
                let mut page_uris = HashSet::new();
                let mut page_keys = HashMap::new();
                if let Ok(Some(val)) = fetch_uri_page_with_retry(&http_cl, &tok_cl, &url, &sem_cl).await {
                    extract_uris_from_page(&val, &mut page_uris, &mut page_keys);
                }
                (page_uris, page_keys)
            });
            off += 100;
        }
        while let Some(res) = set.join_next().await {
            if let Ok((page_uris, page_keys)) = res {
                uris.extend(page_uris);
                for (k, v) in page_keys {
                    uri_by_key.entry(k).or_insert(v);
                }
            }
        }
    }

    Some((uris, uri_by_key))
}

fn extract_playlist_entries(
    arr: Option<&Vec<serde_json::Value>>,
    base_offset: usize,
) -> Vec<QueueTrackItem> {
    let mut tracks = Vec::new();
    let Some(items) = arr else { return tracks };
    for (idx, entry) in items.iter().enumerate() {
        let raw_pos = (base_offset + idx) as u32;
        let entry_is_local = entry
            .get("is_local")
            .and_then(|v| v.as_bool())
            .unwrap_or(false);
        let added_at = entry
            .get("added_at")
            .and_then(|v| v.as_str())
            .unwrap_or_default()
            .to_string();

        // Spotify 2026 uses `item`; legacy schema uses `track`
        let candidate = entry
            .get("item")
            .filter(|v| v.is_object())
            .or_else(|| entry.get("track").filter(|v| v.is_object()));
        if let Some(tr) = candidate {
            let mut item = parse_track_item(tr);
            if entry_is_local || item.uri.starts_with("spotify:local:") {
                item.is_local = true;
            }
            item.added_at = added_at;
            item.playlist_position = Some(raw_pos);
            tracks.push(item);
        }
    }
    tracks
}

fn parse_track_artists(item: &serde_json::Value) -> Vec<TrackArtistRef> {
    item.get("artists")
        .and_then(|a| a.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|x| {
                    let id = x
                        .get("id")
                        .and_then(|v| v.as_str())
                        .unwrap_or_default()
                        .trim()
                        .to_string();
                    let name = x
                        .get("name")
                        .and_then(|v| v.as_str())
                        .unwrap_or_default()
                        .trim()
                        .to_string();
                    if id.is_empty() || name.is_empty() {
                        None
                    } else {
                        Some(TrackArtistRef { id, name })
                    }
                })
                .collect::<Vec<_>>()
        })
        .unwrap_or_default()
}

fn parse_track_item_compact(item: &serde_json::Value) -> QueueTrackItem {
    let mut tr = parse_track_item(item);
    if let Some(small_url) = item
        .get("album")
        .and_then(|a| a.get("images"))
        .and_then(|imgs| imgs.as_array())
        .and_then(|arr| arr.last().or_else(|| arr.first()))
        .and_then(|img| img.get("url"))
        .and_then(|u| u.as_str())
    {
        tr.cover_url = small_url.to_string();
    }
    tr
}

fn parse_track_item(item: &serde_json::Value) -> QueueTrackItem {
    let id = item
        .get("id")
        .and_then(|v| v.as_str())
        .unwrap_or_default()
        .to_string();
    let uri = item
        .get("uri")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
        .unwrap_or_else(|| {
            if id.is_empty() {
                String::new()
            } else {
                format!("spotify:track:{}", id)
            }
        });
    let is_local = item
        .get("is_local")
        .and_then(|v| v.as_bool())
        .unwrap_or(false)
        || uri.starts_with("spotify:local:");
    let title = item
        .get("name")
        .and_then(|v| v.as_str())
        .unwrap_or("Unknown")
        .to_string();
    let artist = item
        .get("artists")
        .and_then(|a| a.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|x| x.get("name").and_then(|n| n.as_str()))
                .collect::<Vec<_>>()
                .join(", ")
        })
        .unwrap_or_default();
    let artists = parse_track_artists(item);
    let artist_id = artists.first().map(|a| a.id.clone()).unwrap_or_default();
    let album = item
        .get("album")
        .and_then(|a| a.get("name"))
        .and_then(|n| n.as_str())
        .unwrap_or_default()
        .to_string();
    let album_id = item
        .get("album")
        .and_then(|a| a.get("id"))
        .and_then(|n| n.as_str())
        .unwrap_or_default()
        .to_string();
    let images_arr = item
        .get("album")
        .and_then(|a| a.get("images"))
        .and_then(|imgs| imgs.as_array());
    let cover_url = images_arr
        .and_then(|arr| arr.get(1).or_else(|| arr.first()))
        .and_then(|img| img.get("url"))
        .and_then(|u| u.as_str())
        .unwrap_or_default()
        .to_string();
    let hd_cover_url = images_arr
        .and_then(|arr| arr.first())
        .and_then(|img| img.get("url"))
        .and_then(|u| u.as_str())
        .unwrap_or_default()
        .to_string();
    let duration_sec = item
        .get("duration_ms")
        .and_then(|d| d.as_f64())
        .unwrap_or(0.0)
        / 1000.0;

    QueueTrackItem {
        id,
        uri,
        title,
        artist,
        artist_id,
        artists,
        album,
        album_id,
        cover_url,
        hd_cover_url,
        duration_sec,
        is_local,
        added_at: String::new(),
        context_uri: String::new(),
        playlist_position: None,
    }
}

/// Locate local Spotify executable on Windows (standard installer + Microsoft Store alias).
pub fn find_spotify_exe() -> Option<PathBuf> {
    if let Ok(appdata) = std::env::var("APPDATA") {
        let p = PathBuf::from(appdata).join("Spotify").join("Spotify.exe");
        if p.exists() {
            return Some(p);
        }
    }
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        let p1 = PathBuf::from(&local).join("Spotify").join("Spotify.exe");
        if p1.exists() {
            return Some(p1);
        }
        let p2 = PathBuf::from(&local)
            .join("Microsoft")
            .join("WindowsApps")
            .join("Spotify.exe");
        if p2.exists() {
            return Some(p2);
        }
    }
    None
}

/// Check if Spotify.exe is already running (avoids spawning a second instance that might restore its window).
pub fn is_spotify_process_running() -> bool {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        if let Ok(out) = std::process::Command::new("tasklist")
            .args(["/FI", "IMAGENAME eq Spotify.exe", "/NH"])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
        {
            let stdout = String::from_utf8_lossy(&out.stdout);
            return stdout.to_ascii_lowercase().contains("spotify.exe");
        }
    }
    false
}

/// Silently launch Spotify Desktop minimized so it registers with Spotify Connect without popping up a window.
pub fn launch_spotify_minimized() -> Result<(), String> {
    let exe = find_spotify_exe()
        .ok_or_else(|| "未在本机找到 Spotify 客户端，请先安装或手动打开 Spotify".to_string())?;
    std::process::Command::new(exe)
        .arg("--minimized")
        .spawn()
        .map_err(|e| format!("后台启动 Spotify 失败: {}", e))?;
    Ok(())
}

async fn wait_for_oauth_code(listener: TcpListener) -> Result<String, String> {
    let (mut socket, _) = listener
        .accept()
        .await
        .map_err(|e| format!("接收授权回调失败: {}", e))?;

    let mut buf = [0u8; 4096];
    let n = socket.read(&mut buf).await.unwrap_or(0);
    let req_str = String::from_utf8_lossy(&buf[..n]);

    // Parse GET /callback?code=XXXX HTTP/1.1
    let first_line = req_str.lines().next().unwrap_or("");
    let path_and_query = first_line.split_whitespace().nth(1).unwrap_or("");
    let query = path_and_query.split_once('?').map(|(_, q)| q).unwrap_or("");

    let mut code: Option<String> = None;
    let mut err_msg: Option<String> = None;
    for pair in query.split('&') {
        if let Some((k, v)) = pair.split_once('=') {
            if k == "code" {
                code = Some(urlencoding::decode(v).unwrap_or_default().into_owned());
            } else if k == "error" {
                err_msg = Some(v.to_string());
            }
        }
    }

    let html = if code.is_some() {
        "<html><body style='background:#09090b;color:#f4f4f5;font-family:Segoe UI,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0'><div><h2>Cymic 授权成功</h2><p style='color:#a1a1aa'>可以关闭此页面，返回桌面灵动岛使用完整队列与随机/循环控制。</p></div></body></html>"
    } else {
        "<html><body style='background:#09090b;color:#fca5a5;font-family:Segoe UI,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0'><div><h2>授权未完成</h2><p>请返回 Cymic 重试。</p></div></body></html>"
    };

    let response = format!(
        "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
        html.len(),
        html
    );
    let _ = socket.write_all(response.as_bytes()).await;
    let _ = socket.flush().await;

    if let Some(c) = code {
        Ok(c)
    } else {
        Err(format!(
            "Spotify 授权被取消或失败: {}",
            err_msg.unwrap_or_else(|| "unknown".into())
        ))
    }
}
