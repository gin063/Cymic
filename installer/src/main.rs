#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use flate2::read::GzDecoder;
use serde::Deserialize;
use std::{
    env,
    ffi::OsStr,
    fs::{self, File},
    io::{Read, Write},
    os::windows::{ffi::OsStrExt, process::CommandExt},
    path::{Path, PathBuf},
    process::Command,
    sync::{Arc, Mutex},
    thread,
    time::Duration,
};
use tao::{
    dpi::{LogicalSize, PhysicalPosition},
    event::{Event, WindowEvent},
    event_loop::{ControlFlow, EventLoopBuilder},
    platform::windows::{WindowBuilderExtWindows, WindowExtWindows},
    window::WindowBuilder,
};
use windows::{
    core::{Interface, HSTRING, PCWSTR, PWSTR},
    Win32::{
        Foundation::HWND,
        Globalization::GetUserDefaultUILanguage,
        Graphics::{
            Dwm::{
                DwmSetWindowAttribute, DWMWA_BORDER_COLOR, DWMWA_COLOR_NONE,
                DWMWA_USE_IMMERSIVE_DARK_MODE,
            },
            Gdi::{CreateRoundRectRgn, SetWindowRgn},
        },
        System::Com::{
            CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, IPersistFile,
            CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED, COINIT_DISABLE_OLE1DDE,
        },
        UI::Shell::{
            FOLDERID_Desktop, FOLDERID_LocalAppData, FOLDERID_Programs, FOLDERID_RoamingAppData,
            FileOpenDialog, IFileOpenDialog, IShellItem, IShellLinkW, SHCreateItemFromParsingName,
            SHGetKnownFolderPath, ShellLink, FOS_FORCEFILESYSTEM, FOS_PICKFOLDERS,
            KNOWN_FOLDER_FLAG, SIGDN_FILESYSPATH,
        },
    },
};
use winreg::{enums::HKEY_CURRENT_USER, RegKey};
use wry::{WebContext, WebViewBuilder};

const PAYLOAD_GZ: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/cymic.exe.gz"));
const CYMIC_VERSION: &str = env!("CYMIC_VERSION");
const CYMIC_PRODUCT_NAME: &str = env!("CYMIC_PRODUCT_NAME");
const CYMIC_PAYLOAD_BYTES: &str = env!("CYMIC_PAYLOAD_BYTES");
const INDEX_HTML: &str = include_str!(concat!(env!("OUT_DIR"), "/index_bundled.html"));
const UNINSTALL_REG_PATH: &str = r"Software\Microsoft\Windows\CurrentVersion\Uninstall\Cymic";
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug)]
enum UserEvent {
    Ipc(String),
    EvalJs(String),
    Exit,
}

#[derive(Deserialize)]
#[serde(tag = "cmd", rename_all = "snake_case")]
enum IpcMsg {
    Ready,
    Drag,
    Minimize,
    Close,
    Browse {
        path: String,
    },
    Install {
        path: String,
        shortcuts: bool,
        auto_launch: bool,
        #[serde(default)]
        lang: String,
    },
    Launch {
        path: String,
    },
    Uninstall {
        remove_data: bool,
        #[serde(default)]
        lang: String,
    },
}

fn to_wide_null(s: &OsStr) -> Vec<u16> {
    s.encode_wide().chain(std::iter::once(0)).collect()
}

fn detect_system_lang() -> &'static str {
    let lang_id = unsafe { GetUserDefaultUILanguage() };
    // Primary language ID 0x04 = Chinese
    if (lang_id & 0x03FF) == 0x04 {
        "zh"
    } else {
        "en"
    }
}

fn known_folder(id: &windows::core::GUID) -> Option<PathBuf> {
    unsafe {
        let raw: PWSTR = SHGetKnownFolderPath(id, KNOWN_FOLDER_FLAG(0), None).ok()?;
        let path_str = raw.to_string().ok();
        CoTaskMemFree(Some(raw.0 as *const _));
        path_str.map(PathBuf::from)
    }
}

