# Cymic Official Design System & Architecture Guidelines

> **Status**: Authoritative specification for **Cymic v1.x** (Windows floating obsidian acoustic companion).
> **Audience**: Contributors, fork maintainers, and AI coding assistants (Cursor, Claude Code, Codex, Antigravity, etc.).
> All UI additions, motion tweaks, component refactors, and installer changes should adhere to these rules so Cymic retains a cohesive visual and acoustic identity. Any intentional deviation should be documented alongside the change and synced back here.

---

## 1. Visual Surface & Material Rules

### 1.1 Borderless Solid Obsidian Surfaces
- **Flat Borderless Solid Obsidian** is the global default container style:
  - **Main island surface (`.island-shell`)**: `#08080b` base layered over a fixed high-resolution **`1280 × 1024`** offscreen WebGL2 ambient canvas (prevents black-flash resize artifacts during expand/collapse), finished with **monochrome physical-pixel-aligned TPDF dithering (`0.90/255`, `u_physSize`)** to eliminate dark-tone gradient banding. Small Card and Poster Card share uniform ambient intensity (`0.72`); Poster side panels render transparent directly over the unified canvas.
  - **Floating menus, Toasts & confirmation bars (`.track-menu-card`, `.island-toast`, `.island-confirm-card`)**: Unified matte obsidian surface — `#0c0c10` solid base + subtle single-source ambient wash (`.track-menu-glow`, fixed-pixel `180px × 120px` top-left wash at `11%` accent / `14%` rose-red error for `31px` bars to avoid squashed dual-edge specular gloss) + fine micro-grain (`.track-menu-grain`, `opacity: 0.032`) + soft grounded drop shadow. Body text uses `rgba(255, 255, 255, 0.9)` (`#fca5a5` on errors), with **no leading status icon**, and asymmetric fade (`260ms` in / `420ms` out).
  - **Edges & elevation**: **Zero `border` and zero `1px inset` strokes** on cards; rely solely on clean exterior drop shadows:
    ```css
    box-shadow:
      0 5px 14px -3px rgba(0, 0, 0, 0.48),
      0 2px 5px rgba(0, 0, 0, 0.28);
    ```

### 1.2 Global Visual Prohibitions
Do **not** introduce the following patterns into Cymic UI unless explicitly approved as a new exception:
1. **No glossy / specular radial sheen** that makes flat bars look like 3D gel pills.
2. **No 3D bevels, embosses, or bright top inset highlights**.
3. **No frosted glass blur** (`backdrop-filter: blur(...)`).
4. **No hard divider lines** between card zones or panel headers — separate hierarchy through spacing, alignment, and contrast.
5. **No colored emojis** anywhere in the app UI, system tray, toasts, or installer — use crisp monochrome vector SVGs exclusively.

> **Approved Exceptions (2 total)**:
> - **Cover corner source badge shield (`.cover-mono-corner.is-shielded`)**: May apply a subtle local contrast backing when the album art's bottom-left corner has high noise or low contrast against the monochrome platform mark.
> - **Installer secondary buttons (Finish / Cancel)**: Transparent background + `1px solid rgba(255, 255, 255, 0.28)` hairline border + crisp white bold label (no blur, no gloss, no hover lift).

---

## 2. Brand Identity, Typography & Copy

### 2.1 Official Acoustic Core Logo (`[Logo]YMIC`)
- Vector mark: Double-Ring Acoustic Core `C` (`viewBox="8.1 7.6 42.3 48.8"`) — open outer C-ring, translucent inner arc, and central acoustic core dot (optionally tinted with the active track accent during playback).
- Wordmark lockup replaces the initial `C` with the acoustic mark (`[Logo]YMIC`), optically flush top and bottom:
  - **Installer header**: Native `Michroma` `25px` (`font-weight: 400`, never faux-bolded, `letter-spacing: 0.14em`), mark `17.8px × 20.5px`, `translateY(1.5px)`, `gap: 4px`.
  - **System tray header**: Native `Michroma` `12px` (`font-weight: 400`, `letter-spacing: 0.14em`), mark `8.2px × 9.4px`, `translateY(1.35px)`, `gap: 2px`.

