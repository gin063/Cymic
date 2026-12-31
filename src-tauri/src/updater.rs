//! In-app self-updater powered by GitHub Releases API + Windows atomic exe hot-swap.
//!
//! Flow:
//! 1. `check_latest_release` queries `https://api.github.com/repos/gin063/Cymic/releases/latest`
//!    and compares `tag_name` against `CARGO_PKG_VERSION`.
//! 2. `download_and_stage` streams the release portable binary (`Cymic_X.Y.Z_x64_portable.exe`,
//!    which is the exact standalone `cymic.exe`) to `<current_exe>.new` (0%..92%), verifies
//!    file size, Windows PE `MZ` header, and SHA-256 digest when provided by GitHub (92%..100%),
//!    and emits live `app://update-progress` events without interrupting playback.
//! 3. `apply_and_restart` performs a ~2ms Windows atomic rename swap (`cymic.exe` -> `cymic.exe.old`,
//!    `cymic.exe.new` -> `cymic.exe`), updates the HKCU uninstall registry `DisplayVersion` if installed,
//!    spawns the new binary in the exact same directory, and exits the old process.
//! 4. `cleanup_stale_old_exe` deletes `cymic.exe.old` quietly on the next startup.

use serde::Serialize;
use sha2::{Digest, Sha256};
use std::fs::{self, File};
use std::future::Future;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};
use tokio::sync::{Mutex, Notify};

const GITHUB_LATEST_RELEASE_URL: &str =
    "https://api.github.com/repos/gin063/Cymic/releases/latest";
const ALLOWED_DOWNLOAD_PREFIXES: &[&str] = &[
    "https://github.com/gin063/Cymic/releases/download/",
    "https://objects.githubusercontent.com/",
    "https://release-assets.githubusercontent.com/",
];
const UNINSTALL_REG_KEY: &str =
    r"HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\Cymic";
#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Clone, Serialize)]
pub struct UpdateCheckResult {
    pub has_update: bool,
    pub current_version: String,
    pub latest_version: String,
    pub asset_name: Option<String>,
    pub asset_size: u64,
    pub download_url: Option<String>,
    pub expected_sha256: Option<String>,
    pub release_url: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct UpdateProgressEvent {
    pub phase: String, // "downloading" | "verifying" | "ready" | "error" | "cancelled"
    pub percent: u32,
    pub progress_permille: u32,
    pub speed_bps: u64,
    pub version: String,
    pub message: Option<String>,
}

#[derive(Debug, Clone)]
struct StagedUpdate {
    version: String,
    target_exe: PathBuf,
    staged_path: PathBuf,
}

pub struct AppUpdater {
    busy: AtomicBool,
    cancelled: AtomicBool,
    cancel_notify: Notify,
    latest_info: Mutex<Option<UpdateCheckResult>>,
    staged: Mutex<Option<StagedUpdate>>,
}

impl AppUpdater {
    pub fn new() -> Arc<Self> {
        Arc::new(Self {
            busy: AtomicBool::new(false),
            cancelled: AtomicBool::new(false),
            cancel_notify: Notify::new(),
            latest_info: Mutex::new(None),
            staged: Mutex::new(None),
        })
    }

    pub fn cancel_download(&self) {
        self.cancelled.store(true, Ordering::SeqCst);
        self.cancel_notify.notify_waiters();
    }

    pub fn current_version() -> &'static str {
        env!("CARGO_PKG_VERSION")
    }

    /// Quietly removes leftover `*.exe.old` from a previous atomic update on startup.
    pub fn cleanup_stale_old_exe() {
        let Ok(cur_exe) = std::env::current_exe() else {
            return;
        };
        let Some(old_path) = sibling_with_suffix(&cur_exe, ".old") else {
            return;
        };
        if !old_path.exists() {
            return;
        }
        // Previous process may still be releasing its file handle for a few hundred ms
        std::thread::spawn(move || {
            for delay_ms in [0u64, 350, 1200] {
                if delay_ms > 0 {
                    std::thread::sleep(Duration::from_millis(delay_ms));
                }
                if fs::remove_file(&old_path).is_ok() || !old_path.exists() {
                    break;
                }
            }
        });
    }

