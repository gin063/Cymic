# Cymic User Guide (v1.1.0)

[简体中文](USER_GUIDE.md) · **English**

Cymic is a floating obsidian acoustic music player for Windows 10 / 11 with a **Built-in Spotify Web Playback SDK Engine** (plays music directly with zero Spotify Desktop RAM overhead), supports live queue-preserving hot-switching with **Spotify Desktop**, and remains compatible with any Windows SMTC media player.

![Cymic Multi-Form Floating Island Overview](showcase/en/01-hero.png)

---

## 1. Quick Start

### 1.1 Installation & Launch
- **Installer (`Cymic_1.1.0_x64-setup.exe`)**: Double-click to run the borderless obsidian setup wizard. Supports custom install paths, desktop/Start Menu shortcuts, and standard Windows uninstallation (both via Windows Apps & Features and by double-clicking `uninstall.exe`).
- **Portable (`Cymic_1.1.0_x64_portable.exe`)**: Double-click to run immediately with zero installation or registry writes.
- **Single-Instance Guard**: Launching Cymic a second time automatically exits the duplicate process and wakes the running floating island if hidden in the tray.
- **Built-in Lightweight Playback (Default ON, Zero Desktop Wake)**: Once connected to your personal Spotify API (Premium required), Cymic registers as an official `"Cymic"` Spotify Connect device and plays audio directly inside WebView2 (256 kbps AAC, zero Spotify Desktop RAM). Cold startup never forces `Spotify.exe` open. Whenever you want Lossless FLAC, offline cache, or EQ, toggle **Built-in Player** off in the tray to hot-switch seamlessly to Spotify Desktop.

### 1.2 Connecting Your Spotify Personal API (BYOK PKCE)
Without an API connection, you still get core playback controls, per-app volume, real-time spectrums, and synced lyrics. Connecting your free personal Client ID unlocks Queue, Recent History, Library, Liked Songs, Catalog Search, External Playlist Links, Artist/Album pages, Spotify Connect device switching, and 640px HD album art.

![Spotify PKCE Setup and 1:1 Poster Mode](showcase/en/06-byok-setup.png)

1. Go to the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) and create a free personal App.
2. Add `http://127.0.0.1:43821/callback` under **Redirect URIs** and save (you can copy this URI with one click inside Cymic).
3. Copy your App's **Client ID**.
4. Open the **Library** or **Queue** panel in Cymic (or right-click the system tray icon → **Connect Spotify**), click the input field to paste your Client ID, click the connect button on the right, and confirm authorization in your browser.
5. To switch accounts or re-authorize, right-click the system tray icon → **Disconnect Spotify** (click again after it turns red to confirm) to clear local credentials and playlist cache.