### 2.2 Font Stack
- **Chinese & general UI copy**: Bundled **`Resource Han Rounded CN`** (Cyano Hao full Simplified GB glyph set `v0.990`; do **not** replace with Japanese-cmap `GenJyuuGothic`, which misses common Simplified Chinese glyphs) with system sans fallback.
- **Latin titles / artists / albums**: `Inter` first.
- **Brand wordmark / version badges / timestamps / track durations**: `Michroma` (tabular numeric cadence).

### 2.3 Bilingual Terminology (`src/i18n/index.ts`)
- Full Chinese / English / Auto-OS localization with concise labels:
  - Fixed Chinese terminology: **浮岛** (never "灵动岛"); **队列** (not "播放队列"); **曲库** (unified library tab); **已点赞** (not "我喜欢 / 喜欢"). Heart/like copy is unified under playlist management rather than separate "Like / Unlike" labels.
  - System tray toggle labels remain static nouns (**显示浮岛 / Show Island**, **仅 Spotify / Spotify Only** — default on); state is communicated solely by the right-side switch.

---

## 3. Card Forms, Docking & Motion Language

### 3.1 Four Card Morph States & Poster Cover Blending
| Form | Base Size | Notes |
| :--- | :--- | :--- |
| Horizontal Pill (Top / Bottom) | `300 × 48` | Cover + 7-bar mini spectrum or title; expands on cover hover |
| Vertical Edge Pill (Left / Right) | `54 × 78` | Auto-switches when docked to left/right screen edges; dark covers keep a subtle `rgba(255,255,255,0.14)` 1px inner edge |
| Acoustic Small Card | `412 × 214` (`468px` with drawer) | Cover + 3-line metadata + full-width spectrum + progress bar + symmetric control bar |
| 1:1 Poster Card | `300` main + optional `328` side panel | Full-bleed square artwork seamlessly blended into lower controls; unfolds side panel flush over the shared canvas |

- **Poster Card Symmetric Cover-to-Controls Mask**:
  - Hosted inside a single `366px` `.poster-hero-mask` container: top 74% (`0..222px`) preserves 100% original cover clarity; perceptual gamma fade midpoint sits cleanly above the track title (`y = 292px, alpha = 0.26`) and tapers symmetrically to `alpha = 0` at `y = 356px`.
  - Underlying `.poster-hero-bleed` softly mirrors and blurs the bottom cover edge (`blur(14px) brightness(0.72) contrast(1.12) saturate(1.22)` + `clip-path: inset(0 0 6px 0)`), preventing 1px seam lines, double-flashes, or washed-out grey bands on high-contrast white-text covers.
- **Flicker-Free Track Switching & Cover Loading**:
  - Dual-buffer cross-dissolve on artwork and metadata across all card forms.
  - Persistent 400-track 640px HD cover LRU cache (`cymic_hd_cover_cache_v1`) pre-seeded from Queue, Recently Played, Playlists, Artist Top Tracks, and Albums for instant `0ms` sharp switches (cache misses decode off-screen via `img.decode()` before a `180ms` single-mask crossfade).
  - `SpotifyExtraState` verifies `track_title` / `track_artist` to block stale cloud artwork bounces (`new → old → new`), re-extracts palette/spectrum colors on HD arrival, and guards against false border-crop scaling on pure white/black artwork.

### 3.2 Docking, Scaling & Easing
- **9-Zone Magnetic Edge Docking** (4 corners + 4 edge midpoints + free float): expand/collapse always anchors to the docked edge without position jumps or ghost frames.
- **In-Place Drawer Anchoring**:
  - **Small Card**: Opening the bottom drawer keeps playback controls stationary and extends downward; shifts upward by the exact shortfall only when bottom screen clearance is insufficient. `.island-expanded.has-drawer` locks `height: 468px; top: 0; bottom: auto;` to eliminate per-frame reflow stutter when docked to the bottom edge.
  - **Poster Card**: In undocked states (`free / top / bottom`), unfolding the side panel keeps the main Poster Card anchored in place and expands rightward or leftward based on available screen clearance.
- **Aspect-Locked Corner Resize (`0.75x ~ 1.25x`)**:
  - Subtle bottom-right invisible handle (clear of the volume bar) with 2-stage breathing indicator (soft dim arc on card hover → crisp bright on handle hover); double-click resets `100%`. Uses native WebView2 CSS `zoom` with synchronized base dimensions.
