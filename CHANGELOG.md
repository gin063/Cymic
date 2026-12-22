# Changelog

All notable user-facing changes to **Cymic** are documented in this file.

---

## v1.0.11 — 2026-12-22

### Added
- **Live Windows System Proxy & Loopback Auto-Fallback**: Added a dedicated system proxy resolver (`net_proxy.rs`) with built-in SOCKS5 (`socks5h://` remote DNS) support across Spotify API, lyrics providers, and the in-app updater:
  - Automatically reads Windows `Internet Settings` (`ProxyEnable`, `ProxyServer`, `ProxyOverride`) and standard proxy environment variables (`HTTP_PROXY` / `HTTPS_PROXY` / `ALL_PROXY` / `NO_PROXY`), correctly handling bare `host:port`, per-protocol `http=...;https=...` (plain HTTP `CONNECT` tunneling), and `socks=...` configurations while always bypassing loopback (`localhost` / `127.0.0.1` / `::1`) for OAuth callbacks.
  - **Hot-Reload Without Restart**: Long-lived HTTP clients detect proxy toggles within 2 seconds (or immediately upon any network error) and rebuild cleanly without restarting Cymic.
  - **Dead Local Proxy Resilience**: Probes configured loopback proxy ports (`<80ms`, typically `<1ms`) and seamlessly falls back to direct connections when a local proxy app is closed—preventing stale `HTTP_PROXY` environment variables from blocking direct Spotify API or lyrics access, and automatically resuming proxy routing once the port opens again.

### Improved
- **Clear Bilingual Spotify Network Feedback**: Unified low-level Spotify connection/timeout errors into a concise bilingual toast (`无法连接 Spotify 服务器，请检查网络或代理` / `Cannot reach Spotify — check network or proxy`), including previously silent Shuffle and Repeat toggle failures, while preserving full diagnostics in `cymic_error.log`.

---

## v1.0.10 — 2026-12-22

### Added
- **WebGL2 Liquid-Ripple In-App Update Progress Bar**: Replaced the static tray download bar with an organic liquid progress bar powered by the same GPU 2D shallow-water heightfield engine as the main Cymic island:
  - Streams live throughput (`speed_bps`) and 0.1% permille progress from the Rust updater so progress glides smoothly at every speed.
  - Features a soft organic leading liquid edge with a consistently vivid highlight and subtle forward glow across slow, steady, and fast downloads.
  - **Synced with Tray "Liquid Ripple" Toggle**: When enabled, live download throughput triggers clean single-ring open-boundary water ripples (or a calm 2.6s left-to-right alive heartbeat at `0 MB/s`) with synchronized SVG `<feDisplacementMap>` foreground refraction across the download icon, status text, and percentage — while keeping the cancel (`×`) button on a topmost undistorted layer. When disabled, renders the clean base organic water bar with zero ripples or text distortion and zero idle overhead.

### Improved
- **Obsidian + Glacier Frost Installer & Uninstaller**: Redesigned the custom borderless setup/uninstall wizard to match Cymic's pure neutral obsidian logo theme (`#09090b`), pairing it with a cool glacier-frost slate showcase preview and a subtle layered backlight halo behind the floating cards.
- **Official Design System Specification**: Polished [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md) into a structured, evergreen contributor and AI-assistant reference covering all Cymic v1.x visual, acoustic, and UX standards.

---

## v1.0.9 — 2026-12-22

### Added
- **In-App Update Cancel Button**: Added an inline cancel (`×`) button directly inside the tray update progress bar during downloads, supporting instant cancellation even when a network connection stalls, automatic cleanup of partial `.new` temporary files, and clean one-click retry once the network recovers.

### Improved
- **Fresh Update Check Headers**: Added `Cache-Control: no-cache` to GitHub Releases update checks so local or proxy caches never serve stale release metadata during manual update checks.

---

## v1.0.8 — 2026-12-21

### Fixed
- **WASAPI Spectrum Engine Auto-Recovery**: Added an automatic recovery loop and 3-signal health watchdog (error-callback detection, default audio output device change tracking, and silent-stall detection while media is actively playing) so the real-time FFT spectrum automatically self-heals after long idle, Windows sleep/wake, monitor audio resets, or switching between speakers and headphones.
- **Auto-Enqueue from Search Results & Artist Top Tracks**: Playing a track from Spotify catalog search results or an Artist's Top Tracks page now automatically enqueues the remaining tracks in order (or shuffled when Shuffle mode is enabled) instead of stopping after a single track.

