import type { RepeatMode, TrackArtistRef } from "../types/media";

const SDK_URL = "https://sdk.scdn.co/spotify-player.js";
const BUILTIN_VOL_KEY = "cymic_builtin_volume_v1";

interface SdkImage {
  url: string;
  width?: number;
  height?: number;
}

interface SdkArtist {
  name: string;
  uri?: string;
}

interface SdkTrack {
  id?: string | null;
  uri?: string;
  name?: string;
  duration_ms?: number;
  artists?: SdkArtist[];
  album?: {
    name?: string;
    uri?: string;
    images?: SdkImage[];
  };
}

interface SdkPlaybackState {
  paused: boolean;
  position: number;
  duration: number;
  shuffle: boolean;
  repeat_mode: 0 | 1 | 2;
  context?: {
    uri?: string | null;
  };
  track_window?: {
    current_track?: SdkTrack | null;
  };
}

interface SdkPlayerInstance {
  connect(): Promise<boolean>;
  disconnect(): void;
  addListener(event: "ready" | "not_ready", cb: (ev: { device_id: string }) => void): void;
  addListener(
    event: "initialization_error" | "authentication_error" | "account_error" | "playback_error",
    cb: (ev: { message: string }) => void
  ): void;
  addListener(event: "autoplay_failed", cb: () => void): void;
  addListener(event: "player_state_changed", cb: (state: SdkPlaybackState | null) => void): void;
  getCurrentState(): Promise<SdkPlaybackState | null>;
  setVolume(volume: number): Promise<void>;
  getVolume(): Promise<number>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  togglePlay(): Promise<void>;
  seek(positionMs: number): Promise<void>;
  previousTrack(): Promise<void>;
  nextTrack(): Promise<void>;
  activateElement?(): Promise<void>;
}

declare global {
  interface Window {
    Spotify?: {
      Player: new (opts: {
        name: string;
        getOAuthToken: (cb: (token: string) => void) => void;
        volume?: number;
      }) => SdkPlayerInstance;
    };
    onSpotifyWebPlaybackSDKReady?: () => void;
  }
}

export interface SpotifyWebPlayerSnapshot {
  active: boolean;
  isPlaying: boolean;
  positionSec: number;
  durationSec: number;
  trackId: string;
  trackUri: string;
  title: string;
  artist: string;
  artistId?: string;
  artists: TrackArtistRef[];
  album: string;
  albumId?: string;
  albumUri?: string;
  hdCoverUrl?: string;
  thumbCoverUrl?: string;
  contextUri?: string;
  shuffle: boolean;
  repeatMode: RepeatMode;
}

export interface SpotifyWebPlayerCallbacks {
  getAccessToken: () => Promise<string | null>;
  onReady: (deviceId: string) => void;
  onNotReady: (deviceId: string) => void;
  onStateChange: (snapshot: SpotifyWebPlayerSnapshot | null) => void;
  onNeedsReauth: () => void;
  onUnsupported: (reason: string) => void;
}

let widevineCache: boolean | null = null;
let sdkScriptPromise: Promise<boolean> | null = null;

export function loadBuiltinVolume(): number {
  try {
    const raw = window.localStorage.getItem(BUILTIN_VOL_KEY);
    if (raw !== null) {
      const n = Number(raw);
      if (Number.isFinite(n) && n >= 0 && n <= 1) return n;
    }
  } catch {
    // ignore storage errors
  }
  return 0.75;
}

export function saveBuiltinVolume(vol: number): void {
  try {
    const clamped = Math.max(0, Math.min(1, vol));
    window.localStorage.setItem(BUILTIN_VOL_KEY, clamped.toFixed(3));
  } catch {
    // ignore storage errors
  }
}

export async function probeWidevineSupport(): Promise<boolean> {
  if (widevineCache !== null) return widevineCache;
  if (
    typeof window === "undefined" ||
    !window.isSecureContext ||
    typeof navigator?.requestMediaKeySystemAccess !== "function"
  ) {
    widevineCache = false;
    return false;
  }
  try {
    await navigator.requestMediaKeySystemAccess("com.widevine.alpha", [
      {
        initDataTypes: ["cenc"],
        audioCapabilities: [
          {
            contentType: 'audio/mp4; codecs="mp4a.40.2"',
            robustness: "SW_SECURE_CRYPTO",
          },
        ],
      },
    ]);
    widevineCache = true;
    return true;
  } catch {
    widevineCache = false;
    return false;
  }
}