fn installed_display_version() -> Option<String> {
    RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey(UNINSTALL_REG_PATH)
        .ok()
        .and_then(|k| k.get_value::<String, _>("DisplayVersion").ok())
        .map(|s| s.trim().trim_start_matches(['v', 'V']).to_string())
        .filter(|s| !s.is_empty())
}

fn default_install_dir() -> PathBuf {
    // Prefer existing install location from registry when upgrading/reinstalling
    if let Ok(hkcu) = RegKey::predef(HKEY_CURRENT_USER).open_subkey(UNINSTALL_REG_PATH) {
        if let Ok(loc) = hkcu.get_value::<String, _>("InstallLocation") {
            let p = PathBuf::from(loc.trim());
            if !loc.trim().is_empty() {
                return p;
            }
        }
    }
    known_folder(&FOLDERID_LocalAppData)
        .or_else(|| env::var_os("LOCALAPPDATA").map(PathBuf::from))
        .unwrap_or_else(|| PathBuf::from(r"C:\Program Files"))
        .join(CYMIC_PRODUCT_NAME)
}

fn pick_folder_dialog(owner_hwnd: isize, initial_dir: &str) -> Option<PathBuf> {
    unsafe {
        let hr = CoInitializeEx(None, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE);
        let did_init = hr.is_ok();

        let result = (|| -> windows::core::Result<PathBuf> {
            let dialog: IFileOpenDialog =
                CoCreateInstance(&FileOpenDialog, None, CLSCTX_INPROC_SERVER)?;
            let opts = dialog.GetOptions()?;
            dialog.SetOptions(opts | FOS_PICKFOLDERS | FOS_FORCEFILESYSTEM)?;

            let init_path = Path::new(initial_dir);
            let existing = if init_path.exists() {
                Some(init_path)
            } else {
                init_path.parent().filter(|p| p.exists())
            };
            if let Some(dir) = existing {
                let h = HSTRING::from(dir.as_os_str());
                if let Ok(item) = SHCreateItemFromParsingName::<_, _, IShellItem>(&h, None) {
                    let _ = dialog.SetFolder(&item);
                }
            }

            dialog.Show(HWND(owner_hwnd as *mut _))?;
            let item = dialog.GetResult()?;
            let raw = item.GetDisplayName(SIGDN_FILESYSPATH)?;
            let picked = raw.to_string().unwrap_or_default();
            CoTaskMemFree(Some(raw.0 as *const _));
            Ok(PathBuf::from(picked))
        })();

        if did_init {
            CoUninitialize();
        }

        result.ok().filter(|p| !p.as_os_str().is_empty())
    }
}

fn create_shortcut(
    lnk_path: &Path,
    target_exe: &Path,
    work_dir: &Path,
    desc: &str,
) -> Result<(), String> {
    unsafe {
        let hr = CoInitializeEx(None, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE);
        let did_init = hr.is_ok();

        let res = (|| -> windows::core::Result<()> {
            let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER)?;
            let w_target = to_wide_null(target_exe.as_os_str());
            let w_work = to_wide_null(work_dir.as_os_str());
            let w_desc = to_wide_null(OsStr::new(desc));
            let w_lnk = to_wide_null(lnk_path.as_os_str());

            link.SetPath(PCWSTR(w_target.as_ptr()))?;
            link.SetWorkingDirectory(PCWSTR(w_work.as_ptr()))?;
            link.SetDescription(PCWSTR(w_desc.as_ptr()))?;
            link.SetIconLocation(PCWSTR(w_target.as_ptr()), 0)?;

            let persist: IPersistFile = link.cast()?;
            persist.Save(PCWSTR(w_lnk.as_ptr()), true)?;
            Ok(())
        })();

        if did_init {
            CoUninitialize();
        }

        res.map_err(|e| format!("Failed to create shortcut {}: {e}", lnk_path.display()))
    }
}