---

## v1.0.7 — 2026-12-21

### Improved
- **Scroll-Preserving 2D GPU FLIP & Top-to-Bottom Refill Cascade**: Playing a playlist or track deep inside a scrolled Library, Queue, or Recently Played view now keeps your viewport anchored in place while items glide smoothly via GPU FLIP (`520ms cubic-bezier(0.16, 1, 0.3, 1)`). Reaching the last track in Queue cleanly resets scroll to top and cascades newly refilled cloud tracks top-to-bottom via pure CSS `@keyframes`.
- **Drawer Sub-View Auto-Reset**: Collapsing or closing the drawer / side panel automatically resets open search bars, playlist detail sub-views, inline forms, and popovers so re-opening always starts clean.
- **Pixel-Aligned Headers, Covers & Matte Toast Surface**:
  - Unified Small Card drawer header height (`22px`) across Lyrics, Queue, and Library with zero vertical jump while preserving all bottom-edge row calibrations.
  - Pixel-aligned Big Card Library left-column covers (`left: 6px, top: 5px`) flush over Queue covers during cross-dissolve.
  - Aligned bottom Toast and confirmation bar material with the flat matte obsidian surface of the `...` context menu.

### Fixed
- **Long Playlist Scrollbar Drag Twitch & Proportional Thumb**: Locked deterministic heights for virtualized 500–2000+ track playlist rows, isolated active thumb dragging from `ResizeObserver` / `zoom` conflicts, and lowered the minimum proportional thumb floor (with an invisible `±8px` vertical grab cushion) so short and ultra-long playlists remain visibly distinct and effortless to drag.

---

## v1.0.6 — 2026-12-21

### Improved
- **Unified Bottom-Bar Active Indicators**: Aligned Lyrics, Queue, Library, and Device buttons with Spotify Desktop semantics across both Small and Poster cards — white icon + 3px glowing indicator dot when the panel is open, returning to muted grey when closed; active device icon (Desktop / Phone) now updates automatically from `/v1/me/player` with zero extra API requests.
- **Persistent HD Cover Cache & Pre-Seeding**: Persisted the 400-track 640px HD cover LRU cache across restarts and pre-seeded it from Queue, Recently Played, Playlists, Artist Top Tracks, and Albums, eliminating SMTC-to-HD framing shifts on first play.

### Fixed
- **Cold-Start Spotify Playback Handshake**: Actively wakes newly launched or idle Spotify Connect devices via `PUT /v1/me/player` on initial `404/502`, falls back cleanly if a sampled playlist offset URI was removed remotely, and logs detailed play errors to `cymic_error.log`.

### Docs
- Added full-English 2× Retina UI showcase visuals (`docs/showcase/en/`) for [README_EN.md](README_EN.md) and [docs/USER_GUIDE_EN.md](docs/USER_GUIDE_EN.md).

---

## v1.0.5 — 2026-12-21

### Fixed
- **Zero Browser Video Grey-Screen on Interaction**: Permanently enforced Win32 `WS_EX_TOOLWINDOW` on the full-work-area transparent overlay across click-through toggles, preventing Chromium/Electron native window occlusion tracking from blanking YouTube / browser videos to grey while hovering, dragging, or opening the tray menu (also hides Cymic cleanly from `Alt+Tab`).
- **Multi-Source SMTC Mode ("Spotify Only" Off)**:
  - Prioritizes actively playing media sessions (e.g., YouTube Music, YouTube, Bilibili, local players) even when Spotify Desktop remains paused in the background; expands browser audio volume matching to Chrome, Edge, Firefox, Brave, Opera, Vivaldi, and Arc.
  - Added a 6-second thumbnail settle re-check with raw byte comparison so late-arriving browser artwork replaces stale cached covers automatically, and prevented stale Spotify HD covers/IDs from carrying over to non-Spotify sources.
- **Installer & Uninstaller**:
  - Uninstaller corner version badge now reads the live `DisplayVersion` from registry first so in-app atomic updates stay reflected after upgrades.
  - Localized all Rust-side disk error messages in the installer/uninstaller to follow the active Chinese/English UI language.

---

## v1.0.4 — 2026-12-21

