//! Windows single-instance guard using a session-scoped Win32 named mutex + wake event.
//!
//! - Blocks duplicate Cymic launches at millisecond 0 (before WebView2 / SMTC / WASAPI start).
//! - Signals the already-running instance via a named Win32 event so hidden islands pop back up.
//! - Supports clean lock handoff during in-app hot updates (`updater::apply_and_restart`).

#[cfg(target_os = "windows")]
mod imp {
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::{Mutex, OnceLock};
    use std::time::{Duration, Instant};
    use windows::core::PCWSTR;
    use windows::Win32::Foundation::{
        CloseHandle, GetLastError, ERROR_ALREADY_EXISTS, HANDLE, WAIT_OBJECT_0,
    };
    use windows::Win32::System::Threading::{
        CreateEventW, CreateMutexW, OpenEventW, SetEvent, WaitForSingleObject, EVENT_MODIFY_STATE,
        INFINITE,
    };

    const DEFAULT_MUTEX_NAME: &str = "Local\\Cymic_SingleInstance_Mutex_v1";
    const DEFAULT_WAKE_EVENT_NAME: &str = "Local\\Cymic_SingleInstance_Wake_v1";

    /// Raw Win32 `HANDLE` wrapper stored across threads (kernel synchronization handles are thread-safe).
    struct SendHandle(isize);

    impl SendHandle {
        fn new(h: HANDLE) -> Self {
            Self(h.0 as isize)
        }
        fn as_handle(&self) -> HANDLE {
            HANDLE(self.0 as *mut std::ffi::c_void)
        }
    }

    struct GlobalLockState {
        mutex: Option<SendHandle>,
        wake_signal: Option<SendHandle>,
    }

    static GLOBAL_LOCK: OnceLock<Mutex<GlobalLockState>> = OnceLock::new();
    static SHUTTING_DOWN: AtomicBool = AtomicBool::new(false);