function loadSpotifySdkScript(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (typeof window.Spotify?.Player === "function") return Promise.resolve(true);
  if (sdkScriptPromise) return sdkScriptPromise;

  sdkScriptPromise = new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      if (!ok) {
        // Allow future retry if network was temporarily offline
        sdkScriptPromise = null;
      }
      resolve(ok);
    };

    const timer = window.setTimeout(() => finish(false), 12_000);
    const prevReady = window.onSpotifyWebPlaybackSDKReady;
    window.onSpotifyWebPlaybackSDKReady = () => {
      if (typeof prevReady === "function") {
        try {
          prevReady();
        } catch {
          // ignore
        }
      }
      finish(typeof window.Spotify?.Player === "function");
    };

    const existing = document.querySelector<HTMLScriptElement>(`script[src="${SDK_URL}"]`);
    if (existing) {
      if (typeof window.Spotify?.Player === "function") {
        finish(true);
      }
      return;
    }

    const script = document.createElement("script");
    script.src = SDK_URL;
    script.async = true;
    script.onerror = () => finish(false);
    document.head.appendChild(script);
  });

  return sdkScriptPromise;
}

function parseSpotifyIdFromUri(uri?: string | null, expectedKind?: string): string {
  if (!uri) return "";
  const parts = uri.split(":");
  if (parts.length >= 3 && parts[0] === "spotify") {
    if (!expectedKind || parts[1] === expectedKind) {
      return parts[2] || "";
    }
  }
  return "";
}

function normalizeSdkRepeat(mode: number): RepeatMode {
  if (mode === 2) return "track";
  if (mode === 1) return "context";
  return "off";
}

function pickBestCover(images?: SdkImage[]): string | undefined {
  if (!images || images.length === 0) return undefined;
  const sorted = [...images].sort((a, b) => (b.width || 0) - (a.width || 0));
  return sorted[0]?.url || undefined;
}

function pickSmallestCover(images?: SdkImage[]): string | undefined {
  if (!images || images.length === 0) return undefined;
  const sorted = [...images].sort((a, b) => (a.width || 9999) - (b.width || 9999));
  return sorted[0]?.url || undefined;
}

function convertSdkState(state: SdkPlaybackState | null): SpotifyWebPlayerSnapshot | null {
  if (!state) return null;
  const cur = state.track_window?.current_track;
  if (!cur || !cur.name) return null;

  const artists: TrackArtistRef[] = (cur.artists || [])
    .map((a) => ({
      id: parseSpotifyIdFromUri(a.uri, "artist"),
      name: (a.name || "").trim(),
    }))
    .filter((a) => a.name.length > 0);

  const artistStr = artists.map((a) => a.name).join(", ");
  const trackUri = cur.uri || "";
  const trackId = cur.id || parseSpotifyIdFromUri(trackUri, "track");
  const albumUri = cur.album?.uri || undefined;
  const albumId = parseSpotifyIdFromUri(albumUri, "album") || undefined;
  const durationMs = state.duration || cur.duration_ms || 1000;

  return {
    active: true,
    isPlaying: !state.paused,
    positionSec: Math.max(0, (state.position || 0) / 1000),
    durationSec: Math.max(1, durationMs / 1000),
    trackId,
    trackUri,
    title: cur.name,
    artist: artistStr,
    artistId: artists[0]?.id || undefined,
    artists,
    album: cur.album?.name || "",
    albumId,
    albumUri,
    hdCoverUrl: pickBestCover(cur.album?.images),
    thumbCoverUrl: pickSmallestCover(cur.album?.images),
    contextUri: state.context?.uri || undefined,
    shuffle: Boolean(state.shuffle),
    repeatMode: normalizeSdkRepeat(state.repeat_mode),
  };
}

