use crate::net_proxy::{self, ProxySnapshot};
use base64::{engine::general_purpose::STANDARD as BASE64_STD, Engine as _};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Mutex, RwLock};
use std::time::{Duration, Instant};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LyricLineItem {
    pub time_sec: f64,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LyricsResult {
    pub synced: bool,
    pub instrumental: bool,
    pub lines: Vec<LyricLineItem>,
    pub source: String,
}

#[derive(Debug, Clone, Deserialize)]
struct LrclibRecord {
    id: Option<i64>,
    #[serde(rename = "trackName")]
    track_name: Option<String>,
    #[serde(rename = "artistName")]
    artist_name: Option<String>,
    #[serde(rename = "albumName")]
    album_name: Option<String>,
    duration: Option<f64>,
    instrumental: Option<bool>,
    #[serde(rename = "syncedLyrics")]
    synced_lyrics: Option<String>,
    #[serde(rename = "plainLyrics")]
    plain_lyrics: Option<String>,
}

#[derive(Debug, Deserialize)]
struct KugouSearchResp {
    #[serde(default)]
    candidates: Vec<KugouCandidate>,
}

#[derive(Debug, Deserialize)]
struct KugouCandidate {
    #[serde(default)]
    id: String,
    #[serde(default)]
    accesskey: String,
    #[serde(default)]
    song: String,
    #[serde(default)]
    singer: String,
    #[serde(default)]
    duration: i64,
    #[serde(default)]
    score: i64,
}

#[derive(Debug, Deserialize)]
struct KugouDownloadResp {
    #[serde(default)]
    content: String,
}

#[derive(Debug, Deserialize)]
struct NeteaseSearchResp {
    result: Option<NeteaseSearchResult>,
}

#[derive(Debug, Deserialize)]
struct NeteaseSearchResult {
    #[serde(default)]
    songs: Vec<NeteaseSong>,
}

#[derive(Debug, Deserialize)]
struct NeteaseSong {
    id: i64,
    #[serde(default)]
    name: String,
    #[serde(default)]
    duration: i64,
    #[serde(default)]
    artists: Vec<NeteaseArtist>,
}

#[derive(Debug, Deserialize)]
struct NeteaseArtist {
    #[serde(default)]
    name: String,
}

#[derive(Debug, Deserialize)]
struct NeteaseLyricResp {
    lrc: Option<NeteaseLyricBody>,
}

#[derive(Debug, Deserialize)]
struct NeteaseLyricBody {
    #[serde(default)]
    lyric: String,
}

struct CachedLyricsClient {
    client: reqwest::Client,
    proxy: ProxySnapshot,
    checked_at: Instant,
}

pub struct LyricsCache {
    http_inner: RwLock<Option<CachedLyricsClient>>,
    cache: Mutex<HashMap<String, LyricsResult>>,
    disk_dir: Option<PathBuf>,
}

fn build_lyrics_http(proxy: &ProxySnapshot) -> reqwest::Client {
    let builder = reqwest::Client::builder()
        .user_agent("Cymic/1.0.11 (desktop acoustic companion)")
        .timeout(Duration::from_secs(5));
    net_proxy::apply_proxy_snapshot(builder, proxy)
        .build()
        .unwrap_or_default()
}

impl LyricsCache {
    pub fn new(config_dir: Option<PathBuf>) -> Self {
        let disk_dir = config_dir.map(|d| d.join("lyrics_cache"));
        if let Some(ref dir) = disk_dir {
            let _ = std::fs::create_dir_all(dir);
        }

        Self {
            http_inner: RwLock::new(None),
            cache: Mutex::new(HashMap::new()),
            disk_dir,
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
            let built = build_lyrics_http(&fresh_proxy);
            *guard = Some(CachedLyricsClient {
                client: built.clone(),
                proxy: fresh_proxy,
                checked_at: Instant::now(),
            });
            return built;
        }
        build_lyrics_http(&fresh_proxy)
    }

    pub async fn fetch(
        &self,
        title: &str,
        artist: &str,
        album: &str,
        duration_sec: f64,
    ) -> LyricsResult {
        // Quick heuristic for explicitly labeled instrumental tracks
        if looks_explicitly_instrumental(title) {
            return LyricsResult {
                synced: false,
                instrumental: true,
                lines: Vec::new(),
                source: "纯音乐".to_string(),
            };
        }

        let key = build_cache_key(title, artist, duration_sec);

        // Tier 0a: In-memory cache
        if let Ok(guard) = self.cache.lock() {
            if let Some(hit) = guard.get(&key) {
                return hit.clone();
            }
        }

        // Tier 0b: Persistent local disk cache (synced LRC & verified instrumentals)
        if let Some(hit) = self.read_disk_cache(&key) {
            self.insert_mem_cache(key, hit.clone());
            return hit;
        }

        // Composite 3-source waterfall: LRCLIB -> Kugou -> NetEase -> Plain fallback
        let res = self.query_composite(title, artist, album, duration_sec).await;

        // Only persist high-confidence synced or instrumental results to disk so transient
        // misses or plain-text fallbacks can recover when providers improve.
        if res.synced || res.instrumental {
            self.write_disk_cache(&key, &res);
        }
        self.insert_mem_cache(key, res.clone());
        res
    }

    fn insert_mem_cache(&self, key: String, val: LyricsResult) {
        if let Ok(mut guard) = self.cache.lock() {
            if guard.len() > 200 {
                guard.clear();
            }
            guard.insert(key, val);
        }
    }

    fn disk_path_for(&self, key: &str) -> Option<PathBuf> {
        let dir = self.disk_dir.as_ref()?;
        let mut hasher = Sha256::new();
        hasher.update(key.as_bytes());
        let digest = hasher.finalize();
        let mut hex = String::with_capacity(24);
        for b in &digest[..12] {
            use std::fmt::Write;
            let _ = write!(&mut hex, "{:02x}", b);
        }
        Some(dir.join(format!("{}.json", hex)))
    }

    fn read_disk_cache(&self, key: &str) -> Option<LyricsResult> {
        let path = self.disk_path_for(key)?;
        let raw = std::fs::read_to_string(path).ok()?;
        let parsed: LyricsResult = serde_json::from_str(&raw).ok()?;
        if parsed.synced && !parsed.lines.is_empty() {
            return Some(parsed);
        }
        if parsed.instrumental {
            return Some(parsed);
        }
        None
    }

    fn write_disk_cache(&self, key: &str, val: &LyricsResult) {
        let Some(path) = self.disk_path_for(key) else {
            return;
        };
        if let Some(parent) = path.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        if let Ok(json) = serde_json::to_string(val) {
            let _ = std::fs::write(path, json);
        }
    }

    async fn query_composite(
        &self,
        title: &str,
        artist: &str,
        album: &str,
        duration_sec: f64,
    ) -> LyricsResult {
        let clean_title = strip_remaster_suffix(title);
        let simp_title = trad_to_simp(&clean_title);
        let simp_artist = trad_to_simp(artist.trim());
        let simp_album = trad_to_simp(album.trim());

        let mut plain_fallback: Option<LyricsResult> = None;

        // Tier 1: LRCLIB (primary — fast & accurate for Western/international & mainstream tracks)
        match self
            .query_lrclib(
                &clean_title,
                artist.trim(),
                album.trim(),
                &simp_title,
                &simp_artist,
                &simp_album,
                duration_sec,
            )
            .await
        {
            TierOutcome::Definitive(res) => return res,
            TierOutcome::PlainFallback(plain) => plain_fallback = Some(plain),
            TierOutcome::Miss => {}
        }

        // Tier 2: Kugou Public Lyrics API (near-100% synced C-Pop / Cantopop / JVR coverage)
        if let Some(res) = self
            .query_kugou(&simp_title, &simp_artist, duration_sec)
            .await
        {
            return res;
        }

        // Tier 3: NetEase Public Lyrics API (fills Indie / J-Pop / K-Pop / ACG synced gaps)
        match self
            .query_netease(&simp_title, &simp_artist, duration_sec)
            .await
        {
            TierOutcome::Definitive(res) => return res,
            TierOutcome::PlainFallback(plain) => {
                if plain_fallback.is_none() {
                    plain_fallback = Some(plain);
                }
            }
            TierOutcome::Miss => {}
        }

        // Final fallback: return held plain lyrics if any tier provided them
        if let Some(plain) = plain_fallback {
            return plain;
        }

        LyricsResult {
            synced: false,
            instrumental: false,
            lines: Vec::new(),
            source: "未匹配".to_string(),
        }
    }

    async fn query_lrclib(
        &self,
        clean_title: &str,
        artist: &str,
        album: &str,
        simp_title: &str,
        simp_artist: &str,
        simp_album: &str,
        duration_sec: f64,
    ) -> TierOutcome {
        let dur_int = duration_sec.round() as i64;
        let has_trad_diff = simp_title != clean_title || simp_artist != artist;
        let mut plain_fallback: Option<LyricsResult> = None;
        let mut marked_instrumental = false;
        let mut synced_candidates: Vec<(LrclibRecord, Vec<LyricLineItem>, bool)> = Vec::new();
        let mut seen_ids: Vec<i64> = Vec::new();

        fn push_record(
            rec: LrclibRecord,
            from_exact_get: bool,
            seen_ids: &mut Vec<i64>,
            synced_candidates: &mut Vec<(LrclibRecord, Vec<LyricLineItem>, bool)>,
            marked_instrumental: &mut bool,
            plain_fallback: &mut Option<LyricsResult>,
        ) {
            if let Some(id) = rec.id {
                if seen_ids.contains(&id) {
                    if from_exact_get {
                        if let Some(slot) = synced_candidates
                            .iter_mut()
                            .find(|(r, _, _)| r.id == Some(id))
                        {
                            slot.2 = true;
                        }
                    }
                    return;
                }
                seen_ids.push(id);
            }
            if rec.instrumental == Some(true) {
                *marked_instrumental = true;
                return;
            }
            if let Some(ref synced) = rec.synced_lyrics {
                let lines = parse_lrc(synced);
                if !lines.is_empty() {
                    synced_candidates.push((rec, lines, from_exact_get));
                    return;
                }
            }
            if plain_fallback.is_none() {
                if let Some(parsed) = record_to_result(&rec) {
                    if !parsed.synced {
                        *plain_fallback = Some(parsed);
                    }
                }
            }
        }

        // Run exact /api/get AND /api/search concurrently (zero added round-trip latency) so a
        // single drifted user upload in /api/get is cross-checked against multi-record consensus.
        let (exact_orig, search_orig) = self
            .lrclib_get_and_search(clean_title, artist, album, dur_int)
            .await;

        if let Some(rec) = exact_orig {
            let dur_ok = duration_sec <= 15.0
                || rec
                    .duration
                    .map(|d| d <= 1.0 || (d - duration_sec).abs() <= 10.0)
                    .unwrap_or(true);
            if dur_ok {
                push_record(
                    rec,
                    true,
                    &mut seen_ids,
                    &mut synced_candidates,
                    &mut marked_instrumental,
                    &mut plain_fallback,
                );
            }
        }
        for rec in search_orig {
            if is_strict_match_fields(
                clean_title,
                artist,
                duration_sec,
                rec.track_name.as_deref().unwrap_or(""),
                rec.artist_name.as_deref().unwrap_or(""),
                rec.duration,
            ) {
                push_record(
                    rec,
                    false,
                    &mut seen_ids,
                    &mut synced_candidates,
                    &mut marked_instrumental,
                    &mut plain_fallback,
                );
            }
        }

        // Simplified Chinese retry when input has Traditional chars and no synced hits yet
        if has_trad_diff && synced_candidates.is_empty() {
            let (exact_simp, search_simp) = self
                .lrclib_get_and_search(simp_title, simp_artist, simp_album, dur_int)
                .await;
            if let Some(rec) = exact_simp {
                let dur_ok = duration_sec <= 15.0
                    || rec
                        .duration
                        .map(|d| d <= 1.0 || (d - duration_sec).abs() <= 10.0)
                        .unwrap_or(true);
                if dur_ok {
                    push_record(
                        rec,
                        true,
                        &mut seen_ids,
                        &mut synced_candidates,
                        &mut marked_instrumental,
                        &mut plain_fallback,
                    );
                }
            }
            for rec in search_simp {
                if is_strict_match_fields(
                    clean_title,
                    artist,
                    duration_sec,
                    rec.track_name.as_deref().unwrap_or(""),
                    rec.artist_name.as_deref().unwrap_or(""),
                    rec.duration,
                ) {
                    push_record(
                        rec,
                        false,
                        &mut seen_ids,
                        &mut synced_candidates,
                        &mut marked_instrumental,
                        &mut plain_fallback,
                    );
                }
            }
        }

        if let Some(best_lines) = pick_best_synced_lrclib(&synced_candidates, album, duration_sec) {
            return TierOutcome::Definitive(LyricsResult {
                synced: true,
                instrumental: false,
                lines: best_lines,
                source: "LRCLIB".to_string(),
            });
        }

        if marked_instrumental && plain_fallback.is_none() {
            return TierOutcome::Definitive(LyricsResult {
                synced: false,
                instrumental: true,
                lines: Vec::new(),
                source: "LRCLIB".to_string(),
            });
        }

        match plain_fallback {
            Some(p) => TierOutcome::PlainFallback(p),
            None => TierOutcome::Miss,
        }
    }

    async fn lrclib_get_and_search(
        &self,
        title: &str,
        artist: &str,
        album: &str,
        dur_int: i64,
    ) -> (Option<LrclibRecord>, Vec<LrclibRecord>) {
        let http = self.client();
        let c1 = http.clone();
        let c2 = http;
        let t1 = title.to_string();
        let a1 = artist.to_string();
        let al1 = album.to_string();
        let t2 = title.to_string();
        let a2 = artist.to_string();

        let h_get = tokio::spawn(async move {
            lrclib_get_with(&c1, &t1, &a1, &al1, dur_int).await
        });
        let h_search = tokio::spawn(async move {
            lrclib_search_with(&c2, &t2, &a2).await
        });

        let exact = h_get.await.ok().flatten();
        let list = h_search.await.unwrap_or_default();
        (exact, list)
    }
}

async fn lrclib_get_with(
    client: &reqwest::Client,
    title: &str,
    artist: &str,
    album: &str,
    dur_int: i64,
) -> Option<LrclibRecord> {
    let mut exact_url = format!(
        "https://lrclib.net/api/get?track_name={}&artist_name={}",
        urlencoding::encode(title),
        urlencoding::encode(artist),
    );
    if !album.is_empty() {
        exact_url.push_str(&format!("&album_name={}", urlencoding::encode(album)));
    }
    if dur_int > 10 {
        exact_url.push_str(&format!("&duration={}", dur_int));
    }

    let resp = client.get(&exact_url).send().await.ok()?;
    if !resp.status().is_success() {
        return None;
    }
    resp.json::<LrclibRecord>().await.ok()
}

async fn lrclib_search_with(
    client: &reqwest::Client,
    title: &str,
    artist: &str,
) -> Vec<LrclibRecord> {
    let search_url = format!(
        "https://lrclib.net/api/search?track_name={}&artist_name={}",
        urlencoding::encode(title),
        urlencoding::encode(artist),
    );
    let Ok(resp) = client.get(&search_url).send().await else {
        return Vec::new();
    };
    if !resp.status().is_success() {
        return Vec::new();
    }
    resp.json::<Vec<LrclibRecord>>().await.unwrap_or_default()
}

impl LyricsCache {

    async fn query_kugou(
        &self,
        simp_title: &str,
        simp_artist: &str,
        duration_sec: f64,
    ) -> Option<LyricsResult> {
        let primary = primary_artist(simp_artist);
        let keyword = if primary.is_empty() {
            simp_title.to_string()
        } else {
            format!("{} {}", primary, simp_title)
        };
        let dur_ms = (duration_sec * 1000.0).round() as i64;
        let mut search_url = format!(
            "https://lyrics.kugou.com/search?ver=1&man=yes&client=pc&keyword={}",
            urlencoding::encode(&keyword),
        );
        if dur_ms > 10_000 {
            search_url.push_str(&format!("&duration={}", dur_ms));
        }

        let resp = self.client().get(&search_url).send().await.ok()?;
        if !resp.status().is_success() {
            return None;
        }
        let body: KugouSearchResp = resp.json().await.ok()?;

        let mut matched: Vec<&KugouCandidate> = body
            .candidates
            .iter()
            .filter(|c| !c.id.is_empty() && !c.accesskey.is_empty())
            .filter(|c| {
                let cand_dur = if c.duration > 1000 {
                    Some(c.duration as f64 / 1000.0)
                } else {
                    None
                };
                is_strict_match_fields(
                    simp_title,
                    simp_artist,
                    duration_sec,
                    &c.song,
                    &c.singer,
                    cand_dur,
                )
            })
            .collect();

        matched.sort_by(|a, b| {
            let da = if duration_sec > 15.0 && a.duration > 1000 {
                ((a.duration as f64 / 1000.0) - duration_sec).abs()
            } else {
                0.0
            };
            let db = if duration_sec > 15.0 && b.duration > 1000 {
                ((b.duration as f64 / 1000.0) - duration_sec).abs()
            } else {
                0.0
            };
            da.total_cmp(&db).then_with(|| b.score.cmp(&a.score))
        });

        for cand in matched.into_iter().take(2) {
            let dl_url = format!(
                "https://lyrics.kugou.com/download?ver=1&client=pc&id={}&accesskey={}&fmt=lrc&charset=utf8",
                urlencoding::encode(&cand.id),
                urlencoding::encode(&cand.accesskey),
            );
            let Ok(dl_resp) = self.client().get(&dl_url).send().await else {
                continue;
            };
            if !dl_resp.status().is_success() {
                continue;
            }
            let Ok(dl_body) = dl_resp.json::<KugouDownloadResp>().await else {
                continue;
            };
            let Ok(raw_bytes) = BASE64_STD.decode(dl_body.content.trim()) else {
                continue;
            };
            let Ok(raw_lrc) = String::from_utf8(raw_bytes) else {
                continue;
            };
            if is_pure_instrumental_lrc(&raw_lrc) {
                continue;
            }
            let lines = parse_lrc(&raw_lrc);
            if lines.len() >= 3 {
                return Some(LyricsResult {
                    synced: true,
                    instrumental: false,
                    lines,
                    source: "酷狗".to_string(),
                });
            }
        }
        None
    }

    async fn query_netease(
        &self,
        simp_title: &str,
        simp_artist: &str,
        duration_sec: f64,
    ) -> TierOutcome {
        let primary = primary_artist(simp_artist);
        let keyword = if primary.is_empty() {
            simp_title.to_string()
        } else {
            format!("{} {}", primary, simp_title)
        };

        let Ok(resp) = self
            .client()
            .post("https://music.163.com/api/search/get/web")
            .header("Referer", "https://music.163.com/")
            .form(&[
                ("s", keyword.as_str()),
                ("type", "1"),
                ("limit", "8"),
                ("offset", "0"),
            ])
            .send()
            .await
        else {
            return TierOutcome::Miss;
        };
        if !resp.status().is_success() {
            return TierOutcome::Miss;
        }
        let Ok(body) = resp.json::<NeteaseSearchResp>().await else {
            return TierOutcome::Miss;
        };
        let songs = body.result.map(|r| r.songs).unwrap_or_default();

        let mut matched: Vec<(&NeteaseSong, String)> = songs
            .iter()
            .filter_map(|song| {
                let artists_joined = song
                    .artists
                    .iter()
                    .map(|a| a.name.trim())
                    .filter(|s| !s.is_empty())
                    .collect::<Vec<_>>()
                    .join(", ");
                let cand_dur = if song.duration > 1000 {
                    Some(song.duration as f64 / 1000.0)
                } else {
                    None
                };
                if is_strict_match_fields(
                    simp_title,
                    simp_artist,
                    duration_sec,
                    &song.name,
                    &artists_joined,
                    cand_dur,
                ) {
                    Some((song, artists_joined))
                } else {
                    None
                }
            })
            .collect();

        if duration_sec > 15.0 {
            matched.sort_by(|(a, _), (b, _)| {
                let da = ((a.duration as f64 / 1000.0) - duration_sec).abs();
                let db = ((b.duration as f64 / 1000.0) - duration_sec).abs();
                da.total_cmp(&db)
            });
        }

        let mut saw_instrumental = false;
        for (song, _) in matched.into_iter().take(2) {
            let lyric_url = format!(
                "https://music.163.com/api/song/lyric?id={}&lv=1&kv=1&tv=-1",
                song.id
            );
            let Ok(l_resp) = self
                .client()
                .get(&lyric_url)
                .header("Referer", "https://music.163.com/")
                .send()
                .await
            else {
                continue;
            };
            if !l_resp.status().is_success() {
                continue;
            }
            let Ok(l_body) = l_resp.json::<NeteaseLyricResp>().await else {
                continue;
            };
            let raw_lrc = l_body.lrc.map(|b| b.lyric).unwrap_or_default();
            if raw_lrc.trim().is_empty() {
                continue;
            }
            if is_pure_instrumental_lrc(&raw_lrc) {
                saw_instrumental = true;
                continue;
            }
            let lines = parse_lrc(&raw_lrc);
            if lines.len() >= 3 {
                return TierOutcome::Definitive(LyricsResult {
                    synced: true,
                    instrumental: false,
                    lines,
                    source: "网易云".to_string(),
                });
            }
        }

        if saw_instrumental {
            return TierOutcome::Definitive(LyricsResult {
                synced: false,
                instrumental: true,
                lines: Vec::new(),
                source: "网易云".to_string(),
            });
        }

        TierOutcome::Miss
    }
}

enum TierOutcome {
    Definitive(LyricsResult),
    PlainFallback(LyricsResult),
    Miss,
}

fn build_cache_key(title: &str, artist: &str, duration_sec: f64) -> String {
    format!(
        "v2|{}|{}|{}",
        normalize_cmp(&strip_remaster_suffix(title)),
        normalize_cmp(primary_artist(artist)),
        duration_sec.round() as i64
    )
}

fn fold_latin_diacritic(c: char) -> char {
    match c {
        'à' | 'á' | 'â' | 'ã' | 'ä' | 'å' | 'ă' | 'ā' => 'a',
        'ç' | 'ć' | 'č' => 'c',
        'è' | 'é' | 'ê' | 'ë' | 'ē' | 'ě' => 'e',
        'ì' | 'í' | 'î' | 'ï' | 'ī' => 'i',
        'ñ' | 'ń' | 'ň' => 'n',
        'ò' | 'ó' | 'ô' | 'õ' | 'ö' | 'ø' | 'ō' => 'o',
        'ș' | 'ş' | 'ś' | 'š' => 's',
        'ț' | 'ţ' | 'ť' => 't',
        'ù' | 'ú' | 'û' | 'ü' | 'ū' | 'ů' => 'u',
        'ý' | 'ÿ' => 'y',
        'ź' | 'ż' | 'ž' => 'z',
        other => other,
    }
}

fn normalize_lyric_anchor(text: &str) -> String {
    trad_to_simp(&text.to_lowercase())
        .chars()
        .map(fold_latin_diacritic)
        .filter(|c| c.is_alphanumeric())
        .collect()
}

/// Returns true if two synced LRC timelines agree on timing (median |t_a - t_b| <= 1.2s across matched lines).
fn timelines_agree(a: &[(f64, String)], b: &[(f64, String)]) -> bool {
    if a.is_empty() || b.is_empty() {
        return false;
    }
    let step = (a.len() / 24).max(1);
    let mut diffs: Vec<f64> = Vec::with_capacity(24);
    for (ta, ka) in a.iter().step_by(step) {
        if ka.chars().count() < 5 {
            continue;
        }
        let mut best_diff: Option<f64> = None;
        for (tb, kb) in b {
            if kb.chars().count() < 5 {
                continue;
            }
            let same = ka == kb
                || (ka.len() >= 8 && kb.contains(ka.as_str()))
                || (kb.len() >= 8 && ka.contains(kb.as_str()));
            if same {
                let d = (ta - tb).abs();
                if best_diff.map(|cur| d < cur).unwrap_or(true) {
                    best_diff = Some(d);
                }
            }
        }
        if let Some(d) = best_diff {
            diffs.push(d);
        }
    }
    if diffs.len() < 4 {
        return false;
    }
    diffs.sort_by(|x, y| x.total_cmp(y));
    let median = diffs[diffs.len() / 2];
    median <= 1.2
}

/// Picks the highest-accuracy synced LRCLIB candidate using cross-record timeline consensus,
/// duration closeness, album similarity, line granularity, and timestamp sanity checks.
fn pick_best_synced_lrclib(
    candidates: &[(LrclibRecord, Vec<LyricLineItem>, bool)],
    target_album: &str,
    duration_sec: f64,
) -> Option<Vec<LyricLineItem>> {
    if candidates.is_empty() {
        return None;
    }
    if candidates.len() == 1 {
        return Some(candidates[0].1.clone());
    }

    let anchors: Vec<Vec<(f64, String)>> = candidates
        .iter()
        .map(|(_, lines, _)| {
            lines
                .iter()
                .map(|l| (l.time_sec, normalize_lyric_anchor(&l.text)))
                .collect()
        })
        .collect();

    let norm_target_album = normalize_lyric_anchor(target_album);
    let mut best_idx = 0usize;
    let mut best_score = f64::NEG_INFINITY;

    for (i, (rec, lines, from_exact_get)) in candidates.iter().enumerate() {
        let dur_diff = if duration_sec > 15.0 {
            rec.duration.map(|d| (d - duration_sec).abs()).unwrap_or(5.0)
        } else {
            0.0
        };

        // Count how many other close-duration candidates agree on this exact timeline
        let mut agree_count = 0usize;
        for (j, (other_rec, _, _)) in candidates.iter().enumerate() {
            if i == j {
                continue;
            }
            if duration_sec > 15.0 {
                let od = other_rec
                    .duration
                    .map(|d| (d - duration_sec).abs())
                    .unwrap_or(5.0);
                if od > 5.0 {
                    continue;
                }
            }
            if timelines_agree(&anchors[i], &anchors[j]) {
                agree_count += 1;
            }
        }

        let consensus_score = (agree_count.min(4) as f64) * 42.0;

        let dur_score = if duration_sec <= 15.0 {
            0.0
        } else if dur_diff <= 1.2 {
            24.0
        } else if dur_diff <= 2.5 {
            16.0
        } else if dur_diff <= 4.5 {
            6.0
        } else {
            -(dur_diff - 4.5) * 6.0
        };

        let album_score = if !norm_target_album.is_empty() {
            let cand_album = normalize_lyric_anchor(rec.album_name.as_deref().unwrap_or(""));
            if !cand_album.is_empty() && cand_album == norm_target_album {
                16.0
            } else if !cand_album.is_empty()
                && (cand_album.contains(&norm_target_album)
                    || norm_target_album.contains(&cand_album))
            {
                10.0
            } else {
                0.0
            }
        } else {
            0.0
        };

        let exact_get_bonus = if *from_exact_get { 8.0 } else { 0.0 };
        let granularity_bonus = if lines.len() >= 45 {
            10.0
        } else if lines.len() >= 25 {
            6.0
        } else {
            0.0
        };

        let mut bounds_penalty = 0.0;
        if duration_sec > 30.0 {
            if let Some(last) = lines.last() {
                if last.time_sec > duration_sec + 6.0 {
                    bounds_penalty -= 25.0;
                } else if last.time_sec < duration_sec * 0.45 {
                    bounds_penalty -= 20.0;
                }
            }
        }

        let total = consensus_score
            + dur_score
            + album_score
            + exact_get_bonus
            + granularity_bonus
            + bounds_penalty;

        if total > best_score {
            best_score = total;
            best_idx = i;
        }
    }

    Some(candidates[best_idx].1.clone())
}

fn primary_artist(artist: &str) -> &str {
    artist
        .split([',', '&', '、', '/', ';'])
        .next()
        .map(str::trim)
        .unwrap_or("")
}

fn looks_explicitly_instrumental(title: &str) -> bool {
    let lower = trad_to_simp(&title.to_lowercase());
    lower.contains("(instrumental")
        || lower.contains("[instrumental")
        || lower.contains("- instrumental")
        || lower.contains("纯音乐")
        || lower.contains("伴奏")
        || lower.contains("(karaoke")
        || lower.contains("(off vocal")
}

fn is_pure_instrumental_lrc(raw: &str) -> bool {
    let simp = trad_to_simp(raw);
    simp.contains("纯音乐，请欣赏")
        || simp.contains("纯音乐,请欣赏")
        || simp.contains("没有填词的纯音乐")
}

fn normalize_cmp(s: &str) -> String {
    trad_to_simp(&s.to_lowercase())
        .chars()
        .filter(|c| c.is_alphanumeric() || (*c >= '\u{4e00}' && *c <= '\u{9fff}'))
        .collect()
}

fn has_unrequested_variant(target_raw: &str, cand_raw: &str) -> bool {
    let t = trad_to_simp(&target_raw.to_lowercase());
    let c = trad_to_simp(&cand_raw.to_lowercase());
    for kw in [
        "cover",
        "翻唱",
        "伴奏",
        "karaoke",
        "off vocal",
        "dj版",
        "dj remix",
        "remix",
        "纯音乐",
    ] {
        if c.contains(kw) && !t.contains(kw) {
            return true;
        }
    }
    false
}

fn is_strict_match_fields(
    clean_title: &str,
    artist: &str,
    duration_sec: f64,
    cand_title: &str,
    cand_artist: &str,
    cand_duration_sec: Option<f64>,
) -> bool {
    // 1. Duration tolerance: reject wildly different tracks (must be within ±10s when known)
    if duration_sec > 15.0 {
        if let Some(rec_dur) = cand_duration_sec {
            if rec_dur > 1.0 && (rec_dur - duration_sec).abs() > 10.0 {
                return false;
            }
        }
    }

    // 2. Reject Cover / Remix / Instrumental variants unless target explicitly asks for them
    if has_unrequested_variant(clean_title, cand_title) {
        return false;
    }

    // 3. Title match: cleaned normalized (trad->simp) titles must strongly agree
    let target_title = normalize_cmp(clean_title);
    let rec_title = normalize_cmp(&strip_remaster_suffix(cand_title));
    if target_title.is_empty() || rec_title.is_empty() {
        return false;
    }
    let t_chars = target_title.chars().count();
    let r_chars = rec_title.chars().count();
    let title_ok = target_title == rec_title
        || (t_chars >= 2
            && r_chars >= 2
            && (rec_title.contains(&target_title) || target_title.contains(&rec_title)));
    if !title_ok {
        return false;
    }

    // 4. Artist match: at least one target artist token must match candidate artist
    let target_artists: Vec<String> = artist
        .split([',', '&', '、', '/', ';'])
        .map(normalize_cmp)
        .filter(|s| !s.is_empty())
        .collect();
    let rec_artist = normalize_cmp(cand_artist);
    if !target_artists.is_empty() {
        if rec_artist.is_empty() {
            return false;
        }
        let artist_ok = target_artists.iter().any(|ta| {
            let ta_chars = ta.chars().count();
            let ra_chars = rec_artist.chars().count();
            rec_artist == *ta
                || (ta_chars >= 2
                    && ra_chars >= 2
                    && (rec_artist.contains(ta.as_str()) || ta.contains(rec_artist.as_str())))
        });
        if !artist_ok {
            return false;
        }
    }

    true
}

fn strip_remaster_suffix(title: &str) -> String {
    let trimmed = title.trim();
    let lower = trimmed.to_lowercase();
    for sep in [
        " - remaster",
        " (remaster",
        " - original",
        " - radio",
        " - extended",
        " - 20",
        " (feat.",
        " (with ",
        " [",
    ] {
        if let Some(idx) = lower.find(sep) {
            if idx > 1 {
                return trimmed[..idx].trim().to_string();
            }
        }
    }
    trimmed.to_string()
}

fn record_to_result(rec: &LrclibRecord) -> Option<LyricsResult> {
    if rec.instrumental == Some(true) {
        return Some(LyricsResult {
            synced: false,
            instrumental: true,
            lines: Vec::new(),
            source: "LRCLIB".to_string(),
        });
    }
    if let Some(ref synced) = rec.synced_lyrics {
        let lines = parse_lrc(synced);
        if !lines.is_empty() {
            return Some(LyricsResult {
                synced: true,
                instrumental: false,
                lines,
                source: "LRCLIB".to_string(),
            });
        }
    }
    if let Some(ref plain) = rec.plain_lyrics {
        let lines: Vec<LyricLineItem> = plain
            .lines()
            .map(str::trim)
            .filter(|l| !l.is_empty())
            .enumerate()
            .map(|(i, text)| LyricLineItem {
                time_sec: i as f64 * 4.0,
                text: text.to_string(),
            })
            .collect();
        if !lines.is_empty() {
            return Some(LyricsResult {
                synced: false,
                instrumental: false,
                lines,
                source: "LRCLIB (纯文本)".to_string(),
            });
        }
    }
    None
}

fn parse_lrc(raw: &str) -> Vec<LyricLineItem> {
    let cleaned = raw.trim_start_matches('\u{feff}');
    let mut offset_sec = 0.0_f64;
    let mut out = Vec::new();

    for line in cleaned.lines() {
        let mut rest = line.trim();
        let mut timestamps = Vec::new();

        while rest.starts_with('[') {
            let Some(close) = rest.find(']') else { break };
            let tag = rest[1..close].trim();
            if let Some(off_val) = tag
                .strip_prefix("offset:")
                .or_else(|| tag.strip_prefix("OFFSET:"))
            {
                if let Ok(ms) = off_val.trim().parse::<f64>() {
                    offset_sec = ms / 1000.0;
                }
            } else if let Some(sec) = parse_lrc_timestamp(tag) {
                timestamps.push(sec);
            }
            rest = rest[close + 1..].trim_start();
        }

        let text = rest.trim();
        if text.is_empty() || timestamps.is_empty() {
            continue;
        }
        for ts in timestamps {
            out.push(LyricLineItem {
                time_sec: (ts - offset_sec).max(0.0),
                text: text.to_string(),
            });
        }
    }
    out.sort_by(|a, b| a.time_sec.total_cmp(&b.time_sec));
    out
}

fn parse_lrc_timestamp(tag: &str) -> Option<f64> {
    let (m_str, s_str) = tag.split_once(':')?;
    let mins: f64 = m_str.trim().parse().ok()?;
    let sec_norm = s_str.trim().replace(':', ".");
    let secs: f64 = sec_norm.parse().ok()?;
    if mins < 0.0 || secs < 0.0 || !mins.is_finite() || !secs.is_finite() {
        return None;
    }
    Some(mins * 60.0 + secs)
}

/// Zero-dependency Traditional -> Simplified Chinese converter covering high-frequency
/// CJK characters across Taiwan/HK C-Pop & Cantopop song titles, artists, and albums.
fn trad_to_simp(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for ch in input.chars() {
        out.push(trad_char_to_simp(ch));
    }
    out
}

fn trad_char_to_simp(ch: char) -> char {
    match ch {
        '萬' => '万',
        '與' => '与',
        '專' => '专',
        '業' => '业',
        '叢' => '丛',
        '東' => '东',
        '絲' => '丝',
        '丟' => '丢',
        '兩' => '两',
        '嚴' => '严',
        '喪' => '丧',
        '個' => '个',
        '豐' => '丰',
        '臨' => '临',
        '為' => '为',
        '麗' => '丽',
        '舉' => '举',
        '麼' => '么',
        '義' => '义',
        '烏' => '乌',
        '樂' => '乐',
        '喬' => '乔',
        '習' => '习',
        '鄉' => '乡',
        '書' => '书',
        '買' => '买',
        '亂' => '乱',
        '乾' => '干',
        '幹' => '干',
        '爭' => '争',
        '於' => '于',
        '虧' => '亏',
        '雲' => '云',
        '亞' => '亚',
        '產' => '产',
        '親' => '亲',
        '億' => '亿',
        '僅' => '仅',
        '僕' => '仆',
        '從' => '从',
        '倫' => '伦',
        '倉' => '仓',
        '儀' => '仪',
        '們' => '们',
        '價' => '价',
        '眾' => '众',
        '優' => '优',
        '會' => '会',
        '傘' => '伞',
        '偉' => '伟',
        '傳' => '传',
        '傷' => '伤',
        '偽' => '伪',
        '側' => '侧',
        '偵' => '侦',
        '傑' => '杰',
        '備' => '备',
        '傢' => '家',
        '儲' => '储',
        '兒' => '儿',
        '黨' => '党',
        '蘭' => '兰',
        '關' => '关',
        '興' => '兴',
        '茲' => '兹',
        '養' => '养',
        '獸' => '兽',
        '內' => '内',
        '岡' => '冈',
        '冊' => '册',
        '寫' => '写',
        '軍' => '军',
        '農' => '农',
        '馮' => '冯',
        '沖' => '冲',
        '衝' => '冲',
        '決' => '决',
        '況' => '况',
        '凍' => '冻',
        '淨' => '净',
        '淒' => '凄',
        '涼' => '凉',
        '準' => '准',
        '凜' => '凛',
        '幾' => '几',
        '鳳' => '凤',
        '憑' => '凭',
        '凱' => '凯',
        '擊' => '击',
        '別' => '别',
        '刪' => '删',
        '剎' => '刹',
        '創' => '创',
        '劃' => '划',
        '劇' => '剧',
        '劉' => '刘',
        '劍' => '剑',
        '劑' => '剂',
        '勁' => '劲',
        '動' => '动',
        '務' => '务',
        '勝' => '胜',
        '勞' => '劳',
        '勢' => '势',
        '勸' => '劝',
        '匯' => '汇',
        '區' => '区',
        '醫' => '医',
        '華' => '华',
        '協' => '协',
        '單' => '单',
        '賣' => '卖',
        '衛' => '卫',
        '卻' => '却',
        '廠' => '厂',
        '廳' => '厅',
        '歷' => '历',
        '曆' => '历',
        '厲' => '厉',
        '壓' => '压',
        '厭' => '厌',
        '參' => '参',
        '雙' => '双',
        '發' => '发',
        '髮' => '发',
        '變' => '变',
        '敘' => '叙',
        '疊' => '叠',
        '葉' => '叶',
        '號' => '号',
        '嘆' => '叹',
        '鳴' => '鸣',
        '嗚' => '呜',
        '嗎' => '吗',
        '嚇' => '吓',
        '聽' => '听',
        '啟' => '启',
        '吳' => '吴',
        '員' => '员',
        '問' => '问',
        '啞' => '哑',
        '喚' => '唤',
        '喲' => '哟',
        '嗆' => '呛',
        '園' => '园',
        '圍' => '围',
        '圖' => '图',
        '團' => '团',
        '圓' => '圆',
        '國' => '国',
        '聖' => '圣',
        '堅' => '坚',
        '場' => '场',
        '壞' => '坏',
        '塊' => '块',
        '報' => '报',
        '執' => '执',
        '塵' => '尘',
        '墜' => '坠',
        '壘' => '垒',
        '牆' => '墙',
        '壯' => '壮',
        '聲' => '声',
        '處' => '处',
        '複' => '复',
        '復' => '复',
        '夠' => '够',
        '夢' => '梦',
        '夾' => '夹',
        '奪' => '夺',
        '獎' => '奖',
        '奮' => '奋',
        '妝' => '妆',
        '婦' => '妇',
        '媽' => '妈',
        '妳' => '你',
        '娛' => '娱',
        '嬰' => '婴',
        '孫' => '孙',
        '學' => '学',
        '寧' => '宁',
        '實' => '实',
        '審' => '审',
        '寬' => '宽',
        '寵' => '宠',
        '寶' => '宝',
        '將' => '将',
        '尋' => '寻',
        '對' => '对',
        '導' => '导',
        '壽' => '寿',
        '爾' => '尔',
        '層' => '层',
        '屬' => '属',
        '島' => '岛',
        '峽' => '峡',
        '嵐' => '岚',
        '嶺' => '岭',
        '嶽' => '岳',
        '巒' => '峦',
        '歲' => '岁',
        '幣' => '币',
        '帥' => '帅',
        '師' => '师',
        '帳' => '帐',
        '帶' => '带',
        '幫' => '帮',
        '並' => '并',
        '廣' => '广',
        '莊' => '庄',
        '慶' => '庆',
        '庫' => '库',
        '應' => '应',
        '廟' => '庙',
        '廢' => '废',
        '開' => '开',
        '異' => '异',
        '棄' => '弃',
        '張' => '张',
        '強' => '强',
        '彈' => '弹',
        '彎' => '弯',
        '歸' => '归',
        '當' => '当',
        '錄' => '录',
        '彥' => '彦',
        '徹' => '彻',
        '徵' => '征',
        '徑' => '径',
        '後' => '后',
        '憶' => '忆',
        '恆' => '恒',
        '恥' => '耻',
        '悅' => '悦',
        '悶' => '闷',
        '惡' => '恶',
        '惱' => '恼',
        '愛' => '爱',
        '態' => '态',
        '慘' => '惨',
        '慣' => '惯',
        '憂' => '忧',
        '憊' => '惫',
        '憐' => '怜',
        '懷' => '怀',
        '懸' => '悬',
        '懼' => '惧',
        '戀' => '恋',
        '戲' => '戏',
        '戰' => '战',
        '戶' => '户',
        '撲' => '扑',
        '擁' => '拥',
        '擇' => '择',
        '擋' => '挡',
        '擔' => '担',
        '據' => '据',
        '擠' => '挤',
        '擬' => '拟',
        '擴' => '扩',
        '擺' => '摆',
        '擾' => '扰',
        '攝' => '摄',
        '攤' => '摊',
        '攪' => '搅',
        '攬' => '揽',
        '換' => '换',
        '捨' => '舍',
        '牽' => '牵',
        '敵' => '敌',
        '數' => '数',
        '斂' => '敛',
        '齋' => '斋',
        '斬' => '斩',
        '斷' => '断',
        '無' => '无',
        '舊' => '旧',
        '時' => '时',
        '曉' => '晓',
        '暫' => '暂',
        '朧' => '胧',
        '條' => '条',
        '來' => '来',
        '楊' => '杨',
        '極' => '极',
        '構' => '构',
        '槍' => '枪',
        '楓' => '枫',
        '樓' => '楼',
        '標' => '标',
        '樞' => '枢',
        '樹' => '树',
        '樺' => '桦',
        '機' => '机',
        '橫' => '横',
        '檔' => '档',
        '檢' => '检',
        '欄' => '栏',
        '權' => '权',
        '櫻' => '樱',
        '橋' => '桥',
        '櫃' => '柜',
        '槳' => '桨',
        '歡' => '欢',
        '殘' => '残',
        '殞' => '陨',
        '殺' => '杀',
        '毀' => '毁',
        '畢' => '毕',
        '氣' => '气',
        '沒' => '没',
        '淚' => '泪',
        '淺' => '浅',
        '減' => '减',
        '溫' => '温',
        '測' => '测',
        '湧' => '涌',
        '湯' => '汤',
        '滿' => '满',
        '漁' => '渔',
        '漢' => '汉',
        '漣' => '涟',
        '漲' => '涨',
        '漸' => '渐',
        '潔' => '洁',
        '潛' => '潜',
        '潤' => '润',
        '潰' => '溃',
        '澆' => '浇',
        '濃' => '浓',
        '濕' => '湿',
        '溼' => '湿',
        '濟' => '济',
        '濤' => '涛',
        '濫' => '滥',
        '濱' => '滨',
        '瀉' => '泻',
        '灣' => '湾',
        '滅' => '灭',
        '靈' => '灵',
        '災' => '灾',
        '煙' => '烟',
        '煩' => '烦',
        '熱' => '热',
        '燈' => '灯',
        '燒' => '烧',
        '燙' => '烫',
        '營' => '营',
        '燦' => '灿',
        '燭' => '烛',
        '爐' => '炉',
        '爛' => '烂',
        '爺' => '爷',
        '牠' => '它',
        '猶' => '犹',
        '獨' => '独',
        '獄' => '狱',
        '獅' => '狮',
        '獵' => '猎',
        '獻' => '献',
        '貓' => '猫',
        '豬' => '猪',
        '狹' => '狭',
        '現' => '现',
        '瑪' => '玛',
        '環' => '环',
        '瑋' => '玮',
        '瑣' => '琐',
        '瑤' => '瑶',
        '畫' => '画',
        '瘋' => '疯',
        '療' => '疗',
        '癡' => '痴',
        '盡' => '尽',
        '監' => '监',
        '盤' => '盘',
        '盧' => '卢',
        '睜' => '睁',
        '瞞' => '瞒',
        '矚' => '瞩',
        '矯' => '矫',
        '礦' => '矿',
        '碼' => '码',
        '確' => '确',
        '礙' => '碍',
        '砲' => '炮',
        '禮' => '礼',
        '禱' => '祷',
        '離' => '离',
        '種' => '种',
        '稱' => '称',
        '積' => '积',
        '穩' => '稳',
        '窮' => '穷',
        '窺' => '窥',
        '竄' => '窜',
        '竅' => '窍',
        '競' => '竞',
        '筆' => '笔',
        '箏' => '筝',
        '節' => '节',
        '範' => '范',
        '築' => '筑',
        '篩' => '筛',
        '籌' => '筹',
        '簽' => '签',
        '簡' => '简',
        '簫' => '箫',
        '籃' => '篮',
        '簾' => '帘',
        '糧' => '粮',
        '純' => '纯',
        '紙' => '纸',
        '紛' => '纷',
        '納' => '纳',
        '紐' => '纽',
        '級' => '级',
        '約' => '约',
        '紅' => '红',
        '紀' => '纪',
        '紡' => '纺',
        '紋' => '纹',
        '線' => '线',
        '細' => '细',
        '紳' => '绅',
        '終' => '终',
        '組' => '组',
        '結' => '结',
        '絕' => '绝',
        '絡' => '络',
        '給' => '给',
        '統' => '统',
        '綁' => '绑',
        '經' => '经',
        '綜' => '综',
        '綠' => '绿',
        '維' => '维',
        '綱' => '纲',
        '網' => '网',
        '綴' => '缀',
        '緊' => '紧',
        '緒' => '绪',
        '綿' => '绵',
        '編' => '编',
        '緩' => '缓',
        '緬' => '缅',
        '緯' => '纬',
        '練' => '练',
        '緣' => '缘',
        '縛' => '缚',
        '縫' => '缝',
        '縮' => '缩',
        '縱' => '纵',
        '總' => '总',
        '績' => '绩',
        '織' => '织',
        '繞' => '绕',
        '繡' => '绣',
        '繪' => '绘',
        '繼' => '继',
        '續' => '续',
        '纏' => '缠',
        '纜' => '缆',
        '紗' => '纱',
        '緞' => '缎',
        '繩' => '绳',
        '羅' => '罗',
        '罰' => '罚',
        '罷' => '罢',
        '羈' => '羁',
        '翹' => '翘',
        '聞' => '闻',
        '聯' => '联',
        '聰' => '聪',
        '職' => '职',
        '肅' => '肃',
        '脈' => '脉',
        '脫' => '脱',
        '腦' => '脑',
        '腳' => '脚',
        '臉' => '脸',
        '膩' => '腻',
        '膠' => '胶',
        '騰' => '腾',
        '臟' => '脏',
        '臺' => '台',
        '艙' => '舱',
        '艦' => '舰',
        '艷' => '艳',
        '藝' => '艺',
        '葦' => '苇',
        '蒼' => '苍',
        '蘇' => '苏',
        '蘋' => '苹',
        '莖' => '茎',
        '著' => '着',
        '蓋' => '盖',
        '蓮' => '莲',
        '蕭' => '萧',
        '薔' => '蔷',
        '藍' => '蓝',
        '藥' => '药',
        '蔣' => '蒋',
        '荊' => '荆',
        '虛' => '虚',
        '蟲' => '虫',
        '螢' => '萤',
        '蟬' => '蝉',
        '蟻' => '蚁',
        '蠶' => '蚕',
        '蝦' => '虾',
        '裝' => '装',
        '裡' => '里',
        '裏' => '里',
        '補' => '补',
        '製' => '制',
        '褲' => '裤',
        '襯' => '衬',
        '襪' => '袜',
        '襲' => '袭',
        '見' => '见',
        '規' => '规',
        '覓' => '觅',
        '視' => '视',
        '覺' => '觉',
        '覽' => '览',
        '觀' => '观',
        '觸' => '触',
        '計' => '计',
        '訂' => '订',
        '訊' => '讯',
        '討' => '讨',
        '訓' => '训',
        '記' => '记',
        '設' => '设',
        '許' => '许',
        '訴' => '诉',
        '診' => '诊',
        '評' => '评',
        '詞' => '词',
        '詠' => '咏',
        '詢' => '询',
        '試' => '试',
        '詩' => '诗',
        '話' => '话',
        '該' => '该',
        '詳' => '详',
        '誇' => '夸',
        '認' => '认',
        '誕' => '诞',
        '誘' => '诱',
        '語' => '语',
        '誠' => '诚',
        '誤' => '误',
        '誼' => '谊',
        '說' => '说',
        '誰' => '谁',
        '課' => '课',
        '調' => '调',
        '談' => '谈',
        '請' => '请',
        '諒' => '谅',
        '論' => '论',
        '諸' => '诸',
        '諾' => '诺',
        '謀' => '谋',
        '謂' => '谓',
        '謎' => '谜',
        '謝' => '谢',
        '謠' => '谣',
        '證' => '证',
        '識' => '识',
        '譜' => '谱',
        '譯' => '译',
        '議' => '议',
        '護' => '护',
        '譽' => '誉',
        '讀' => '读',
        '讓' => '让',
        '讚' => '赞',
        '貝' => '贝',
        '貞' => '贞',
        '負' => '负',
        '財' => '财',
        '貢' => '贡',
        '貧' => '贫',
        '貨' => '货',
        '販' => '贩',
        '貪' => '贪',
        '貫' => '贯',
        '責' => '责',
        '貯' => '贮',
        '貴' => '贵',
        '貸' => '贷',
        '費' => '费',
        '貼' => '贴',
        '貿' => '贸',
        '賀' => '贺',
        '資' => '资',
        '賈' => '贾',
        '賊' => '贼',
        '賓' => '宾',
        '賜' => '赐',
        '賞' => '赏',
        '賠' => '赔',
        '賢' => '贤',
        '賤' => '贱',
        '賦' => '赋',
        '質' => '质',
        '賬' => '账',
        '賭' => '赌',
        '賴' => '赖',
        '賺' => '赚',
        '購' => '购',
        '賽' => '赛',
        '贈' => '赠',
        '贊' => '赞',
        '贏' => '赢',
        '趙' => '赵',
        '趕' => '赶',
        '趨' => '趋',
        '跡' => '迹',
        '躍' => '跃',
        '軀' => '躯',
        '車' => '车',
        '軌' => '轨',
        '軒' => '轩',
        '軟' => '软',
        '軸' => '轴',
        '較' => '较',
        '載' => '载',
        '輔' => '辅',
        '輕' => '轻',
        '輛' => '辆',
        '輝' => '辉',
        '輩' => '辈',
        '輪' => '轮',
        '輯' => '辑',
        '輸' => '输',
        '轉' => '转',
        '轟' => '轰',
        '辦' => '办',
        '辭' => '辞',
        '辯' => '辩',
        '邊' => '边',
        '達' => '达',
        '違' => '违',
        '遙' => '遥',
        '遜' => '逊',
        '遠' => '远',
        '適' => '适',
        '遲' => '迟',
        '遷' => '迁',
        '選' => '选',
        '遺' => '遗',
        '遼' => '辽',
        '邁' => '迈',
        '還' => '还',
        '這' => '这',
        '進' => '进',
        '運' => '运',
        '過' => '过',
        '郵' => '邮',
        '鄰' => '邻',
        '鄭' => '郑',
        '鄧' => '邓',
        '醜' => '丑',
        '醬' => '酱',
        '釀' => '酿',
        '釋' => '释',
        '釣' => '钓',
        '針' => '针',
        '釘' => '钉',
        '鈍' => '钝',
        '鈴' => '铃',
        '銀' => '银',
        '銅' => '铜',
        '銘' => '铭',
        '銷' => '销',
        '鋁' => '铝',
        '鋒' => '锋',
        '鋼' => '钢',
        '錢' => '钱',
        '錦' => '锦',
        '錫' => '锡',
        '錯' => '错',
        '鍋' => '锅',
        '鍵' => '键',
        '鍾' => '钟',
        '鐘' => '钟',
        '鎖' => '锁',
        '鎮' => '镇',
        '鏡' => '镜',
        '鏈' => '链',
        '鐵' => '铁',
        '鑒' => '鉴',
        '鑽' => '钻',
        '鑰' => '钥',
        '鉤' => '钩',
        '長' => '长',
        '門' => '门',
        '閃' => '闪',
        '閉' => '闭',
        '閒' => '闲',
        '間' => '间',
        '閘' => '闸',
        '鬧' => '闹',
        '閩' => '闽',
        '閣' => '阁',
        '閱' => '阅',
        '闊' => '阔',
        '闡' => '阐',
        '闢' => '辟',
        '闖' => '闯',
        '隊' => '队',
        '階' => '阶',
        '陽' => '阳',
        '陰' => '阴',
        '陳' => '陈',
        '陸' => '陆',
        '際' => '际',
        '隨' => '随',
        '險' => '险',
        '隱' => '隐',
        '隻' => '只',
        '雜' => '杂',
        '雞' => '鸡',
        '難' => '难',
        '電' => '电',
        '霧' => '雾',
        '靜' => '静',
        '響' => '响',
        '韋' => '韦',
        '韓' => '韩',
        '韻' => '韵',
        '頁' => '页',
        '頂' => '顶',
        '項' => '项',
        '順' => '顺',
        '須' => '须',
        '頌' => '颂',
        '預' => '预',
        '頑' => '顽',
        '頒' => '颁',
        '頓' => '顿',
        '頗' => '颇',
        '領' => '领',
        '頭' => '头',
        '頰' => '颊',
        '頻' => '频',
        '顆' => '颗',
        '題' => '题',
        '額' => '额',
        '顏' => '颜',
        '願' => '愿',
        '顛' => '颠',
        '類' => '类',
        '顧' => '顾',
        '顯' => '显',
        '風' => '风',
        '飄' => '飘',
        '飛' => '飞',
        '飯' => '饭',
        '飲' => '饮',
        '飾' => '饰',
        '飽' => '饱',
        '餅' => '饼',
        '餌' => '饵',
        '餘' => '余',
        '館' => '馆',
        '馬' => '马',
        '馭' => '驭',
        '駝' => '驼',
        '馳' => '驰',
        '驅' => '驱',
        '駁' => '驳',
        '駐' => '驻',
        '駒' => '驹',
        '駕' => '驾',
        '罵' => '骂',
        '驕' => '骄',
        '駱' => '骆',
        '駭' => '骇',
        '駿' => '骏',
        '騎' => '骑',
        '騙' => '骗',
        '騷' => '骚',
        '驟' => '骤',
        '驗' => '验',
        '驚' => '惊',
        '驛' => '驿',
        '體' => '体',
        '鬆' => '松',
        '鬍' => '胡',
        '鬥' => '斗',
        '鬱' => '郁',
        '魚' => '鱼',
        '魯' => '鲁',
        '鮮' => '鲜',
        '鯉' => '鲤',
        '鯨' => '鲸',
        '鯊' => '鲨',
        '鳥' => '鸟',
        '鴉' => '鸦',
        '鴨' => '鸭',
        '鴻' => '鸿',
        '鵝' => '鹅',
        '鵬' => '鹏',
        '鶴' => '鹤',
        '鷹' => '鹰',
        '鶯' => '莺',
        '鷗' => '鸥',
        '鵲' => '鹊',
        '鴿' => '鸽',
        '鹽' => '盐',
        '鹹' => '咸',
        '麥' => '麦',
        '麵' => '面',
        '點' => '点',
        '齊' => '齐',
        '齒' => '齿',
        '齡' => '龄',
        '龍' => '龙',
        '龐' => '庞',
        '龜' => '龟',
        '鋪' => '铺',
        '廚' => '厨',
        '壺' => '壶',
        '盞' => '盏',
        '俠' => '侠',
        '敗' => '败',
        '濁' => '浊',
        '狀' => '状',
        '樣' => '样',
        _ => ch,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_trad_to_simp_and_matching() {
        assert_eq!(trad_to_simp("人魚的眼淚"), "人鱼的眼泪");
        assert_eq!(trad_to_simp("南拳媽媽"), "南拳妈妈");
        assert_eq!(trad_to_simp("調色盤"), "调色盘");
        assert_eq!(trad_to_simp("周杰倫 - 晴天"), "周杰伦 - 晴天");

        // Exact match across Traditional vs Simplified
        assert!(is_strict_match_fields(
            "人魚的眼淚",
            "南拳媽媽",
            257.0,
            "人鱼的眼泪",
            "南拳妈妈",
            Some(257.5)
        ));

        // Must reject Cover hijacking (e.g. NetEase cover when original not present)
        assert!(!is_strict_match_fields(
            "人魚的眼淚",
            "南拳媽媽",
            257.0,
            "人鱼的眼泪 (Cover 南拳妈妈)",
            "番茄味的麻辣烫",
            Some(257.0)
        ));
        assert!(!is_strict_match_fields(
            "人魚的眼淚",
            "南拳媽媽",
            257.0,
            "人鱼的眼泪 (Cover)",
            "南拳妈妈",
            Some(257.0)
        ));

        // Must reject duration mismatch > 10s
        assert!(!is_strict_match_fields(
            "人魚的眼淚",
            "南拳媽媽",
            257.0,
            "人鱼的眼泪",
            "南拳妈妈",
            Some(210.0)
        ));
    }

    #[test]
    fn test_parse_lrc_bom_and_offset() {
        let raw = "\u{feff}[ti:人鱼的眼泪]\n[offset:500]\n[00:12.50]透过窗舷你望着剪影一夜\n[00:18:20]爱上他在天与海的交界\n";
        let lines = parse_lrc(raw);
        assert_eq!(lines.len(), 2);
        assert!((lines[0].time_sec - 12.0).abs() < 0.01);
        assert_eq!(lines[0].text, "透过窗舷你望着剪影一夜");
        assert!((lines[1].time_sec - 17.7).abs() < 0.01);
    }

    #[test]
    fn test_consensus_rejects_drifted_exact_get() {
        let make_rec = |id: i64, album: &str, dur: f64| LrclibRecord {
            id: Some(id),
            track_name: Some("Dragostea din tei".to_string()),
            artist_name: Some("O-Zone".to_string()),
            album_name: Some(album.to_string()),
            duration: Some(dur),
            instrumental: Some(false),
            synced_lyrics: None,
            plain_lyrics: None,
        };
        let drifted_lines = parse_lrc(
            "[00:58.27]Vrei să pleci dar nu mă, nu mă iei\n\
             [01:01.75]Nu mă, nu mă iei, nu mă, nu mă, nu mă iei\n\
             [01:05.12]Chipul tău și dragostea din tei\n\
             [01:08.53]Mi-amintesc de ochii tăi\n\
             [01:12.08]Vrei sa pleci dar nu mă, nu mă iei\n\
             [03:10.00]Mi-amintesc de ochii tăi\n",
        );
        let accurate_lines = parse_lrc(
            "[01:01.82]Vrei să pleci dar\n\
             [01:03.89]Nu mă, nu mă iei\n\
             [01:05.66]Nu mă, nu mă iei\n\
             [01:07.42]Nu mă, nu mă, nu mă iei\n\
             [01:09.23]Chipul tău\n\
             [01:10.65]Şi dragostea din tei\n\
             [01:13.00]Mi-amintesc de ochii tăi\n\
             [01:16.81]Vrei să pleci dar\n\
             [03:18.00]Mi-amintesc de ochii tăi\n",
        );
        let candidates = vec![
            (make_rec(1018328, "DiscO-Zone", 214.0), drifted_lines, true),
            (make_rec(5700571, "Disco-Zone [Bonus Track]", 214.0), accurate_lines.clone(), false),
            (make_rec(7501841, "E", 214.0), accurate_lines.clone(), false),
            (make_rec(7593204, "Bravo - The Hits 2004", 214.0), accurate_lines.clone(), false),
        ];
        let picked = pick_best_synced_lrclib(&candidates, "DiscO-Zone", 214.0)
            .expect("should pick consensus candidate");
        assert!(
            (picked[0].time_sec - 61.82).abs() < 0.05,
            "expected accurate consensus timeline starting at 61.82s, got {}s",
            picked[0].time_sec
        );
    }

    #[test]
    #[ignore]
    fn live_fetch_all_tiers() {
        let rt = tokio::runtime::Runtime::new().unwrap();
        rt.block_on(async {
            let cache = LyricsCache::new(None);
            // Tier 1 (LRCLIB enhanced): should now hit synced LRC instead of plain-text early return
            let res = cache
                .fetch("人魚的眼淚", "南拳媽媽", "調色盤", 257.0)
                .await;
            println!(
                "[composite] source={} synced={} lines={}",
                res.source,
                res.synced,
                res.lines.len()
            );
            assert!(res.synced, "expected synced lyrics, got {:?}", res.source);
            assert!(res.lines.len() >= 10);

            // Tier 2 (Kugou direct)
            let kg = cache
                .query_kugou("人鱼的眼泪", "南拳妈妈", 257.0)
                .await
                .expect("kugou should return synced LRC for 人鱼的眼泪");
            println!(
                "[kugou] source={} synced={} lines={} first={}",
                kg.source,
                kg.synced,
                kg.lines.len(),
                kg.lines.first().map(|l| l.text.as_str()).unwrap_or("")
            );
            assert!(kg.synced && kg.lines.len() >= 15);

            // Tier 3 (NetEase direct on a non-JVR Chinese track)
            match cache.query_netease("富士山下", "陈奕迅", 259.0).await {
                TierOutcome::Definitive(ne) => {
                    println!(
                        "[netease] source={} synced={} lines={} first={}",
                        ne.source,
                        ne.synced,
                        ne.lines.len(),
                        ne.lines.first().map(|l| l.text.as_str()).unwrap_or("")
                    );
                    assert!(ne.synced && ne.lines.len() >= 15);
                }
                _ => panic!("netease should return synced LRC for 陈奕迅 - 富士山下"),
            }
        });
    }
}
