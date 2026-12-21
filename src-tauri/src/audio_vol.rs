//! Per-application Windows Core Audio volume & mute control (ISimpleAudioVolume).

#[derive(Debug, Clone, Copy)]
pub struct AppAudioState {
    pub volume: f32,
    pub muted: bool,
}

impl Default for AppAudioState {
    fn default() -> Self {
        Self {
            volume: 1.0,
            muted: false,
        }
    }
}

pub fn get_app_audio_state(process_hint: &str) -> AppAudioState {
    #[cfg(target_os = "windows")]
    {
        windows_impl::get_app_audio_state(process_hint).unwrap_or_default()
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = process_hint;
        AppAudioState::default()
    }
}

pub fn set_app_volume(process_hint: &str, volume: f32) -> Result<AppAudioState, String> {
    #[cfg(target_os = "windows")]
    {
        windows_impl::set_app_volume(process_hint, volume.clamp(0.0, 1.0))
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = process_hint;
        Ok(AppAudioState {
            volume: volume.clamp(0.0, 1.0),
            muted: false,
        })
    }
}

pub fn set_app_mute(process_hint: &str, muted: bool) -> Result<AppAudioState, String> {
    #[cfg(target_os = "windows")]
    {
        windows_impl::set_app_mute(process_hint, muted)
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = process_hint;
        Ok(AppAudioState { volume: 1.0, muted })
    }
}