- **Scroll-Preserving 2D GPU FLIP & Refill Cascade**:
  - Playing deep inside a scrolled Library, Queue, or Recently Played view preserves `scrollTop` in place and glides reordered cards/rows via GPU FLIP (`520ms cubic-bezier(0.16, 1, 0.3, 1)`).
  - Playing the final track in Queue resets scroll cleanly to top and cascades refilled cloud tracks top-to-bottom via declarative CSS `@keyframes cymic-row-cascade-in` (`480ms`, `42ms` stagger, `fill-mode: both`).
- **Standard Easing & GPU Transitions**:
  - Primary curve: `cubic-bezier(0.22, 1, 0.36, 1)`.
  - Inline search bars / forms translate via GPU `transform` (`.gpu-search-list-wrap`) rather than animating layout `height`.
  - **WebGL Liquid Ripple**: Off by default (toggleable in system tray); when enabled, ripples across the entire active expanded surface on non-cover clicks.

---

## 4. Calibrated Core Engines (Preserve Tuned Parameters)

These subsystems have undergone frame-by-frame tuning. Contributors should preserve their physics curves, thresholds, and visual framing unless intentionally redesigning them:

1. **Real-Time Audio Spectrum (`src-tauri/src/audio_fft.rs` + `src/components/SpectrumVisualizer.tsx`)**:
   - WASAPI loopback capture at `16ms` cadence (~60Hz when visible; skips IPC when hidden or silent), protected by an automatic recovery loop + 3-signal health watchdog (error-callback instant rebuild, default playback device hot-migration, and silent-stall self-healing after long idle / Windows sleep).
   - **Style 1 (Gravity Keycaps)**: Tight bar tracking + inertial cap toss + single damped micro-bounce (`restitution 0.34 / 0.31`, ~`3–4px` rebound with zero chatter).
   - **Style 2 (VFD Matrix)**: Pure 12-row LED matrix (`rowGap = 1.3px`, no floating white cap) using shortest-arc HSL hue interpolation (`L = 0.34 → 0.78`), Schmitt-trigger hysteresis (`+0.62` on / `+0.18` off) + `55ms` per-cell anti-flicker debounce (`barAttack = 95 / barDecay = 38`).
   - **Style 3 (Center-Symmetric Needles)**: Uniform linear return speed across all bars (tall peaks settle organically slower than short bars).
   - **Style switcher button**: Positioned left of the Small Card pin icon; revealed on spectrum hover with delayed fade-out.
2. **Synced Lyrics Engine (`src-tauri/src/lyrics.rs` + `src/components/DynamicIsland.tsx`)**:
   - 4-tier cascade: local cache → concurrent LRCLIB multi-candidate timestamp consensus → Kugou public LRC → NetEase public LRC (with strict cover/duration anti-mismatch filtering).
   - **3 centered lyric motion modes**: `beam` / `wave` / `sweep` (vertical top-to-bottom progress fill `.lyric-scheme-sweep`), switched via the concentric 3-ring acoustic icon.
   - **Timeline offset controls**: `-0.5 / +0.5` accumulate in-place with cross-dissolve feedback; click resets to `0`.
   - Zero vertical gradient mask — uses `.is-edge-clipped` whole-line clipping to guarantee no half-sliced bottom text.
3. **Adaptive Cover Palette (`src/bridge/mediaBridge.ts`)**:
   - `60 × 60` sampling prioritizing vivid accents on dark, black-green, and black-gold artwork so moody covers never wash out to flat grey.

---

## 5. UX Interaction Standards

