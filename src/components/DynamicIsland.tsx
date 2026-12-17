import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowLeft,
  AudioLines,
  Cast,
  Check,
  CirclePlus,
  Copy,
  Disc3,
  Globe,
  Heart,
  Library,
  Link2,
  ListMusic,
  Lock,
  Maximize2,
  Minimize2,
  Monitor,
  MonitorSpeaker,
  Music2,
  Pause,
  Pin,
  PinOff,
  Play,
  Plus,
  RefreshCw,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Smartphone,
  Speaker,
  Unlink,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type {
  ActiveDrawer,
  AlbumDetail,
  ArtistDetail,
  ByokStatus,
  DeviceItem,
  IslandMode,
  LyricsState,
  MediaState,
  PlaylistDetail,
  PlaylistItem,
  QueueTrackItem,
  SidePanelMode,
  SpectrumFrame,
  SpectrumStyle,
} from "../types/media";
import { FluidAmbientCanvas } from "./FluidAmbientCanvas";
import { ExpandedSpectrum, MiniSpectrum } from "./SpectrumVisualizer";

interface DynamicIslandProps {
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
  forcedMode: IslandMode | null;
  spectrumStyle: SpectrumStyle;
  onCycleSpectrumStyle: () => void;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrev: () => void;
  onSeek: (positionSec: number) => void;
  onVolumeChange: (volume: number) => void;
  onToggleMute: () => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onToggleLike: () => void;
  onRefreshLyrics: () => void;
  onRefreshQueue: (silent?: boolean) => void;
  onPlayQueueTrack: (index: number) => void;
  onLoadArtistDetail: () => void;
  onLoadAlbumDetail: (albumIdOverride?: string) => void;
  onLoadPlaylists: (silent?: boolean) => void;
  onLoadPlaylistDetail: (playlistId: string) => void;
  onClearPlaylistDetail: () => void;
  onLoadDevices: () => void;
  onTransferDevice: (deviceId: string, deviceName: string) => void;
  onAddCurrentToPlaylist: (playlistId: string, playlistName: string) => Promise<boolean>;
  onCreatePlaylist: (
    name: string,
    description: string,
    isPublic: boolean,
    addCurrentTrack: boolean
  ) => Promise<boolean>;
  onPlayUri: (uri: string) => void;
  onPlayAlbumTrack: (albumUri: string, offsetPosition: number) => void;
  onPlayContext: (contextUri: string, offsetPosition?: number, offsetUri?: string) => void;
  onConnectByok: (clientId: string) => Promise<boolean>;
  onDisconnectByok: () => Promise<void>;
  onClearToast: () => void;
  onBoundsChange?: (width: number, height: number, offsetX: number) => void;
}

const SPRING_TRANSITION = {
  type: "spring" as const,
  stiffness: 380,
  damping: 33,
  mass: 0.88,
};

function formatTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

/**
 * Apple Music / Droppy inspired quote-bubble Lyrics icon.
 */
function LyricsIcon({ size = 14 }: { size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.15"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5.5 4.5h13a2.5 2.5 0 0 1 2.5 2.5v8.2a2.5 2.5 0 0 1-2.5 2.5h-7.8l-3.9 2.9a.55.55 0 0 1-.88-.44V17.7H5.5A2.5 2.5 0 0 1 3 15.2V7a2.5 2.5 0 0 1 2.5-2.5Z" />
      <path d="M9.6 9.4v2.1c0 .7-.4 1.3-1.1 1.6" />
      <circle cx="9.2" cy="9.2" r="1.05" fill="currentColor" stroke="none" />
      <path d="M14.8 9.4v2.1c0 .7-.4 1.3-1.1 1.6" />
      <circle cx="14.4" cy="9.2" r="1.05" fill="currentColor" stroke="none" />
    </svg>
  );
}

/**
 * Option A: Pure monochrome translucent white platform emblem (no grey wrapper, no neon green fill).
 */
function MonochromePlatformLogo({ sourceApp, size = 18 }: { sourceApp: string; size?: number }) {
  const lower = sourceApp.toLowerCase();
  if (lower.includes("spotify")) {
    return (
      <svg viewBox="0 0 24 24" width={size} height={size} fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="9.6" stroke="currentColor" strokeWidth="1.6" strokeOpacity="0.9" />
        <path
          d="M7.3 9.7c3.4-1 7.4-.7 10.2.9M8.1 12.7c2.8-.7 6.1-.5 8.5.8M8.9 15.5c2.2-.5 4.8-.3 6.8.6"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (lower.includes("apple")) {
    return (
      <svg viewBox="0 0 24 24" width={size} height={size} fill="none" aria-hidden="true">
        <path
          d="M16 6.5v8.2a2.1 2.1 0 1 1-1.5-2V9.1l-5 1.1v5.8a2.1 2.1 0 1 1-1.5-2V8.2L16 6.5Z"
          fill="currentColor"
        />
      </svg>
    );
  }
  return <Music2 size={size - 2} />;
}

function DeviceTypeIcon({ type }: { type: string }) {
  const t = type.toLowerCase();
  if (t.includes("phone") || t.includes("mobile")) return <Smartphone size={14} />;
  if (t.includes("speaker") || t.includes("avr") || t.includes("stb")) return <Speaker size={14} />;
  if (t.includes("computer") || t.includes("desktop") || t.includes("laptop")) {
    return <Monitor size={14} />;
  }
  return <Cast size={14} />;
}

/**
 * Apple Music style overflowing text with soft right fade and hover glide.
 */
function HoverGlideText({
  text,
  className = "",
  onClick,
}: {
  text: string;
  className?: string;
  onClick?: (e: React.MouseEvent) => void;
}) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLSpanElement | null>(null);
  const [overflowPx, setOverflowPx] = useState(0);
  const [gliding, setGliding] = useState(false);

  useEffect(() => {
    const measure = () => {
      const w = wrapRef.current;
      const inner = innerRef.current;
      if (!w || !inner) return;
      const diff = Math.ceil(inner.scrollWidth - w.clientWidth);
      setOverflowPx(diff > 2 ? diff : 0);
    };
    measure();
    const id = window.setTimeout(measure, 120);
    return () => window.clearTimeout(id);
  }, [text]);

  const durationSec = Math.max(1.2, Math.min(4.8, overflowPx / 42));

  return (
    <div
      ref={wrapRef}
      className={`glide-wrap ${overflowPx > 0 ? "is-overflow" : ""} ${className}`}
      onMouseEnter={() => {
        if (overflowPx > 0) setGliding(true);
      }}
      onMouseLeave={() => setGliding(false)}
      onClick={onClick}
    >
      <span
        ref={innerRef}
        className="glide-inner"
        style={{
          transform:
            gliding && overflowPx > 0 ? `translateX(-${overflowPx + 6}px)` : "translateX(0px)",
          transition: gliding
            ? `transform ${durationSec}s cubic-bezier(0.25, 0.1, 0.25, 1) 0.18s`
            : "transform 0.35s ease-out",
        }}
      >
        {text}
      </span>
    </div>
  );
}

/**
 * Self-contained pointer-captured Progress Bar using e.currentTarget bounds directly.
 * Eliminates shared-ref unmount bugs across AnimatePresence transitions (works in both Small & Big cards).
 */
function SmoothProgressBar({
  positionSec,
  durationSec,
  showRemaining,
  onToggleRemaining,
  onSeek,
}: {
  positionSec: number;
  durationSec: number;
  showRemaining: boolean;
  onToggleRemaining: () => void;
  onSeek: (sec: number) => void;
}) {
  const [draggingPct, setDraggingPct] = useState<number | null>(null);

  const safeDur = Math.max(1, durationSec);
  const progressPct =
    draggingPct !== null ? draggingPct : Math.min(1, Math.max(0, positionSec / safeDur));

  const currentDisplaySec = progressPct * safeDur;
  const rightLabel = showRemaining
    ? `-${formatTime(Math.max(0, safeDur - currentDisplaySec))}`
    : formatTime(safeDur);

  const calcPct = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDraggingPct(calcPct(e));
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (draggingPct === null) return;
    setDraggingPct(calcPct(e));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (draggingPct === null) return;
    const pct = calcPct(e);
    setDraggingPct(null);
    onSeek(pct * safeDur);
  };

  return (
    <div className="progress-row">
      <span className="time-label">{formatTime(currentDisplaySec)}</span>
      <div
        className={`progress-track-hit ${draggingPct !== null ? "is-dragging" : ""}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => setDraggingPct(null)}
        role="slider"
        aria-label="播放进度"
        aria-valuemin={0}
        aria-valuemax={Math.round(safeDur)}
        aria-valuenow={Math.round(currentDisplaySec)}
      >
        <div className="progress-track">
          <div className="progress-fill" style={{ width: `${progressPct * 100}%` }} />
          <div className="progress-thumb" style={{ left: `${progressPct * 100}%` }} />
        </div>
      </div>
      <button
        type="button"
        className="time-label time-toggle"
        onClick={(e) => {
          e.stopPropagation();
          onToggleRemaining();
        }}
        aria-label="切换总时长或剩余时长"
      >
        {rightLabel}
      </button>
    </div>
  );
}

/**
 * Smooth 120fps pointer-captured volume bar with crisp white filled left track.
 */
function SmoothVolumeBar({
  volume,
  muted,
  compact = false,
  onChange,
}: {
  volume: number;
  muted: boolean;
  compact?: boolean;
  onChange: (vol: number) => void;
}) {
  const [draggingVal, setDraggingVal] = useState<number | null>(null);

  const displayVal = draggingVal !== null ? draggingVal : muted ? 0 : volume;
  const pct = Math.max(0, Math.min(100, displayVal * 100));

  const calcVal = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const v = calcVal(e);
    setDraggingVal(v);
    onChange(v);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (draggingVal === null) return;
    const v = calcVal(e);
    setDraggingVal(v);
    onChange(v);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (draggingVal === null) return;
    const v = calcVal(e);
    setDraggingVal(null);
    onChange(v);
  };

  return (
    <div
      className={`vol-bar-hit ${compact ? "is-compact" : ""} ${draggingVal !== null ? "is-dragging" : ""}`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => setDraggingVal(null)}
      role="slider"
      aria-label="应用独立音量"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pct)}
    >
      <div className="vol-bar-track">
        <div className="vol-bar-fill" style={{ width: `${pct}%` }} />
        <div className="vol-bar-thumb" style={{ left: `${pct}%` }} />
      </div>
    </div>
  );
}

function withStableQueueKeys(items: QueueTrackItem[]): Array<{ key: string; item: QueueTrackItem }> {
  const seen = new Map<string, number>();
  return items.map((item) => {
    const base = item.uri || item.id || `${item.title}-${item.artist}`;
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return { key: `${base}#${count}`, item };
  });
}