> **Privacy**: Authentication uses secret-less OAuth PKCE. Your tokens and local playlist snapshot index are stored exclusively in `%APPDATA%\dev.levi.cymic\` and never leave your machine to any third-party server.

---

## 2. Four Morphing Forms, Snapping & Proportional Scaling

| Form | How to Trigger | Best Used For |
| :--- | :--- | :--- |
| **Horizontal Pill** (Top / Bottom / Free) | Auto-collapses when pointer leaves | Low-distraction ambient presence with cover, track info, and 7-bar mini spectrum |
| **Vertical Edge Pill** (Left / Right Edge) | Drag to left or right screen edge and release | Minimalist docked widget with cover and 5-bar mini spectrum |
| **Compact Acoustic Card** | Hover over the **album cover** on the Pill | Everyday quick controls: full-width live spectrum, scrub bar, transport, volume, and downward drawer |
| **1:1 Poster Card** | Click the album cover on the Compact Card | Immersive listening + seamless side panels (Lyrics / Queue / Library / Artist / Album / Devices) |

### Dragging, Snapping, Pinning & Corner Scaling
- **Free Drag**:
  - Pill mode: drag anywhere **outside the album cover** (hovering the cover expands without accidental drags).
  - Small / Big Card: drag any empty surface (or press-and-drag ≥ 6px on the Big Card cover).
- **9-Anchor Magnetic Snapping**: Release near any screen edge or corner to snap cleanly to a `10px` margin; releasing along the left/right middle edge morphs automatically into the Vertical Edge Pill.
- **Pin Lock (Shared Across Small & Big Cards)**:
  - Click the top-right **Pin** icon (turns solid white) to keep the card expanded and lock its screen coordinates against accidental drags. Switching between Small and Big Card preserves your pin state.
  - Click again (hollow icon) to restore free dragging and auto-collapse.
- **Proportional Corner Drag-to-Scale (`75%–125%`)**:
  - Move your pointer onto the Small or Big Card to subtly reveal the **curved three-dot** corner handle in the bottom-right; drag to scale proportionally (with a live percentage pill), or **double-click the handle to reset to `100%`**.
- **Stationary Under-Card Sliding Drawers**:
  - Opening a drawer on the Small Card keeps playback controls anchored while the fully rendered drawer slides smoothly out from underneath the main card (and tucks cleanly back underneath before unmounting; shifts upward only when screen space below is tight).
  - Opening a side panel on an un-docked Big Card keeps the main cover card stationary and unfolds adaptively left or right; snapping across screen edges cross-glides the main card and side panel smoothly on dual tracks.
- **Quick Toggle Between Big & Small Card**: Tap anywhere on the Big Card's cover (or click the top-right shrink icon) to return to the Small Card.

---

## 3. Playback Controls & Real-Time Spectrums

![Cymic Three Real-Time Audio Spectrum Engines](showcase/en/02-spectrums.png)

### 3.1 Playback, Persistent Modes & Scrubbing
- **Play / Pause, Previous, Next, Shuffle, Repeat**: Active Shuffle and Repeat states highlight in pure white with a bottom indicator dot and **persist permanently** across app restarts and track changes.
- **Progress Bar**: Click or drag anywhere to seek accurately; click the right-hand total duration to toggle **remaining time** (`-mm:ss`).
- **Independent Volume**: Click the speaker icon to mute/unmute. In **Built-in Player** mode, the slider directly controls Cymic's own persisted playback volume; when playing on external desktop apps, it seamlessly controls the active player's Windows Core Audio session volume (0ms local latency, leaving other apps untouched).

### 3.2 Real-Time Audio Spectrums (Small Card)
- Three WASAPI Loopback 2048-FFT visualizers dynamically colored by the live album cover:
  1. **Gravity Caps**: Bars push luminous white peak caps upward; caps fall with Velocity Verlet gravity and bounce subtly once on contact.
  2. **Hi-Fi VFD Matrix**: 12-row borderless LED matrix with smooth bottom-to-top cover-hue luminance ramp and hardware-style Schmitt hysteresis anti-flicker.
  3. **Mirror Needles**: 40 slender symmetrical needles centered along the horizontal axis with linear return.
- **Switching Styles**: Hover over the Small Card's **spectrum area** to fade in the spectrum style icon to the left of the Pin button; click to cycle styles. Moves out of the way automatically when you leave.

---

## 4. Panels & Features

Click the icons along the bottom-left bar (opens a downward drawer on Small Card or a seamless side panel on Big Card):

![Cymic Synced Lyrics Drawer and Seamless Play Queue](showcase/en/03-lyrics-queue.png)

### 4.1 Lyrics
- Automatically fetches synced LRC via Local Cache → **LRCLIB Concurrent Timeline Consensus** (with Traditional/Simplified normalization & mismatch guard) → Kugou → NetEase, and detects instrumental tracks.
- **3 Centered Motion Styles & Cohesive Whole-Canvas Scroll**: Lyric transitions glide the entire lyric sheet as one unified smooth motion; click the **concentric core** icon next to the Lyrics title to cycle:
  - **Beam**: Top-down luminous focus with subtle active-line glow;
  - **Ripple**: Soft glowing active line with outward liquid ripple waves across adjacent lines;
  - **Sweep**: Soft vertical light sweep across the active lyric line.
- **Timing Nudge & Browsing**: Click `-0.5` / `+0.5` repeatedly to accumulate offset in place (click the offset badge to reset to `0`); click any lyric line to jump playback; scroll freely and Cymic auto-returns to the live line 2.2s after you stop scrolling.

### 4.2 Queue, 3D Reshuffle Die & Recent History
- Switch between **Queue** and **Recent** in the panel header.
- **Queue & One-Click 3D Reshuffle Die**:
  - Displays upcoming tracks with smooth linear list animation when tracks advance. Hover any cover and click Play for instant order-preserving jumps (auto-continues within the same playlist at queue end). In sequential playback, local playlist files omitted by Spotify Cloud are automatically interleaved back into the queue with a `Local` badge.
  - **3D Physical Reshuffle Die**: While Shuffle is ON, click the 6-sided die in the Queue header to roll it on its corner pivot and generate a fresh full-playlist random queue with zero audio stutter (remembers the last rolled face across restarts). If Shuffle is OFF, clicking safely blocks and shows a `Turn on Shuffle first` toast.
- **Recent**: Merges real-time local play history ahead of Spotify Cloud recently-played tracks (bypassing Spotify's 30s cloud lag). Playing any track directly from **Recent** preserves your existing Up Next queue intact.
- **Unified `···` Menu & Multi-Artist Submenu**: Queue, Recent, Search, Playlist Detail, Artist Top Tracks, and Album Tracks share a clean `···` menu with **View Artist / View Album / Add to Playlist** (plus **Remove from Playlist** if already saved). On collaborations, hovering or clicking **View Artist** unfolds a side-cascading submenu to jump to any featured artist.

### 4.3 Library, Playlist Details & Catalog Search

![Cymic Library Grid and Spotify Connect Device Switcher](showcase/en/05-library-devices.png)

- **Library Home**:
  - Top bar keeps things uncluttered: **Library + Refresh** on the left; **Search / External Playlist Link / Close** on the right.
  - **Recently Played Ordering**: **Liked** and all personal playlists sort automatically by most recently played; displayed as a 2-column cover grid on Big Card and a compact list on Small Card.
  - **Intentional Click Rules**: Click the corner Play button on a cover to start playback (sequential order strictly follows **newest-added first**); click the card itself to open playlist details. Hover the top-right `···` menu on any card to **Edit Playlist / Remove from Library** (owned) or **Save to Library / Remove from Library** (external).
- **External Playlist Shortcut (`Link2`)**:
  - Paste any public Spotify playlist URL or Spotify editorial/algorithmic playlist link to pin it to your Library. For editorial playlists restricted by Spotify Dev Mode API, Cymic parses tracks and artwork via Spotify's official public embed page.
- **Playlist Detail**:
  - Minimal top bar (**Search / Refresh / Close**); in-playlist search matches across **track title, artist, and album** with multi-word accent folding.
  - Personal playlists and Liked Songs sort newest-added first (`added_at DESC`) with individual album artwork.
- **Global Search**: Search across **Tracks / Artists / Albums** from the Library home page and drill directly into Artist or Album pages.

### 4.4 Add to Playlist & Multi-Playlist Management
- Click the quick **`+`** circle on the main player card (or `···` → **Add to Playlist / Remove from Playlist** on any track row) to open the playlist picker.
- Displays Liked Songs and all personal playlists sorted by recently played. Using a local `snapshot_id` index, Cymic highlights every playlist already containing the track with a solid white checkmark.
- **Two-Way Toggle**: Click an unchecked playlist to add; click a checked playlist to remove (with confirmation). Click the top-right `+` to create a new playlist and add the track immediately.

### 4.5 Artist Pages, All Releases, Album Pages & Spotify Connect Devices
- **Artist Pages (Top 10 + All Releases + Monthly Listeners)**:
  - Click any artist name on the main player (collaborations support individually hoverable & clickable artist chips) to open their detail panel directly, with unlimited multi-level navigation via the top-left `←` button.
  - **Top Tracks**: Displays official real-time stream-ranked Top 10 tracks (shows 5 by default; click **More / Less** to smoothly unfold tracks 6–10, with full collaboration credits).
  - **All Releases Secondary Page**: Click **See All ›** on the Albums row to browse the full discography sorted reverse-chronologically by year, with independent **Albums / Singles** filters and a **Grid ↔ List** layout toggle (preference persisted).
  - Displays live monthly listener counts below the artist hero portrait.
- **Album Pages & Spotify Connect Devices**: Click any album title to jump straight to its tracklist. Click the device icon next to the volume bar to switch playback seamlessly across Built-in `"Cymic"`, Desktop, Phone, and Speakers. An active dot glows beneath the icon, and the icon automatically switches to a smartphone silhouette when playing on a phone.

---

## 5. System Tray Menu & Keyboard Shortcuts

![Cymic Custom Obsidian Tray Menu and Borderless Installer](showcase/en/04-tray-installer.png)

### System Tray (Windows Taskbar)
- **Left-click tray icon**: Toggle Island visibility smoothly (0% GPU usage while hidden).
- **Right-click tray icon**: Opens the custom obsidian tray menu (**both left-click and right-click activate menu items**):
  - **Show Island**: Toggle visibility without closing the menu.
  - **Reset Position**: Snap the Island back to top-center immediately.
  - **Spotify Only** (on by default): Restricts control to Spotify; turn off to control browsers or other Windows SMTC media players.
  - **Built-in Player** (on by default): Plays music directly through Cymic's embedded Spotify Web Playback SDK (zero Spotify Desktop RAM, up to 256 kbps AAC). Toggle off anytime to hot-switch seamlessly to local Spotify Desktop (Lossless FLAC / offline cache / EQ) while preserving your queue and playback position; if Spotify Desktop closes mid-playback while Built-in Player is enabled, Cymic automatically continues seamlessly.
  - **Liquid Ripple** (off by default): Enables 180Hz physical shallow-water click ripples and optical refraction across cards.
  - **Language**: Instant **Auto / 中 / EN** switching (also updates Spotify API artist/album locale).
  - **Connect / Disconnect Spotify**: Quick shortcut to connect when signed out; when connected, clicking cross-dissolves to a crimson confirmation state to prevent accidental disconnects.
  - **Check Updates (In-App Auto-Updater)**: Silently checks `GitHub Releases/latest` once shortly after startup (no intrusive desktop toasts—highlights quietly inside the tray), or click anytime to check manually. Confirming runs a unified `0% → 100%` progress bar (streaming download + PE header & SHA-256 verification, continuing in background even if the tray closes), then prompts **Restart Cymic?** for a ~2ms atomic hot-swap preserving your exact install folder and shortcuts (works for both Installer and Portable builds).
  - **Buy Me a Coffee**: Click to smoothly unfold **Ko-fi (PayPal)** and **Afdian (WeChat / Alipay)**.
  - **Quit**: Exit Cymic cleanly.

### Window-Scoped Keyboard Shortcuts (Matches Spotify Desktop)
Active only when the Cymic window has focus and you are not typing in an input field—**zero global OS hotkey hijacking** (never conflicts with editors or full-screen games):

| Shortcut | Action |
| :--- | :--- |
| `Space` | Play / Pause |
| `Ctrl + →` | Next Track |
| `Ctrl + ←` | Previous Track |
| `Ctrl + ↑` | Volume Up (+5%, hold to repeat) |
| `Ctrl + ↓` | Volume Down (-5%, hold to repeat) |
| `Ctrl + Shift + ↓` | Mute / Unmute |
| `Ctrl + S` | Toggle Shuffle |
| `Ctrl + R` | Cycle Repeat Mode |
| `F5` | Reload UI |

---

## 6. FAQ

- **What is the difference between Built-in Player and Spotify Desktop, and why did v1.1 ask me to re-authorize?**
  Built-in Player uses the official Spotify Web Playback SDK (up to 256 kbps AAC, online streaming, zero Desktop RAM), whereas Spotify Desktop supports Lossless FLAC, offline cache, and EQ. You can hot-switch between them anytime via the tray **Built-in Player** toggle. Upgrading from v1.0.x to v1.1.0 adds the `streaming` OAuth scope—simply click **Disconnect Spotify** in the tray and reconnect once to enable Built-in playback.
- **Why is there a ~1 second pause the very first time I open "Add to Playlist"?**
  On first use, Cymic builds a local `snapshot_id` index of your playlists on disk. Every subsequent open (including after restarts) hits unchanged playlists in milliseconds with zero extra pagination calls.
- **Why does toggling Shuffle/Repeat or switching devices occasionally lag 30+ seconds on Spotify Desktop?**
  This is a known Spotify Windows Desktop quirk where its internal Connect WebSocket can go half-stale after long uptime, sleep/wake, or proxy switches. Right-click Spotify in the system tray → Quit and reopen Spotify Desktop to restore instant (~0.3s) responsiveness.
- **Why isn't there a "Remove from Queue" button?**
  Spotify's official Web API does not expose an endpoint to remove queued items. To remove a song from its source playlist instead, click `···` → **Remove from Playlist**.
- **How do I reset login data or view error logs?**
  Right-click the tray icon → **Disconnect Spotify** to clear tokens and local indexes. Config and non-sensitive error logs live at `%APPDATA%\dev.levi.cymic\` (`cymic_error.log`).