### 5.1 Library, Lists & Playback Controls
Applies uniformly across Queue, Recently Played, Search Results, Artist Top Tracks, Album Tracks, and Playlist Details:
- **Explicit Play Targets**: Playback starts **only** when clicking the dedicated play icon / cover play hotspot. Clicking a track row background or a playlist card opens details (never accidental autoplay); adding an external playlist link only adds it to Library.
- **No Auto-Focus on Inputs**: Search bars, link inputs, playlist forms, and Client ID fields never use `autoFocus` — users click explicitly to type. All inline confirm buttons share `.create-pl-row` + `.byok-input` + `.byok-connect-btn` (`32 × 28px`, `8px` radius, solid `#ffffff` fill, dark `<Check />`).
- **Track & Playlist Context Menus (`...`)**:
  - Track rows expose a single `...` button (main player card retains the top-right `+` ring for the current track). Membership is probed silently in the background to offer **View Artist / View Album / Add to Playlist / Remove from Playlist**.
  - Destructive actions (Disconnect Spotify, Remove Shortcut, Remove Track) require a unified bottom-anchored confirmation bar (`.island-confirm-card`, dismissed on outside click or `Esc`).
- **Header Alignment & Drawer Auto-Reset**:
  - Small Card drawer headers lock to a unified **`22px`** height (`22 × 22px` icon buttons) across Lyrics, Queue, Library, and Devices so titles and actions align with `0px` vertical shift while preserving exact bottom-edge row framing (`210px` viewport: 5 Queue rows with `2.5px` gap, 4 Library rows, zero clipped covers or partial lyrics).
  - Poster Card Library left-column covers align flush (`left: 6px, top: 5px`, `padding: 5px 6px 7px`) over Queue covers so cross-dissolve transitions leave zero top-left ghosting.
  - Closing or collapsing any drawer / side panel automatically resets open search bars, playlist detail sub-views, inline forms, and popovers while preserving persistent user preferences and caches.
- **Deterministic Virtualized Scrolling**:
  - Long playlists (up to 2,000 tracks; Liked Songs up to 300) render inside a single `.queue-list-inner` wrapper with exact fixed heights (`44px` Poster / `40px` Small Card matching `contain-intrinsic-size` 1:1) so `scrollHeight` never drifts during drag.
  - `SmoothScrollArea` isolates active pointer dragging from `ResizeObserver` / `onScroll` feedback, compensates for CSS `zoom`, and scales thumbs proportionally down to `12px` (`10px` compact) with a `±8px` invisible vertical grab cushion.
- **Queue Continuation & Local Files**:
  - Playing from Search Results or Artist Top Tracks automatically enqueues the remaining tracks in order (or shuffled when Shuffle is active).
  - Shuffle and Repeat states persist permanently across restarts, using `65ms` coalesced debounce + single-flight serialization + `900ms` post-write verification.
  - Local files (`spotify:local:`) are preserved cleanly in sequential playlist queues (read-only badge, 1-hop `media_next` when at index `0`).
- **Bottom-Bar Active Indicators**:
  - Lyrics, Queue, Library, Devices, Shuffle, and Repeat follow Spotify Desktop semantics: pure white + `3px` glowing dot below when active/open, muted grey when closed. The Devices icon switches automatically between Desktop and Smartphone based on live `/v1/me/player` `device.type`.

### 5.2 Long-Text Handling & Navigation Stack
- Never use `...` truncation on titles, artists, albums, or playlist names — apply `18px` right-edge soft fade (`text-overflow: clip` + `mask-image`) paired with `HoverGlideText` / `ListGlideText` horizontal hover glide (`42px/s`, `0.18s` delay, zero idle `ResizeObserver`).
- Drill-down navigation uses a bounded `navStack` (max 24 entries, $O(1)$ DOM via `AnimatePresence mode="wait"`). Root views hide `←`; drill-down views show `←` aligned with `×` via `renderSideDetailChrome`.

### 5.3 System Tray, Shortcuts & Window Interaction
- **System Tray Menu (`TrayMenuCard.tsx`)**:
  - Top bar: `[Logo]YMIC` + synchronized version badge `vX.Y.Z`.
  - Every tray menu item responds cleanly to both left-click and right-click.
  - Toggles (**Show Island**, **Spotify Only**, **Liquid Ripple**) keep the menu open on click.
  - **In-App Updater**: Silently checks `GitHub Releases/latest` (`Cache-Control: no-cache`) 3.5s after boot (highlights quietly inside the tray with zero desktop toast). Downloading renders an inline WebGL2 organic liquid progress bar (`TrayUpdateRippleBar.tsx`, `0% → 100%`) tinted by the active cover palette with a uniformly vivid leading front & forward glow, plus a topmost undistorted `×` instant-cancel button (aborts stalled sockets immediately and cleans up `.new` partials). When the tray **Liquid Ripple** switch is enabled, real-time throughput drives single-ring open-boundary shallow-water ripples (2.6s left-to-right alive heartbeat at `0 MB/s`) and synced SVG `<feDisplacementMap>` foreground refraction over the download icon, label, and percentage (excluded from `×`); when disabled, it renders the clean base organic water bar with zero ripples or text distortion. Completes to **Restart Cymic?**, performing a ~2ms Windows atomic `.exe` hot-swap preserving install path and registry `DisplayVersion`.
  - **Support Drawer**: Accented by the current cover palette (fallback `#d8dde8` on monochrome covers), expanding upward in-place with Ko-fi and Afdian options.