export class SpotifyWebPlayerEngine {
  private callbacks: SpotifyWebPlayerCallbacks;
  private player: SdkPlayerInstance | null = null;
  private deviceId: string | null = null;
  private active = false;
  private disposed = false;
  private currentVolume = loadBuiltinVolume();
  private muted = false;
  private preMuteVolume = loadBuiltinVolume();
  private lastAuthErrorAt = 0;
  private starting = false;
  private readyTimer: number | null = null;
  private firstPlayVolumeSynced = false;
  private gestureActivated = false;
  private gestureCleanup: (() => void) | null = null;

  constructor(callbacks: SpotifyWebPlayerCallbacks) {
    this.callbacks = callbacks;
    this.installGestureUnlock();
  }

  private installGestureUnlock(): void {
    if (typeof window === "undefined" || this.gestureCleanup) return;
    const onGesture = () => {
      if (this.disposed || this.gestureActivated) return;
      if (!this.player) return;
      this.gestureActivated = true;
      void this.activateElement();
      this.removeGestureUnlock();
    };
    window.addEventListener("pointerdown", onGesture, { capture: true, passive: true });
    window.addEventListener("keydown", onGesture, { capture: true, passive: true });
    this.gestureCleanup = () => {
      window.removeEventListener("pointerdown", onGesture, true);
      window.removeEventListener("keydown", onGesture, true);
      this.gestureCleanup = null;
    };
  }

  private removeGestureUnlock(): void {
    this.gestureCleanup?.();
  }

  getDeviceId(): string | null {
    return this.deviceId;
  }

  isActive(): boolean {
    return this.active;
  }

  isStarting(): boolean {
    return this.starting;
  }

  private clearReadyTimer(): void {
    if (this.readyTimer !== null) {
      window.clearTimeout(this.readyTimer);
      this.readyTimer = null;
    }
  }

  private teardownPlayerOnly(): void {
    this.clearReadyTimer();
    if (this.player) {
      try {
        this.player.disconnect();
      } catch {
        // ignore
      }
      this.player = null;
    }
  }

  kickConnectIfDisconnected(): void {
    if (this.disposed || this.deviceId || this.starting) return;
    void this.start();
  }

  getVolumeState(): { volume: number; muted: boolean } {
    return {
      volume: this.currentVolume,
      muted: this.muted,
    };
  }

