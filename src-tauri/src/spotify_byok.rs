use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
use rand::RngCore;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::path::PathBuf;
use std::sync::Arc;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;
use tokio::sync::Mutex;

pub const REDIRECT_URI: &str = "http://127.0.0.1:43821/callback";
const SCOPES: &str =
    "user-read-playback-state user-modify-playback-state user-read-currently-playing user-library-read user-library-modify playlist-read-private playlist-read-collaborative playlist-modify-private playlist-modify-public";

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
struct StoredAuth {
    client_id: String,
    access_token: String,
    refresh_token: String,
    expires_at_unix: u64,
}

#[derive(Debug, Clone, Serialize)]
pub struct ByokStatus {
    pub connected: bool,
    pub client_id: String,
    pub redirect_uri: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct QueueTrackItem {
    pub id: String,
    pub uri: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub cover_url: String,
    pub duration_sec: f64,
    pub is_local: bool,
    pub added_at: String,
    pub playlist_position: Option<u32>,
}

#[derive(Debug, Clone, Serialize)]
pub struct SpotifyExtraState {
    pub track_id: Option<String>,
    pub track_uri: Option<String>,
    pub hd_cover_url: Option<String>,
    pub artist_id: Option<String>,
    pub album_id: Option<String>,
    pub album_uri: Option<String>,
    pub shuffle: bool,
    pub repeat_mode: String,
    pub is_liked: bool,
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
}

#[derive(Debug, Clone, Serialize)]
pub struct ArtistDetail {
    pub id: String,
    pub uri: String,
    pub name: String,
    pub image_url: String,
    pub genres: Vec<String>,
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
    pub duration_sec: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct AlbumDetail {
    pub id: String,
    pub uri: String,
    pub name: String,
    pub artist: String,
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

#[derive(Debug, Deserialize)]
struct TokenResponse {
    access_token: String,
    refresh_token: Option<String>,
    expires_in: u64,
}

pub struct SpotifyByokClient {
    config_path: PathBuf,
    http: reqwest::Client,
    auth: Arc<Mutex<StoredAuth>>,
}

fn now_unix() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

impl SpotifyByokClient {
    pub fn new(config_dir: PathBuf) -> Self {
        let _ = std::fs::create_dir_all(&config_dir);
        let config_path = config_dir.join("spotify_byok.json");
        let loaded = std::fs::read_to_string(&config_path)
            .ok()
            .and_then(|s| serde_json::from_str::<StoredAuth>(&s).ok())
            .unwrap_or_default();

        let mut default_headers = reqwest::header::HeaderMap::new();
        default_headers.insert(
            reqwest::header::ACCEPT_LANGUAGE,
            reqwest::header::HeaderValue::from_static("zh-CN,zh-HK;q=0.9,zh;q=0.8"),
        );

        let http = reqwest::Client::builder()
            .default_headers(default_headers)
            .timeout(Duration::from_secs(10))
            .build()
            .unwrap_or_default();

        Self {
            config_path,
            http,
            auth: Arc::new(Mutex::new(loaded)),
        }
    }

    async fn save(&self, auth: &StoredAuth) {
        if let Ok(json) = serde_json::to_string_pretty(auth) {
            let _ = std::fs::write(&self.config_path, json);
        }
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
        };
        self.save(&guard).await;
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
            .http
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
            .map_err(|e| format!("换取 Token 网络错误: {}", e))?;

        if !resp.status().is_success() {
            let body = resp.text().await.unwrap_or_default();
            return Err(format!("Spotify 授权换取 Token 失败: {}", body));
        }

        let token: TokenResponse = resp
            .json()
            .await
            .map_err(|e| format!("解析 Token 失败: {}", e))?;

        let mut guard = self.auth.lock().await;
        *guard = StoredAuth {
            client_id: client_id.clone(),
            access_token: token.access_token,
            refresh_token: token.refresh_token.unwrap_or_default(),
            expires_at_unix: now_unix() + token.expires_in.saturating_sub(60),
        };
        self.save(&guard).await;

        Ok(ByokStatus {
            connected: true,
            client_id,
            redirect_uri: REDIRECT_URI.to_string(),
        })
    }

    async fn valid_access_token(&self) -> Result<String, String> {
        let mut guard = self.auth.lock().await;
        if guard.client_id.is_empty()
            || (guard.access_token.is_empty() && guard.refresh_token.is_empty())
        {
            return Err("未连接 Spotify API".to_string());
        }

        if !guard.access_token.is_empty() && now_unix() < guard.expires_at_unix {
            return Ok(guard.access_token.clone());
        }

        if guard.refresh_token.is_empty() {
            return Err("登录已过期，请重新授权 Spotify".to_string());
        }

        let resp = self
            .http
            .post("https://accounts.spotify.com/api/token")
            .form(&[
                ("client_id", guard.client_id.as_str()),
                ("grant_type", "refresh_token"),
                ("refresh_token", guard.refresh_token.as_str()),
            ])
            .send()
            .await
            .map_err(|e| format!("刷新 Token 失败: {}", e))?;

        if !resp.status().is_success() {
            return Err("Spotify Token 刷新失败，请重新连接".to_string());
        }

        let token: TokenResponse = resp
            .json()
            .await
            .map_err(|e| format!("解析刷新 Token 失败: {}", e))?;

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

    pub async fn is_connected(&self) -> bool {
        let guard = self.auth.lock().await;
        !guard.refresh_token.is_empty() || !guard.access_token.is_empty()
    }

    pub async fn set_shuffle(&self, active: bool) -> Result<(), String> {
        let token = self.valid_access_token().await?;
        let url = format!(
            "https://api.spotify.com/v1/me/player/shuffle?state={}",
            if active { "true" } else { "false" }
        );
        let resp = self
            .http
            .put(&url)
            .bearer_auth(token)
            .header("Content-Length", "0")
            .send()
            .await
            .map_err(|e| e.to_string())?;
        if resp.status().is_success() || resp.status().as_u16() == 204 {
            Ok(())
        } else {
            Err(format!("Spotify 随机播放切换失败 ({})", resp.status()))
        }
    }

    pub async fn set_repeat(&self, mode: &str) -> Result<(), String> {
        let token = self.valid_access_token().await?;
        let valid_mode = match mode {
            "track" => "track",
            "context" => "context",
            _ => "off",
        };
        let url = format!(
            "https://api.spotify.com/v1/me/player/repeat?state={}",
            valid_mode
        );
        let resp = self
            .http
            .put(&url)
            .bearer_auth(token)
            .header("Content-Length", "0")
            .send()
            .await
            .map_err(|e| e.to_string())?;
        if resp.status().is_success() || resp.status().as_u16() == 204 {
            Ok(())
        } else {
            Err(format!("Spotify 循环模式切换失败 ({})", resp.status()))
        }
    }

    pub async fn get_extra_state(&self) -> Result<SpotifyExtraState, String> {
        let token = self.valid_access_token().await?;
        let resp = self
            .http
            .get("https://api.spotify.com/v1/me/player")
            .bearer_auth(&token)
            .send()
            .await
            .map_err(|e| e.to_string())?;

        if resp.status().as_u16() == 204 {
            return Ok(SpotifyExtraState {
                track_id: None,
                track_uri: None,
                hd_cover_url: None,
                artist_id: None,
                album_id: None,
                album_uri: None,
                shuffle: false,
                repeat_mode: "off".to_string(),
                is_liked: false,
            });
        }
        if !resp.status().is_success() {
            return Err(format!("读取 Spotify 播放状态失败 ({})", resp.status()));
        }

        let val: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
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
        let hd_cover_url = item
            .and_then(|i| i.get("album"))
            .and_then(|a| a.get("images"))
            .and_then(|imgs| imgs.as_array())
            .and_then(|arr| arr.first())
            .and_then(|img| img.get("url"))
            .and_then(|u| u.as_str())
            .map(|s| s.to_string());
        let artist_id = item
            .and_then(|i| i.get("artists"))
            .and_then(|a| a.as_array())
            .and_then(|arr| arr.first())
            .and_then(|art| art.get("id"))
            .and_then(|id| id.as_str())
            .map(|s| s.to_string());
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

        let mut is_liked = false;
        if let Some(ref tid) = track_id {
            if let Ok(r) = self
                .http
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
            hd_cover_url,
            artist_id,
            album_id,
            album_uri,
            shuffle,
            repeat_mode,
            is_liked,
        })
    }

    pub async fn toggle_like(&self, track_id: &str, like: bool) -> Result<bool, String> {
        let token = self.valid_access_token().await?;
        let url = format!("https://api.spotify.com/v1/me/tracks?ids={}", track_id);
        let req = if like {
            self.http.put(&url)
        } else {
            self.http.delete(&url)
        };
        let resp = req
            .bearer_auth(token)
            .header("Content-Length", "0")
            .send()
            .await
            .map_err(|e| e.to_string())?;
        if resp.status().is_success() {
            Ok(like)
        } else {
            Err(format!("收藏操作失败 ({})", resp.status()))
        }
    }

    pub async fn get_queue(&self) -> Result<Vec<QueueTrackItem>, String> {
        let token = self.valid_access_token().await?;
        let resp = self
            .http
            .get("https://api.spotify.com/v1/me/player/queue")
            .bearer_auth(token)
            .send()
            .await
            .map_err(|e| e.to_string())?;

        if !resp.status().is_success() {
            return Err(format!("获取播放队列失败 ({})", resp.status()));
        }

        let val: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
        let items = val
            .get("queue")
            .and_then(|q| q.as_array())
            .cloned()
            .unwrap_or_default();

        let mut out = Vec::new();
        for item in items.into_iter().take(20) {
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
            let album = item
                .get("album")
                .and_then(|a| a.get("name"))
                .and_then(|n| n.as_str())
                .unwrap_or_default()
                .to_string();
            let cover_url = item
                .get("album")
                .and_then(|a| a.get("images"))
                .and_then(|imgs| imgs.as_array())
                .and_then(|arr| arr.last().or_else(|| arr.first()))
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

            out.push(QueueTrackItem {
                id,
                uri,
                title,
                artist,
                album,
                cover_url,
                duration_sec,
                is_local,
                added_at: String::new(),
                playlist_position: None,
            });
        }
        Ok(out)
    }

    pub async fn play_uris(&self, uris: Vec<String>) -> Result<(), String> {
        let valid: Vec<String> = uris.into_iter().filter(|u| !u.is_empty()).take(25).collect();
        if valid.is_empty() {
            return Err("缺少可播放的曲目 URI".to_string());
        }
        let token = self.valid_access_token().await?;
        let resp = self
            .http
            .put("https://api.spotify.com/v1/me/player/play")
            .bearer_auth(token)
            .json(&serde_json::json!({ "uris": valid }))
            .send()
            .await
            .map_err(|e| e.to_string())?;
        if resp.status().is_success() || resp.status().as_u16() == 204 {
            Ok(())
        } else {
            Err(format!("切换曲目失败 ({})", resp.status()))
        }
    }

    pub async fn play_context(
        &self,
        context_uri: String,
        offset_position: Option<u32>,
        offset_uri: Option<String>,
    ) -> Result<(), String> {
        if context_uri.trim().is_empty() {
            return Err("缺少上下文 URI".to_string());
        }
        let token = self.valid_access_token().await?;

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
            return Err(
                "Spotify API 不支持远程播放本地导入曲目，请在 Spotify 客户端中直接播放".to_string(),
            );
        }

        // Prefer offset.uri for cloud tracks: immune to sorting, local files, or unavailable items!
        let body = if let Some(u) = clean_uri {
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

        let resp = self
            .http
            .put("https://api.spotify.com/v1/me/player/play")
            .bearer_auth(token)
            .json(&body)
            .send()
            .await
            .map_err(|e| e.to_string())?;
        if resp.status().is_success() || resp.status().as_u16() == 204 {
            Ok(())
        } else {
            Err(format!("播放上下文失败 ({})", resp.status()))
        }
    }

    pub async fn get_artist_detail(
        &self,
        artist_id: String,
        artist_name_hint: String,
    ) -> Result<ArtistDetail, String> {
        let token = self.valid_access_token().await?;

        // 1. Core artist profile
        let artist_resp = self
            .http
            .get(format!("https://api.spotify.com/v1/artists/{}", artist_id))
            .bearer_auth(&token)
            .send()
            .await
            .map_err(|e| e.to_string())?;
        if !artist_resp.status().is_success() {
            return Err(format!("读取歌手信息失败 ({})", artist_resp.status()));
        }
        let a_val: serde_json::Value = artist_resp.json().await.map_err(|e| e.to_string())?;
        let name = a_val
            .get("name")
            .and_then(|v| v.as_str())
            .unwrap_or(&artist_name_hint)
            .to_string();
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

        // 2. Top tracks (try /top-tracks first; fall back to /search if 2026 Dev Mode restricts top-tracks)
        let mut top_tracks: Vec<QueueTrackItem> = Vec::new();
        if let Ok(tt_resp) = self
            .http
            .get(format!(
                "https://api.spotify.com/v1/artists/{}/top-tracks",
                artist_id
            ))
            .bearer_auth(&token)
            .send()
            .await
        {
            if tt_resp.status().is_success() {
                if let Ok(tt_val) = tt_resp.json::<serde_json::Value>().await {
                    if let Some(arr) = tt_val.get("tracks").and_then(|t| t.as_array()) {
                        for item in arr.iter().take(8) {
                            top_tracks.push(parse_track_item(item));
                        }
                    }
                }
            }
        }

        if top_tracks.is_empty() && !name.is_empty() {
            let query = format!("artist:\"{}\"", name);
            let search_url = format!(
                "https://api.spotify.com/v1/search?q={}&type=track&limit=8",
                urlencoding::encode(&query)
            );
            if let Ok(s_resp) = self.http.get(&search_url).bearer_auth(&token).send().await {
                if s_resp.status().is_success() {
                    if let Ok(s_val) = s_resp.json::<serde_json::Value>().await {
                        if let Some(arr) = s_val
                            .get("tracks")
                            .and_then(|t| t.get("items"))
                            .and_then(|i| i.as_array())
                        {
                            for item in arr.iter().take(8) {
                                top_tracks.push(parse_track_item(item));
                            }
                        }
                    }
                }
            }
        }

        // 3. Recent albums & singles
        let mut releases: Vec<ArtistReleaseItem> = Vec::new();
        if let Ok(rel_resp) = self
            .http
            .get(format!(
                "https://api.spotify.com/v1/artists/{}/albums?include_groups=album,single&limit=8",
                artist_id
            ))
            .bearer_auth(&token)
            .send()
            .await
        {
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
                            releases.push(ArtistReleaseItem {
                                id: rid,
                                uri: ruri,
                                name: rname,
                                release_date,
                                album_type,
                                cover_url,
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
            top_tracks,
            releases,
        })
    }

    pub async fn get_album_detail(&self, album_id: String) -> Result<AlbumDetail, String> {
        let token = self.valid_access_token().await?;
        let resp = self
            .http
            .get(format!("https://api.spotify.com/v1/albums/{}", album_id))
            .bearer_auth(&token)
            .send()
            .await
            .map_err(|e| e.to_string())?;
        if !resp.status().is_success() {
            return Err(format!("读取专辑信息失败 ({})", resp.status()));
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
                    duration_sec,
                });
            }
        }

