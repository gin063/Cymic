<div align="center">

# Cymic

**An Obsidian Floating Acoustic Companion for Spotify on Windows**

Built with **Tauri v2 · Rust · React 19 · TypeScript · Motion · WebGL2 · Spotify Web Playback SDK · Windows SMTC · WASAPI Loopback · Spotify BYOK (PKCE)**

[简体中文](README.md) · **English**

[Download Latest](../../releases) · [User Guide](docs/USER_GUIDE_EN.md) · [Changelog](CHANGELOG.md) · [Buy Me a Coffee (Ko-fi)](https://ko-fi.com/gin063) · [Afdian](https://afdian.com/a/gin063)

</div>

![Cymic Multi-Form Floating Island Overview](docs/showcase/en/01-hero.png)

---

## Visual Tour

### 3 Real-Time Audio Spectrum Engines (WASAPI 2048-FFT)

Captures system loopback audio natively at 60–120Hz and extracts vibrant adaptive accents from the live album artwork to drive three distinct visualizers: **Gravity Caps (Velocity Verlet physics with micro-rebound)**, **Hi-Fi VFD Matrix (12-row Schmitt-hysteresis LEDs)**, and **Mirror Needles**.

![Cymic Three Real-Time Audio Spectrum Engines](docs/showcase/en/02-spectrums.png)

### Synced Lyrics, Live Play Queue & Seamless Drawers

Unfold a downward drawer from the Small Card or a seamless side panel from the 1:1 full-bleed Big Card. Powered by a multi-source **LRCLIB Timeline Consensus Engine** (auto-matching synced LRC, instrumental detection, ±0.5s live offset nudge, and 3 centered motion styles: Beam / Ripple / Sweep), paired with direct Spotify queue, library, and device control.

![Cymic Synced Lyrics Drawer and Seamless Play Queue](docs/showcase/en/03-lyrics-queue.png)

### Library Grid, External Playlists & Spotify Connect Devices

Browse Liked Songs and personal playlists sorted by recently played, paste external Spotify playlist links (including official editorial playlists via public embed parsing), search across your library, and switch playback seamlessly between desktop, phone, and speakers.

![Cymic Library Grid and Spotify Connect Device Switcher](docs/showcase/en/05-library-devices.png)

### Custom Obsidian System Tray & Borderless Installer

Zero generic system white menus or legacy install wizards. Both the right-click tray menu (with built-in atomic in-app auto-updater and instant language toggle) and the standalone WebView2 setup wizard share Cymic's borderless obsidian design language.

![Cymic Custom Obsidian Tray Menu and Borderless Installer](docs/showcase/en/04-tray-installer.png)

---

## Key Features

- **Built-in Lightweight Playback Engine (Default ON in v1.1, Zero Spotify Desktop Required)**: Embeds the official Spotify Web Playback SDK (Widevine DRM, up to 256 kbps AAC) directly inside Cymic as a `"Cymic"` Spotify Connect device—eliminating Spotify Desktop's heavy RAM footprint. Supports **live queue-preserving hot-switching** from the tray between Built-in Playback and Spotify Desktop (Lossless FLAC / offline cache), independent persisted volume, automatic handoff if Desktop closes mid-playback, and hardware media keys.
- **Four-State Fluid Island & 9-Anchor Magnetic Snapping**: Horizontal Pill, Left/Right Vertical Edge Pill, Compact Acoustic Card, and 1:1 Full-Bleed Poster Card. Free drag across the desktop, 9-point edge/corner snapping, corner drag-to-scale (`75%–125%`), smooth under-card sliding drawers, physical-pixel-locked jitter-free morphing, click-through empty space, and single-instance process protection.
- **Real-Time Audio Spectrums (WASAPI 2048-FFT)**:
  - Compact Pill: 7-bar horizontal / 5-bar vertical flat gradient mini spectrum;
  - Small Card: Gravity Caps, Hi-Fi VFD Matrix, and Mirror Needles (synced seamlessly in both Built-in and Desktop playback modes).
- **Multi-Source Synced Lyrics**: Local disk cache + LRCLIB concurrent timeline consensus + Kugou + NetEase fallback, supporting 3 centered styles (`Beam` / `Ripple` / `Sweep`) with cohesive whole-canvas smooth scrolling, `±0.5s` cumulative sync nudge, wheel browsing with auto-return, and instrumental detection.
- **Spotify BYOK (PKCE, Zero Third-Party Servers)**: Enter your own free Spotify Client ID (all credentials stay strictly on your machine) to unlock:
  - **One-Click 3D Physical Reshuffle Die** in the Queue header (corner-pivot physics roll + zero-stutter full-playlist reshuffle), real-time local + cloud merged Recent History, order-preserving queue jumps, and automatic local-track interleaving in sequential mode;
  - Recently-played sorted Library with pinned Liked Songs, multi-playlist membership picker, cross-field playlist search (title / artist / album), and external playlist shortcuts;
  - **Upgraded Artist & Album Experience**: Official real-time Top 10 tracks (expandable 5 → 10), All Releases secondary page with Albums/Singles filter and Grid ↔ List layout toggle, monthly listeners, individually clickable multi-artist credits & side-cascading context submenus, Spotify Connect device switching, and window-scoped keyboard shortcuts.
- **Hybrid Obsidian Craft & In-App Auto-Updater**: Sculpted 3D pill highlights that smoothly fade into uniform restrained jewel-toned obsidian on cards (optional 180Hz shallow-water click ripples), adaptive corner badge contrast shield, custom right-click obsidian tray menu (with Built-in Player toggle and GitHub Releases atomic hot-swap updater), and full English / Chinese localization.

---

## Download & Run (Windows 10 / 11 x64)

Download the latest binaries from **[Releases](../../releases)**:

- **Installer (Recommended)**: `Cymic_1.1.0_x64-setup.exe` — Borderless obsidian WebView2 installer with custom directory, desktop/Start Menu shortcuts, and standard Windows uninstall support.
- **Portable (No Install)**: `Cymic_1.1.0_x64_portable.exe` — Run directly with zero registry writes; also supports in-app updates.

> Requires Microsoft Edge WebView2 Runtime (built into Windows 11; automatically prompted on Windows 10 if absent).

---

## Connect Your Spotify API (Optional, Recommended)

Without connecting an API, Cymic still works out of the box via Windows SMTC for playback controls, per-app volume, real-time spectrums, and synced lyrics. Connect your personal Spotify Client ID to unlock Queue, Library, Search, and Connect Devices:

1. Sign in to the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) and create a free personal App.
2. Add Redirect URI `http://127.0.0.1:43821/callback` in App Settings and save.
3. Copy your App's **Client ID**.
4. Open the **Library** or **Queue** panel in Cymic (or right-click the system tray → **Connect Spotify**), paste the Client ID, and confirm OAuth in your browser.

