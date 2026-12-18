use flate2::{write::GzEncoder, Compression};
use std::{
    env,
    fs::{self, File},
    io::{self, Write},
    path::PathBuf,
};

fn main() {
    let manifest_dir = PathBuf::from(env::var("CARGO_MANIFEST_DIR").unwrap());
    let root_dir = manifest_dir.parent().unwrap();
    let tauri_conf_path = root_dir.join("src-tauri").join("tauri.conf.json");
    let icon_path = root_dir.join("src-tauri").join("icons").join("icon.ico");
    let exe_path = root_dir
        .join("src-tauri")
        .join("target")
        .join("release")
        .join("cymic.exe");

    println!("cargo:rerun-if-changed={}", tauri_conf_path.display());
    println!("cargo:rerun-if-changed={}", icon_path.display());
    println!("cargo:rerun-if-changed={}", exe_path.display());
    println!(
        "cargo:rerun-if-changed={}",
        manifest_dir.join("ui").join("index.html").display()
    );

    // Read version & productName dynamically from src-tauri/tauri.conf.json
    let conf_raw = fs::read_to_string(&tauri_conf_path)
        .expect("Failed to read src-tauri/tauri.conf.json");
    let conf_json: serde_json::Value =
        serde_json::from_str(&conf_raw).expect("Invalid JSON in tauri.conf.json");
    let version = conf_json["version"].as_str().unwrap_or("0.1.0");
    let product_name = conf_json["productName"].as_str().unwrap_or("Cymic");

    println!("cargo:rustc-env=CYMIC_VERSION={version}");
    println!("cargo:rustc-env=CYMIC_PRODUCT_NAME={product_name}");

    // Compress release cymic.exe into OUT_DIR/cymic.exe.gz for single-file self-extracting installer
    let out_dir = PathBuf::from(env::var("OUT_DIR").unwrap());
    let gz_path = out_dir.join("cymic.exe.gz");

    let exe_meta = fs::metadata(&exe_path).unwrap_or_else(|e| {
        panic!(
            "Missing release binary at {} ({e}). Run `npm run tauri build` first.",
            exe_path.display()
        )
    });
    let payload_bytes = exe_meta.len();
    println!("cargo:rustc-env=CYMIC_PAYLOAD_BYTES={payload_bytes}");

    let mut input = File::open(&exe_path).expect("Failed to open cymic.exe");
    let out_file = File::create(&gz_path).expect("Failed to create cymic.exe.gz");
    let mut encoder = GzEncoder::new(out_file, Compression::best());
    io::copy(&mut input, &mut encoder).expect("Failed to compress cymic.exe");
    let mut finished = encoder.finish().expect("Failed to finalize gzip stream");
    finished.flush().ok();

    // Embed official Cymic icon & Windows version metadata into Cymic-Setup.exe
    if env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        let mut res = tauri_winres::WindowsResource::new();
        res.set_icon(icon_path.to_str().unwrap());
        res.set("ProductName", product_name);
        res.set("FileDescription", &format!("{product_name} Setup"));
        res.set("CompanyName", "Levi");
        res.set("LegalCopyright", "Copyright (c) 2026 Levi");
        res.set("ProductVersion", version);
        res.set("FileVersion", version);
        res.compile().expect("Failed to compile Windows icon resource");
    }
}