        Ok(AlbumDetail {
            id: album_id,
            uri,
            name,
            artist,
            release_date,
            total_tracks,
            cover_url,
            tracks,
        })
    }

    pub async fn get_user_playlists(&self) -> Result<Vec<PlaylistItem>, String> {
        let token = self.valid_access_token().await?;
        let mut out = Vec::new();
        let mut next_url = Some("https://api.spotify.com/v1/me/playlists?limit=50".to_string());
        let mut pages = 0u32;

        while let Some(url) = next_url.take() {
            if pages >= 4 {
                break;
            }
            pages += 1;

            let resp = self
                .http
                .get(&url)
                .bearer_auth(&token)
                .send()
                .await
                .map_err(|e| e.to_string())?;
            if resp.status().as_u16() == 403 {
                return Err("缺少歌单读取权限，请断开后重新授权一次 Spotify API".to_string());
            }
            if !resp.status().is_success() {
                if out.is_empty() {
                    return Err(format!("读取个人歌单失败 ({})", resp.status()));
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
                    out.push(PlaylistItem {
                        id,
                        uri,
                        name,
                        owner,
                        track_count,
                        cover_url,
                    });
                }
            }
            next_url = val
                .get("next")
                .and_then(|v| v.as_str())
                .filter(|s| !s.is_empty())
                .map(|s| s.to_string());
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
        let offset = (known_total as usize).saturating_sub(100);
        for kind in ["items", "tracks"] {
            let url = format!(
                "https://api.spotify.com/v1/playlists/{}/{}?limit=100&offset={}",
                playlist_id, kind, offset
            );
            if let Ok(r) = self.http.get(&url).bearer_auth(&token).send().await {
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

        // 1. Fetch playlist metadata + first embedded page
        let meta_resp = self
            .http
            .get(format!("https://api.spotify.com/v1/playlists/{}", playlist_id))
            .bearer_auth(&token)
            .send()
            .await
            .map_err(|e| e.to_string())?;
        if meta_resp.status().as_u16() == 403 {
            return Err("缺少歌单读取权限或该歌单受限，请断开重连一次授权".to_string());
        }
        if !meta_resp.status().is_success() {
            return Err(format!("读取歌单失败 ({})", meta_resp.status()));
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
                if let Ok(r) = self.http.get(&url).bearer_auth(&token).send().await {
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

        // 3. Concurrently paginate ALL remaining pages (8-way parallel batches, up to 2000 tracks)
        let cap_total = total_expected.min(2000);
        if fetched_raw_offset < cap_total {
            let page_size = 100usize;
            let mut offsets: Vec<usize> = Vec::new();
            let mut off = fetched_raw_offset;
            while off < cap_total {
                offsets.push(off);
                off += page_size;
            }

            for chunk in offsets.chunks(8) {
                let mut set = tokio::task::JoinSet::new();
                for &page_offset in chunk {
                    let http = self.http.clone();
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
            .http
            .get("https://api.spotify.com/v1/me/player/devices")
            .bearer_auth(&token)
            .send()
            .await
            .map_err(|e| e.to_string())?;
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
        Ok(out)
    }

    pub async fn transfer_playback(&self, device_id: String) -> Result<(), String> {
        if device_id.trim().is_empty() {
            return Err("缺少目标设备 ID".to_string());
        }
        let token = self.valid_access_token().await?;
        let resp = self
            .http
            .put("https://api.spotify.com/v1/me/player")
            .bearer_auth(&token)
            .json(&serde_json::json!({
                "device_ids": [device_id],
                "play": false
            }))
            .send()
            .await
            .map_err(|e| e.to_string())?;
        if resp.status().is_success() || resp.status().as_u16() == 204 {
            Ok(())
        } else {
            Err(format!("切换播放设备失败 ({})", resp.status()))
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
            .http
            .post("https://api.spotify.com/v1/me/playlists")
            .bearer_auth(&token)
            .json(&serde_json::json!({
                "name": clean_name,
                "description": description.trim(),
                "public": is_public
            }))
            .send()
            .await
            .map_err(|e| e.to_string())?;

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
        if let Some(t_uri) = initial_track_uri.filter(|u| !u.trim().is_empty()) {
            if self.add_to_playlist(id.clone(), t_uri).await.is_ok() {
                track_count = 1;
            }
        }

        Ok(PlaylistItem {
            id,
            uri,
            name: clean_name,
            owner,
            track_count,
            cover_url: String::new(),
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
                .http
                .post(&url)
                .bearer_auth(&token)
                .json(&body)
                .send()
                .await
                .map_err(|e| e.to_string())?;
            last_status = resp.status();
            if last_status.is_success() {
                return Ok(());
            }
            if last_status.as_u16() == 403 {
                return Err("缺少歌单写入权限，请断开后重新授权一次 Spotify API".to_string());
            }
        }
        Err(format!("加入歌单失败 ({})", last_status))
    }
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
    let album = item
        .get("album")
        .and_then(|a| a.get("name"))
        .and_then(|n| n.as_str())
        .unwrap_or_default()
        .to_string();
    let cover_url = item
        .get("album")
        .and_then(|a| a.get("images"))
        .and_then(|imgs| imgs.as_array())
        .and_then(|arr| arr.get(1).or_else(|| arr.first()))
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
        album,
        cover_url,
        duration_sec,
        is_local,
        added_at: String::new(),
        playlist_position: None,
    }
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
        "<html><body style='background:#09090b;color:#f4f4f5;font-family:Segoe UI,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0'><div><h2>Pulse Island 授权成功</h2><p style='color:#a1a1aa'>可以关闭此页面，返回顶部灵动岛使用完整队列与随机/循环控制。</p></div></body></html>"
    } else {
        "<html><body style='background:#09090b;color:#fca5a5;font-family:Segoe UI,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0'><div><h2>授权未完成</h2><p>请返回 Pulse Island 重试。</p></div></body></html>"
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