fn kill_running_cymic() {
    let _ = Command::new("taskkill")
        .args(["/IM", "cymic.exe", "/F"])
        .creation_flags(CREATE_NO_WINDOW)
        .status();
    thread::sleep(Duration::from_millis(260));
}

fn register_uninstall_entry(install_dir: &Path, exe_path: &Path, uninstaller_path: &Path) -> Result<(), String> {
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let (key, _) = hkcu
        .create_subkey(UNINSTALL_REG_PATH)
        .map_err(|e| format!("Registry write failed: {e}"))?;

    let payload_bytes: u64 = CYMIC_PAYLOAD_BYTES.parse().unwrap_or(24_000_000);
    let est_kb = ((payload_bytes / 1024) + 12_000) as u32;

    key.set_value("DisplayName", &CYMIC_PRODUCT_NAME)
        .map_err(|e| e.to_string())?;
    key.set_value("DisplayVersion", &CYMIC_VERSION)
        .map_err(|e| e.to_string())?;
    key.set_value("Publisher", &"Levi")
        .map_err(|e| e.to_string())?;
    key.set_value("InstallLocation", &install_dir.to_string_lossy().as_ref())
        .map_err(|e| e.to_string())?;
    key.set_value(
        "DisplayIcon",
        &format!("\"{}\",0", exe_path.to_string_lossy()),
    )
    .map_err(|e| e.to_string())?;
    key.set_value(
        "UninstallString",
        &format!("\"{}\" --uninstall", uninstaller_path.to_string_lossy()),
    )
    .map_err(|e| e.to_string())?;
    key.set_value("NoModify", &1u32).map_err(|e| e.to_string())?;
    key.set_value("NoRepair", &1u32).map_err(|e| e.to_string())?;
    key.set_value("EstimatedSize", &est_kb)
        .map_err(|e| e.to_string())?;
    Ok(())
}

