import { useCallback, useEffect, useRef, useState } from "react";
import type {
  AlbumDetail,
  ArtistDetail,
  ByokStatus,
  DeviceItem,
  LyricsState,
  MediaState,
  PlaylistDetail,
  PlaylistItem,
  QueueTrackItem,
  RepeatMode,
  SpectrumFrame,
} from "../types/media";
import { createProceduralSpectrumSampler, DEMO_TRACKS } from "./mockTracks";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

const ZERO_SPECTRUM: SpectrumFrame = {
  bins: new Array<number>(32).fill(0),
  bassEnergy: 0,
  overallEnergy: 0,
};

const EMPTY_LYRICS: LyricsState = {
  loading: false,
  synced: false,
  instrumental: false,
  lines: [],
  source: "",
  trackKey: "",
};

const DEFAULT_BYOK: ByokStatus = {
  connected: false,
  client_id: "",
  redirect_uri: "http://127.0.0.1:43821/callback",
};

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    "#" +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, "0"))
      .join("")
  );
}

async function extractPaletteFromImage(
  src: string
): Promise<[string, string, string] | null> {
  if (!src) return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = 24;
        canvas.height = 24;
        const ctx = canvas.getContext("2d");
        if (!ctx) return resolve(null);
        ctx.drawImage(img, 0, 0, 24, 24);
        const data = ctx.getImageData(0, 0, 24, 24).data;

        const buckets: Array<{ r: number; g: number; b: number; sat: number }> = [];
        for (let i = 0; i < data.length; i += 16) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const lum = (max + min) / 510;
          const sat = max === 0 ? 0 : (max - min) / max;
          if (lum > 0.14 && lum < 0.88) {
            buckets.push({ r, g, b, sat: sat * (1 - Math.abs(lum - 0.52)) });
          }
        }
        buckets.sort((a, b) => b.sat - a.sat);
        if (buckets.length < 3) return resolve(null);
        const c1 = buckets[0];
        const c2 = buckets[Math.floor(buckets.length * 0.35)];
        const c3 = buckets[Math.floor(buckets.length * 0.7)];
        resolve([
          rgbToHex(c1.r, c1.g, c1.b),
          rgbToHex(c2.r, c2.g, c2.b),
          rgbToHex(c3.r, c3.g, c3.b),
        ]);
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

interface RustMediaPayload {
  title: string;
  artist: string;
  album: string;
  cover_data_uri: string | null;
  is_playing: boolean;
  position_sec: number;
  duration_sec: number;
  source_app: string;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat_mode: string;
}

interface RustSpectrumPayload {
  bins: number[];
  bass_energy: number;
  overall_energy: number;
}

interface RustControlReply {
  applied: boolean;
  via: string;
  message?: string | null;
}

interface RustVolumeReply {
  volume: number;
  muted: boolean;
}

interface RustLyricsResult {
  synced: boolean;
  instrumental: boolean;
  lines: Array<{ time_sec: number; text: string }>;
  source: string;
}

interface RustSpotifyExtraState {
  track_id: string | null;
  track_uri: string | null;
  hd_cover_url: string | null;
  artist_id: string | null;
  album_id: string | null;
  album_uri: string | null;
  shuffle: boolean;
  repeat_mode: string;
  is_liked: boolean;
}