All OAuth tokens are stored locally at `%APPDATA%\dev.levi.cymic\spotify_byok.json` and are never sent to any third-party server.

---

## Local Development & Building from Source

### Prerequisites

- Node.js 20+
- Rust toolchain (`rustup`, Windows MSVC)
- Visual Studio Build Tools ("Desktop development with C++" + Windows SDK)

### Commands

```powershell
# Install frontend dependencies
npm install

# Browser UI preview only (mock data)
npm run dev

# Launch full Windows Tauri desktop dev build
npm run tauri dev

# Build Windows release binary + custom obsidian installer & portable exe (outputs to release/)
npm run build:release

# Repackage obsidian installer only (reuses release/cymic.exe)
npm run build:installer
```

---

## Support the Author

Cymic is completely free and open-source under the MIT License. If it makes your desktop listening experience a little nicer, feel free to buy me a coffee:

- **International / PayPal**: [Ko-fi (`ko-fi.com/gin063`)](https://ko-fi.com/gin063)
- **WeChat Pay / Alipay**: [Afdian (`afdian.com/a/gin063`)](https://afdian.com/a/gin063)

---

## Changelog

See [CHANGELOG.md](CHANGELOG.md) for the complete version history.

---

## License

Licensed under the [MIT License](LICENSE).