fn run_install(
    install_dir: PathBuf,
    create_shortcuts: bool,
    auto_launch: bool,
    is_en: bool,
    proxy: tao::event_loop::EventLoopProxy<UserEvent>,
) {
    let emit_progress = |pct: u32, stage: &str| {
        let js = format!("window.__CYMIC_SETUP__.setProgress({pct}, '{stage}');");
        let _ = proxy.send_event(UserEvent::EvalJs(js));
    };

    let result: Result<bool, String> = (|| {
        emit_progress(6, "prepare");
        fs::create_dir_all(&install_dir).map_err(|e| {
            if is_en {
                format!("Failed to create installation folder: {} ({e})", install_dir.display())
            } else {
                format!("无法创建安装目录：{} ({e})", install_dir.display())
            }
        })?;

        // Ensure running Cymic instance releases file lock before upgrade/reinstall
        kill_running_cymic();
        emit_progress(12, "extract");

        let target_exe = install_dir.join("cymic.exe");
        let total_bytes: u64 = CYMIC_PAYLOAD_BYTES.parse().unwrap_or(24_000_000).max(1);
        let mut decoder = GzDecoder::new(PAYLOAD_GZ);
        let mut out = File::create(&target_exe).map_err(|e| {
            if is_en {
                format!("Failed to write application binary: {} ({e})", target_exe.display())
            } else {
                format!("无法写入主程序：{} ({e})", target_exe.display())
            }
        })?;

        let mut buf = [0u8; 64 * 1024];
        let mut written: u64 = 0;
        let mut last_pct: u32 = 12;

        loop {
            let n = decoder.read(&mut buf).map_err(|e| {
                if is_en {
                    format!("Failed to extract application payload: {e}")
                } else {
                    format!("解压主程序失败：{e}")
                }
            })?;
            if n == 0 {
                break;
            }
            out.write_all(&buf[..n]).map_err(|e| {
                if is_en {
                    format!("Failed to write files to disk: {e}")
                } else {
                    format!("写入磁盘失败：{e}")
                }
            })?;
            written += n as u64;
            let pct = 12 + ((written.min(total_bytes) * 70) / total_bytes) as u32;
            if pct > last_pct {
                last_pct = pct;
                emit_progress(pct, "extract");
            }
        }
        out.flush().map_err(|e| {
            if is_en {
                format!("Failed to flush files to disk: {e}")
            } else {
                format!("刷新磁盘失败：{e}")
            }
        })?;
        drop(out);

        emit_progress(86, "shortcuts");
        // Copy self as uninstall.exe (unless we are already running from that exact path)
        let uninstaller_path = install_dir.join("uninstall.exe");
        if let Ok(cur_exe) = env::current_exe() {
            let same = cur_exe
                .canonicalize()
                .ok()
                .zip(uninstaller_path.canonicalize().ok())
                .map(|(a, b)| a == b)
                .unwrap_or(false);
            if !same {
                fs::copy(&cur_exe, &uninstaller_path).map_err(|e| {
                    if is_en {
                        format!("Failed to write uninstaller: {e}")
                    } else {
                        format!("写入卸载程序失败：{e}")
                    }
                })?;
            }
        }

        if create_shortcuts {
            if let Some(desktop) = known_folder(&FOLDERID_Desktop) {
                let _ = create_shortcut(
                    &desktop.join("Cymic.lnk"),
                    &target_exe,
                    &install_dir,
                    "Cymic — Obsidian Floating Acoustic Player",
                );
            }
            if let Some(programs) = known_folder(&FOLDERID_Programs) {
                let _ = create_shortcut(
                    &programs.join("Cymic.lnk"),
                    &target_exe,
                    &install_dir,
                    "Cymic — Obsidian Floating Acoustic Player",
                );
            }
        }

        emit_progress(95, "finalize");
        register_uninstall_entry(&install_dir, &target_exe, &uninstaller_path)?;

        let mut did_launch = false;
        if auto_launch {
            if Command::new(&target_exe).current_dir(&install_dir).spawn().is_ok() {
                did_launch = true;
            }
        }

        emit_progress(100, "finalize");
        thread::sleep(Duration::from_millis(220));
        Ok(did_launch)
    })();

    match result {
        Ok(launched) => {
            let js = format!(
                "window.__CYMIC_SETUP__.setDone({});",
                if launched { "true" } else { "false" }
            );
            let _ = proxy.send_event(UserEvent::EvalJs(js));
        }
        Err(err) => {
            let escaped = serde_json::to_string(&err).unwrap_or_else(|_| "\"Install failed\"".into());
            let js = format!("window.__CYMIC_SETUP__.setError({escaped});");
            let _ = proxy.send_event(UserEvent::EvalJs(js));
        }
    }
}