export function DynamicIsland({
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
  forcedMode,
  spectrumStyle,
  onCycleSpectrumStyle,
  onTogglePlay,
  onNext,
  onPrev,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onToggleShuffle,
  onCycleRepeat,
  onToggleLike,
  onRefreshLyrics,
  onRefreshQueue,
  onPlayQueueTrack,
  onLoadArtistDetail,
  onLoadAlbumDetail,
  onLoadPlaylists,
  onLoadPlaylistDetail,
  onClearPlaylistDetail,
  onLoadDevices,
  onTransferDevice,
  onAddCurrentToPlaylist,
  onCreatePlaylist,
  onPlayUri,
  onPlayAlbumTrack,
  onPlayContext,
  onConnectByok,
  onDisconnectByok,
  onClearToast,
  onBoundsChange,
}: DynamicIslandProps) {
  const [hovered, setHovered] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [posterMode, setPosterMode] = useState(false);
  const [drawer, setDrawer] = useState<ActiveDrawer>("none");
  const [sidePanel, setSidePanel] = useState<SidePanelMode>("none");
  const [showRemaining, setShowRemaining] = useState(false);
  const [lyricOffsetSec, setLyricOffsetSec] = useState(0);
  const [addedPlaylistId, setAddedPlaylistId] = useState<string | null>(null);
  const [creatingPlaylist, setCreatingPlaylist] = useState(false);
  const [newPlName, setNewPlName] = useState("");
  const [newPlDesc, setNewPlDesc] = useState("");
  const [newPlPublic, setNewPlPublic] = useState(false);
  const [newPlSubmitting, setNewPlSubmitting] = useState(false);
  const [clientIdInput, setClientIdInput] = useState(byokStatus.client_id);
  const [copiedUri, setCopiedUri] = useState(false);
  const [inputFocused, setInputFocused] = useState(false);

  const enterTimerRef = useRef<number | null>(null);
  const leaveTimerRef = useRef<number | null>(null);
  const lyricsScrollRef = useRef<HTMLDivElement | null>(null);
  const activeLyricRef = useRef<HTMLButtonElement | null>(null);
  const wasLyricsVisibleRef = useRef<boolean>(false);

  useEffect(() => {
    if (byokStatus.client_id && !clientIdInput) {
      setClientIdInput(byokStatus.client_id);
    }
  }, [byokStatus.client_id, clientIdInput]);

  useEffect(() => {
    setLyricOffsetSec(0);
    setAddedPlaylistId(null);
  }, [lyrics.trackKey]);

  const effectiveMode: IslandMode = forcedMode
    ? forcedMode
    : pinned || hovered || drawer !== "none" || posterMode || sidePanel !== "none" || inputFocused
      ? "expanded"
      : "compact";

  const isPoster = effectiveMode === "expanded" && posterMode;
  const posterSideOpen = isPoster && sidePanel !== "none";
  const drawerOpen = effectiveMode === "expanded" && !isPoster && drawer !== "none";

  const displayCover = media.hdCoverUrl || media.coverUrl;
  const keyedQueue = useMemo(() => withStableQueueKeys(queue), [queue]);

  const dims = useMemo(() => {
    if (effectiveMode === "idle") {
      return { width: 124, height: 14, borderRadius: 999, offsetX: 0 };
    }
    if (effectiveMode === "compact") {
      return { width: 300, height: 48, borderRadius: 24, offsetX: 0 };
    }
    if (isPoster) {
      return posterSideOpen
        ? { width: 628, height: 494, borderRadius: 26, offsetX: 164 }
        : { width: 300, height: 494, borderRadius: 26, offsetX: 0 };
    }
    if (drawerOpen) {
      return { width: 412, height: 468, borderRadius: 30, offsetX: 0 };
    }
    return { width: 412, height: 214, borderRadius: 32, offsetX: 0 };
  }, [effectiveMode, isPoster, posterSideOpen, drawerOpen]);

  useEffect(() => {
    onBoundsChange?.(dims.width, dims.height, dims.offsetX);
  }, [dims.width, dims.height, dims.offsetX, onBoundsChange]);

  const activeLyricIdx = useMemo(() => {
    if (!lyrics.lines.length || !lyrics.synced) return -1;
    const syncedPos = media.positionSec + lyricOffsetSec + 0.15;
    let idx = 0;
    for (let i = 0; i < lyrics.lines.length; i++) {
      if (syncedPos >= lyrics.lines[i].time_sec) {
        idx = i;
      } else {
        break;
      }
    }
    return idx;
  }, [lyrics.lines, lyrics.synced, media.positionSec, lyricOffsetSec]);

  // Zero-jitter lyric alignment:
  // - On initial open: instant one-shot positioning using the known final viewport height (never fights spring animation)
  // - During playback line changes: single smooth scroll to dead-center
  useEffect(() => {
    const lyricsVisible =
      (isPoster && sidePanel === "lyrics") || (!isPoster && drawer === "lyrics");
    const justOpened = lyricsVisible && !wasLyricsVisibleRef.current;
    wasLyricsVisibleRef.current = lyricsVisible;

    if (!lyricsVisible) return;

    const raf = window.requestAnimationFrame(() => {
      const container = lyricsScrollRef.current;
      const target = activeLyricRef.current;
      if (!container || !target) return;

      const cRect = container.getBoundingClientRect();
      const tRect = target.getBoundingClientRect();
      const targetCenterInScroll =
        container.scrollTop + (tRect.top - cRect.top) + tRect.height / 2;

      // During initial open, container.clientHeight may still be mid-spring; use known settled viewport height
      const settledH = isPoster ? 416 : 216;
      const viewH = justOpened ? Math.max(container.clientHeight, settledH) : container.clientHeight;
      if (viewH < 40) return;

      const nextTop = Math.max(0, targetCenterInScroll - viewH / 2);
      container.scrollTo({
        top: nextTop,
        behavior: justOpened ? ("instant" as ScrollBehavior) : "smooth",
      });
    });

    return () => window.cancelAnimationFrame(raf);
  }, [isPoster, sidePanel, drawer, activeLyricIdx, lyrics.lines.length]);

  const clearTimers = () => {
    if (enterTimerRef.current !== null) {
      window.clearTimeout(enterTimerRef.current);
      enterTimerRef.current = null;
    }
    if (leaveTimerRef.current !== null) {
      window.clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
  };

  useEffect(() => clearTimers, []);

  const handleMouseEnter = () => {
    clearTimers();
    enterTimerRef.current = window.setTimeout(() => {
      setHovered(true);
    }, 90);
  };

  const handleMouseLeave = () => {
    clearTimers();
    if (inputFocused) return;
    leaveTimerRef.current = window.setTimeout(() => {
      setHovered(false);
    }, 280);
  };

  const toggleCompactDrawer = (target: ActiveDrawer) => {
    setDrawer((cur) => {
      const next = cur === target ? "none" : target;
      if (next === "queue") {
        onRefreshQueue(queue.length > 0);
      } else if (next === "lyrics" && lyrics.lines.length === 0 && !lyrics.loading && !lyrics.instrumental) {
        onRefreshLyrics();
      } else if (next === "playlists") {
        onClearPlaylistDetail();
        onLoadPlaylists(playlists.length > 0);
      } else if (next === "devices") {
        onLoadDevices();
      } else if (next === "add_playlist") {
        onLoadPlaylists(playlists.length > 0);
      }
      return next;
    });
  };

  const openPosterSide = (target: SidePanelMode, albumIdOverride?: string) => {
    setPosterMode(true);
    setDrawer("none");
    setSidePanel((cur) => {
      const next = cur === target && !albumIdOverride ? "none" : target;
      if (next === "queue") {
        onRefreshQueue(queue.length > 0);
      } else if (next === "lyrics" && lyrics.lines.length === 0 && !lyrics.loading && !lyrics.instrumental) {
        onRefreshLyrics();
      } else if (next === "playlists") {
        onClearPlaylistDetail();
        onLoadPlaylists(playlists.length > 0);
      } else if (next === "devices") {
        onLoadDevices();
      } else if (next === "add_playlist") {
        onLoadPlaylists(playlists.length > 0);
      } else if (next === "artist") {
        onLoadArtistDetail();
      } else if (next === "album") {
        onLoadAlbumDetail(albumIdOverride);
      }
      return next;
    });
  };

  const togglePosterMode = () => {
    if (posterMode) {
      setPosterMode(false);
      setSidePanel("none");
    } else {
      setDrawer("none");
      setPosterMode(true);
    }
  };

  const handleCopyRedirectUri = async () => {
    try {
      await navigator.clipboard.writeText(byokStatus.redirect_uri);
      setCopiedUri(true);
      window.setTimeout(() => setCopiedUri(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleAddToPlaylistClick = async (pl: PlaylistItem) => {
    const ok = await onAddCurrentToPlaylist(pl.id, pl.name);
    if (ok) {
      setAddedPlaylistId(pl.id);
      window.setTimeout(() => setAddedPlaylistId(null), 1600);
    }
  };

  const handleCreatePlaylistSubmit = async () => {
    if (!newPlName.trim() || newPlSubmitting) return;
    setNewPlSubmitting(true);
    try {
      const ok = await onCreatePlaylist(newPlName, newPlDesc, newPlPublic, true);
      if (ok) {
        setNewPlName("");
        setNewPlDesc("");
        setCreatingPlaylist(false);
        setInputFocused(false);
      }
    } finally {
      setNewPlSubmitting(false);
    }
  };

  const primaryColor = media.palette[0];
  const secondaryColor = media.palette[1];

  const compactSubtext =
    lyrics.synced && activeLyricIdx >= 0 && drawer === "lyrics"
      ? lyrics.lines[activeLyricIdx].text
      : media.artist || media.sourceApp;

  const isLongTitle = media.title.length > 22;

  const renderTransportControls = (size: "md" | "lg" = "md") => (
    <div className={`transport-group transport-${size}`}>
      <button
        type="button"
        className={`transport-btn transport-sub ${media.shuffle ? "is-on" : ""}`}
        onClick={onToggleShuffle}
        aria-label="随机播放"
      >
        <Shuffle size={size === "lg" ? 14 : 13} strokeWidth={1.95} />
      </button>

      <button
        type="button"
        className="transport-btn"
        onClick={onPrev}
        aria-label="上一首"
      >
        <SkipBack size={size === "lg" ? 18 : 15} fill="currentColor" />
      </button>

      <motion.button
        type="button"
        className={`transport-btn transport-play ${size === "lg" ? "play-lg" : ""}`}
        whileTap={{ scale: 0.94 }}
        onClick={onTogglePlay}
        aria-label={media.isPlaying ? "暂停" : "播放"}
      >
        {media.isPlaying ? (
          <Pause size={size === "lg" ? 18 : 16} fill="currentColor" />
        ) : (
          <Play
            size={size === "lg" ? 18 : 16}
            fill="currentColor"
            style={{ marginLeft: 2 }}
          />
        )}
      </motion.button>

      <button
        type="button"
        className="transport-btn"
        onClick={onNext}
        aria-label="下一首"
      >
        <SkipForward size={size === "lg" ? 18 : 15} fill="currentColor" />
      </button>

      <button
        type="button"
        className={`transport-btn transport-sub ${
          media.repeatMode !== "off" ? "is-on" : ""
        }`}
        onClick={onCycleRepeat}
        aria-label="重复播放"
      >
        {media.repeatMode === "track" ? (
          <Repeat1 size={size === "lg" ? 14 : 13} strokeWidth={1.95} />
        ) : (
          <Repeat size={size === "lg" ? 14 : 13} strokeWidth={1.95} />
        )}
      </button>
    </div>
  );

  // Lyrics Panel (zero blur, zero edge mask, active line dead-center)
  const renderLyricsBody = (inSideCard = false) => (
    <>
      <div className="drawer-header">
        <span className="drawer-title">歌词</span>
        <div className="drawer-header-actions">
          {lyrics.synced && (
            <div className="lyric-offset-group">
              <button
                type="button"
                className="offset-btn"
                onClick={() => setLyricOffsetSec((v) => +(v - 0.5).toFixed(1))}
              >
                -0.5
              </button>
              {lyricOffsetSec !== 0 && (
                <button
                  type="button"
                  className="offset-val"
                  onClick={() => setLyricOffsetSec(0)}
                >
                  {lyricOffsetSec > 0 ? `+${lyricOffsetSec}` : `${lyricOffsetSec}`}
                </button>
              )}
              <button
                type="button"
                className="offset-btn"
                onClick={() => setLyricOffsetSec((v) => +(v + 0.5).toFixed(1))}
              >
                +0.5
              </button>
            </div>
          )}
          <button
            type="button"
            className="flat-icon-btn"
            onClick={onRefreshLyrics}
            aria-label="刷新歌词"
          >
            <RefreshCw size={12} strokeWidth={2.2} />
          </button>
          {inSideCard && (
            <button
              type="button"
              className="flat-icon-btn"
              onClick={() => setSidePanel("none")}
              aria-label="关闭侧栏"
            >
              <X size={13} strokeWidth={2.2} />
            </button>
          )}
        </div>
      </div>

      <div
        ref={lyricsScrollRef}
        className={`lyrics-scroll lyrics-clean ${inSideCard ? "is-tall" : ""}`}
      >
        {lyrics.loading ? (
          <div className="drawer-empty">正在匹配同步歌词...</div>
        ) : lyrics.lines.length === 0 ? (
          <div className="drawer-empty">
            {lyrics.instrumental ? "纯音乐，暂无歌词" : "暂未找到同步歌词"}
          </div>
        ) : (
          lyrics.lines.map((line, idx) => {
            const isCurrent = idx === activeLyricIdx;
            return (
              <button
                key={`${line.time_sec}-${idx}`}
                ref={isCurrent ? activeLyricRef : null}
                type="button"
                className={`lyric-row ${isCurrent ? "is-current" : ""}`}
                onClick={() => {
                  if (lyrics.synced) onSeek(line.time_sec);
                }}
              >
                {line.text}
              </button>
            );
          })
        )}
      </div>
    </>
  );

  // Queue Panel
  const renderQueueBody = (inSideCard = false) => (
    <>
      <div className="drawer-header">
        <span className="drawer-title">播放队列</span>
        <div className="drawer-header-actions">
          {byokStatus.connected && (
            <>
              <button
                type="button"
                className="flat-icon-btn"
                onClick={() => onRefreshQueue(false)}
                aria-label="刷新队列"
              >
                <RefreshCw size={12} strokeWidth={2.2} />
              </button>
              <button
                type="button"
                className="flat-icon-btn is-danger"
                onClick={() => void onDisconnectByok()}
                aria-label="断开连接"
              >
                <Unlink size={12} strokeWidth={1.95} />
              </button>
            </>
          )}
          {inSideCard && (
            <button
              type="button"
              className="flat-icon-btn"
              onClick={() => setSidePanel("none")}
              aria-label="关闭侧栏"
            >
              <X size={13} />
            </button>
          )}
        </div>
      </div>

      {byokStatus.connected ? (
        <div className="queue-scroll">
          {queueLoading && keyedQueue.length === 0 ? (
            <div className="drawer-empty">正在加载...</div>
          ) : keyedQueue.length === 0 ? (
            <div className="drawer-empty">暂无待播曲目</div>
          ) : (
            <AnimatePresence initial={false} mode="popLayout">
              {keyedQueue.map(({ key, item }, idx) => (
                <motion.div
                  key={key}
                  layout="position"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -20, scale: 0.97 }}
                  transition={{
                    opacity: { duration: 0.16 },
                    y: { duration: 0.2, ease: [0.22, 1, 0.36, 1] },
                    layout: { type: "spring", stiffness: 460, damping: 36, mass: 0.7 },
                  }}
                  className="queue-item is-cover-play-only"
                >
                  <div className="queue-cover-wrap">
                    {item.cover_url ? (
                      <img src={item.cover_url} alt={item.title} className="queue-cover" loading="lazy" />
                    ) : (
                      <div className="queue-cover queue-cover-empty" />
                    )}
                    <button
                      type="button"
                      className="queue-cover-play"
                      onClick={(e) => {
                        e.stopPropagation();
                        onPlayQueueTrack(idx);
                      }}
                      aria-label={`播放 ${item.title}`}
                    >
                      <Play size={13} fill="currentColor" style={{ marginLeft: 1 }} />
                    </button>
                  </div>
                  <div className="queue-meta">
                    <div className="queue-title">{item.title}</div>
                    <div className="queue-artist">{item.artist}</div>
                  </div>
                  <span className="queue-dur">{formatTime(item.duration_sec)}</span>
                </motion.div>
              ))}
            </AnimatePresence>
          )}
        </div>
      ) : (
        <div className="queue-scroll">
          <div className="byok-card">
            <div className="byok-desc">
              填入个人 Spotify Client ID（PKCE 免密钥）解锁队列、歌单、设备切换与歌手/专辑页。
            </div>
            <div className="byok-uri-row">
              <code className="byok-uri-code">{byokStatus.redirect_uri}</code>
              <button
                type="button"
                className="flat-icon-btn"
                onClick={() => void handleCopyRedirectUri()}
                aria-label="复制回调地址"
              >
                {copiedUri ? <Check size={12} /> : <Copy size={12} />}
              </button>
            </div>
            <div className="byok-input-row">
              <input
                type="text"
                value={clientIdInput}
                onChange={(e) => setClientIdInput(e.target.value)}
                onFocus={() => setInputFocused(true)}
                onBlur={() => setInputFocused(false)}
                placeholder="Spotify Client ID"
                className="byok-input"
              />
              <button
                type="button"
                disabled={byokConnecting || !clientIdInput.trim()}
                className="byok-connect-btn"
                onClick={() => void onConnectByok(clientIdInput)}
                aria-label="授权连接"
              >
                <Link2 size={13} />
              </button>
            </div>
          </div>

          {history.length > 0 && (
            <div className="history-section">
              <div className="history-label">最近播放</div>
              {history.slice(0, 6).map((item) => (
                <div key={item.id} className="queue-item">
                  <div className="queue-cover-wrap">
                    {item.cover_url ? (
                      <img src={item.cover_url} alt={item.title} className="queue-cover" />
                    ) : (
                      <div className="queue-cover queue-cover-empty" />
                    )}
                  </div>
                  <div className="queue-meta">
                    <div className="queue-title">{item.title}</div>
                    <div className="queue-artist">{item.artist}</div>
                  </div>
                  <span className="queue-dur">{formatTime(item.duration_sec)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );

  // Playlists Panel
  const renderPlaylistsBody = (inSideCard = false) => {
    if (playlistDetail) {
      return (
        <>
          <div className="drawer-header">
            <div className="drawer-title-group">
              <button
                type="button"
                className="flat-icon-btn"
                onClick={onClearPlaylistDetail}
                aria-label="返回歌单列表"
              >
                <ArrowLeft size={13} />
              </button>
              <span className="drawer-title">{playlistDetail.name}</span>
            </div>
            <div className="drawer-header-actions">
              <button
                type="button"
                className="flat-icon-btn"
                onClick={() => {
                  const firstPlayable = playlistDetail.tracks.find((t) => !t.is_local && t.uri);
                  onPlayContext(playlistDetail.uri, undefined, firstPlayable?.uri);
                }}
                aria-label="播放整张歌单"
              >
                <Play size={12} fill="currentColor" />
              </button>
              {inSideCard && (
                <button
                  type="button"
                  className="flat-icon-btn"
                  onClick={() => setSidePanel("none")}
                  aria-label="关闭侧栏"
                >
                  <X size={13} />
                </button>
              )}
            </div>
          </div>

          <div className="queue-scroll">
            {playlistDetailLoading ? (
              <div className="drawer-empty">正在加载曲目...</div>
            ) : playlistDetail.tracks.length === 0 ? (
              <div className="drawer-empty">该歌单暂无可播曲目</div>
            ) : (
              playlistDetail.tracks.map((tr, idx) => (
                <div
                  key={`${tr.uri || tr.id || tr.title}-${tr.playlist_position ?? idx}`}
                  className="queue-item is-cover-play-only is-virtualized"
                >
                  <div className="queue-cover-wrap">
                    {tr.cover_url ? (
                      <img
                        src={tr.cover_url}
                        alt={tr.title}
                        className="queue-cover"
                        loading="lazy"
                      />
                    ) : (
                      <div className="queue-cover queue-cover-empty" />
                    )}
                    <button
                      type="button"
                      className="queue-cover-play"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (tr.is_local) {
                          onPlayContext(playlistDetail.uri, undefined, tr.uri || "spotify:local:unsupported");
                          return;
                        }
                        onPlayContext(
                          playlistDetail.uri,
                          tr.playlist_position ?? undefined,
                          tr.uri || (tr.id ? `spotify:track:${tr.id}` : undefined)
                        );
                      }}
                      aria-label={`播放 ${tr.title}`}
                    >
                      <Play size={13} fill="currentColor" style={{ marginLeft: 1 }} />
                    </button>
                  </div>
                  <div className="queue-meta">
                    <div className="queue-title">{tr.title}</div>
                    <div className="queue-artist">
                      {tr.is_local ? (
                        <>
                          <span className="local-track-tag">本地</span>
                          {tr.artist}
                        </>
                      ) : (
                        tr.artist
                      )}
                    </div>
                  </div>
                  <span className="queue-dur">{formatTime(tr.duration_sec)}</span>
                </div>
              ))
            )}
          </div>
        </>
      );
    }

    return (
      <>
        <div className="drawer-header">
          <span className="drawer-title">个人歌单</span>
          <div className="drawer-header-actions">
            {byokStatus.connected && (
              <button
                type="button"
                className="flat-icon-btn"
                onClick={() => onLoadPlaylists(false)}
                aria-label="刷新歌单"
              >
                <RefreshCw size={12} />
              </button>
            )}
            {inSideCard && (
              <button
                type="button"
                className="flat-icon-btn"
                onClick={() => setSidePanel("none")}
                aria-label="关闭侧栏"
              >
                <X size={13} />
              </button>
            )}
          </div>
        </div>

        <div className="queue-scroll">
          {!byokStatus.connected ? (
            <div className="drawer-empty">请在队列页连接个人 Spotify Client ID</div>
          ) : playlistsLoading && playlists.length === 0 ? (
            <div className="drawer-empty">正在加载个人歌单...</div>
          ) : playlists.length === 0 ? (
            <div className="drawer-empty">暂无歌单（若刚升级，请断开重连一次授权）</div>
          ) : inSideCard ? (
            <div className="release-grid">
              {playlists.map((pl) => (
                <div
                  key={pl.id}
                  className="release-card"
                  onClick={() => onLoadPlaylistDetail(pl.id)}
                >
                  <div className="release-cover-wrap">
                    {pl.cover_url ? (
                      <img src={pl.cover_url} alt={pl.name} className="release-cover" />
                    ) : (
                      <div className="release-cover queue-cover-empty" />
                    )}
                    <button
                      type="button"
                      className="playlist-grid-play-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        onPlayContext(pl.uri);
                      }}
                      aria-label={`播放歌单 ${pl.name}`}
                    >
                      <Play size={14} fill="currentColor" style={{ marginLeft: 1.5 }} />
                    </button>
                  </div>
                  <div className="release-name">{pl.name}</div>
                  <div className="release-year">{pl.track_count} 首</div>
                </div>
              ))}
            </div>
          ) : (
            <div className="playlist-list-compact">
              {playlists.map((pl) => (
                <div
                  key={pl.id}
                  className="queue-item is-playable"
                  onClick={() => onLoadPlaylistDetail(pl.id)}
                >
                  <div className="queue-cover-wrap is-playlist">
                    {pl.cover_url ? (
                      <img src={pl.cover_url} alt={pl.name} className="queue-cover" />
                    ) : (
                      <div className="queue-cover queue-cover-empty" />
                    )}
                    <button
                      type="button"
                      className="queue-cover-play"
                      onClick={(e) => {
                        e.stopPropagation();
                        onPlayContext(pl.uri, 0);
                      }}
                      aria-label={`播放歌单 ${pl.name}`}
                    >
                      <Play size={14} fill="currentColor" style={{ marginLeft: 1 }} />
                    </button>
                  </div>
                  <div className="queue-meta">
                    <div className="queue-title">{pl.name}</div>
                    <div className="queue-artist">{pl.owner || "Spotify"}</div>
                  </div>
                  <span className="queue-dur">{pl.track_count} 首</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </>
    );
  };

  // Connect Devices Switcher Panel
  const renderDevicesBody = (inSideCard = false) => (
    <>
      <div className="drawer-header">
        <span className="drawer-title">播放设备</span>
        <div className="drawer-header-actions">
          {byokStatus.connected && (
            <button
              type="button"
              className="flat-icon-btn"
              onClick={onLoadDevices}
              aria-label="刷新设备"
            >
              <RefreshCw size={12} />
            </button>
          )}
          {inSideCard && (
            <button
              type="button"
              className="flat-icon-btn"
              onClick={() => setSidePanel("none")}
              aria-label="关闭侧栏"
            >
              <X size={13} />
            </button>
          )}
        </div>
      </div>

      <div className="queue-scroll">
        {!byokStatus.connected ? (
          <div className="drawer-empty">请在队列页连接个人 Spotify Client ID</div>
        ) : devicesLoading && devices.length === 0 ? (
          <div className="drawer-empty">正在扫描在线设备...</div>
        ) : devices.length === 0 ? (
          <div className="drawer-empty">未检测到在线 Spotify 播放设备</div>
        ) : (
          devices.map((d) => (
            <button
              key={d.id}
              type="button"
              className={`device-row ${d.is_active ? "is-active" : ""}`}
              onClick={() => onTransferDevice(d.id, d.name)}
            >
              <span className="device-icon">
                <DeviceTypeIcon type={d.device_type} />
              </span>
              <span className="device-info">
                <span className="device-name">{d.name}</span>
                <span className="device-type">{d.device_type}</span>
              </span>
              {d.is_active && <span className="device-active-dot" />}
            </button>
          ))
        )}
      </div>
    </>
  );

  // Add Current Track to Playlist Picker Panel (with inline Create Playlist `+` button)
  const renderAddToPlaylistBody = (inSideCard = false) => (
    <>
      <div className="drawer-header">
        <span className="drawer-title">添加到歌单</span>
        <div className="drawer-header-actions">
          {byokStatus.connected && (
            <>
              <button
                type="button"
                className={`flat-icon-btn ${creatingPlaylist ? "is-active" : ""}`}
                onClick={() => setCreatingPlaylist((v) => !v)}
                aria-label="新建歌单"
              >
                <Plus size={14} strokeWidth={2.2} />
              </button>
              <button
                type="button"
                className="flat-icon-btn"
                onClick={() => onLoadPlaylists(false)}
                aria-label="刷新歌单"
              >
                <RefreshCw size={12} strokeWidth={2.2} />
              </button>
            </>
          )}
          {inSideCard && (
            <button
              type="button"
              className="flat-icon-btn"
              onClick={() => setSidePanel("none")}
              aria-label="关闭侧栏"
            >
              <X size={13} />
            </button>
          )}
        </div>
      </div>

      {creatingPlaylist && byokStatus.connected && (
        <div className="create-pl-form">
          <div className="create-pl-row">
            <input
              type="text"
              value={newPlName}
              onChange={(e) => setNewPlName(e.target.value)}
              onFocus={() => setInputFocused(true)}
              onBlur={() => setInputFocused(false)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void handleCreatePlaylistSubmit();
              }}
              placeholder="新建歌单名称"
              className="byok-input"
              autoFocus
            />
            <button
              type="button"
              className="flat-icon-btn"
              onClick={() => setNewPlPublic((v) => !v)}
              aria-label={newPlPublic ? "公开歌单" : "私密歌单"}
            >
              {newPlPublic ? <Globe size={13} /> : <Lock size={13} />}
            </button>
            <button
              type="button"
              disabled={newPlSubmitting || !newPlName.trim()}
              className="byok-connect-btn"
              onClick={() => void handleCreatePlaylistSubmit()}
              aria-label="创建歌单并加入当前歌曲"
            >
              <Check size={13} />
            </button>
          </div>
          <input
            type="text"
            value={newPlDesc}
            onChange={(e) => setNewPlDesc(e.target.value)}
            onFocus={() => setInputFocused(true)}
            onBlur={() => setInputFocused(false)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void handleCreatePlaylistSubmit();
            }}
            placeholder="歌单简介（可选）"
            className="byok-input is-sub"
          />
        </div>
      )}

      <div className="queue-scroll">
        {!byokStatus.connected ? (
          <div className="drawer-empty">请在队列页连接个人 Spotify Client ID</div>
        ) : playlistsLoading && playlists.length === 0 ? (
          <div className="drawer-empty">正在加载歌单...</div>
        ) : playlists.length === 0 ? (
          <div className="drawer-empty">暂无可写入歌单</div>
        ) : (
          playlists.map((pl) => {
            const justAdded = addedPlaylistId === pl.id;
            return (
              <div
                key={pl.id}
                className="queue-item is-playable"
                onClick={() => void handleAddToPlaylistClick(pl)}
              >
                <div className="queue-cover-wrap">
                  {pl.cover_url ? (
                    <img src={pl.cover_url} alt={pl.name} className="queue-cover" />
                  ) : (
                    <div className="queue-cover queue-cover-empty" />
                  )}
                </div>
                <div className="queue-meta">
                  <div className="queue-title">{pl.name}</div>
                  <div className="queue-artist">{pl.track_count} 首</div>
                </div>
                <span className={`add-pl-indicator ${justAdded ? "is-done" : ""}`}>
                  {justAdded ? <Check size={14} strokeWidth={2.3} /> : <CirclePlus size={14} strokeWidth={2.15} />}
                </span>
              </div>
            );
          })
        )}
      </div>
    </>
  );

  // Artist Page Side Card
  const renderArtistSideCard = () => (
    <div className="side-panel-scroll">
      <div className="side-panel-float-close">
        <button
          type="button"
          className="overlay-icon-btn"
          onClick={() => setSidePanel("none")}
          aria-label="关闭歌手页"
        >
          <X size={14} />
        </button>
      </div>

      {artistLoading && !artistDetail ? (
        <div className="drawer-empty">正在加载歌手信息...</div>
      ) : !artistDetail ? (
        <div className="drawer-empty">未获取到歌手详情</div>
      ) : (
        <div className="artist-view">
          <div className="artist-hero">
            {artistDetail.image_url ? (
              <img
                src={artistDetail.image_url}
                alt={artistDetail.name}
                className="artist-portrait"
              />
            ) : (
              <div className="artist-portrait artist-portrait-empty" />
            )}
            <div className="artist-portrait-fade" />
            <div className="artist-hero-info">
              <div className="artist-name">{artistDetail.name}</div>
              {artistDetail.genres.length > 0 && (
                <div className="artist-genres">{artistDetail.genres.join(" · ")}</div>
              )}
            </div>
          </div>

          {artistDetail.top_tracks.length > 0 && (
            <div className="side-section">
              <div className="side-section-title">热门曲目</div>
              {artistDetail.top_tracks.map((tr, i) => (
                <div
                  key={`${tr.id}-${i}`}
                  className="queue-item is-cover-play-only"
                >
                  <div className="queue-cover-wrap">
                    {tr.cover_url ? (
                      <img src={tr.cover_url} alt={tr.title} className="queue-cover" loading="lazy" />
                    ) : (
                      <div className="queue-cover queue-cover-empty" />
                    )}
                    <button
                      type="button"
                      className="queue-cover-play"
                      onClick={(e) => {
                        e.stopPropagation();
                        onPlayUri(tr.uri || `spotify:track:${tr.id}`);
                      }}
                      aria-label={`播放 ${tr.title}`}
                    >
                      <Play size={13} fill="currentColor" style={{ marginLeft: 1 }} />
                    </button>
                  </div>
                  <div className="queue-meta">
                    <div className="queue-title">{tr.title}</div>
                    <div className="queue-artist">{tr.album}</div>
                  </div>
                  <span className="queue-dur">{formatTime(tr.duration_sec)}</span>
                </div>
              ))}
            </div>
          )}

          {artistDetail.releases.length > 0 && (
            <div className="side-section">
              <div className="side-section-title">专辑与单曲</div>
              <div className="release-grid">
                {artistDetail.releases.slice(0, 6).map((rel) => (
                  <button
                    key={rel.id}
                    type="button"
                    className="release-card"
                    onClick={() => openPosterSide("album", rel.id)}
                  >
                    {rel.cover_url ? (
                      <img src={rel.cover_url} alt={rel.name} className="release-cover" />
                    ) : (
                      <div className="release-cover queue-cover-empty" />
                    )}
                    <div className="release-name">{rel.name}</div>
                    <div className="release-year">{rel.release_date.slice(0, 4)}</div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );

  // Album Page Side Card
  const renderAlbumSideCard = () => (
    <div className="side-panel-scroll">
      <div className="side-panel-float-close">
        <button
          type="button"
          className="overlay-icon-btn"
          onClick={() => setSidePanel("none")}
          aria-label="关闭专辑页"
        >
          <X size={14} />
        </button>
      </div>

      {albumLoading && !albumDetail ? (
        <div className="drawer-empty">正在加载专辑信息...</div>
      ) : !albumDetail ? (
        <div className="drawer-empty">未获取到专辑详情</div>
      ) : (
        <div className="album-view">
          <div className="album-header-card">
            {albumDetail.cover_url ? (
              <img
                src={albumDetail.cover_url}
                alt={albumDetail.name}
                className="album-side-cover"
              />
            ) : (
              <div className="album-side-cover queue-cover-empty" />
            )}
            <div className="album-side-meta">
              <div className="album-side-name">{albumDetail.name}</div>
              <div className="album-side-sub">{albumDetail.artist}</div>
              <div className="album-side-stats">
                <Disc3 size={11} />
                <span>
                  {albumDetail.release_date.slice(0, 4)} · {albumDetail.total_tracks} 首
                </span>
              </div>
            </div>
          </div>

          <div className="side-section">
            {albumDetail.tracks.map((tr, idx) => (
              <div
                key={`${tr.id}-${idx}`}
                className="album-track-row"
                onClick={() => onPlayAlbumTrack(albumDetail.uri, idx)}
              >
                <span className="track-num-wrap">
                  <span className="track-num">{tr.track_number}</span>
                  <Play size={11} fill="currentColor" className="track-num-play" />
                </span>
                <div className="queue-meta">
                  <div className="queue-title">{tr.title}</div>
                  {tr.artist && tr.artist !== albumDetail.artist && (
                    <div className="queue-artist">{tr.artist}</div>
                  )}
                </div>
                <span className="queue-dur">{formatTime(tr.duration_sec)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <motion.div
      className="island-shell"
      animate={{
        width: dims.width,
        height: dims.height,
        borderRadius: dims.borderRadius,
        x: dims.offsetX,
      }}
      transition={SPRING_TRANSITION}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onClick={() => {
        if (effectiveMode === "compact" && !forcedMode) {
          setHovered(true);
        }
      }}
      style={
        {
          "--accent-1": primaryColor,
          "--accent-2": secondaryColor,
          "--accent-3": media.palette[2],
        } as React.CSSProperties
      }
    >
      <FluidAmbientCanvas
        palette={media.palette}
        energy={spectrum.bassEnergy}
        intensity={
          isPoster
            ? 0.42
            : effectiveMode === "expanded"
              ? 0.7
              : effectiveMode === "compact"
                ? 0.34
                : 0.14
        }
        isPlaying={media.isPlaying}
      />

      <div className="island-grain" aria-hidden="true" />

      <div className="island-content">
        <AnimatePresence mode="popLayout" initial={false}>
          {effectiveMode === "idle" && (
            <motion.div
              key="idle"
              className="island-idle"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
            >
              <span
                className="idle-dot"
                style={{
                  background: primaryColor,
                  boxShadow: `0 0 8px ${primaryColor}`,
                }}
              />
              <span className="idle-hairline" />
            </motion.div>
          )}

          {effectiveMode === "compact" && (
            <motion.div
              key="compact"
              className="island-compact"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
            >
              <div
                className={`compact-cover-wrap ${media.isPlaying ? "" : "is-paused"}`}
              >
                {displayCover ? (
                  <img src={displayCover} alt={media.title} className="compact-cover" />
                ) : (
                  <div className="compact-cover-placeholder" />
                )}
              </div>

              <div className="compact-meta">
                <div className="compact-title">{media.title}</div>
                <div className="compact-sub">{compactSubtext}</div>
              </div>

              <MiniSpectrum
                spectrum={spectrum}
                palette={media.palette}
                isPlaying={media.isPlaying && !media.muted}
              />
            </motion.div>
          )}

          {/* Full-Bleed 1:1 Poster Card + Optional Right Side Panel */}
          {isPoster && (
            <motion.div
              key="poster-layout"
              className="poster-shell-row"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
            >
              <div className="island-poster">
                <div
                  className="poster-hero"
                  onClick={(e) => {
                    e.stopPropagation();
                    togglePosterMode();
                  }}
                >
                  {displayCover ? (
                    <img src={displayCover} alt={media.title} className="poster-hero-img" />
                  ) : (
                    <div className="poster-hero-placeholder" />
                  )}
                  <div className="poster-hero-fade" />

                  <div
                    className="poster-top-controls"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <span className="poster-mono-logo">
                      <MonochromePlatformLogo sourceApp={media.sourceApp} size={18} />
                    </span>

                    <div className="poster-top-right">
                      <button
                        type="button"
                        className={`overlay-icon-btn ${pinned ? "is-active" : ""}`}
                        onClick={() => setPinned((v) => !v)}
                        aria-label={pinned ? "取消固定" : "固定海报卡"}
                      >
                        {pinned ? <PinOff size={14} strokeWidth={2.2} /> : <Pin size={14} strokeWidth={2.2} />}
                      </button>
                      <button
                        type="button"
                        className="overlay-icon-btn"
                        onClick={togglePosterMode}
                        aria-label="返回标准灵动岛"
                      >
                        <Minimize2 size={14} strokeWidth={2.2} />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Poster Deck: Left 3-line text stack | Right strict vertical [Heart] + [+] top-aligned with title */}
                <div className="poster-deck">
                  <div className="poster-meta-header">
                    <div className="poster-text-stack">
                      <HoverGlideText
                        text={media.title}
                        className={`poster-title ${isLongTitle ? "is-long" : ""}`}
                      />
                      <HoverGlideText
                        text={media.artist}
                        className={`poster-artist-link ${sidePanel === "artist" ? "is-active" : ""}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          openPosterSide("artist");
                        }}
                      />
                      {media.album && (
                        <HoverGlideText
                          text={media.album}
                          className={`poster-album-link ${sidePanel === "album" ? "is-active" : ""}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            openPosterSide("album");
                          }}
                        />
                      )}
                    </div>

                    <div className="poster-right-stack">
                      <button
                        type="button"
                        className={`flat-icon-btn compact-cell ${media.isLiked ? "is-liked" : ""}`}
                        onClick={onToggleLike}
                        aria-label="收藏"
                      >
                        <Heart size={14} strokeWidth={2.2} fill={media.isLiked ? "currentColor" : "none"} />
                      </button>
                      <button
                        type="button"
                        className={`flat-icon-btn compact-cell ${
                          sidePanel === "add_playlist" ? "is-active" : ""
                        }`}
                        onClick={() => openPosterSide("add_playlist")}
                        aria-label="加入指定歌单"
                      >
                        <CirclePlus size={14} strokeWidth={2.2} />
                      </button>
                    </div>
                  </div>

                  <SmoothProgressBar
                    positionSec={media.positionSec}
                    durationSec={media.durationSec}
                    showRemaining={showRemaining}
                    onToggleRemaining={() => setShowRemaining((v) => !v)}
                    onSeek={onSeek}
                  />

                  <div className="poster-transport-wrap">
                    {renderTransportControls("lg")}
                  </div>

                  {/* Strictly aligned bottom bar: Left [Lyrics][Queue][Playlists] | Right [Devices][Mute][Volume] */}
                  <div className="poster-bottom-bar">
                    <div className="poster-bottom-icons">
                      <button
                        type="button"
                        className={`flat-icon-btn ${sidePanel === "lyrics" ? "is-active" : ""}`}
                        onClick={() => openPosterSide("lyrics")}
                        aria-label="歌词"
                      >
                        <LyricsIcon size={14} />
                      </button>
                      <button
                        type="button"
                        className={`flat-icon-btn ${sidePanel === "queue" ? "is-active" : ""}`}
                        onClick={() => openPosterSide("queue")}
                        aria-label="播放队列"
                      >
                        <ListMusic size={14} strokeWidth={1.95} />
                      </button>
                      <button
                        type="button"
                        className={`flat-icon-btn ${sidePanel === "playlists" ? "is-active" : ""}`}
                        onClick={() => openPosterSide("playlists")}
                        aria-label="个人歌单"
                      >
                        <Library size={14} strokeWidth={1.95} />
                      </button>
                    </div>

                    <div className="poster-mini-vol">
                      <button
                        type="button"
                        className={`flat-icon-btn compact-cell ${
                          sidePanel === "devices" ? "is-active" : ""
                        }`}
                        onClick={() => openPosterSide("devices")}
                        aria-label="切换播放设备"
                      >
                        <MonitorSpeaker size={13} strokeWidth={1.95} />
                      </button>
                      <button
                        type="button"
                        className="volume-btn"
                        onClick={onToggleMute}
                        aria-label={media.muted ? "取消静音" : "静音"}
                      >
                        {media.muted || media.volume <= 0.01 ? (
                          <VolumeX size={13} strokeWidth={2.2} />
                        ) : (
                          <Volume2 size={13} strokeWidth={2.2} />
                        )}
                      </button>
                      <SmoothVolumeBar
                        volume={media.volume}
                        muted={media.muted}
                        onChange={onVolumeChange}
                      />
                    </div>
                  </div>
                </div>
              </div>

              <AnimatePresence>
                {posterSideOpen && (
                  <motion.div
                    key="poster-side-shell"
                    className="poster-side-panel"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <div className="panel-dissolve-stage">
                      <AnimatePresence mode="sync" initial={false}>
                        <motion.div
                          key={sidePanel}
                          className="panel-dissolve-layer"
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: 0.38, ease: [0.32, 0.08, 0.24, 1] }}
                        >
                          {sidePanel === "lyrics" && (
                            <div className="side-panel-inner">{renderLyricsBody(true)}</div>
                          )}
                          {sidePanel === "queue" && (
                            <div className="side-panel-inner">{renderQueueBody(true)}</div>
                          )}
                          {sidePanel === "playlists" && (
                            <div className="side-panel-inner">{renderPlaylistsBody(true)}</div>
                          )}
                          {sidePanel === "devices" && (
                            <div className="side-panel-inner">{renderDevicesBody(true)}</div>
                          )}
                          {sidePanel === "add_playlist" && (
                            <div className="side-panel-inner">{renderAddToPlaylistBody(true)}</div>
                          )}
                          {sidePanel === "artist" && renderArtistSideCard()}
                          {sidePanel === "album" && renderAlbumSideCard()}
                        </motion.div>
                      </AnimatePresence>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <AnimatePresence>
                {toast && (
                  <motion.div
                    className="island-toast"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 6 }}
                    onClick={onClearToast}
                  >
                    <span>{toast}</span>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          )}

          {/* Standard Expanded Dynamic Island with strict 2x2 top-right matrix & symmetric bottom bar */}
          {effectiveMode === "expanded" && !isPoster && (
            <motion.div
              key="expanded"
              className="island-expanded"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
            >
              <div className="expanded-main">
                <div className="expanded-header">
                  <motion.button
                    type="button"
                    className={`expanded-cover-wrap cover-clickable ${
                      media.isPlaying ? "" : "is-paused"
                    }`}
                    onClick={(e) => {
                      e.stopPropagation();
                      togglePosterMode();
                    }}
                    aria-label="展开大卡片"
                    whileHover={{ scale: 1.03 }}
                    whileTap={{ scale: 0.96 }}
                    transition={{ type: "spring", stiffness: 360, damping: 28 }}
                  >
                    {displayCover ? (
                      <img src={displayCover} alt={media.title} className="expanded-cover" />
                    ) : (
                      <div className="expanded-cover-placeholder" />
                    )}
                    <span className="cover-mono-corner" aria-hidden="true">
                      <MonochromePlatformLogo sourceApp={media.sourceApp} size={13} />
                    </span>
                    <span className="cover-expand-hint" aria-hidden="true">
                      <Maximize2 size={11} />
                    </span>
                  </motion.button>

                  {/* 2-row meta strictly aligned with the 2x2 action grid on the right */}
                  <div className="expanded-meta-grid">
                    <HoverGlideText
                      text={media.title}
                      className={`expanded-title ${isLongTitle ? "is-long" : ""}`}
                    />
                    <div className="expanded-artist-links">
                      <button
                        type="button"
                        className="meta-link-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          openPosterSide("artist");
                        }}
                      >
                        {media.artist}
                      </button>
                      {media.album && (
                        <>
                          <span className="meta-dot">·</span>
                          <button
                            type="button"
                            className="meta-link-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              openPosterSide("album");
                            }}
                          >
                            {media.album}
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Strict 2x2 Matrix: Row 1 [Spectrum][Pin] aligns with Title; Row 2 [Heart][+] aligns with Artist/Album */}
                  <div className="expanded-actions-matrix">
                    <button
                      type="button"
                      className="flat-icon-btn compact-cell"
                      onClick={(e) => {
                        e.stopPropagation();
                        onCycleSpectrumStyle();
                      }}
                      aria-label="切换频谱形态"
                    >
                      <AudioLines size={14} strokeWidth={1.95} />
                    </button>
                    <button
                      type="button"
                      className={`flat-icon-btn compact-cell ${pinned ? "is-active" : ""}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setPinned((v) => !v);
                      }}
                      aria-label={pinned ? "取消固定展开" : "固定展开状态"}
                    >
                      {pinned ? <PinOff size={14} strokeWidth={2.2} /> : <Pin size={14} strokeWidth={2.2} />}
                    </button>
                    <button
                      type="button"
                      className={`flat-icon-btn compact-cell ${media.isLiked ? "is-liked" : ""}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleLike();
                      }}
                      aria-label="收藏"
                    >
                      <Heart size={14} strokeWidth={2.2} fill={media.isLiked ? "currentColor" : "none"} />
                    </button>
                    <button
                      type="button"
                      className={`flat-icon-btn compact-cell ${
                        drawer === "add_playlist" ? "is-active" : ""
                      }`}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleCompactDrawer("add_playlist");
                      }}
                      aria-label="加入指定歌单"
                    >
                      <CirclePlus size={14} strokeWidth={2.2} />
                    </button>
                  </div>
                </div>

                <div className="expanded-spectrum-wrap">
                  <ExpandedSpectrum
                    spectrum={spectrum}
                    palette={media.palette}
                    styleMode={spectrumStyle}
                    isPlaying={media.isPlaying && !media.muted}
                  />
                </div>

                <SmoothProgressBar
                  positionSec={media.positionSec}
                  durationSec={media.durationSec}
                  showRemaining={showRemaining}
                  onToggleRemaining={() => setShowRemaining((v) => !v)}
                  onSeek={onSeek}
                />

                {/* Symmetric Bottom Bar: Left (98px) [Lyrics][Queue][Playlists] | Center 5-btn Transport | Right (98px) [Device][Mute][Vol] */}
                <div className="controls-row">
                  <div className="left-utility-group">
                    <button
                      type="button"
                      className={`flat-icon-btn compact-cell ${drawer === "lyrics" ? "is-active" : ""}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleCompactDrawer("lyrics");
                      }}
                      aria-label="歌词"
                    >
                      <LyricsIcon size={14} />
                    </button>
                    <button
                      type="button"
                      className={`flat-icon-btn compact-cell ${drawer === "queue" ? "is-active" : ""}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleCompactDrawer("queue");
                      }}
                      aria-label="播放队列"
                    >
                      <ListMusic size={14} strokeWidth={1.95} />
                    </button>
                    <button
                      type="button"
                      className={`flat-icon-btn compact-cell ${
                        drawer === "playlists" ? "is-active" : ""
                      }`}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleCompactDrawer("playlists");
                      }}
                      aria-label="个人歌单"
                    >
                      <Library size={14} strokeWidth={1.95} />
                    </button>
                  </div>

                  {renderTransportControls("md")}

                  <div className="volume-group">
                    <button
                      type="button"
                      className={`flat-icon-btn compact-cell ${
                        drawer === "devices" ? "is-active" : ""
                      }`}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleCompactDrawer("devices");
                      }}
                      aria-label="切换播放设备"
                    >
                      <MonitorSpeaker size={13} strokeWidth={1.95} />
                    </button>
                    <button
                      type="button"
                      className="volume-btn"
                      onClick={onToggleMute}
                      aria-label={media.muted ? "取消静音" : "静音"}
                    >
                      {media.muted || media.volume <= 0.01 ? (
                        <VolumeX size={13} strokeWidth={2.2} />
                      ) : (
                        <Volume2 size={13} strokeWidth={2.2} />
                      )}
                    </button>
                    <SmoothVolumeBar
                      volume={media.volume}
                      muted={media.muted}
                      compact
                      onChange={onVolumeChange}
                    />
                  </div>
                </div>
              </div>

              <AnimatePresence>
                {toast && (
                  <motion.div
                    className="island-toast"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 6 }}
                    onClick={onClearToast}
                  >
                    <span>{toast}</span>
                  </motion.div>
                )}
              </AnimatePresence>

              <AnimatePresence>
                {drawer !== "none" && (
                  <motion.div
                    key="compact-drawer-shell"
                    className="island-drawer"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <div className="panel-dissolve-stage">
                      <AnimatePresence mode="sync" initial={false}>
                        <motion.div
                          key={drawer}
                          className="panel-dissolve-layer"
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: 0.38, ease: [0.32, 0.08, 0.24, 1] }}
                        >
                          {drawer === "lyrics" && renderLyricsBody(false)}
                          {drawer === "queue" && renderQueueBody(false)}
                          {drawer === "playlists" && renderPlaylistsBody(false)}
                          {drawer === "devices" && renderDevicesBody(false)}
                          {drawer === "add_playlist" && renderAddToPlaylistBody(false)}
                        </motion.div>
                      </AnimatePresence>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}