    pub async fn check_latest_release(&self) -> Result<UpdateCheckResult, String> {
        let (builder, _) = crate::net_proxy::apply_system_proxy(
            reqwest::Client::builder()
                .user_agent(format!("Cymic/{} (Windows desktop updater)", Self::current_version()))
                .timeout(Duration::from_secs(12)),
        );
        let client = builder
            .build()
            .map_err(|e| format!("初始化网络客户端失败: {e}"))?;

        let resp = client
            .get(GITHUB_LATEST_RELEASE_URL)
            .header("Accept", "application/vnd.github+json")
            .header("Cache-Control", "no-cache")
            .send()
            .await
            .map_err(|_| "检查更新超时或网络不可达".to_string())?;

        let status = resp.status();
        if status.as_u16() == 403 || status.as_u16() == 429 {
            return Err("GitHub 接口访问频繁，请稍后再试".to_string());
        }
        if !status.is_success() {
            return Err(format!("检查更新失败 ({})", status.as_u16()));
        }

        let val: serde_json::Value = resp
            .json()
            .await
            .map_err(|_| "解析版本信息失败".to_string())?;

        let raw_tag = val
            .get("tag_name")
            .and_then(|v| v.as_str())
            .unwrap_or_default();
        let latest_version = normalize_version_str(raw_tag);
        if latest_version.is_empty() {
            return Err("未获取到有效版本号".to_string());
        }

        let release_url = val
            .get("html_url")
            .and_then(|v| v.as_str())
            .unwrap_or("https://github.com/gin063/Cymic/releases")
            .to_string();

        let current_version = Self::current_version().to_string();
        let has_update = is_newer_version(&latest_version, &current_version);

        // Prefer the standalone portable exe (`Cymic_X.Y.Z_x64_portable.exe`), which is the exact
        // compiled `cymic.exe` binary for zero-UAC atomic in-place replacement.
        let mut asset_name: Option<String> = None;
        let mut asset_size: u64 = 0;
        let mut download_url: Option<String> = None;
        let mut expected_sha256: Option<String> = None;

        if let Some(assets) = val.get("assets").and_then(|a| a.as_array()) {
            let picked = assets
                .iter()
                .find(|a| {
                    let name = a
                        .get("name")
                        .and_then(|v| v.as_str())
                        .unwrap_or_default()
                        .to_ascii_lowercase();
                    name.ends_with(".exe") && name.contains("portable")
                })
                .or_else(|| {
                    assets.iter().find(|a| {
                        let name = a
                            .get("name")
                            .and_then(|v| v.as_str())
                            .unwrap_or_default()
                            .to_ascii_lowercase();
                        name.ends_with(".exe") && !name.contains("setup")
                    })
                });

            if let Some(asset) = picked {
                asset_name = asset
                    .get("name")
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string());
                asset_size = asset.get("size").and_then(|v| v.as_u64()).unwrap_or(0);
                download_url = asset
                    .get("browser_download_url")
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string());
                expected_sha256 = asset
                    .get("digest")
                    .and_then(|v| v.as_str())
                    .and_then(|d| d.strip_prefix("sha256:"))
                    .map(|h| h.trim().to_ascii_lowercase())
                    .filter(|h| h.len() == 64);
            }
        }

        let result = UpdateCheckResult {
            has_update,
            current_version,
            latest_version,
            asset_name,
            asset_size,
            download_url,
            expected_sha256,
            release_url,
        };

        let mut guard = self.latest_info.lock().await;
        *guard = Some(result.clone());
        Ok(result)
    }

    pub async fn download_and_stage(&self, app: &AppHandle) -> Result<String, String> {
        if cfg!(debug_assertions) {
            return Err("开发模式不支持应用内自替换更新".to_string());
        }

        if self
            .busy
            .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
            .is_err()
        {
            return Err("正在下载更新，请稍候".to_string());
        }

        self.cancelled.store(false, Ordering::SeqCst);
        let res = self.download_and_stage_inner(app).await;
        self.cancelled.store(false, Ordering::SeqCst);
        self.busy.store(false, Ordering::SeqCst);
        res
    }

    async fn download_and_stage_inner(&self, app: &AppHandle) -> Result<String, String> {
        let info = {
            let cached = self.latest_info.lock().await.clone();
            match cached {
                Some(c) if c.has_update && c.download_url.is_some() => c,
                _ => self.check_latest_release().await?,
            }
        };

        if !info.has_update {
            return Err("当前已是最新版本".to_string());
        }
        let Some(url) = info.download_url.as_deref() else {
            return Err("该版本暂未提供可下载程序".to_string());
        };
        if !ALLOWED_DOWNLOAD_PREFIXES
            .iter()
            .any(|prefix| url.starts_with(prefix))
        {
            return Err("下载地址校验失败".to_string());
        }

        let cur_exe = std::env::current_exe().map_err(|_| "无法定位当前程序路径".to_string())?;
        let Some(staged_path) = sibling_with_suffix(&cur_exe, ".new") else {
            return Err("无法构建临时更新路径".to_string());
        };

        // Fail fast if install directory is read-only (e.g. UAC-protected Program Files)
        let mut out_file = File::create(&staged_path).map_err(|_| {
            "当前安装目录无写入权限，请前往 GitHub Releases 手动下载安装".to_string()
        })?;

        let emit = |phase: &str, percent: u32, progress_permille: u32, speed_bps: u64, message: Option<String>| {
            let _ = app.emit(
                "app://update-progress",
                UpdateProgressEvent {
                    phase: phase.to_string(),
                    percent,
                    progress_permille,
                    speed_bps,
                    version: info.latest_version.clone(),
                    message,
                },
            );
        };

        emit("downloading", 1, 15, 0, None);

        let (builder, _) = crate::net_proxy::apply_system_proxy(
            reqwest::Client::builder()
                .user_agent(format!("Cymic/{} (Windows desktop updater)", Self::current_version()))
                .connect_timeout(Duration::from_secs(15))
                .timeout(Duration::from_secs(300)),
        );
        let client = builder
            .build()
            .map_err(|e| {
                let _ = fs::remove_file(&staged_path);
                format!("初始化下载失败: {e}")
            })?;

        let Some(send_res) =
            race_with_cancel(client.get(url).send(), &self.cancelled, &self.cancel_notify).await
        else {
            drop(out_file);
            let _ = fs::remove_file(&staged_path);
            emit("cancelled", 0, 0, 0, None);
            return Err("__UPDATE_CANCELLED__".to_string());
        };

        let mut resp = send_res.map_err(|_| {
            let _ = fs::remove_file(&staged_path);
            let msg = "下载更新失败，请检查网络连接".to_string();
            emit("error", 0, 0, 0, Some(msg.clone()));
            msg
        })?;

        if !resp.status().is_success() {
            let _ = fs::remove_file(&staged_path);
            let msg = format!("下载更新失败 ({})", resp.status().as_u16());
            emit("error", 0, 0, 0, Some(msg.clone()));
            return Err(msg);
        }

        let total = resp.content_length().unwrap_or(info.asset_size).max(1);
        let mut downloaded: u64 = 0;
        let mut last_pct: u32 = 1;
        let mut last_emit_at = Instant::now();
        let mut speed_window_start = Instant::now();
        let mut speed_window_bytes: u64 = 0;
        let mut ema_speed_bps: f64 = 0.0;
        let mut hasher = Sha256::new();
        let mut header_bytes = [0u8; 2];
        let mut header_len: usize = 0;

        loop {
            let Some(chunk_res) =
                race_with_cancel(resp.chunk(), &self.cancelled, &self.cancel_notify).await
            else {
                drop(out_file);
                let _ = fs::remove_file(&staged_path);
                emit("cancelled", 0, 0, 0, None);
                return Err("__UPDATE_CANCELLED__".to_string());
            };
            let chunk = match chunk_res {
                Ok(Some(c)) => c,
                Ok(None) => break,
                Err(_) => {
                    drop(out_file);
                    let _ = fs::remove_file(&staged_path);
                    if self.cancelled.load(Ordering::SeqCst) {
                        emit("cancelled", 0, 0, 0, None);
                        return Err("__UPDATE_CANCELLED__".to_string());
                    }
                    let msg = "下载中断，请重试".to_string();
                    emit("error", 0, 0, 0, Some(msg.clone()));
                    return Err(msg);
                }
            };

            if header_len < 2 {
                let take = (2 - header_len).min(chunk.len());
                header_bytes[header_len..header_len + take].copy_from_slice(&chunk[..take]);
                header_len += take;
            }

            hasher.update(&chunk);
            if out_file.write_all(&chunk).is_err() {
                drop(out_file);
                let _ = fs::remove_file(&staged_path);
                let msg = "写入更新文件失败".to_string();
                emit("error", 0, 0, 0, Some(msg.clone()));
                return Err(msg);
            }

            let chunk_len = chunk.len() as u64;
            downloaded += chunk_len;
            speed_window_bytes += chunk_len;

            let now = Instant::now();
            let win_secs = now.duration_since(speed_window_start).as_secs_f64();
            if win_secs >= 0.16 {
                let inst = (speed_window_bytes as f64) / win_secs.max(0.001);
                ema_speed_bps = if ema_speed_bps <= 1.0 {
                    inst
                } else {
                    ema_speed_bps * 0.65 + inst * 0.35
                };
                speed_window_start = now;
                speed_window_bytes = 0;
            }

            let permille = 15 + ((downloaded.min(total) * 905) / total) as u32;
            let pct = (permille / 10).clamp(1, 92);
            if pct > last_pct || now.duration_since(last_emit_at) >= Duration::from_millis(120) {
                last_pct = last_pct.max(pct);
                last_emit_at = now;
                let instant_fallback = if ema_speed_bps > 1.0 {
                    ema_speed_bps
                } else {
                    (speed_window_bytes as f64) / win_secs.max(0.05)
                };
                emit(
                    "downloading",
                    last_pct,
                    permille.min(920),
                    instant_fallback.max(0.0) as u64,
                    None,
                );
            }
        }

        if out_file.flush().is_err() {
            drop(out_file);
            let _ = fs::remove_file(&staged_path);
            let msg = "刷新更新文件失败".to_string();
            emit("error", 0, 0, 0, Some(msg.clone()));
            return Err(msg);
        }
        drop(out_file);

        emit("verifying", 94, 940, ema_speed_bps.max(0.0) as u64, None);

        // Sanity checks: >1 MB, valid Windows PE "MZ" header, exact byte size & SHA-256 (if available)
        if downloaded < 1_000_000 || header_len < 2 || &header_bytes != b"MZ" {
            let _ = fs::remove_file(&staged_path);
            let msg = "更新包完整性校验失败".to_string();
            emit("error", 0, 0, 0, Some(msg.clone()));
            return Err(msg);
        }
        if info.asset_size > 0 && downloaded != info.asset_size {
            let _ = fs::remove_file(&staged_path);
            let msg = "更新包大小不匹配，请重试".to_string();
            emit("error", 0, 0, 0, Some(msg.clone()));
            return Err(msg);
        }
        if let Some(ref expected) = info.expected_sha256 {
            let actual = format!("{:x}", hasher.finalize());
            if actual != *expected {
                let _ = fs::remove_file(&staged_path);
                let msg = "更新包 SHA-256 校验未通过".to_string();
                emit("error", 0, 0, 0, Some(msg.clone()));
                return Err(msg);
            }
        }

        emit("verifying", 98, 980, ema_speed_bps.max(0.0) as u64, None);

        {
            let mut guard = self.staged.lock().await;
            *guard = Some(StagedUpdate {
                version: info.latest_version.clone(),
                target_exe: cur_exe,
                staged_path,
            });
        }

        emit("ready", 100, 1000, 0, None);
        Ok(info.latest_version)
    }

    pub async fn apply_and_restart(&self, app: &AppHandle) -> Result<(), String> {
        let staged = self
            .staged
            .lock()
            .await
            .clone()
            .ok_or_else(|| "暂无待应用的更新包".to_string())?;

        if !staged.staged_path.exists() {
            return Err("更新文件已失效，请重新下载".to_string());
        }

        let Some(old_path) = sibling_with_suffix(&staged.target_exe, ".old") else {
            return Err("无法准备重启替换路径".to_string());
        };
        let _ = fs::remove_file(&old_path);

        // Atomic Windows hot-swap: rename running exe -> .old, move .new -> current exe
        fs::rename(&staged.target_exe, &old_path)
            .map_err(|_| "替换旧程序失败，请检查文件占用或权限".to_string())?;

        if let Err(_) = fs::rename(&staged.staged_path, &staged.target_exe) {
            // Roll back immediately so the user's installation is never left broken
            let _ = fs::rename(&old_path, &staged.target_exe);
            return Err("写入新版本失败，已自动回滚".to_string());
        }

        // Keep Windows "Apps & Features" DisplayVersion in sync when running from an installed path
        if let Some(dir) = staged.target_exe.parent() {
            update_uninstall_registry_version_if_matching(dir, &staged.version);
            // Release single-instance mutex BEFORE spawning the updated exe so it is never blocked
            crate::single_instance::release_for_handoff();
            let mut cmd = std::process::Command::new(&staged.target_exe);
            cmd.current_dir(dir).arg("--update-handoff");
            if cmd.spawn().is_err() {
                crate::single_instance::reacquire_after_failed_handoff();
                // New exe is already in place; user can relaunch manually if spawn failed
                return Err("更新已就绪，请手动重新启动 Cymic".to_string());
            }
        }

        app.exit(0);
        Ok(())
    }
}

