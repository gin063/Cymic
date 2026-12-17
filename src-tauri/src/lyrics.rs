use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::Mutex;
use std::time::Duration;

#[derive(Debug, Clone, Serialize)]
pub struct LyricLineItem {
    pub time_sec: f64,
    pub text: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct LyricsResult {
    pub synced: bool,
    pub instrumental: bool,
    pub lines: Vec<LyricLineItem>,
    pub source: String,
}

#[derive(Debug, Deserialize)]
struct LrclibRecord {
    #[serde(rename = "trackName")]
    track_name: Option<String>,
    #[serde(rename = "artistName")]
    artist_name: Option<String>,
    duration: Option<f64>,
    instrumental: Option<bool>,
    #[serde(rename = "syncedLyrics")]
    synced_lyrics: Option<String>,
    #[serde(rename = "plainLyrics")]
    plain_lyrics: Option<String>,
}

pub struct LyricsCache {
    client: reqwest::Client,
    cache: Mutex<HashMap<String, LyricsResult>>,
}

impl LyricsCache {
    pub fn new() -> Self {
        let client = reqwest::Client::builder()
            .user_agent("PulseIsland/0.4.2 (https://github.com/pulse-island)")
            .timeout(Duration::from_secs(6))
            .build()
            .unwrap_or_default();
        Self {
            client,
            cache: Mutex::new(HashMap::new()),
        }
    }

    pub async fn fetch(
        &self,
        title: &str,
        artist: &str,
        album: &str,
        duration_sec: f64,
    ) -> LyricsResult {
        let key = format!(
            "{}|{}|{}",
            title.trim().to_lowercase(),
            artist.trim().to_lowercase(),
            duration_sec.round() as i64
        );
        if let Ok(guard) = self.cache.lock() {
            if let Some(hit) = guard.get(&key) {
                return hit.clone();
            }
        }

        let res = self.query_lrclib(title, artist, album, duration_sec).await;
        if let Ok(mut guard) = self.cache.lock() {
            if guard.len() > 200 {
                guard.clear();
            }
            guard.insert(key, res.clone());
        }
        res
    }

    async fn query_lrclib(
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
                source: "LRCLIB".to_string(),
            };
        }

        let clean_title = strip_remaster_suffix(title);
        let dur_int = duration_sec.round() as i64;

        // 1. Exact match endpoint (/api/get)
        let mut exact_url = format!(
            "https://lrclib.net/api/get?track_name={}&artist_name={}",
            urlencoding::encode(&clean_title),
            urlencoding::encode(artist.trim()),
        );
        if !album.trim().is_empty() {
            exact_url.push_str(&format!("&album_name={}", urlencoding::encode(album.trim())));
        }
        if dur_int > 10 {
            exact_url.push_str(&format!("&duration={}", dur_int));
        }

        if let Ok(resp) = self.client.get(&exact_url).send().await {
            if resp.status().is_success() {
                if let Ok(rec) = resp.json::<LrclibRecord>().await {
                    // Honor LRCLIB's official instrumental flag immediately — NEVER fall back to fuzzy search!
                    if rec.instrumental == Some(true) {
                        return LyricsResult {
                            synced: false,
                            instrumental: true,
                            lines: Vec::new(),
                            source: "LRCLIB".to_string(),
                        };
                    }
                    if let Some(parsed) = record_to_result(&rec) {
                        return parsed;
                    }
                }
            }
        }

        // 2. Strict validated search fallback (requires title + artist + duration agreement)
        let search_url = format!(
            "https://lrclib.net/api/search?track_name={}&artist_name={}",
            urlencoding::encode(&clean_title),
            urlencoding::encode(artist.trim())
        );