    fn state_cell() -> &'static Mutex<GlobalLockState> {
        GLOBAL_LOCK.get_or_init(|| {
            Mutex::new(GlobalLockState {
                mutex: None,
                wake_signal: None,
            })
        })
    }

    fn to_wide_null(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(std::iter::once(0)).collect()
    }

    fn try_create_unique_mutex(name: &str) -> Result<Option<HANDLE>, String> {
        let wide = to_wide_null(name);
        let handle = unsafe { CreateMutexW(None, false, PCWSTR(wide.as_ptr())) }
            .map_err(|e| format!("CreateMutexW failed: {e}"))?;
        let last_err = unsafe { GetLastError() };
        if last_err == ERROR_ALREADY_EXISTS {
            unsafe {
                let _ = CloseHandle(handle);
            }
            return Ok(None);
        }
        Ok(Some(handle))
    }

    fn signal_named_event(name: &str) -> bool {
        let wide = to_wide_null(name);
        let Ok(ev) = (unsafe { OpenEventW(EVENT_MODIFY_STATE, false, PCWSTR(wide.as_ptr())) })
        else {
            return false;
        };
        let ok = unsafe { SetEvent(ev) }.is_ok();
        unsafe {
            let _ = CloseHandle(ev);
        }
        ok
    }

    /// Attempts to acquire Cymic's single-instance lock.
    ///
    /// Returns `true` if this process is the primary instance and should continue starting.
    /// Returns `false` if another instance is already running (after signaling it to show itself).
    pub fn acquire_or_signal_existing() -> bool {
        let is_handoff = std::env::args().any(|a| a == "--update-handoff");
        let deadline = if is_handoff {
            Instant::now() + Duration::from_secs(3)
        } else {
            Instant::now()
        };

        loop {
            match try_create_unique_mutex(DEFAULT_MUTEX_NAME) {
                Ok(Some(handle)) => {
                    SHUTTING_DOWN.store(false, Ordering::SeqCst);
                    if let Ok(mut guard) = state_cell().lock() {
                        if let Some(prev) = guard.mutex.replace(SendHandle::new(handle)) {
                            unsafe {
                                let _ = CloseHandle(prev.as_handle());
                            }
                        }
                    }
                    return true;
                }
                Ok(None) => {
                    if Instant::now() < deadline {
                        std::thread::sleep(Duration::from_millis(50));
                        continue;
                    }
                    // Notify the primary instance so a hidden island becomes visible again
                    let _ = signal_named_event(DEFAULT_WAKE_EVENT_NAME);
                    return false;
                }
                Err(_) => {
                    // Fail open only if Windows unexpectedly denies kernel mutex creation
                    return true;
                }
            }
        }
    }

    /// Spawns a 0%-CPU blocking listener that invokes `on_wake` whenever a blocked second
    /// Cymic launch signals the primary process.
    pub fn spawn_wake_listener<F>(on_wake: F)
    where
        F: Fn() + Send + 'static,
    {
        let wide = to_wide_null(DEFAULT_WAKE_EVENT_NAME);
        let Ok(ev) = (unsafe { CreateEventW(None, false, false, PCWSTR(wide.as_ptr())) }) else {
            return;
        };

        // Store a separate signal handle for clean shutdown (not closed by the listener thread)
        if let Ok(sig) =
            unsafe { OpenEventW(EVENT_MODIFY_STATE, false, PCWSTR(wide.as_ptr())) }
        {
            if let Ok(mut guard) = state_cell().lock() {
                if let Some(prev) = guard.wake_signal.replace(SendHandle::new(sig)) {
                    unsafe {
                        let _ = CloseHandle(prev.as_handle());
                    }
                }
            }
        }

        let listener_handle = SendHandle::new(ev);
        std::thread::spawn(move || {
            let h = listener_handle.as_handle();
            loop {
                let wait_res = unsafe { WaitForSingleObject(h, INFINITE) };
                if SHUTTING_DOWN.load(Ordering::SeqCst) || wait_res != WAIT_OBJECT_0 {
                    break;
                }
                on_wake();
            }
            unsafe {
                let _ = CloseHandle(h);
            }
        });
    }

    /// Releases the single-instance mutex right before spawning the updated `cymic.exe`
    /// during in-app hot updates so the newly launched process is never blocked.
    pub fn release_for_handoff() {
        SHUTTING_DOWN.store(true, Ordering::SeqCst);
        if let Ok(mut guard) = state_cell().lock() {
            if let Some(sig) = guard.wake_signal.take() {
                unsafe {
                    let _ = SetEvent(sig.as_handle());
                    let _ = CloseHandle(sig.as_handle());
                }
            }
            if let Some(mutex) = guard.mutex.take() {
                unsafe {
                    let _ = CloseHandle(mutex.as_handle());
                }
            }
        }
    }

    /// Restores the mutex if spawning the updated binary failed after `release_for_handoff`.
    pub fn reacquire_after_failed_handoff() {
        SHUTTING_DOWN.store(false, Ordering::SeqCst);
        if let Ok(Some(handle)) = try_create_unique_mutex(DEFAULT_MUTEX_NAME) {
            if let Ok(mut guard) = state_cell().lock() {
                guard.mutex = Some(SendHandle::new(handle));
            }
        }
    }

    #[cfg(test)]
    mod tests {
        use super::*;
        use std::sync::atomic::AtomicUsize;
        use std::sync::Arc;

        #[test]
        fn named_mutex_blocks_second_acquire_until_released() {
            let pid = std::process::id();
            let name = format!("Local\\Cymic_Test_Mutex_{pid}");

            let first = try_create_unique_mutex(&name)
                .expect("first mutex call should succeed")
                .expect("first acquire should own the mutex");

            let second = try_create_unique_mutex(&name)
                .expect("second mutex call should not error");
            assert!(
                second.is_none(),
                "second acquire must be blocked while first handle is alive"
            );

            unsafe {
                let _ = CloseHandle(first);
            }

            let third = try_create_unique_mutex(&name)
                .expect("post-release mutex call should succeed")
                .expect("acquire after release/handoff should succeed");
            unsafe {
                let _ = CloseHandle(third);
            }
        }

        #[test]
        fn named_wake_event_notifies_listener() {
            let pid = std::process::id();
            let ev_name = format!("Local\\Cymic_Test_Wake_{pid}");
            let wide = to_wide_null(&ev_name);
            let ev = unsafe { CreateEventW(None, false, false, PCWSTR(wide.as_ptr())) }
                .expect("CreateEventW should succeed");
            let ev_wrap = SendHandle::new(ev);
            let hits = Arc::new(AtomicUsize::new(0));
            let hits_bg = Arc::clone(&hits);

            let worker = std::thread::spawn(move || {
                let h = ev_wrap.as_handle();
                if unsafe { WaitForSingleObject(h, 2_000) } == WAIT_OBJECT_0 {
                    hits_bg.fetch_add(1, Ordering::SeqCst);
                }
                unsafe {
                    let _ = CloseHandle(h);
                }
            });

            std::thread::sleep(Duration::from_millis(20));
            assert!(signal_named_event(&ev_name), "signal_named_event should succeed");
            worker.join().expect("listener thread should exit cleanly");
            assert_eq!(hits.load(Ordering::SeqCst), 1);
        }
    }
}

#[cfg(not(target_os = "windows"))]
mod imp {
    pub fn acquire_or_signal_existing() -> bool {
        true
    }
    pub fn spawn_wake_listener<F>(_on_wake: F)
    where
        F: Fn() + Send + 'static,
    {
    }
    pub fn release_for_handoff() {}
    pub fn reacquire_after_failed_handoff() {}
}

pub use imp::{
    acquire_or_signal_existing, reacquire_after_failed_handoff, release_for_handoff,
    spawn_wake_listener,
};