- **Native Desktop Widget Hygiene**:
  - Non-input surfaces block browser context menus, native drag-out, sticky focus rings, and `Tab` focus roaming; `<input>` and `<textarea>` retain full native editing.
  - **Window-Scoped Spotify Shortcuts** (zero global OS hotkey hijacking): active only when Cymic is focused and not typing — `Space`, `Ctrl + ← / →`, `Ctrl + ↑ / ↓` (±5%), `Ctrl + Shift + ↓` (mute), `Ctrl + S` (shuffle), `Ctrl + R` (repeat), `F5` (refresh).

---

## 6. Custom Obsidian Installer (`installer/`)

Single-file borderless WebView2 installer (`Cymic_X.Y.Z_x64-setup.exe`):
- **Window geometry & surface**: `756 × 444`, `border-radius: 24px`, Logo-matched pure neutral obsidian (`#09090b`, zero purple cast), `.with_undecorated_shadow(false)` + DPI-aware Win32 `CreateRoundRectRgn` + `DWMWA_BORDER_COLOR = DWMWA_COLOR_NONE`, hidden synchronously before WebView2 teardown (zero white/grey border or close flash).
- **Left showcase stage (`396px`)**: Proportional Small Card + Pill preview in neutral concentric SVG rings backed by a soft cool glacier-frost backlight halo (`.stage-card-glow`), using copyright-safe original mock track **`Still Water — Sora Veil`** in cool glacier-frost slate palette, Style 3 needles spectrum, and quiet `Michroma 9.5px` version badge `vX.Y.Z` in the bottom-left corner (uninstaller prefers live registry `DisplayVersion`).
- **Right flow (no divider)**: `[Logo]YMIC` header, install path + payload size aligned with checkboxes (`padding-left: 24px`), bilingual switcher (auto-detects OS locale), pure white primary buttons (`#ffffff` / `#08080c`), hairline secondary buttons, and restrained neutral Uninstall button (no alarming red styling). Double-clicking `uninstall.exe` auto-enters Uninstall mode.

---

## 7. Performance & Stability Guardrails

Verify these invariants before shipping any change:
1. **Diff-Gated SMTC IPC**: Never re-emit unchanged base64 cover strings in `smtc.rs`; transmit artwork only on track change or raw-byte thumbnail updates, keeping paused IPC near zero.
2. **GPU & Power Scheduling**:
   - **Never** add `--force-high-performance-gpu` back to `tauri.conf.json` (triggers Optimus cross-GPU copy stutter on dual-GPU laptops).
   - Preserve Chromium anti-background-throttling flags, `disable_windows_ecoqos()` at startup, and permanent Win32 `WS_EX_TOOLWINDOW` across click-through toggles (prevents Chromium video occlusion grey-screens).
3. **Bounded Memory**: Keep LRU caps in `mediaBridge.ts` (artists ≤ 20, albums ≤ 20, playlists ≤ 12, saved URI set ≤ 320, persisted HD cover cache ≤ 400) and `navStack` ≤ 24.
4. **Spotify API Resilience & Logging**:
   - Route all GETs through `get_with_retry` with **per-bucket 429 cooldowns** (`playlists` / `liked` / `catalog` / `player` isolated), avoid heavy batch `GET /v1/tracks?ids=...`, cap playlist pagination concurrency at `4`, and prefer cached reads (5-min TTL + manual refresh).
   - Write runtime errors (never tokens or credentials) to `%APPDATA%\dev.levi.cymic\cymic_error.log` with `256 KB` rotation to `.log.old`.