export interface MediaBridgeApi {
  isTauri: boolean;
  media: MediaState;
  spectrum: SpectrumFrame;
  lyrics: LyricsState;
  queue: QueueTrackItem[];
  queueLoading: boolean;
  history: QueueTrackItem[];
  artistDetail: ArtistDetail | null;
  artistLoading: boolean;
  albumDetail: AlbumDetail | null;
  albumLoading: boolean;
  playlists: PlaylistItem[];
  playlistsLoading: boolean;
  playlistDetail: PlaylistDetail | null;
  playlistDetailLoading: boolean;
  devices: DeviceItem[];
  devicesLoading: boolean;
  byokStatus: ByokStatus;
  byokConnecting: boolean;
  toast: string | null;
  trackIndex: number;
  togglePlay: () => void;
  nextTrack: () => void;
  prevTrack: () => void;
  seekTo: (positionSec: number) => void;
  setVolume: (volume: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  toggleLike: () => void;
  refreshLyrics: () => void;
  refreshQueue: (silent?: boolean) => void;
  playQueueTrack: (index: number) => void;
  loadArtistDetail: () => void;
  loadAlbumDetail: (albumIdOverride?: string) => void;
  loadPlaylists: (silent?: boolean) => void;
  loadPlaylistDetail: (playlistId: string) => void;
  clearPlaylistDetail: () => void;
  loadDevices: () => void;
  transferDevice: (deviceId: string, deviceName: string) => void;
  addCurrentToPlaylist: (playlistId: string, playlistName: string) => Promise<boolean>;
  createPlaylist: (
    name: string,
    description: string,
    isPublic: boolean,
    addCurrentTrack: boolean
  ) => Promise<boolean>;
  playUri: (uri: string) => void;
  playAlbumTrack: (albumUri: string, offsetPosition: number) => void;
  playContext: (contextUri: string, offsetPosition?: number, offsetUri?: string) => void;
  connectByok: (clientId: string) => Promise<boolean>;
  disconnectByok: () => Promise<void>;
  selectDemoTrack: (index: number) => void;
  syncIslandBounds: (width: number, height: number, offsetX?: number) => void;
  clearToast: () => void;
}

function normalizeRepeat(mode: string): RepeatMode {
  if (mode === "track" || mode === "context") return mode;
  return "off";
}

export function useMediaBridge(): MediaBridgeApi {
  const isTauri = isTauriRuntime();
  const [trackIndex, setTrackIndex] = useState(0);
  const [spectrum, setSpectrum] = useState<SpectrumFrame>(ZERO_SPECTRUM);
  const [lyrics, setLyrics] = useState<LyricsState>(EMPTY_LYRICS);
  const [queue, setQueue] = useState<QueueTrackItem[]>([]);
  const [queueLoading, setQueueLoading] = useState(false);
  const [history, setHistory] = useState<QueueTrackItem[]>([]);
  const [artistDetail, setArtistDetail] = useState<ArtistDetail | null>(null);
  const [artistLoading, setArtistLoading] = useState(false);
  const [albumDetail, setAlbumDetail] = useState<AlbumDetail | null>(null);
  const [albumLoading, setAlbumLoading] = useState(false);
  const [playlists, setPlaylists] = useState<PlaylistItem[]>([]);
  const [playlistsLoading, setPlaylistsLoading] = useState(false);
  const [playlistDetail, setPlaylistDetail] = useState<PlaylistDetail | null>(null);
  const [playlistDetailLoading, setPlaylistDetailLoading] = useState(false);
  const [devices, setDevices] = useState<DeviceItem[]>([]);
  const [devicesLoading, setDevicesLoading] = useState(false);
  const [byokStatus, setByokStatus] = useState<ByokStatus>(DEFAULT_BYOK);
  const [byokConnecting, setByokConnecting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const initialTrack = DEMO_TRACKS[0];
  const [media, setMedia] = useState<MediaState>(() =>
    isTauri
      ? {
          title: "等待播放...",
          artist: "打开 Spotify 开始播放",
          album: "",
          coverUrl: "",
          palette: ["#7c3aed", "#22d3ee", "#ec4899"],
          isPlaying: false,
          positionSec: 0,
          durationSec: 1,
          volume: 1,
          muted: false,
          shuffle: false,
          repeatMode: "off",
          sourceApp: "Spotify",
        }
      : {
          title: initialTrack.title,
          artist: initialTrack.artist,
          album: initialTrack.album,
          coverUrl: initialTrack.coverUrl,
          palette: initialTrack.palette,
          isPlaying: true,
          positionSec: 42,
          durationSec: initialTrack.durationSec,
          volume: 0.78,
          muted: false,
          shuffle: false,
          repeatMode: "off",
          sourceApp: initialTrack.sourceApp,
          isLiked: false,
        }
  );

  const mediaRef = useRef(media);
  mediaRef.current = media;
  const queueRef = useRef(queue);
  queueRef.current = queue;
  const playlistsRef = useRef(playlists);
  playlistsRef.current = playlists;
  const byokRef = useRef(byokStatus);
  byokRef.current = byokStatus;
  const trackIndexRef = useRef(trackIndex);
  trackIndexRef.current = trackIndex;
  const lastCoverRef = useRef<string>("");
  const lastTrackKeyRef = useRef<string>("");
  const toastTimerRef = useRef<number | null>(null);
  const clockAnchorRef = useRef<{ posSec: number; capturedAtMs: number; isPlaying: boolean }>({
    posSec: 0,
    capturedAtMs: performance.now(),
    isPlaying: false,
  });

  // Guard timestamps prevent stale SMTC polls from fighting live user gestures
  const volumeGuardUntilRef = useRef<number>(0);
  const modeGuardUntilRef = useRef<number>(0);
  const skipGuardRef = useRef<{ oldTitle: string; untilMs: number }>({
    oldTitle: "",
    untilMs: 0,
  });
  const seekGuardRef = useRef<{ targetSec: number; untilMs: number }>({
    targetSec: 0,
    untilMs: 0,
  });
  const playGuardRef = useRef<{ targetPlaying: boolean; untilMs: number }>({
    targetPlaying: false,
    untilMs: 0,
  });

  // Trailing throttle for high-frequency volume dragging
  const volumePendingRef = useRef<number | null>(null);
  const volumeThrottleTimerRef = useRef<number | null>(null);
  const lastVolumeSentAtRef = useRef<number>(0);
  const queueReloadTimersRef = useRef<number[]>([]);
  const playlistCacheRef = useRef<Map<string, PlaylistDetail>>(new Map());
  const playlistLoadSeqRef = useRef<number>(0);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 3400);
  }, []);

  const clearToast = useCallback(() => {
    setToast(null);
  }, []);

  const invokeTauri = useCallback(
    async <T,>(cmd: string, args?: Record<string, unknown>): Promise<T | null> => {
      if (!isTauri) return null;
      const { invoke } = await import("@tauri-apps/api/core");
      return invoke<T>(cmd, args);
    },
    [isTauri]
  );

  const fetchLyricsForTrack = useCallback(
    async (title: string, artist: string, album: string, durationSec: number) => {
      const key = `${title}|${artist}`;
      if (!title || title === "等待播放...") return;

      if (!isTauri) {
        const demo = DEMO_TRACKS[trackIndexRef.current];
        setLyrics({
          loading: false,
          synced: true,
          lines: demo.lyrics.map((l) => ({ time_sec: l.time, text: l.text })),
          source: "Demo LRC",
          trackKey: key,
        });
        return;
      }

      setLyrics({
        loading: true,
        synced: false,
        instrumental: false,
        lines: [],
        source: "LRCLIB",
        trackKey: key,
      });

      try {
        const res = await invokeTauri<RustLyricsResult>("lyrics_fetch", {
          title,
          artist,
          album,
          durationSec,
        });
        if (res) {
          setLyrics({
            loading: false,
            synced: res.synced,
            instrumental: Boolean(res.instrumental),
            lines: res.lines,
            source: res.source,
            trackKey: key,
          });
        }
      } catch {
        setLyrics({
          loading: false,
          synced: false,
          instrumental: false,
          lines: [],
          source: "LRCLIB",
          trackKey: key,
        });
      }
    },
    [isTauri, invokeTauri]
  );

  const syncSpotifyExtra = useCallback(async () => {
    if (!isTauri || !byokRef.current.connected) return;
    try {
      const extra = await invokeTauri<RustSpotifyExtraState>("spotify_get_extra_state");
      if (!extra) return;
      const modeGuarded = performance.now() < modeGuardUntilRef.current;
      setMedia((prev) => ({
        ...prev,
        trackId: extra.track_id ?? prev.trackId,
        trackUri: extra.track_uri ?? prev.trackUri,
        hdCoverUrl: extra.hd_cover_url ?? prev.hdCoverUrl,
        artistId: extra.artist_id ?? prev.artistId,
        albumId: extra.album_id ?? prev.albumId,
        albumUri: extra.album_uri ?? prev.albumUri,
        shuffle: modeGuarded ? prev.shuffle : extra.shuffle,
        repeatMode: modeGuarded ? prev.repeatMode : normalizeRepeat(extra.repeat_mode),
        isLiked: extra.is_liked,
      }));
    } catch {
      // Ignore transient network errors
    }
  }, [isTauri, invokeTauri]);

  const refreshQueue = useCallback(
    async (silent = false) => {
      if (!isTauri) {
        const nextList: QueueTrackItem[] = [];
        for (let offset = 1; offset < DEMO_TRACKS.length; offset++) {
          const t = DEMO_TRACKS[(trackIndexRef.current + offset) % DEMO_TRACKS.length];
          nextList.push({
            id: t.id,
            uri: `spotify:track:${t.id}`,
            title: t.title,
            artist: t.artist,
            album: t.album,
            cover_url: t.coverUrl,
            duration_sec: t.durationSec,
          });
        }
        setQueue(nextList);
        return;
      }

      if (!byokRef.current.connected) {
        setQueue([]);
        return;
      }

      // Show loading spinner only when we have no cached items yet (instant render on repeat open)
      const showSpinner = !silent && queueRef.current.length === 0;
      if (showSpinner) setQueueLoading(true);
      try {
        const list = await invokeTauri<QueueTrackItem[]>("spotify_get_queue");
        if (list) setQueue(list);
      } catch (e) {
        if (!silent) showToast(String(e));
      } finally {
        if (showSpinner) setQueueLoading(false);
      }
    },
    [isTauri, invokeTauri, showToast]
  );

  const scheduleQueueAutoRefresh = useCallback(
    (delaysMs: number[]) => {
      for (const id of queueReloadTimersRef.current) {
        window.clearTimeout(id);
      }
      queueReloadTimersRef.current = delaysMs.map((delay) =>
        window.setTimeout(() => {
          void refreshQueue(true);
        }, delay)
      );
    },
    [refreshQueue]
  );

  // --- TAURI REAL RUNTIME ---
  useEffect(() => {
    if (!isTauri) return;
    let unlistenState: (() => void) | undefined;
    let unlistenSpectrum: (() => void) | undefined;
    let disposed = false;

    (async () => {
      const { listen } = await import("@tauri-apps/api/event");
      if (disposed) return;

      // Load saved BYOK status and warm up queue cache immediately in background
      try {
        const st = await invokeTauri<ByokStatus>("spotify_byok_status");
        if (st && !disposed) {
          setByokStatus(st);
          byokRef.current = st;
          if (st.connected) {
            void syncSpotifyExtra();
            void refreshQueue(true);
          }
        }
      } catch {
        // ignore
      }

      const applyPayload = async (payload: RustMediaPayload) => {
        const now = performance.now();
        // If user just clicked Next/Queue track optimistically, ignore stale SMTC frames still reporting the previous track
        if (
          now < skipGuardRef.current.untilMs &&
          payload.title &&
          payload.title === skipGuardRef.current.oldTitle
        ) {
          return;
        }
        if (payload.title && payload.title !== skipGuardRef.current.oldTitle) {
          skipGuardRef.current.untilMs = 0;
        }

        let nextPalette = mediaRef.current.palette;
        const cover = payload.cover_data_uri ?? "";
        if (cover && cover !== lastCoverRef.current) {
          lastCoverRef.current = cover;
          const extracted = await extractPaletteFromImage(cover);
          if (extracted) nextPalette = extracted;
        }

        const trackKey = `${payload.title}|${payload.artist}`;
        const trackChanged = Boolean(payload.title) && trackKey !== lastTrackKeyRef.current;

        if (trackChanged) {
          const prevMedia = mediaRef.current;
          if (prevMedia.title && prevMedia.title !== "等待播放...") {
            setHistory((h) => [
              {
                id: `${Date.now()}`,
                title: prevMedia.title,
                artist: prevMedia.artist,
                album: prevMedia.album,
                cover_url: prevMedia.coverUrl,
                duration_sec: prevMedia.durationSec,
              },
              ...h
                .filter((x) => !(x.title === prevMedia.title && x.artist === prevMedia.artist))
                .slice(0, 14),
            ]);
          }
          lastTrackKeyRef.current = trackKey;
          void fetchLyricsForTrack(
            payload.title,
            payload.artist,
            payload.album,
            payload.duration_sec
          );
          if (byokRef.current.connected) {
            // Clear stale HD cover/IDs immediately on track change, then sync fresh 640px art from Spotify API
            setMedia((prev) => ({
              ...prev,
              hdCoverUrl: undefined,
              artistId: undefined,
              albumId: undefined,
              albumUri: undefined,
            }));
            window.setTimeout(() => void syncSpotifyExtra(), 240);
            scheduleQueueAutoRefresh([420]);
          }
        }

        const nowTs = performance.now();
        const volumeGuarded = nowTs < volumeGuardUntilRef.current;
        const modeGuarded = nowTs < modeGuardUntilRef.current;

        // Guard against stale SMTC frames reversing an optimistic Play/Pause toggle
        let effectivePlaying = payload.is_playing;
        if (nowTs < playGuardRef.current.untilMs) {
          if (payload.is_playing === playGuardRef.current.targetPlaying) {
            playGuardRef.current.untilMs = 0;
          } else {
            effectivePlaying = playGuardRef.current.targetPlaying;
          }
        }

        // Prevent stale pre-seek SMTC frames from bouncing the progress bar back before Spotify lands
        let effectivePos = payload.position_sec;
        let acceptClockAnchor = true;
        if (!trackChanged && nowTs < seekGuardRef.current.untilMs) {
          if (Math.abs(payload.position_sec - seekGuardRef.current.targetSec) <= 3.0) {
            seekGuardRef.current.untilMs = 0;
          } else {
            acceptClockAnchor = false;
            const anchor = clockAnchorRef.current;
            const elapsed = anchor.isPlaying ? (nowTs - anchor.capturedAtMs) / 1000 : 0;
            effectivePos = Math.min(
              Math.max(1, payload.duration_sec || 1),
              Math.max(0, anchor.posSec + elapsed)
            );
          }
        } else if (trackChanged) {
          seekGuardRef.current.untilMs = 0;
        }

        if (acceptClockAnchor) {
          clockAnchorRef.current = {
            posSec: effectivePos,
            capturedAtMs: nowTs,
            isPlaying: effectivePlaying,
          };
        }

        setMedia((prev) => ({
          ...prev,
          title: payload.title || "等待播放...",
          artist: payload.artist || "",
          album: payload.album || "",
          coverUrl: cover,
          palette: nextPalette,
          isPlaying: effectivePlaying,
          positionSec: effectivePos,
          durationSec: Math.max(1, payload.duration_sec || 1),
          volume: volumeGuarded ? prev.volume : payload.volume,
          muted: volumeGuarded ? prev.muted : payload.muted,
          shuffle:
            byokRef.current.connected || modeGuarded ? prev.shuffle : payload.shuffle,
          repeatMode:
            byokRef.current.connected || modeGuarded
              ? prev.repeatMode
              : normalizeRepeat(payload.repeat_mode),
          sourceApp: payload.source_app || "Spotify",
        }));
      };

      unlistenState = await listen<RustMediaPayload>("media://state", (event) => {
        void applyPayload(event.payload);
      });

      unlistenSpectrum = await listen<RustSpectrumPayload>(
        "media://spectrum",
        (event) => {
          setSpectrum({
            bins: event.payload.bins,
            bassEnergy: event.payload.bass_energy,
            overallEnergy: event.payload.overall_energy,
          });
        }
      );

      try {
        const snapshot = await invokeTauri<RustMediaPayload | null>("media_get_state");
        if (snapshot) {
          void applyPayload(snapshot);
        }
      } catch {
        // SMTC watcher may still be initializing
      }
    })();

    return () => {
      disposed = true;
      unlistenState?.();
      unlistenSpectrum?.();
      for (const id of queueReloadTimersRef.current) {
        window.clearTimeout(id);
      }
    };
  }, [
    isTauri,
    invokeTauri,
    fetchLyricsForTrack,
    syncSpotifyExtra,
    refreshQueue,
    scheduleQueueAutoRefresh,
  ]);

  // Smooth 100ms playhead clock in Tauri runtime between SMTC snapshots
  useEffect(() => {
    if (!isTauri) return;
    const timer = window.setInterval(() => {
      const anchor = clockAnchorRef.current;
      if (!anchor.isPlaying) return;
      const elapsed = (performance.now() - anchor.capturedAtMs) / 1000;
      const dur = mediaRef.current.durationSec;
      const nextPos = Math.min(dur, Math.max(0, anchor.posSec + elapsed));
      setMedia((prev) =>
        Math.abs(prev.positionSec - nextPos) > 0.04
          ? { ...prev, positionSec: nextPos }
          : prev
      );
    }, 100);
    return () => window.clearInterval(timer);
  }, [isTauri]);

  // --- BROWSER MOCK RUNTIME ---
  useEffect(() => {
    if (isTauri) return;

    const demo0 = DEMO_TRACKS[0];
    setLyrics({
      loading: false,
      synced: true,
      lines: demo0.lyrics.map((l) => ({ time_sec: l.time, text: l.text })),
      source: "Demo LRC",
      trackKey: `${demo0.title}|${demo0.artist}`,
    });
    void refreshQueue(true);

    const sampler = createProceduralSpectrumSampler();
    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;

      const cur = mediaRef.current;
      const track = DEMO_TRACKS[trackIndexRef.current];

      if (cur.isPlaying) {
        const nextPos = cur.positionSec + dt;
        if (nextPos >= track.durationSec) {
          const nextIdx =
            cur.repeatMode === "track"
              ? trackIndexRef.current
              : (trackIndexRef.current + 1) % DEMO_TRACKS.length;
          const nextTrack = DEMO_TRACKS[nextIdx];
          setTrackIndex(nextIdx);
          setMedia((prev) => ({
            ...prev,
            title: nextTrack.title,
            artist: nextTrack.artist,
            album: nextTrack.album,
            coverUrl: nextTrack.coverUrl,
            palette: nextTrack.palette,
            durationSec: nextTrack.durationSec,
            positionSec: 0,
          }));
        } else if (Math.floor(nextPos * 5) !== Math.floor(cur.positionSec * 5)) {
          setMedia((prev) => ({ ...prev, positionSec: nextPos }));
        } else {
          mediaRef.current = { ...cur, positionSec: nextPos };
        }
      }

      const effectiveVol = cur.muted ? 0 : cur.volume;
      setSpectrum(sampler(now / 1000, track.bpm, cur.isPlaying && !cur.muted, effectiveVol));
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isTauri, refreshQueue]);

  const selectDemoTrack = useCallback(
    (idx: number) => {
      const normalized = ((idx % DEMO_TRACKS.length) + DEMO_TRACKS.length) % DEMO_TRACKS.length;
      const t = DEMO_TRACKS[normalized];
      setTrackIndex(normalized);
      setMedia((prev) => ({
        ...prev,
        title: t.title,
        artist: t.artist,
        album: t.album,
        coverUrl: t.coverUrl,
        palette: t.palette,
        durationSec: t.durationSec,
        positionSec: 18,
        isPlaying: true,
        sourceApp: t.sourceApp,
      }));
      setLyrics({
        loading: false,
        synced: true,
        lines: t.lyrics.map((l) => ({ time_sec: l.time, text: l.text })),
        source: "Demo LRC",
        trackKey: `${t.title}|${t.artist}`,
      });
      void refreshQueue(true);
    },
    [refreshQueue]
  );

  const togglePlay = useCallback(() => {
    const nextPlaying = !mediaRef.current.isPlaying;
    playGuardRef.current = {
      targetPlaying: nextPlaying,
      untilMs: performance.now() + 800,
    };
    clockAnchorRef.current = {
      posSec: mediaRef.current.positionSec,
      capturedAtMs: performance.now(),
      isPlaying: nextPlaying,
    };
    if (isTauri) {
      void invokeTauri("media_toggle_play").catch((e) => {
        playGuardRef.current.untilMs = 0;
        showToast(String(e));
      });
    }
    setMedia((prev) => ({ ...prev, isPlaying: nextPlaying }));
  }, [isTauri, invokeTauri, showToast]);

  const nextTrack = useCallback(() => {
    if (isTauri) {
      // 0ms optimistic switch using head of prefetched queue for silky immediate feel
      const nextQueued = queueRef.current[0];
      if (nextQueued) {
        skipGuardRef.current = {
          oldTitle: mediaRef.current.title,
          untilMs: performance.now() + 1400,
        };
        setQueue((q) => q.slice(1));
        clockAnchorRef.current = {
          posSec: 0,
          capturedAtMs: performance.now(),
          isPlaying: true,
        };
        setMedia((prev) => ({
          ...prev,
          title: nextQueued.title,
          artist: nextQueued.artist,
          album: nextQueued.album,
          coverUrl: nextQueued.cover_url || prev.coverUrl,
          hdCoverUrl: undefined,
          positionSec: 0,
          durationSec: Math.max(1, nextQueued.duration_sec || prev.durationSec),
          isPlaying: true,
        }));
        scheduleQueueAutoRefresh([520]);
      }
      void invokeTauri("media_next").catch((e) => showToast(String(e)));
      return;
    }
    selectDemoTrack(trackIndexRef.current + 1);
  }, [isTauri, invokeTauri, selectDemoTrack, showToast, scheduleQueueAutoRefresh]);

  const prevTrack = useCallback(() => {
    if (isTauri) {
      void invokeTauri("media_prev").catch((e) => showToast(String(e)));
      return;
    }
    if (mediaRef.current.positionSec > 5) {
      setMedia((prev) => ({ ...prev, positionSec: 0 }));
    } else {
      selectDemoTrack(trackIndexRef.current - 1);
    }
  }, [isTauri, invokeTauri, selectDemoTrack, showToast]);

  const seekTo = useCallback(
    (positionSec: number) => {
      const clamped = Math.max(0, Math.min(mediaRef.current.durationSec, positionSec));
      const nowTs = performance.now();
      seekGuardRef.current = {
        targetSec: clamped,
        untilMs: nowTs + 1500,
      };
      clockAnchorRef.current = {
        posSec: clamped,
        capturedAtMs: nowTs,
        isPlaying: mediaRef.current.isPlaying,
      };
      if (isTauri) {
        void invokeTauri("media_seek", { positionSec: clamped }).catch((e) =>
          showToast(String(e))
        );
      }
      setMedia((prev) => ({ ...prev, positionSec: clamped }));
    },
    [isTauri, invokeTauri, showToast]
  );

  const flushVolumeToBackend = useCallback(
    (val: number) => {
      lastVolumeSentAtRef.current = performance.now();
      void invokeTauri<RustVolumeReply>("media_set_volume", { volume: val }).catch((e) =>
        showToast(String(e))
      );
    },
    [invokeTauri, showToast]
  );

  // Zero-flicker throttled volume setter (locks out stale SMTC volume polls during drag)
  const setVolume = useCallback(
    (volume: number) => {
      const clamped = Math.max(0, Math.min(1, volume));
      const now = performance.now();
      volumeGuardUntilRef.current = now + 600;

      setMedia((prev) => ({
        ...prev,
        volume: clamped,
        muted: clamped > 0.005 ? false : prev.muted,
      }));

      if (!isTauri) return;

      volumePendingRef.current = clamped;
      const elapsed = now - lastVolumeSentAtRef.current;
      if (elapsed >= 45) {
        if (volumeThrottleTimerRef.current !== null) {
          window.clearTimeout(volumeThrottleTimerRef.current);
          volumeThrottleTimerRef.current = null;
        }
        volumePendingRef.current = null;
        flushVolumeToBackend(clamped);
      } else if (volumeThrottleTimerRef.current === null) {
        volumeThrottleTimerRef.current = window.setTimeout(() => {
          volumeThrottleTimerRef.current = null;
          if (volumePendingRef.current !== null) {
            const v = volumePendingRef.current;
            volumePendingRef.current = null;
            flushVolumeToBackend(v);
          }
        }, 45 - elapsed);
      }
    },
    [isTauri, flushVolumeToBackend]
  );

  const toggleMute = useCallback(() => {
    const nextMuted = !mediaRef.current.muted;
    volumeGuardUntilRef.current = performance.now() + 600;
    setMedia((prev) => ({ ...prev, muted: nextMuted }));
    if (isTauri) {
      void invokeTauri<RustVolumeReply>("media_set_mute", { muted: nextMuted }).catch((e) =>
        showToast(String(e))
      );
    }
  }, [isTauri, invokeTauri, showToast]);

  // 0ms Optimistic Shuffle toggle + auto-reload Spotify Queue after server reshuffles
  const toggleShuffle = useCallback(() => {
    const prevShuffle = mediaRef.current.shuffle;
    const nextShuffle = !prevShuffle;
    modeGuardUntilRef.current = performance.now() + 2200;
    setMedia((prev) => ({ ...prev, shuffle: nextShuffle }));

    if (!isTauri) return;

    void invokeTauri<RustControlReply>("media_set_shuffle", { active: nextShuffle })
      .then((res) => {
        if (res?.applied) {
          if (byokRef.current.connected) {
            // Spotify updates its server-side queue asynchronously after shuffle toggle
            scheduleQueueAutoRefresh([420, 1100]);
          }
        } else {
          setMedia((prev) => ({ ...prev, shuffle: prevShuffle }));
          if (res?.message) showToast(res.message);
        }
      })
      .catch((e) => {
        setMedia((prev) => ({ ...prev, shuffle: prevShuffle }));
        showToast(String(e));
      });
  }, [isTauri, invokeTauri, showToast, scheduleQueueAutoRefresh]);

  // 0ms Optimistic Repeat toggle
  const cycleRepeat = useCallback(() => {
    const order: RepeatMode[] = ["off", "context", "track"];
    const prevMode = mediaRef.current.repeatMode;
    const nextMode = order[(order.indexOf(prevMode) + 1) % order.length];
    modeGuardUntilRef.current = performance.now() + 2200;
    setMedia((prev) => ({ ...prev, repeatMode: nextMode }));

    if (!isTauri) return;

    void invokeTauri<RustControlReply>("media_set_repeat", { mode: nextMode })
      .then((res) => {
        if (res?.applied) {
          if (byokRef.current.connected) {
            scheduleQueueAutoRefresh([450]);
          }
        } else {
          setMedia((prev) => ({ ...prev, repeatMode: prevMode }));
          if (res?.message) showToast(res.message);
        }
      })
      .catch((e) => {
        setMedia((prev) => ({ ...prev, repeatMode: prevMode }));
        showToast(String(e));
      });
  }, [isTauri, invokeTauri, showToast, scheduleQueueAutoRefresh]);

  const toggleLike = useCallback(() => {
    if (!isTauri) {
      setMedia((prev) => ({ ...prev, isLiked: !prev.isLiked }));
      return;
    }
    if (!byokRef.current.connected || !mediaRef.current.trackId) {
      showToast("在队列面板连接个人 Spotify Client ID 即可一键红心收藏");
      return;
    }
    const prevLiked = Boolean(mediaRef.current.isLiked);
    const nextLike = !prevLiked;
    setMedia((prev) => ({ ...prev, isLiked: nextLike }));
    void invokeTauri<boolean>("spotify_toggle_like", {
      trackId: mediaRef.current.trackId,
      like: nextLike,
    })
      .then((liked) => {
        if (liked !== null) {
          setMedia((prev) => ({ ...prev, isLiked: liked }));
        }
      })
      .catch((e) => {
        setMedia((prev) => ({ ...prev, isLiked: prevLiked }));
        showToast(String(e));
      });
  }, [isTauri, invokeTauri, showToast]);

  const playQueueTrack = useCallback(
    (index: number) => {
      const list = queueRef.current;
      const target = list[index];
      if (!target) return;

      if (!isTauri) {
        const demoIdx = DEMO_TRACKS.findIndex((t) => t.id === target.id);
        if (demoIdx >= 0) selectDemoTrack(demoIdx);
        return;
      }

      const uris = list
        .slice(index)
        .map((item) => item.uri || (item.id ? `spotify:track:${item.id}` : ""))
        .filter(Boolean);

      if (uris.length === 0) return;

      // Optimistically pop played & skipped items from queue + preview target immediately
      skipGuardRef.current = {
        oldTitle: mediaRef.current.title,
        untilMs: performance.now() + 1500,
      };
      setQueue(list.slice(index + 1));
      clockAnchorRef.current = {
        posSec: 0,
        capturedAtMs: performance.now(),
        isPlaying: true,
      };
      setMedia((prev) => ({
        ...prev,
        title: target.title,
        artist: target.artist,
        album: target.album,
        coverUrl: target.cover_url || prev.coverUrl,
        hdCoverUrl: undefined,
        positionSec: 0,
        durationSec: Math.max(1, target.duration_sec || prev.durationSec),
        isPlaying: true,
      }));

      void invokeTauri("spotify_play_uris", { uris })
        .then(() => {
          scheduleQueueAutoRefresh([550, 1400]);
        })
        .catch((e) => {
          skipGuardRef.current.untilMs = 0;
          showToast(String(e));
          void refreshQueue(true);
        });
    },
    [isTauri, invokeTauri, selectDemoTrack, showToast, scheduleQueueAutoRefresh, refreshQueue]
  );

  const loadArtistDetail = useCallback(() => {
    const cur = mediaRef.current;
    if (!isTauri) {
      const t = DEMO_TRACKS[trackIndexRef.current];
      setArtistDetail({
        id: "demo-artist",
        uri: "spotify:artist:demo",
        name: t.artist,
        image_url: t.coverUrl,
        genres: ["Synth-pop", "Electronic"],
        top_tracks: DEMO_TRACKS.map((d) => ({
          id: d.id,
          uri: `spotify:track:${d.id}`,
          title: d.title,
          artist: d.artist,
          album: d.album,
          cover_url: d.coverUrl,
          duration_sec: d.durationSec,
        })),
        releases: [
          {
            id: "demo-album",
            uri: "spotify:album:demo",
            name: t.album,
            release_date: "2024",
            album_type: "album",
            cover_url: t.coverUrl,
          },
        ],
      });
      return;
    }

    if (!byokRef.current.connected) {
      showToast("连接个人 Spotify Client ID 后可查看歌手主页");
      return;
    }

    setArtistLoading(true);
    (async () => {
      try {
        let artistId = cur.artistId;
        if (!artistId) {
          const extra = await invokeTauri<RustSpotifyExtraState>("spotify_get_extra_state");
          if (extra?.artist_id) {
            artistId = extra.artist_id;
            setMedia((prev) => ({
              ...prev,
              artistId: extra.artist_id ?? prev.artistId,
              albumId: extra.album_id ?? prev.albumId,
              albumUri: extra.album_uri ?? prev.albumUri,
              hdCoverUrl: extra.hd_cover_url ?? prev.hdCoverUrl,
            }));
          }
        }
        if (!artistId) {
          showToast("未获取到当前歌手 ID");
          return;
        }
        const detail = await invokeTauri<ArtistDetail>("spotify_get_artist_detail", {
          artistId,
          artistName: cur.artist,
        });
        if (detail) setArtistDetail(detail);
      } catch (e) {
        showToast(String(e));
      } finally {
        setArtistLoading(false);
      }
    })();
  }, [isTauri, invokeTauri, showToast]);

  const loadAlbumDetail = useCallback(
    (albumIdOverride?: string) => {
      const cur = mediaRef.current;
      if (!isTauri) {
        const t = DEMO_TRACKS[trackIndexRef.current];
        setAlbumDetail({
          id: "demo-album",
          uri: "spotify:album:demo",
          name: t.album,
          artist: t.artist,
          release_date: "2024",
          total_tracks: DEMO_TRACKS.length,
          cover_url: t.coverUrl,
          tracks: DEMO_TRACKS.map((d, idx) => ({
            id: d.id,
            uri: `spotify:track:${d.id}`,
            track_number: idx + 1,
            title: d.title,
            artist: d.artist,
            duration_sec: d.durationSec,
          })),
        });
        return;
      }

      if (!byokRef.current.connected) {
        showToast("连接个人 Spotify Client ID 后可查看专辑主页");
        return;
      }

      setAlbumLoading(true);
      (async () => {
        try {
          let albumId = albumIdOverride || cur.albumId;
          if (!albumId) {
            const extra = await invokeTauri<RustSpotifyExtraState>("spotify_get_extra_state");
            if (extra?.album_id) {
              albumId = extra.album_id;
              setMedia((prev) => ({
                ...prev,
                artistId: extra.artist_id ?? prev.artistId,
                albumId: extra.album_id ?? prev.albumId,
                albumUri: extra.album_uri ?? prev.albumUri,
                hdCoverUrl: extra.hd_cover_url ?? prev.hdCoverUrl,
              }));
            }
          }
          if (!albumId) {
            showToast("未获取到当前专辑 ID");
            return;
          }
          const detail = await invokeTauri<AlbumDetail>("spotify_get_album_detail", {
            albumId,
          });
          if (detail) setAlbumDetail(detail);
        } catch (e) {
          showToast(String(e));
        } finally {
          setAlbumLoading(false);
        }
      })();
    },
    [isTauri, invokeTauri, showToast]
  );

  const playUri = useCallback(
    (uri: string) => {
      if (!uri) return;
      if (!isTauri) return;
      void invokeTauri("spotify_play_uris", { uris: [uri] })
        .then(() => {
          scheduleQueueAutoRefresh([550, 1400]);
        })
        .catch((e) => showToast(String(e)));
    },
    [isTauri, invokeTauri, showToast, scheduleQueueAutoRefresh]
  );

  const playAlbumTrack = useCallback(
    (albumUri: string, offsetPosition: number) => {
      if (!albumUri) return;
      if (!isTauri) return;
      void invokeTauri("spotify_play_context", {
        contextUri: albumUri,
        offsetPosition,
        offsetUri: null,
      })
        .then(() => {
          scheduleQueueAutoRefresh([550, 1400]);
        })
        .catch((e) => showToast(String(e)));
    },
    [isTauri, invokeTauri, showToast, scheduleQueueAutoRefresh]
  );

  const playContext = useCallback(
    (contextUri: string, offsetPosition?: number, offsetUri?: string) => {
      if (!contextUri) return;
      if (offsetUri && offsetUri.startsWith("spotify:local:")) {
        showToast("Spotify API 不支持远程播放本地导入曲目，请在 Spotify 客户端中直接播放");
        return;
      }
      if (!isTauri) return;
      void invokeTauri("spotify_play_context", {
        contextUri,
        offsetPosition: offsetPosition ?? null,
        offsetUri: offsetUri ?? null,
      })
        .then(() => {
          scheduleQueueAutoRefresh([600, 1500]);
        })
        .catch((e) => showToast(String(e)));
    },
    [isTauri, invokeTauri, showToast, scheduleQueueAutoRefresh]
  );

  const loadPlaylists = useCallback(
    (silent = false) => {
      if (!isTauri) {
        setPlaylists([
          {
            id: "demo-pl-1",
            uri: "spotify:playlist:demo1",
            name: "Late Night Synthwave",
            owner: "Levi",
            track_count: 42,
            cover_url: DEMO_TRACKS[0].coverUrl,
          },
          {
            id: "demo-pl-2",
            uri: "spotify:playlist:demo2",
            name: "Deep Focus Coding",
            owner: "Levi",
            track_count: 68,
            cover_url: DEMO_TRACKS[2].coverUrl,
          },
        ]);
        return;
      }
      if (!byokRef.current.connected) {
        showToast("请在队列页绑定个人 Spotify Client ID 后查看个人歌单");
        return;
      }
      const showSpinner = !silent && playlistsRef.current.length === 0;
      if (showSpinner) setPlaylistsLoading(true);
      void invokeTauri<PlaylistItem[]>("spotify_get_playlists")
        .then((list) => {
          if (list) setPlaylists(list);
        })
        .catch((e) => showToast(String(e)))
        .finally(() => {
          if (showSpinner) setPlaylistsLoading(false);
        });
    },
    [isTauri, invokeTauri, showToast]
  );

  const loadPlaylistDetail = useCallback(
    (playlistId: string) => {
      const seq = ++playlistLoadSeqRef.current;

      if (!isTauri) {
        setPlaylistDetail({
          id: playlistId,
          uri: `spotify:playlist:${playlistId}`,
          name: "Late Night Synthwave",
          owner: "Levi",
          cover_url: DEMO_TRACKS[0].coverUrl,
          tracks: DEMO_TRACKS.map((d) => ({
            id: d.id,
            uri: `spotify:track:${d.id}`,
            title: d.title,
            artist: d.artist,
            album: d.album,
            cover_url: d.coverUrl,
            duration_sec: d.durationSec,
          })),
        });
        return;
      }

      const meta = playlistsRef.current.find((p) => p.id === playlistId);
      const cached = playlistCacheRef.current.get(playlistId);

      // 1. 0ms instant navigation into detail view (cached tracks immediately, or lightweight shell)
      if (cached) {
        setPlaylistDetail(cached);
        setPlaylistDetailLoading(false);
      } else {
        setPlaylistDetail({
          id: playlistId,
          uri: meta?.uri || `spotify:playlist:${playlistId}`,
          name: meta?.name || "歌单",
          owner: meta?.owner || "",
          cover_url: meta?.cover_url || "",
          tracks: [],
        });
        setPlaylistDetailLoading(true);
      }

      let fullResolved = false;

      // 2. For large uncached playlists (>100 tracks), grab newest 100 tracks in 1 fast request (~200ms)
      if (!cached && meta && meta.track_count > 100) {
        void invokeTauri<QueueTrackItem[]>("spotify_get_playlist_tail", {
          playlistId,
          knownTotal: meta.track_count,
        })
          .then((tailTracks) => {
            if (
              fullResolved ||
              seq !== playlistLoadSeqRef.current ||
              !tailTracks ||
              tailTracks.length === 0
            ) {
              return;
            }
            setPlaylistDetail((prev) =>
              prev && prev.id === playlistId ? { ...prev, tracks: tailTracks } : prev
            );
            setPlaylistDetailLoading(false);
          })
          .catch(() => {
            // Fall through to full load
          });
      }

      // 3. Full concurrent fetch + cache update
      void invokeTauri<PlaylistDetail>("spotify_get_playlist_detail", { playlistId })
        .then((detail) => {
          fullResolved = true;
          if (!detail) return;
          playlistCacheRef.current.set(playlistId, detail);
          if (seq === playlistLoadSeqRef.current) {
            setPlaylistDetail(detail);
            setPlaylistDetailLoading(false);
          }
        })
        .catch((e) => {
          fullResolved = true;
          if (seq === playlistLoadSeqRef.current) {
            setPlaylistDetailLoading(false);
            if (!cached) showToast(String(e));
          }
        });
    },
    [isTauri, invokeTauri, showToast]
  );

  const clearPlaylistDetail = useCallback(() => {
    playlistLoadSeqRef.current += 1;
    setPlaylistDetail(null);
    setPlaylistDetailLoading(false);
  }, []);

  const loadDevices = useCallback(() => {
    if (!isTauri) {
      setDevices([
        { id: "pc", name: "Windows Desktop", device_type: "Computer", is_active: true, volume_percent: 78 },
        { id: "phone", name: "iPhone 16 Pro", device_type: "Smartphone", is_active: false, volume_percent: 50 },
      ]);
      return;
    }
    if (!byokRef.current.connected) {
      showToast("请在队列页绑定个人 Spotify Client ID 后切换设备");
      return;
    }
    setDevicesLoading(true);
    void invokeTauri<DeviceItem[]>("spotify_get_devices")
      .then((list) => {
        if (list) setDevices(list);
      })
      .catch((e) => showToast(String(e)))
      .finally(() => setDevicesLoading(false));
  }, [isTauri, invokeTauri, showToast]);

  const transferDevice = useCallback(
    (deviceId: string, deviceName: string) => {
      setDevices((list) => list.map((d) => ({ ...d, is_active: d.id === deviceId })));
      if (!isTauri) {
        showToast(`已切换至 ${deviceName}`);
        return;
      }
      void invokeTauri("spotify_transfer_playback", { deviceId })
        .then(() => {
          showToast(`已切换至 ${deviceName}`);
          window.setTimeout(() => void loadDevices(), 600);
        })
        .catch((e) => {
          showToast(String(e));
          void loadDevices();
        });
    },
    [isTauri, invokeTauri, showToast, loadDevices]
  );

  const addCurrentToPlaylist = useCallback(
    async (playlistId: string, playlistName: string): Promise<boolean> => {
      if (!isTauri) {
        showToast(`已加入「${playlistName}」`);
        return true;
      }
      if (!byokRef.current.connected) {
        showToast("请在队列页绑定个人 Spotify Client ID");
        return false;
      }
      let trackUri = mediaRef.current.trackUri;
      if (!trackUri) {
        try {
          const extra = await invokeTauri<RustSpotifyExtraState>("spotify_get_extra_state");
          trackUri = extra?.track_uri ?? undefined;
          if (extra) {
            setMedia((prev) => ({
              ...prev,
              trackId: extra.track_id ?? prev.trackId,
              trackUri: extra.track_uri ?? prev.trackUri,
            }));
          }
        } catch {
          // ignore
        }
      }
      if (!trackUri) {
        showToast("未获取到当前曲目 URI");
        return false;
      }
      try {
        await invokeTauri("spotify_add_to_playlist", { playlistId, trackUri });
        playlistCacheRef.current.delete(playlistId);
        showToast(`已加入「${playlistName}」`);
        return true;
      } catch (e) {
        showToast(String(e));
        return false;
      }
    },
    [isTauri, invokeTauri, showToast]
  );

  const createPlaylist = useCallback(
    async (
      name: string,
      description: string,
      isPublic: boolean,
      addCurrentTrack: boolean
    ): Promise<boolean> => {
      const cleanName = name.trim();
      if (!cleanName) {
        showToast("请输入歌单名称");
        return false;
      }
      if (!isTauri) {
        const fake: PlaylistItem = {
          id: `demo-${Date.now()}`,
          uri: `spotify:playlist:demo-${Date.now()}`,
          name: cleanName,
          owner: "Levi",
          track_count: addCurrentTrack ? 1 : 0,
          cover_url: mediaRef.current.coverUrl,
        };
        setPlaylists((prev) => [fake, ...prev]);
        showToast(`已新建歌单「${cleanName}」`);
        return true;
      }
      if (!byokRef.current.connected) {
        showToast("请在队列页绑定个人 Spotify Client ID");
        return false;
      }

      let initialTrackUri: string | null = null;
      if (addCurrentTrack) {
        initialTrackUri = mediaRef.current.trackUri ?? null;
        if (!initialTrackUri) {
          try {
            const extra = await invokeTauri<RustSpotifyExtraState>("spotify_get_extra_state");
            initialTrackUri = extra?.track_uri ?? null;
          } catch {
            // ignore
          }
        }
      }

      try {
        const created = await invokeTauri<PlaylistItem>("spotify_create_playlist", {
          name: cleanName,
          description: description.trim(),
          isPublic,
          initialTrackUri,
        });
        if (created) {
          setPlaylists((prev) => [created, ...prev]);
          showToast(
            initialTrackUri
              ? `已新建「${created.name}」并加入当前歌曲`
              : `已新建歌单「${created.name}」`
          );
          window.setTimeout(() => void loadPlaylists(true), 700);
          return true;
        }
        return false;
      } catch (e) {
        showToast(String(e));
        return false;
      }
    },
    [isTauri, invokeTauri, showToast, loadPlaylists]
  );

  const refreshLyrics = useCallback(() => {
    const cur = mediaRef.current;
    void fetchLyricsForTrack(cur.title, cur.artist, cur.album, cur.durationSec);
  }, [fetchLyricsForTrack]);

  const connectByok = useCallback(
    async (clientId: string): Promise<boolean> => {
      if (!isTauri) {
        showToast("请在 Tauri 桌面客户端中执行 Spotify PKCE 授权");
        return false;
      }
      setByokConnecting(true);
      try {
        const status = await invokeTauri<ByokStatus>("spotify_byok_connect", {
          clientId,
        });
        if (status) {
          setByokStatus(status);
          byokRef.current = status;
          showToast("Spotify API 已连接");
          void syncSpotifyExtra();
          void refreshQueue(true);
          return true;
        }
        return false;
      } catch (e) {
        showToast(String(e));
        return false;
      } finally {
        setByokConnecting(false);
      }
    },
    [isTauri, invokeTauri, showToast, syncSpotifyExtra, refreshQueue]
  );

  const disconnectByok = useCallback(async () => {
    if (!isTauri) return;
    const status = await invokeTauri<ByokStatus>("spotify_byok_disconnect");
    if (status) {
      setByokStatus(status);
      byokRef.current = status;
      setQueue([]);
      showToast("已断开 Spotify API 连接");
    }
  }, [isTauri, invokeTauri, showToast]);

  const syncIslandBounds = useCallback(
    (width: number, height: number, offsetX = 0) => {
      if (!isTauri) return;
      void invokeTauri("set_island_bounds", { width, height, offsetX });
    },
    [isTauri, invokeTauri]
  );

  return {
    isTauri,
    media,
    spectrum,
    lyrics,
    queue,
    queueLoading,
    history,
    artistDetail,
    artistLoading,
    albumDetail,
    albumLoading,
    playlists,
    playlistsLoading,
    playlistDetail,
    playlistDetailLoading,
    devices,
    devicesLoading,
    byokStatus,
    byokConnecting,
    toast,
    trackIndex,
    togglePlay,
    nextTrack,
    prevTrack,
    seekTo,
    setVolume,
    toggleMute,
    toggleShuffle,
    cycleRepeat,
    toggleLike,
    refreshLyrics,
    refreshQueue,
    playQueueTrack,
    loadArtistDetail,
    loadAlbumDetail,
    loadPlaylists,
    loadPlaylistDetail,
    clearPlaylistDetail,
    loadDevices,
    transferDevice,
    addCurrentToPlaylist,
    createPlaylist,
    playUri,
    playAlbumTrack,
    playContext,
    connectByok,
    disconnectByok,
    selectDemoTrack,
    syncIslandBounds,
    clearToast,
  };
}