fn run_uninstall(
    remove_data: bool,
    is_en: bool,
    deferred_cleanup: Arc<Mutex<Option<(PathBuf, PathBuf)>>>,
    proxy: tao::event_loop::EventLoopProxy<UserEvent>,
) {
    let result: Result<(), String> = (|| {
        kill_running_cymic();

        // Resolve install location from registry or current exe directory
        let install_dir = RegKey::predef(HKEY_CURRENT_USER)
            .open_subkey(UNINSTALL_REG_PATH)
            .ok()
            .and_then(|k| k.get_value::<String, _>("InstallLocation").ok())
            .map(PathBuf::from)
            .filter(|p| !p.as_os_str().is_empty())
            .or_else(|| env::current_exe().ok().and_then(|p| p.parent().map(Path::to_path_buf)))
            .unwrap_or_else(default_install_dir);

        // Remove Desktop & Start Menu shortcuts
        if let Some(desktop) = known_folder(&FOLDERID_Desktop) {
            let _ = fs::remove_file(desktop.join("Cymic.lnk"));
        }
        if let Some(programs) = known_folder(&FOLDERID_Programs) {
            let _ = fs::remove_file(programs.join("Cymic.lnk"));
        }

        // Remove main binary
        let exe_path = install_dir.join("cymic.exe");
        if exe_path.exists() {
            fs::remove_file(&exe_path).map_err(|e| {
                if is_en {
                    format!("Failed to remove application binary: {} ({e})", exe_path.display())
                } else {
                    format!("无法移除主程序：{} ({e})", exe_path.display())
                }
            })?;
        }

        // Remove Apps & Features registry key
        let _ = RegKey::predef(HKEY_CURRENT_USER).delete_subkey_all(UNINSTALL_REG_PATH);

        // Optionally remove user credentials, playlist index & WebView2 cache
        if remove_data {
            if let Some(roaming) = known_folder(&FOLDERID_RoamingAppData) {
                let _ = fs::remove_dir_all(roaming.join("dev.levi.cymic"));
            }
            if let Some(local) = known_folder(&FOLDERID_LocalAppData) {
                let _ = fs::remove_dir_all(local.join("dev.levi.cymic"));
            }
        }

        // Schedule self-deletion of uninstall.exe + empty install dir once process exits
        let uninstaller_exe = install_dir.join("uninstall.exe");
        if let Ok(mut guard) = deferred_cleanup.lock() {
            *guard = Some((uninstaller_exe, install_dir));
        }

        Ok(())
    })();

    match result {
        Ok(()) => {
            let _ = proxy.send_event(UserEvent::EvalJs(
                "window.__CYMIC_SETUP__.setUninstalled();".to_string(),
            ));
        }
        Err(err) => {
            let escaped = serde_json::to_string(&err).unwrap_or_else(|_| "\"Uninstall failed\"".into());
            let js = format!("window.__CYMIC_SETUP__.setError({escaped});");
            let _ = proxy.send_event(UserEvent::EvalJs(js));
        }
    }
}

fn spawn_deferred_self_cleanup(uninstaller_exe: &Path, install_dir: &Path) {
    let cmd = format!(
        "ping 127.0.0.1 -n 3 > NUL & del /F /Q \"{}\" & rmdir \"{}\"",
        uninstaller_exe.to_string_lossy(),
        install_dir.to_string_lossy()
    );
    let _ = Command::new("cmd.exe")
        .args(["/C", &cmd])
        .creation_flags(CREATE_NO_WINDOW)
        .spawn();
}

fn apply_rounded_window_clip(window: &tao::window::Window, logical_radius: f64) {
    let hwnd = HWND(window.hwnd() as *mut _);
    let size = window.inner_size();
    let scale = window.scale_factor().max(1.0);
    let w = size.width as i32;
    let h = size.height as i32;
    if w <= 0 || h <= 0 {
        return;
    }
    // Exact 24px-scaled rounded clip region removes Win32/WebView2 white corner artifacts cleanly
    let diam = ((logical_radius * 2.0 * scale).round() as i32).max(2);
    unsafe {
        let rgn = CreateRoundRectRgn(0, 0, w + 1, h + 1, diam, diam);
        if !rgn.is_invalid() {
            // SetWindowRgn takes ownership of `rgn` when it succeeds
            let _ = SetWindowRgn(hwnd, rgn, true);
        }
        // Suppress Windows 11 default rectangular DWM border halo around the custom rounded silhouette
        let no_border = DWMWA_COLOR_NONE;
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_BORDER_COLOR,
            &no_border as *const _ as *const _,
            std::mem::size_of::<u32>() as u32,
        );
        // Hint dark frame mode so DWM never paints a light surface under the HWND
        let dark_mode: i32 = 1;
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_USE_IMMERSIVE_DARK_MODE,
            &dark_mode as *const _ as *const _,
            std::mem::size_of::<i32>() as u32,
        );
    }
}