  async start(): Promise<boolean> {
    if (this.disposed || this.starting || this.deviceId) return Boolean(this.deviceId);
    this.starting = true;
    try {
      const hasWidevine = await probeWidevineSupport();
      if (this.disposed) return false;
      if (!hasWidevine) {
        this.callbacks.onUnsupported("widevine_unavailable");
        return false;
      }

      const loaded = await loadSpotifySdkScript();
      if (this.disposed) return false;
      if (!loaded || typeof window.Spotify?.Player !== "function") {
        this.callbacks.onUnsupported("sdk_load_failed");
        return false;
      }

      this.teardownPlayerOnly();

      const initialVol = this.muted ? 0 : this.currentVolume;
      const player = new window.Spotify.Player({
        name: "Cymic",
        volume: initialVol,
        getOAuthToken: (cb) => {
          void (async () => {
            for (let attempt = 0; attempt < 3; attempt++) {
              if (this.disposed) return;
              try {
                const token = await this.callbacks.getAccessToken();
                if (!this.disposed && token) {
                  cb(token);
                  return;
                }
              } catch {
                // retry after brief backoff on cold-boot token refresh hiccup
              }
              if (attempt < 2) {
                await new Promise((r) => window.setTimeout(r, 600 * (attempt + 1)));
              }
            }
          })();
        },
      });

      this.player = player;

      player.addListener("ready", ({ device_id }) => {
        if (this.disposed || this.player !== player) return;
        this.clearReadyTimer();
        this.starting = false;
        this.firstPlayVolumeSynced = false;
        this.deviceId = device_id;
        // Proactively unlock WebView2's internal EME <audio> element and explicitly commit
        // Cymic's saved volume (constructor `volume` is occasionally dropped on cold-start Connect).
        void this.activateElement();
        void player.setVolume(this.muted ? 0 : this.currentVolume).catch(() => {});
        this.callbacks.onReady(device_id);
        this.installMediaSessionHandlers();
      });

      player.addListener("autoplay_failed", () => {
        if (this.disposed || this.player !== player) return;
        void this.activateElement().then(() => player.resume().catch(() => {}));
      });

      player.addListener("playback_error", () => {
        if (this.disposed || this.player !== player) return;
        // Transient cold-start EME decode glitch: re-activate element & nudge current position
        void this.nudgeAudioOutput(false);
      });

      player.addListener("not_ready", ({ device_id }) => {
        if (this.disposed || this.player !== player) return;
        if (this.deviceId === device_id) {
          this.deviceId = null;
        }
        this.active = false;
        this.callbacks.onNotReady(device_id);
        this.callbacks.onStateChange(null);
      });

      player.addListener("authentication_error", ({ message }) => {
        if (this.disposed || this.player !== player) return;
        this.clearReadyTimer();
        this.starting = false;
        const now = Date.now();
        if (now - this.lastAuthErrorAt < 8000) return;
        this.lastAuthErrorAt = now;
        // Pre-v1.0.14 tokens lack the `streaming` scope; trigger a gentle re-auth prompt
        if (
          message.toLowerCase().includes("scope") ||
          message.toLowerCase().includes("authentication") ||
          message.toLowerCase().includes("invalid token")
        ) {
          this.callbacks.onNeedsReauth();
        }
      });

      player.addListener("account_error", () => {
        if (this.disposed || this.player !== player) return;
        this.clearReadyTimer();
        this.starting = false;
        this.callbacks.onUnsupported("premium_required");
      });

      player.addListener("initialization_error", ({ message }) => {
        if (this.disposed || this.player !== player) return;
        this.clearReadyTimer();
        this.starting = false;
        this.callbacks.onUnsupported(message || "initialization_error");
      });

      player.addListener("player_state_changed", (raw) => {
        if (this.disposed || this.player !== player) return;
        const snap = convertSdkState(raw);
        this.active = Boolean(snap);
        if (snap?.isPlaying && !this.firstPlayVolumeSynced) {
          this.firstPlayVolumeSynced = true;
          void player.setVolume(this.muted ? 0 : this.currentVolume).catch(() => {});
        }
        this.syncMediaSessionMetadata(snap);
        this.callbacks.onStateChange(snap);
      });

      // Cold-boot Connect watchdog: if `connect()` resolves without firing `ready` within 9s
      // (e.g. hung WebSocket handshake on startup), tear down and trigger automatic retry!
      this.clearReadyTimer();
      this.readyTimer = window.setTimeout(() => {
        this.readyTimer = null;
        if (!this.disposed && this.player === player && !this.deviceId) {
          this.starting = false;
          this.teardownPlayerOnly();
          this.callbacks.onUnsupported("ready_timeout");
        }
      }, 9000);

      try {
        const ok = await player.connect();
        if (!ok && !this.disposed && this.player === player) {
          this.starting = false;
          this.teardownPlayerOnly();
          this.callbacks.onUnsupported("connect_failed");
        }
        return ok;
      } catch {
        if (!this.disposed && this.player === player) {
          this.starting = false;
          this.teardownPlayerOnly();
          this.callbacks.onUnsupported("connect_exception");
        }
        return false;
      }
    } catch {
      this.starting = false;
      return false;
    }
  }

  async activateElement(): Promise<void> {
    if (!this.player || typeof this.player.activateElement !== "function") return;
    try {
      await this.player.activateElement();
    } catch {
      // ignore
    }
  }