#[cfg(target_os = "windows")]
mod windows_impl {
    use super::AppAudioState;
    use windows::core::{Interface, PWSTR};
    use windows::Win32::Foundation::{CloseHandle, BOOL};
    use windows::Win32::Media::Audio::{
        eMultimedia, eRender, IAudioSessionControl2, IAudioSessionManager2, IMMDeviceEnumerator,
        ISimpleAudioVolume, MMDeviceEnumerator,
    };
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_ALL, COINIT_MULTITHREADED,
    };
    use windows::Win32::System::Threading::{
        OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32,
        PROCESS_QUERY_LIMITED_INFORMATION,
    };

    struct ComScope(bool);
    impl ComScope {
        fn init() -> Self {
            let hr = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
            // S_OK (0) or S_FALSE (1) means we should balance with CoUninitialize; RPC_E_CHANGED_MODE means already initialized differently.
            Self(hr.is_ok())
        }
    }
    impl Drop for ComScope {
        fn drop(&mut self) {
            if self.0 {
                unsafe { CoUninitialize() };
            }
        }
    }

    fn process_exe_name(pid: u32) -> Option<String> {
        if pid == 0 {
            return None;
        }
        unsafe {
            let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
            let mut buf = [0u16; 512];
            let mut len = buf.len() as u32;
            let ok = QueryFullProcessImageNameW(
                handle,
                PROCESS_NAME_WIN32,
                PWSTR(buf.as_mut_ptr()),
                &mut len,
            )
            .is_ok();
            let _ = CloseHandle(handle);
            if !ok || len == 0 {
                return None;
            }
            let full = String::from_utf16_lossy(&buf[..len as usize]);
            full.rsplit(['\\', '/']).next().map(|s| s.to_lowercase())
        }
    }

    fn match_keywords(process_hint: &str) -> Vec<String> {
        let lower = process_hint.to_lowercase();
        if lower.contains("spotify") {
            vec!["spotify".into()]
        } else if lower.contains("apple") {
            vec!["applemusic".into(), "itunes".into()]
        } else if lower.contains("网易") || lower.contains("cloudmusic") {
            vec!["cloudmusic".into()]
        } else if lower.contains("qq") {
            vec!["qqmusic".into()]
        } else if lower.contains("浏览器")
            || lower.contains("chrome")
            || lower.contains("edge")
            || lower.contains("brave")
            || lower.contains("firefox")
            || lower.contains("opera")
            || lower.contains("vivaldi")
            || lower.contains("arc")
        {
            vec![
                "chrome".into(),
                "msedge".into(),
                "firefox".into(),
                "brave".into(),
                "opera".into(),
                "vivaldi".into(),
                "arc".into(),
            ]
        } else {
            let clean = lower
                .split(['\\', '/', '!'])
                .next_back()
                .unwrap_or(&lower)
                .trim_end_matches(".exe")
                .to_string();
            if clean.is_empty() {
                vec!["spotify".into()]
            } else {
                vec![clean]
            }
        }
    }

    fn collect_matching_sessions(process_hint: &str) -> Result<Vec<ISimpleAudioVolume>, String> {
        let keywords = match_keywords(process_hint);
        unsafe {
            let enumerator: IMMDeviceEnumerator =
                CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)
                    .map_err(|e| e.to_string())?;
            let device = enumerator
                .GetDefaultAudioEndpoint(eRender, eMultimedia)
                .map_err(|e| e.to_string())?;
            let mgr: IAudioSessionManager2 = device
                .Activate(CLSCTX_ALL, None)
                .map_err(|e| e.to_string())?;
            let sessions = mgr.GetSessionEnumerator().map_err(|e| e.to_string())?;
            let count = sessions.GetCount().map_err(|e| e.to_string())?;

            let mut matched = Vec::new();
            for i in 0..count {
                let Ok(ctrl) = sessions.GetSession(i) else { continue };
                let Ok(ctrl2) = ctrl.cast::<IAudioSessionControl2>() else { continue };
                let Ok(pid) = ctrl2.GetProcessId() else { continue };
                let Some(exe) = process_exe_name(pid) else { continue };
                if keywords.iter().any(|kw| exe.contains(kw)) {
                    if let Ok(vol) = ctrl.cast::<ISimpleAudioVolume>() {
                        matched.push(vol);
                    }
                }
            }
            Ok(matched)
        }
    }

    pub fn get_app_audio_state(process_hint: &str) -> Option<AppAudioState> {
        let _com = ComScope::init();
        let sessions = collect_matching_sessions(process_hint).ok()?;
        let first = sessions.first()?;
        unsafe {
            let volume = first.GetMasterVolume().ok()?;
            let muted = first.GetMute().ok()?.as_bool();
            Some(AppAudioState { volume, muted })
        }
    }

    pub fn set_app_volume(process_hint: &str, volume: f32) -> Result<AppAudioState, String> {
        let _com = ComScope::init();
        let sessions = collect_matching_sessions(process_hint)?;
        if sessions.is_empty() {
            return Err(format!("未找到 {} 的活跃音频会话", process_hint));
        }
        unsafe {
            for s in &sessions {
                s.SetMasterVolume(volume, std::ptr::null())
                    .map_err(|e| e.to_string())?;
                if volume > 0.005 {
                    let _ = s.SetMute(BOOL(0), std::ptr::null());
                }
            }
            let cur_vol = sessions[0].GetMasterVolume().unwrap_or(volume);
            let cur_muted = sessions[0].GetMute().map(|b| b.as_bool()).unwrap_or(false);
            Ok(AppAudioState {
                volume: cur_vol,
                muted: cur_muted,
            })
        }
    }

    pub fn set_app_mute(process_hint: &str, muted: bool) -> Result<AppAudioState, String> {
        let _com = ComScope::init();
        let sessions = collect_matching_sessions(process_hint)?;
        if sessions.is_empty() {
            return Err(format!("未找到 {} 的活跃音频会话", process_hint));
        }
        unsafe {
            for s in &sessions {
                s.SetMute(BOOL(if muted { 1 } else { 0 }), std::ptr::null())
                    .map_err(|e| e.to_string())?;
            }
            let cur_vol = sessions[0].GetMasterVolume().unwrap_or(1.0);
            let cur_muted = sessions[0].GetMute().map(|b| b.as_bool()).unwrap_or(muted);
            Ok(AppAudioState {
                volume: cur_vol,
                muted: cur_muted,
            })
        }
    }
}