fn main() {
    let args: Vec<String> = env::args().collect();
    // Enter uninstall mode both when invoked via Control Panel (`--uninstall`) AND when the user
    // directly double-clicks `uninstall.exe` inside the installation folder!
    let exe_is_uninstaller = env::current_exe()
        .ok()
        .and_then(|p| p.file_name().map(|n| n.to_string_lossy().to_ascii_lowercase()))
        .map(|name| name.contains("uninstall"))
        .unwrap_or(false);
    let is_uninstall = exe_is_uninstaller
        || args.iter().any(|a| a.eq_ignore_ascii_case("--uninstall"));

    let event_loop = EventLoopBuilder::<UserEvent>::with_user_event().build();
    let proxy = event_loop.create_proxy();

    let win_w = 756.0_f64;
    let win_h = 444.0_f64;

    let window = WindowBuilder::new()
        .with_title(if is_uninstall { "Uninstall Cymic" } else { "Cymic Setup" })
        .with_inner_size(LogicalSize::new(win_w, win_h))
        .with_decorations(false)
        .with_undecorated_shadow(false)
        .with_transparent(false)
        .with_resizable(false)
        .with_visible(false)
        .build(&event_loop)
        .expect("Failed to create installer window");

    apply_rounded_window_clip(&window, 24.0);

    // Center window on primary monitor cleanly
    if let Some(monitor) = window.primary_monitor().or_else(|| window.current_monitor()) {
        let m_pos = monitor.position();
        let m_size = monitor.size();
        let w_size = window.outer_size();
        let x = m_pos.x + (m_size.width as i32 - w_size.width as i32) / 2;
        let y = m_pos.y + (m_size.height as i32 - w_size.height as i32) / 2;
        window.set_outer_position(PhysicalPosition::new(x, y));
    }

    // Keep WebView2 user-data directory in %TEMP% so Downloads / Install folder stays 100% spotless
    let wv2_temp_dir = env::temp_dir().join("cymic-setup-wv2");
    let mut web_context = WebContext::new(Some(wv2_temp_dir));

    let ipc_proxy = proxy.clone();
    let webview = WebViewBuilder::new_with_web_context(&mut web_context)
        .with_transparent(false)
        .with_background_color((9, 9, 11, 255))
        .with_devtools(false)
        .with_html(INDEX_HTML)
        .with_ipc_handler(move |req| {
            let _ = ipc_proxy.send_event(UserEvent::Ipc(req.body().to_string()));
        })
        .build(&window)
        .expect("Failed to initialize WebView2");

    let payload_bytes: u64 = CYMIC_PAYLOAD_BYTES.parse().unwrap_or(24_000_000);
    let payload_mb = format!("{:.1} MB", payload_bytes as f64 / (1024.0 * 1024.0));
    let init_dir = default_install_dir();
    let init_lang = detect_system_lang();
    let deferred_cleanup: Arc<Mutex<Option<(PathBuf, PathBuf)>>> = Arc::new(Mutex::new(None));

    event_loop.run(move |event, _, control_flow| {
        *control_flow = ControlFlow::Wait;

        match event {
            Event::WindowEvent {
                event: WindowEvent::ScaleFactorChanged { .. } | WindowEvent::Resized(_),
                ..
            } => {
                apply_rounded_window_clip(&window, 24.0);
            }
            Event::WindowEvent {
                event: WindowEvent::CloseRequested,
                ..
            } => {
                // Hide HWND synchronously BEFORE WebView2 COM surface teardown so Windows never
                // exposes the bare Win32 white/grey backing brush while exiting!
                window.set_visible(false);
                if let Ok(mut guard) = deferred_cleanup.lock() {
                    if let Some((u_exe, u_dir)) = guard.take() {
                        spawn_deferred_self_cleanup(&u_exe, &u_dir);
                    }
                }
                *control_flow = ControlFlow::Exit;
            }
            Event::UserEvent(UserEvent::EvalJs(js)) => {
                let _ = webview.evaluate_script(&js);
            }
            Event::UserEvent(UserEvent::Exit) => {
                window.set_visible(false);
                if let Ok(mut guard) = deferred_cleanup.lock() {
                    if let Some((u_exe, u_dir)) = guard.take() {
                        spawn_deferred_self_cleanup(&u_exe, &u_dir);
                    }
                }
                *control_flow = ControlFlow::Exit;
            }
            Event::UserEvent(UserEvent::Ipc(raw)) => {
                let Ok(msg) = serde_json::from_str::<IpcMsg>(&raw) else {
                    return;
                };
                match msg {
                    IpcMsg::Ready => {
                        // In uninstall mode, prefer live DisplayVersion from registry so in-app
                        // atomic updates stay reflected in the uninstaller corner badge.
                        let display_ver = if is_uninstall {
                            installed_display_version()
                                .unwrap_or_else(|| CYMIC_VERSION.to_string())
                        } else {
                            CYMIC_VERSION.to_string()
                        };
                        let cfg = serde_json::json!({
                            "mode": if is_uninstall { "uninstall" } else { "install" },
                            "version": display_ver,
                            "payloadMb": payload_mb,
                            "defaultDir": init_dir.to_string_lossy(),
                            "lang": init_lang,
                        });
                        let js = format!("window.__CYMIC_SETUP__.init({cfg});");
                        let _ = webview.evaluate_script(&js);
                        apply_rounded_window_clip(&window, 24.0);
                        window.set_visible(true);
                        window.set_focus();
                    }
                    IpcMsg::Drag => {
                        let _ = window.drag_window();
                    }
                    IpcMsg::Minimize => {
                        window.set_minimized(true);
                    }
                    IpcMsg::Close => {
                        window.set_visible(false);
                        let _ = proxy.send_event(UserEvent::Exit);
                    }
                    IpcMsg::Browse { path } => {
                        let hwnd = window.hwnd();
                        if let Some(mut picked) = pick_folder_dialog(hwnd, &path) {
                            let ends_with_cymic = picked
                                .file_name()
                                .and_then(|n| n.to_str())
                                .map(|n| n.eq_ignore_ascii_case(CYMIC_PRODUCT_NAME))
                                .unwrap_or(false);
                            if !ends_with_cymic {
                                picked = picked.join(CYMIC_PRODUCT_NAME);
                            }
                            let escaped = serde_json::to_string(&picked.to_string_lossy().as_ref())
                                .unwrap_or_else(|_| "\"\"".into());
                            let js = format!("window.__CYMIC_SETUP__.setPath({escaped});");
                            let _ = webview.evaluate_script(&js);
                        }
                    }
                    IpcMsg::Install {
                        path,
                        shortcuts,
                        auto_launch,
                        lang,
                    } => {
                        let dest = if path.trim().is_empty() {
                            default_install_dir()
                        } else {
                            PathBuf::from(path.trim())
                        };
                        let is_en = if lang.is_empty() {
                            init_lang == "en"
                        } else {
                            lang.eq_ignore_ascii_case("en")
                        };
                        let p = proxy.clone();
                        thread::spawn(move || {
                            run_install(dest, shortcuts, auto_launch, is_en, p);
                        });
                    }
                    IpcMsg::Launch { path } => {
                        window.set_visible(false);
                        let dir = if path.trim().is_empty() {
                            default_install_dir()
                        } else {
                            PathBuf::from(path.trim())
                        };
                        let exe = dir.join("cymic.exe");
                        if exe.exists() {
                            let _ = Command::new(&exe).current_dir(&dir).spawn();
                        }
                        let _ = proxy.send_event(UserEvent::Exit);
                    }
                    IpcMsg::Uninstall { remove_data, lang } => {
                        let is_en = if lang.is_empty() {
                            init_lang == "en"
                        } else {
                            lang.eq_ignore_ascii_case("en")
                        };
                        let p = proxy.clone();
                        let cleanup = Arc::clone(&deferred_cleanup);
                        thread::spawn(move || {
                            run_uninstall(remove_data, is_en, cleanup, p);
                        });
                    }
                }
            }
            _ => {}
        }
    });
}