  /**
   * Self-healing nudge for Edge WebView2 + Widevine EME cold-start silent first track:
   * - Soft (`hardReset = false`): unlock element, re-assert volume, and re-seek to live position
   *   so the EME MediaSource audio buffer flushes & attaches without jumping playback time.
   * - Hard (`hardReset = true`): brief 160ms pause -> activateElement + setVolume -> resume to
   *   re-open a stalled WebView2 audio output pipeline.
   */
  async nudgeAudioOutput(hardReset: boolean): Promise<boolean> {
    const player = this.player;
    if (this.disposed || !player) return false;
    try {
      const state = await player.getCurrentState();
      if (this.disposed || this.player !== player || !state || state.paused) {
        return false;
      }
      const targetVol = this.muted ? 0 : this.currentVolume;
      await this.activateElement();
      await player.setVolume(targetVol).catch(() => {});
      if (!hardReset) {
        await player.seek(Math.max(0, state.position)).catch(() => {});
        return true;
      }
      await player.pause().catch(() => {});
      await new Promise((r) => window.setTimeout(r, 160));
      if (this.disposed || this.player !== player) return false;
      await this.activateElement();
      await player.setVolume(targetVol).catch(() => {});
      await player.resume().catch(() => {});
      return true;
    } catch {
      return false;
    }
  }

  async togglePlay(): Promise<void> {
    if (!this.player) return;
    await this.activateElement();
    await this.player.togglePlay();
  }

  async nextTrack(): Promise<void> {
    if (!this.player) return;
    await this.activateElement();
    await this.player.nextTrack();
  }

  async previousTrack(): Promise<void> {
    if (!this.player) return;
    await this.activateElement();
    await this.player.previousTrack();
  }

  async seek(positionSec: number): Promise<void> {
    if (!this.player) return;
    await this.player.seek(Math.max(0, Math.round(positionSec * 1000)));
  }

  async setVolume(volume: number): Promise<void> {
    const clamped = Math.max(0, Math.min(1, volume));
    this.currentVolume = clamped;
    if (clamped > 0.005) {
      this.muted = false;
      this.preMuteVolume = clamped;
    }
    saveBuiltinVolume(clamped);
    if (!this.player) return;
    try {
      await this.player.setVolume(this.muted ? 0 : clamped);
    } catch {
      // ignore
    }
  }

  async setMuted(muted: boolean): Promise<{ volume: number; muted: boolean }> {
    this.muted = muted;
    if (!muted && this.currentVolume <= 0.005) {
      this.currentVolume = this.preMuteVolume > 0.05 ? this.preMuteVolume : 0.6;
      saveBuiltinVolume(this.currentVolume);
    } else if (muted && this.currentVolume > 0.005) {
      this.preMuteVolume = this.currentVolume;
    }
    if (this.player) {
      try {
        await this.player.setVolume(muted ? 0 : this.currentVolume);
      } catch {
        // ignore
      }
    }
    return this.getVolumeState();
  }

  private installMediaSessionHandlers(): void {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    try {
      navigator.mediaSession.setActionHandler("play", () => {
        void this.player?.resume();
      });
      navigator.mediaSession.setActionHandler("pause", () => {
        void this.player?.pause();
      });
      navigator.mediaSession.setActionHandler("nexttrack", () => {
        void this.player?.nextTrack();
      });
      navigator.mediaSession.setActionHandler("previoustrack", () => {
        void this.player?.previousTrack();
      });
      navigator.mediaSession.setActionHandler("seekto", (details) => {
        if (typeof details.seekTime === "number") {
          void this.seek(details.seekTime);
        }
      });
    } catch {
      // ignore unsupported MediaSession actions
    }
  }

  private syncMediaSessionMetadata(snap: SpotifyWebPlayerSnapshot | null): void {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    try {
      if (!snap) {
        navigator.mediaSession.playbackState = "none";
        return;
      }
      navigator.mediaSession.playbackState = snap.isPlaying ? "playing" : "paused";
      if (typeof MediaMetadata !== "undefined") {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: snap.title,
          artist: snap.artist,
          album: snap.album,
          artwork: snap.hdCoverUrl ? [{ src: snap.hdCoverUrl, sizes: "640x640", type: "image/jpeg" }] : [],
        });
      }
    } catch {
      // ignore
    }
  }

  disconnect(): void {
    this.disposed = true;
    this.starting = false;
    this.active = false;
    this.deviceId = null;
    this.removeGestureUnlock();
    this.teardownPlayerOnly();
    this.syncMediaSessionMetadata(null);
  }
}
