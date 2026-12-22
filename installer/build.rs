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
    let font_path = root_dir
        .join("src")
        .join("assets")
        .join("fonts")
        .join("Michroma-Regular.woff2");
    let ui_html_path = manifest_dir.join("ui").join("index.html");
    let exe_path = root_dir
        .join("src-tauri")
        .join("target")
        .join("release")
        .join("cymic.exe");

    println!("cargo:rerun-if-changed={}", tauri_conf_path.display());
    println!("cargo:rerun-if-changed={}", icon_path.display());
    println!("cargo:rerun-if-changed={}", font_path.display());
    println!("cargo:rerun-if-changed={}", exe_path.display());
    println!("cargo:rerun-if-changed={}", ui_html_path.display());

    // Read version & productName dynamically from src-tauri/tauri.conf.json
    let conf_raw = fs::read_to_string(&tauri_conf_path)
        .expect("Failed to read src-tauri/tauri.conf.json");
    let conf_json: serde_json::Value =
        serde_json::from_str(&conf_raw).expect("Invalid JSON in tauri.conf.json");
    let version = conf_json["version"].as_str().unwrap_or("1.0.10");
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

    // Inline local Michroma-Regular.woff2 into bundled HTML (zero external network dependency)
    let font_bytes = fs::read(&font_path).expect("Failed to read Michroma-Regular.woff2");
    let font_b64 = encode_base64(&font_bytes);
    let ui_raw = fs::read_to_string(&ui_html_path).expect("Failed to read installer/ui/index.html");
    let bundled_html = ui_raw.replace("__MICHROMA_WOFF2_B64__", &font_b64);
    fs::write(out_dir.join("index_bundled.html"), bundled_html)
        .expect("Failed to write bundled installer HTML");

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

fn encode_base64(input: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity((input.len() + 2) / 3 * 4);
    for chunk in input.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let n = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((n >> 18) & 0x3f) as usize] as char);
        out.push(TABLE[((n >> 12) & 0x3f) as usize] as char);
        out.push(if chunk.len() > 1 {
            TABLE[((n >> 6) & 0x3f) as usize] as char
        } else {
            '='
        });
        out.push(if chunk.len() > 2 {
            TABLE[(n & 0x3f) as usize] as char
        } else {
            '='
        });
    }
    out
}
