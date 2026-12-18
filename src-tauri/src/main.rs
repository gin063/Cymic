#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

// Request discrete GPU (NVIDIA Optimus / AMD Switchable Graphics) when available;
// Windows automatically falls back to iGPU / CPU if no dGPU is active (e.g. Eco mode).
#[cfg(target_os = "windows")]
#[no_mangle]
#[allow(non_upper_case_globals)]
pub static NvOptimusEnablement: u32 = 0x0000_0001;

#[cfg(target_os = "windows")]
#[no_mangle]
#[allow(non_upper_case_globals)]
pub static AmdPowerXpressRequestHighPerformance: i32 = 1;

fn main() {
    cymic_lib::run();
}