async fn race_with_cancel<F, T>(
    fut: F,
    cancelled: &AtomicBool,
    cancel_notify: &Notify,
) -> Option<T>
where
    F: std::future::Future<Output = T>,
{
    let mut fut = std::pin::pin!(fut);
    let mut notified = std::pin::pin!(cancel_notify.notified());
    std::future::poll_fn(|cx| {
        if cancelled.load(Ordering::SeqCst) {
            return std::task::Poll::Ready(None);
        }
        if let std::task::Poll::Ready(val) = fut.as_mut().poll(cx) {
            return std::task::Poll::Ready(Some(val));
        }
        if notified.as_mut().poll(cx).is_ready() {
            if cancelled.load(Ordering::SeqCst) {
                return std::task::Poll::Ready(None);
            }
            notified.set(cancel_notify.notified());
            if notified.as_mut().poll(cx).is_ready() && cancelled.load(Ordering::SeqCst) {
                return std::task::Poll::Ready(None);
            }
        }
        std::task::Poll::Pending
    })
    .await
}

fn sibling_with_suffix(exe_path: &Path, suffix: &str) -> Option<PathBuf> {
    let file_name = exe_path.file_name()?.to_string_lossy();
    Some(exe_path.with_file_name(format!("{}{}", file_name, suffix)))
}