### Fixed
- **Installer & Uninstaller Polish**:
  - Directly double-clicking `uninstall.exe` inside the install folder now automatically launches the Uninstall UI (in addition to Windows Apps & Features `--uninstall`).
  - Eliminated left/top non-client white/grey borders and 24px rounded corner artifacts via `.with_undecorated_shadow(false)`, DPI-aware Win32 rounded region clipping (`CreateRoundRectRgn` + `SetWindowRgn`), `DWMWA_BORDER_COLOR = DWMWA_COLOR_NONE`, and `100%` fluid root sizing.
  - Eliminated the brief white/grey flash when closing or finishing the installer by hiding the native window synchronously before WebView2 teardown.

### Docs
- Added full English documentation ([README_EN.md](README_EN.md) & [docs/USER_GUIDE_EN.md](docs/USER_GUIDE_EN.md)) with top-bar quick bilingual switcher links.

---

## v1.0.3 — 2026-12-21

### Added
- **In-App Auto-Updater (System Tray)**:
  - Silently checks `GitHub Releases/latest` shortly after startup (highlights quietly inside the tray without intrusive desktop toasts), with manual check support anytime.
  - Unified `0% → 100%` obsidian progress bar inside the tray item covering streaming download, PE header & SHA-256 verification (continues in background if tray is closed).
  - Prompts **Restart Cymic?** at 100% and performs a ~2ms Windows atomic hot-swap preserving the user's original install path and shortcuts (supports both Installer and Portable builds).

### Fixed
- **Full-App Localization**: Completed English/Chinese localization across runtime error toasts (including idle mute session feedback, rate-limit countdowns, playlist/device errors, and updater states) and residual frontend strings.

---

## v1.0.2 — 2026-12-21

### Improved
- **Spotify Connect Shuffle / Repeat Reliability**: Added coalesced single-flight serialization, post-write verification, and automatic `device_id` fallback retries on transient `404/5xx` responses; spaced queue refresh to prevent audio hiccups when exiting single-track repeat.
- **System Tray Support Channels & Alignment**: Added a cover-accent-tinted **Buy Me a Coffee** entry unfolding **Ko-fi (PayPal)** and **Afdian (WeChat / Alipay)** with smooth bottom-anchored expansion; fixed left-alignment offset on the Disconnect Spotify label.
- **Documentation & Showcase Gallery**: Added 2× Retina showcase renders across `README.md` and refreshed `docs/USER_GUIDE.md` & `docs/DESIGN_SYSTEM.md`.

---

## v1.0.1 — 2026-12-20

### Improved
- **1:1 Full-Bleed Big Card & Seamless Drawers**: Symmetrical perceptual cover fade with soft mirrored bottom bleed (eliminating 1px edge lines and grey wash), seamless side panel, stationary drawer anchoring on both Small and Big Cards, and 120fps bottom-dock drawer layout.
- **Cover & Palette Engine**: Cross-dissolve cover & track metadata transitions across all forms, 640px HD queue cover preloading, stale cloud cover guard, and improved dark/metallic cover accent extraction.
- **Lyrics & Search**: Concurrent LRCLIB timeline consensus engine, 3 centered lyric styles (`Beam` / `Ripple` / `Sweep`), cumulative `±0.5s` in-place offset nudge, and cross-field multi-word playlist search (`title / artist / album`).
- **Window-Scoped Spotify Shortcuts**: Removed global OS hotkeys in favor of focus-scoped Spotify shortcuts (`Space`, `Ctrl + ←/→/↑/↓`, `Ctrl + Shift + ↓`, `Ctrl + S`, `Ctrl + R`, `F5`).
- **Local-File Queue Parity & Persistent Modes**: Restored next-track visibility during local-file playback, interleaved local playlist tracks in sequential queues, and permanently persisted Shuffle/Repeat preferences.

---

## v1.0.0 — 2026-12-19

### Highlights
- **Initial Stable Public Release**: Four-state borderless obsidian floating island (Horizontal Pill, Vertical Edge Pill, Compact Acoustic Card, 1:1 Poster Card) with 9-anchor magnetic snapping and `75%–125%` corner drag-to-scale.
- **WASAPI 2048-FFT Spectrums**: Three switchable visualizers — Gravity Caps (Velocity Verlet micro-rebound), 12-row Schmitt-hysteresis Hi-Fi VFD Matrix, and Mirror Needles.
- **Spotify BYOK (PKCE) & Custom Installer**: Local-only OAuth PKCE integration for Queue, Recent History, Library, External Playlists, Artist/Album pages, and Connect Devices, packaged with a custom borderless obsidian WebView2 installer and portable executable.