        if let Ok(resp) = self.client.get(&search_url).send().await {
            if resp.status().is_success() {
                if let Ok(list) = resp.json::<Vec<LrclibRecord>>().await {
                    let matched: Vec<&LrclibRecord> = list
                        .iter()
                        .filter(|rec| is_strict_match(rec, &clean_title, artist, duration_sec))
                        .collect();

                    // If an exact/matched record is explicitly marked instrumental, respect it!
                    if let Some(inst) = matched.iter().find(|r| r.instrumental == Some(true)) {
                        let _ = inst;
                        if !matched.iter().any(|r| r.synced_lyrics.is_some()) {
                            return LyricsResult {
                                synced: false,
                                instrumental: true,
                                lines: Vec::new(),
                                source: "LRCLIB".to_string(),
                            };
                        }
                    }

                    if let Some(rec) = matched.iter().find(|r| r.synced_lyrics.is_some()) {
                        if let Some(parsed) = record_to_result(rec) {
                            return parsed;
                        }
                    }
                    if let Some(rec) = matched.iter().find(|r| r.plain_lyrics.is_some()) {
                        if let Some(parsed) = record_to_result(rec) {
                            return parsed;
                        }
                    }
                }
            }
        }

        LyricsResult {
            synced: false,
            instrumental: false,
            lines: Vec::new(),
            source: "LRCLIB".to_string(),
        }
    }
}

fn looks_explicitly_instrumental(title: &str) -> bool {
    let lower = title.to_lowercase();
    lower.contains("(instrumental")
        || lower.contains("[instrumental")
        || lower.contains("- instrumental")
        || lower.contains("纯音乐")
        || lower.contains("伴奏")
        || lower.contains("(karaoke")
        || lower.contains("(off vocal")
}

fn normalize_cmp(s: &str) -> String {
    s.to_lowercase()
        .chars()
        .filter(|c| c.is_alphanumeric() || (*c >= '\u{4e00}' && *c <= '\u{9fff}'))
        .collect()
}

fn is_strict_match(
    rec: &LrclibRecord,
    clean_title: &str,
    artist: &str,
    duration_sec: f64,
) -> bool {
    // 1. Duration tolerance: reject wildly different tracks (must be within ±10s when duration is known)
    if duration_sec > 15.0 {
        if let Some(rec_dur) = rec.duration {
            if (rec_dur - duration_sec).abs() > 10.0 {
                return false;
            }
        }
    }

    // 2. Title match: cleaned normalized titles must strongly overlap
    let target_title = normalize_cmp(clean_title);
    let rec_title = normalize_cmp(&strip_remaster_suffix(
        rec.track_name.as_deref().unwrap_or(""),
    ));
    if target_title.is_empty() || rec_title.is_empty() {
        return false;
    }
    let title_ok = target_title == rec_title
        || (target_title.len() >= 3
            && rec_title.len() >= 3
            && (rec_title.contains(&target_title) || target_title.contains(&rec_title)));
    if !title_ok {
        return false;
    }

    // 3. Artist match: primary artist must match to prevent unrelated vocal songs hijacking instrumentals
    let target_artist = normalize_cmp(artist.split([',', '&', '、']).next().unwrap_or(artist));
    let rec_artist = normalize_cmp(rec.artist_name.as_deref().unwrap_or(""));
    if !target_artist.is_empty() && !rec_artist.is_empty() {
        let artist_ok = rec_artist == target_artist
            || (target_artist.len() >= 2
                && rec_artist.len() >= 2
                && (rec_artist.contains(&target_artist) || target_artist.contains(&rec_artist)));
        if !artist_ok {
            return false;
        }
    }

    true
}

fn strip_remaster_suffix(title: &str) -> String {
    let trimmed = title.trim();
    for sep in [
        " - Remaster",
        " (Remaster",
        " - Original",
        " - Radio",
        " - Extended",
        " - 20",
        " (feat.",
        " [",
    ] {
        if let Some(idx) = trimmed.to_lowercase().find(&sep.to_lowercase()) {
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
    let mut out = Vec::new();
    for line in raw.lines() {
        let mut rest = line.trim();
        let mut timestamps = Vec::new();

        while rest.starts_with('[') {
            let Some(close) = rest.find(']') else { break };
            let tag = &rest[1..close];
            if let Some(sec) = parse_lrc_timestamp(tag) {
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
                time_sec: ts,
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
    let secs: f64 = s_str.trim().parse().ok()?;
    Some(mins * 60.0 + secs)
}