fn normalize_version_str(raw: &str) -> String {
    raw.trim()
        .trim_start_matches(['v', 'V'])
        .split(['-', '+'])
        .next()
        .unwrap_or_default()
        .trim()
        .to_string()
}

fn parse_semver_triple(raw: &str) -> Option<(u32, u32, u32)> {
    let clean = normalize_version_str(raw);
    let mut parts = clean.split('.');
    let major = parts.next()?.parse::<u32>().ok()?;
    let minor = parts.next().unwrap_or("0").parse::<u32>().ok()?;
    let patch = parts.next().unwrap_or("0").parse::<u32>().ok()?;
    Some((major, minor, patch))
}

pub fn is_newer_version(latest: &str, current: &str) -> bool {
    match (parse_semver_triple(latest), parse_semver_triple(current)) {
        (Some(l), Some(c)) => l > c,
        _ => false,
    }
}

#[cfg(target_os = "windows")]
fn update_uninstall_registry_version_if_matching(install_dir: &Path, new_version: &str) {
    use std::os::windows::process::CommandExt;

    // Query existing InstallLocation so portable users never get bogus registry entries
    let Ok(out) = std::process::Command::new("reg")
        .args(["query", UNINSTALL_REG_KEY, "/v", "InstallLocation"])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
    else {
        return;
    };
    if !out.status.success() {
        return;
    }
    let stdout = String::from_utf8_lossy(&out.stdout);
    let dir_str = install_dir.to_string_lossy().to_ascii_lowercase();
    if !stdout.to_ascii_lowercase().contains(&dir_str) {
        return;
    }
    let _ = std::process::Command::new("reg")
        .args([
            "add",
            UNINSTALL_REG_KEY,
            "/v",
            "DisplayVersion",
            "/t",
            "REG_SZ",
            "/d",
            new_version,
            "/f",
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .status();
}

#[cfg(not(target_os = "windows"))]
fn update_uninstall_registry_version_if_matching(_install_dir: &Path, _new_version: &str) {}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_semver_comparison() {
        assert!(is_newer_version("v1.0.3", "1.0.2"));
        assert!(is_newer_version("1.1.0", "1.0.9"));
        assert!(is_newer_version("2.0.0", "1.9.9"));
        assert!(!is_newer_version("v1.0.2", "1.0.2"));
        assert!(!is_newer_version("1.0.1", "1.0.2"));
        assert!(!is_newer_version("v1.0.2-dev.5", "1.0.2"));
        assert!(is_newer_version("v1.0.3-rc.1", "1.0.2"));
    }

    #[test]
    fn test_sibling_suffix() {
        let p = PathBuf::from(r"C:\Users\Demo\AppData\Local\Cymic\cymic.exe");
        assert_eq!(
            sibling_with_suffix(&p, ".new"),
            Some(PathBuf::from(r"C:\Users\Demo\AppData\Local\Cymic\cymic.exe.new"))
        );
        assert_eq!(
            sibling_with_suffix(&p, ".old"),
            Some(PathBuf::from(r"C:\Users\Demo\AppData\Local\Cymic\cymic.exe.old"))
        );
    }

    #[test]
    fn test_race_with_cancel_aborts_stalled_future() {
        let rt = tokio::runtime::Builder::new_current_thread()
            .enable_time()
            .build()
            .unwrap();
        let updater = AppUpdater::new();
        let updater_clone = Arc::clone(&updater);
        let result = rt.block_on(async move {
            tokio::spawn(async move {
                tokio::time::sleep(Duration::from_millis(25)).await;
                updater_clone.cancel_download();
            });
            race_with_cancel(
                std::future::pending::<u32>(),
                &updater.cancelled,
                &updater.cancel_notify,
            )
            .await
        });
        assert_eq!(result, None);
    }
}
