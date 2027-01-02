import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { MutableRefObject } from "react";
import { animate, AnimatePresence, motion, useMotionValue, type MotionStyle } from "motion/react";
import {
  ArrowLeft,
  Cast,
  Check,
  ChevronRight,
  CirclePlus,
  Copy,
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
  MoreHorizontal,
  Pause,
  Pencil,
  Pin,
  Play,
  Plus,
  RefreshCw,
  Repeat,
  Repeat1,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  Smartphone,
  Speaker,
  Trash2,
  User,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type {
  ActiveDrawer,
  AlbumDetail,
  ArtistDetail,
  ArtistReleaseGroup,
  ArtistReleasesState,
  ByokStatus,
  DeviceItem,
  DockEdge,
  IslandMode,
  LyricsState,
  MediaState,
  PlaylistDetail,
  PlaylistItem,
  QueueTrackItem,
  SearchResultPayload,
  SidePanelMode,
  SpectrumFrame,
  SpectrumStyle,
  TrackArtistRef,
} from "../types/media";
import { FluidAmbientCanvas, type WaterDropImpulse } from "./FluidAmbientCanvas";
import { WaterRefractFilter, type RefractWaveImpulse } from "./WaterRefractFilter";
import { SmoothScrollArea } from "./SmoothScrollArea";
import { ExpandedSpectrum, MiniSpectrum } from "./SpectrumVisualizer";
import {
  QueueReshuffleDieButton,
  type DieFace,
  type ReshuffleRollHandle,
} from "./QueueReshuffleDie";
import {
  formatDeviceType,
  formatMonthlyListenersParts,
  formatTrackCount,
  t,
  useLocale,
} from "../i18n";

export interface DynamicIslandPromoPreset {
  posterMode?: boolean;
  drawer?: ActiveDrawer;
  sidePanel?: SidePanelMode;
  dockEdge?: DockEdge;
  lyricMotionMode?: LyricMotionStyle;
  queueTab?: "queue" | "recent";
  pinned?: boolean;
  inlineLayout?: boolean;
  instantGeometry?: boolean;
  savedTrackUris?: Record<string, boolean>;
  dropPulse?: {
    id: number;
    u: number;
    v: number;
    x: number;
    y: number;
    strength?: number;
  };
}

interface DynamicIslandProps {
  isTauri?: boolean;
  visible?: boolean;
  promoPreset?: DynamicIslandPromoPreset;
  media: MediaState;
  spectrumRef: MutableRefObject<SpectrumFrame>;
  lyrics: LyricsState;
  queue: QueueTrackItem[];
  queueLoading: boolean;
  history: QueueTrackItem[];
  artistDetail: ArtistDetail | null;
  artistLoading: boolean;
  artistReleases?: ArtistReleasesState | null;
  artistReleasesLoading?: boolean;
  albumDetail: AlbumDetail | null;
  albumLoading: boolean;
  playlists: PlaylistItem[];
  playlistsLoading: boolean;
  playlistDetail: PlaylistDetail | null;
  playlistDetailLoading: boolean;
  devices: DeviceItem[];
  devicesLoading: boolean;
  recentTracks: QueueTrackItem[];
  recentLoading: boolean;
  recentNeedsReauth: boolean;
  searchResults: SearchResultPayload | null;
  searchLoading: boolean;
  byokStatus: ByokStatus;
  byokConnecting: boolean;
  toast: string | null;
  forcedMode: IslandMode | null;
  spectrumStyle: SpectrumStyle;
  liquidEnabled?: boolean;
  connectSpotifyTick?: number;
  onCycleSpectrumStyle: () => void;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrev: () => void;
  onSeek: (positionSec: number) => void;
  onVolumeChange: (volume: number) => void;
  onToggleMute: () => void;
  onToggleShuffle: () => void;
  onReshuffleQueue?: () => Promise<ReshuffleRollHandle>;
  onCycleRepeat: () => void;
  onToggleLike: () => void;
  onCheckTrackLiked: (trackId: string, forceFresh?: boolean) => Promise<boolean>;
  onCheckTracksSaved: (
    tracks: Array<{ id?: string; uri?: string; title?: string; artist?: string }>
  ) => Promise<Record<string, boolean>>;
  onToggleTrackLike: (trackId: string, nextLike: boolean) => Promise<boolean>;
  onFindTrackPlaylists: (
    trackUri?: string,
    trackTitle?: string,
    trackArtist?: string
  ) => Promise<string[]>;
  onRefreshLyrics: () => void;
  onRefreshQueue: (silent?: boolean) => void;
  onLoadRecentlyPlayed: (silent?: boolean) => void;
  onSearchCatalog: (query: string) => Promise<void>;
  onClearSearch: () => void;
  onPlayQueueTrack: (index: number) => void;
  onLoadArtistDetail: (artistIdOverride?: string, artistNameOverride?: string) => void;
  onLoadArtistReleases?: (
    artistId: string,
    group: ArtistReleaseGroup,
    append?: boolean
  ) => void;
  onLoadAlbumDetail: (albumIdOverride?: string) => void;
  onLoadAlbumByTrackId: (trackId: string) => void;
  onLoadPlaylists: (silent?: boolean, force?: boolean) => void;
  onLoadPlaylistDetail: (
    playlistId: string,
    fallbackMeta?: { name?: string; cover_url?: string },
    force?: boolean
  ) => void;
  onClearPlaylistDetail: () => void;
  onFollowPlaylist: (playlistId: string) => Promise<boolean>;
  onUnfollowPlaylist: (playlistId: string) => Promise<boolean>;
  onUpdatePlaylist: (
    playlistId: string,
    name: string,
    description: string,
    isPublic: boolean
  ) => Promise<boolean>;
  onLoadDevices: () => void;
  onTransferDevice: (deviceId: string, deviceName: string) => void;
  onAddCurrentToPlaylist: (
    playlistId: string,
    playlistName: string,
    trackUriOverride?: string
  ) => Promise<boolean>;
  onRemoveFromPlaylist: (
    playlistId: string,
    trackUri: string,
    trackTitle?: string,
    trackArtist?: string
  ) => Promise<boolean>;
  onCreatePlaylist: (
    name: string,
    description: string,
    isPublic: boolean,
    addCurrentTrack: boolean,
    trackUriOverride?: string
  ) => Promise<boolean>;
  onPlayUri: (uri: string, queueUris?: string[], options?: { preserveQueue?: boolean }) => void;
  onPlayAlbumTrack: (albumUri: string, offsetPosition: number) => void;
  onPlayContext: (contextUri: string, offsetPosition?: number, offsetUri?: string) => void;
  onConnectByok: (clientId: string) => Promise<boolean>;
  onShowToast: (msg: string) => void;
  onClearToast: () => void;
  onBoundsChange?: (left: number, top: number, width: number, height: number) => void;
}

const SPRING_TRANSITION = {
  type: "spring" as const,
  stiffness: 300,
  damping: 34,
  mass: 0.9,
};

// Smooth S-curve 420ms drawer unfold: gentle ~56ms takeoff lets the cover corner unfurl cleanly
// (instead of snapping 26px in <14ms) with zero sluggish end-crawl; drawer collapse keeps exact
// v1.0.13 `SPRING_TRANSITION` so the 90° -> 26px rounded-corner wipe stays buttery smooth!
const DRAWER_OPEN_TRANSITION = {
  duration: 0.42,
  ease: [0.36, 0.06, 0.24, 1] as const,
};

// Agile, feather-light 120-240fps magnetic rebound spring (nimble release, silky ~340ms landing)
const REBOUND_SPRING = {
  type: "spring" as const,
  stiffness: 255,
  damping: 24,
  mass: 0.68,
};

const EDGE_MARGIN = 10;
const POS_STORAGE_KEY = "pulse_island_pos_v2";
const SCALE_STORAGE_KEY = "cymic_ui_scale_v1";
const SHORTCUTS_STORAGE_KEY = "cymic_playlist_shortcuts_v1";
const MIN_UI_SCALE = 0.75;
const MAX_UI_SCALE = 1.25;

interface PlaylistShortcutItem {
  id: string;
  uri: string;
  name: string;
  cover_url: string;
  track_count?: number;
}

function clampUiScale(val: number): number {
  if (!Number.isFinite(val)) return 1;
  return Math.max(MIN_UI_SCALE, Math.min(MAX_UI_SCALE, Math.round(val * 200) / 200));
}

function loadSavedUiScale(): number {
  try {
    const raw = window.localStorage.getItem(SCALE_STORAGE_KEY);
    if (raw) {
      const n = Number(raw);
      if (Number.isFinite(n)) return clampUiScale(n);
    }
  } catch {
    // ignore
  }
  return 1;
}

function saveUiScale(scale: number): void {
  try {
    window.localStorage.setItem(SCALE_STORAGE_KEY, String(clampUiScale(scale)));
  } catch {
    // ignore
  }
}

function loadPlaylistShortcuts(): PlaylistShortcutItem[] {
  try {
    const raw = window.localStorage.getItem(SHORTCUTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (x): x is PlaylistShortcutItem =>
          Boolean(x) &&
          typeof x.id === "string" &&
          typeof x.uri === "string" &&
          typeof x.name === "string"
      )
      .slice(0, 24)
      .map((x) => ({
        id: x.id,
        uri: x.uri,
        name: x.name,
        cover_url: typeof x.cover_url === "string" ? x.cover_url : "",
        track_count:
          typeof x.track_count === "number" && Number.isFinite(x.track_count) && x.track_count > 0
            ? x.track_count
            : undefined,
      }));
  } catch {
    return [];
  }
}

function savePlaylistShortcuts(items: PlaylistShortcutItem[]): void {
  try {
    window.localStorage.setItem(SHORTCUTS_STORAGE_KEY, JSON.stringify(items.slice(0, 24)));
  } catch {
    // ignore
  }
}

function parseLocalPlaylistId(raw: string): string | null {
  const clean = raw.trim();
  if (!clean) return null;
  const uriMatch = clean.match(/spotify:playlist:([A-Za-z0-9]{15,32})/);
  if (uriMatch) return uriMatch[1];
  const urlMatch = clean.match(/\/playlist\/([A-Za-z0-9]{15,32})/);
  if (urlMatch) return urlMatch[1];
  if (/^[A-Za-z0-9]{18,32}$/.test(clean)) return clean;
  return null;
}

const RECENT_PL_STORAGE_KEY = "cymic_playlist_recent_ts_v1";

function extractPlaylistIdFromContext(ctx?: string | null): string | null {
  if (!ctx) return null;
  if (ctx === "spotify:collection:tracks" || ctx.endsWith(":collection")) {
    return "__liked__";
  }
  const m = ctx.match(/spotify:playlist:([A-Za-z0-9]{15,32})/);
  return m ? m[1] : null;
}

function loadRecentPlaylistTs(): Record<string, number> {
  try {
    const raw = window.localStorage.getItem(RECENT_PL_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === "number" && Number.isFinite(v) && v > 0) {
        out[k] = v;
      }
    }
    return out;
  } catch {
    return {};
  }
}

function saveRecentPlaylistTs(map: Record<string, number>): void {
  try {
    const entries = Object.entries(map)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 120);
    window.localStorage.setItem(RECENT_PL_STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // ignore
  }
}

interface DockPositionState {
  dockEdge: DockEdge;
  cxRatio: number;
  cyRatio: number;
}

const VALID_EDGES: readonly DockEdge[] = [
  "top",
  "top-left",
  "top-right",
  "bottom",
  "bottom-left",
  "bottom-right",
  "left",
  "right",
  "free",
];

function loadSavedDockPos(): DockPositionState {
  try {
    const raw = window.localStorage.getItem(POS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DockPositionState>;
      const edge =
        parsed.dockEdge && (VALID_EDGES as readonly string[]).includes(parsed.dockEdge)
          ? (parsed.dockEdge as DockEdge)
          : "top";
      const cxRatio =
        typeof parsed.cxRatio === "number" && Number.isFinite(parsed.cxRatio)
          ? Math.max(0, Math.min(1, parsed.cxRatio))
          : 0.5;
      const cyRatio =
        typeof parsed.cyRatio === "number" && Number.isFinite(parsed.cyRatio)
          ? Math.max(0, Math.min(1, parsed.cyRatio))
          : 0.05;
      return { dockEdge: edge, cxRatio, cyRatio };
    }
  } catch {
    // ignore
  }
  return { dockEdge: "top", cxRatio: 0.5, cyRatio: 0.05 };
}

function saveDockPos(state: DockPositionState): void {
  try {
    window.localStorage.setItem(POS_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore
  }
}

function applyRubberBand(val: number, min: number, max: number, maxOvershoot = 34): number {
  if (val < min) {
    return min + Math.max(-maxOvershoot, (val - min) * 0.28);
  }
  if (val > max) {
    return max + Math.min(maxOvershoot, (val - max) * 0.28);
  }
  return val;
}

function resolvePosterUnfoldLeft(
  dock: DockPositionState,
  viewW: number,
  posterBaseW: number,
  posterDrawerW: number
): boolean {
  if (
    dock.dockEdge === "right" ||
    dock.dockEdge === "top-right" ||
    dock.dockEdge === "bottom-right"
  ) {
    return true;
  }
  if (
    dock.dockEdge === "left" ||
    dock.dockEdge === "top-left" ||
    dock.dockEdge === "bottom-left"
  ) {
    return false;
  }
  const cx = Math.max(EDGE_MARGIN, Math.min(viewW - EDGE_MARGIN, dock.cxRatio * viewW));
  const collapsedMaxLeft = Math.max(EDGE_MARGIN, viewW - EDGE_MARGIN - posterBaseW);
  const baseLeft = Math.max(EDGE_MARGIN, Math.min(collapsedMaxLeft, cx - posterBaseW / 2));
  const spaceRight = viewW - EDGE_MARGIN - (baseLeft + posterBaseW);
  const spaceLeft = baseLeft - EDGE_MARGIN;
  if (spaceRight >= posterDrawerW) return false;
  if (spaceLeft >= posterDrawerW) return true;
  return spaceLeft > spaceRight;
}

function computeRestRect(
  dock: DockPositionState,
  viewW: number,
  viewH: number,
  width: number,
  height: number,
  isPoster: boolean,
  posterSideOpen: boolean,
  smallDrawerBaseH = 0,
  posterBaseW = 300,
  posterUnfoldLeft = false,
  dpr = 1
): { left: number; top: number } {
  const snap = (v: number) => Math.round(v * dpr) / dpr;
  const edgeSnap = snap(EDGE_MARGIN);
  const rightEdge = snap(viewW - EDGE_MARGIN);
  const bottomEdge = snap(viewH - EDGE_MARGIN);
  const maxLeft = Math.max(edgeSnap, rightEdge - width);
  const maxTop = Math.max(edgeSnap, bottomEdge - height);
  const cx = Math.max(edgeSnap, Math.min(rightEdge, dock.cxRatio * viewW));
  const cy = Math.max(edgeSnap, Math.min(bottomEdge, dock.cyRatio * viewH));

  let left: number;
  if (
    dock.dockEdge === "left" ||
    dock.dockEdge === "top-left" ||
    dock.dockEdge === "bottom-left"
  ) {
    left = edgeSnap;
  } else if (
    dock.dockEdge === "right" ||
    dock.dockEdge === "top-right" ||
    dock.dockEdge === "bottom-right"
  ) {
    left = maxLeft;
  } else if (isPoster && posterSideOpen) {
    // Keep the Big Card anchored in place (respecting effectiveScale!) while the side drawer unfolds
    // right or left; shift by the exact shortfall ONLY when the chosen side lacks space
    const collapsedMaxLeft = Math.max(edgeSnap, rightEdge - posterBaseW);
    const baseLeft = Math.max(edgeSnap, Math.min(collapsedMaxLeft, cx - posterBaseW / 2));
    const drawerW = Math.max(0, width - posterBaseW);
    const desiredLeft = posterUnfoldLeft ? baseLeft - drawerW : baseLeft;
    left = Math.max(edgeSnap, Math.min(maxLeft, desiredLeft));
  } else {
    left = Math.max(edgeSnap, Math.min(maxLeft, cx - width / 2));
  }

  let top: number;
  if (
    dock.dockEdge === "top" ||
    dock.dockEdge === "top-left" ||
    dock.dockEdge === "top-right"
  ) {
    top = Math.min(maxTop, edgeSnap);
  } else if (
    dock.dockEdge === "bottom" ||
    dock.dockEdge === "bottom-left" ||
    dock.dockEdge === "bottom-right"
  ) {
    top = maxTop;
  } else if (smallDrawerBaseH > 0) {
    // Keep Small Card playback controls anchored in place while drawer expands downward;
    // shift upward by the exact shortfall ONLY when available space below is insufficient
    const collapsedMaxTop = Math.max(edgeSnap, bottomEdge - smallDrawerBaseH);
    const baseTop = Math.max(edgeSnap, Math.min(collapsedMaxTop, cy - smallDrawerBaseH / 2));
    top = Math.max(edgeSnap, Math.min(maxTop, baseTop));
  } else {
    top = Math.max(edgeSnap, Math.min(maxTop, cy - height / 2));
  }

  return { left: snap(left), top: snap(top) };
}

function computeMagneticSnap(
  curLeft: number,
  curTop: number,
  width: number,
  height: number,
  viewW: number,
  viewH: number,
  snapRadius: number,
  isPosterSideOpen = false,
  smallDrawerBaseH = 0,
  posterBaseW = 300,
  posterUnfoldLeft = false
): DockPositionState {
  const minLeft = EDGE_MARGIN;
  const maxLeft = Math.max(minLeft, viewW - EDGE_MARGIN - width);
  const minTop = EDGE_MARGIN;
  const maxTop = Math.max(minTop, viewH - EDGE_MARGIN - height);

  const clampedLeft = Math.max(minLeft, Math.min(maxLeft, curLeft));
  const clampedTop = Math.max(minTop, Math.min(maxTop, curTop));

  const dTop = Math.abs(clampedTop - minTop);
  const dBottom = Math.abs(maxTop - clampedTop);
  const dLeft = Math.abs(clampedLeft - minLeft);
  const dRight = Math.abs(maxLeft - clampedLeft);
  const cornerBias = 14;

  const minD = Math.min(dTop, dBottom, dLeft, dRight);
  let dockEdge: DockEdge = "free";
  let finalLeft = clampedLeft;
  let finalTop = clampedTop;

  if (minD <= snapRadius) {
    if (dTop <= snapRadius && dTop <= dBottom && dTop <= dLeft + cornerBias && dTop <= dRight + cornerBias) {
      finalTop = minTop;
      if (dLeft <= snapRadius && dLeft <= dRight) {
        finalLeft = minLeft;
        dockEdge = "top-left";
      } else if (dRight <= snapRadius) {
        finalLeft = maxLeft;
        dockEdge = "top-right";
      } else {
        dockEdge = "top";
      }
    } else if (
      dBottom <= snapRadius &&
      dBottom <= dTop &&
      dBottom <= dLeft + cornerBias &&
      dBottom <= dRight + cornerBias
    ) {
      finalTop = maxTop;
      if (dLeft <= snapRadius && dLeft <= dRight) {
        finalLeft = minLeft;
        dockEdge = "bottom-left";
      } else if (dRight <= snapRadius) {
        finalLeft = maxLeft;
        dockEdge = "bottom-right";
      } else {
        dockEdge = "bottom";
      }
    } else if (dLeft <= dRight) {
      finalLeft = minLeft;
      dockEdge = "left";
    } else {
      finalLeft = maxLeft;
      dockEdge = "right";
    }
  }

  // When Big Poster + Side Panel is open, anchor cx to the Poster Card's exact center
  // (accounting for effectiveScale & left/right unfold direction) so closing never shifts the main card!
  const isRightAligned =
    dockEdge === "right" || dockEdge === "top-right" || dockEdge === "bottom-right";
  const isBottomAligned =
    dockEdge === "bottom" || dockEdge === "bottom-left" || dockEdge === "bottom-right";
  const anchorCenterX = isPosterSideOpen
    ? posterUnfoldLeft || isRightAligned
      ? finalLeft + width - posterBaseW / 2
      : finalLeft + posterBaseW / 2
    : finalLeft + width / 2;
  const anchorCenterY =
    smallDrawerBaseH > 0 && !isBottomAligned
      ? finalTop + smallDrawerBaseH / 2
      : finalTop + height / 2;

  return {
    dockEdge,
    cxRatio: Math.max(0, Math.min(1, anchorCenterX / Math.max(1, viewW))),
    cyRatio: Math.max(0, Math.min(1, anchorCenterY / Math.max(1, viewH))),
  };
}

// Calm 420ms S-curve drawer unfold & exact v1.0.13 spring collapse for Under-Card Sliding Drawers
const POSTER_DRAWER_SLIDE_VARIANTS = {
  initial: (offset: number) => ({ x: offset }),
  animate: { x: 0, transition: DRAWER_OPEN_TRANSITION },
  exit: (offset: number) => ({ x: offset, transition: SPRING_TRANSITION }),
};

const COMPACT_DRAWER_SLIDE_VARIANTS = {
  initial: { y: -254 },
  animate: { y: 0, transition: SPRING_TRANSITION },
  exit: { y: -254, transition: SPRING_TRANSITION },
};

const DRAWER_CLIP_VARIANTS = {
  initial: { opacity: 1 },
  animate: { opacity: 1 },
  exit: {
    opacity: 0.999,
    pointerEvents: "none" as const,
    transition: { duration: 0.48, ease: "linear" as const },
  },
};

const PANEL_DISSOLVE_TRANSITION = {
  duration: 0.38,
  ease: [0.32, 0.08, 0.24, 1] as const,
};

function getDirectionalMorphVariants(_dockEdge: DockEdge) {
  // Zero-displacement pure opacity crossfade (matches MORPH_CONTENT_VARIANTS):
  // completely eliminates the 1-2px vertical/horizontal post-morph nudge across Pill <-> Small <-> Big Card!
  return {
    initial: { opacity: 0 },
    animate: {
      opacity: 1,
      transition: {
        opacity: { duration: 0.24, delay: 0.03, ease: [0.22, 1, 0.36, 1] as const },
      },
    },
    exit: {
      opacity: 0,
      transition: {
        opacity: { duration: 0.12, ease: [0.4, 0, 1, 1] as const },
      },
    },
  };
}

const MORPH_CONTENT_VARIANTS = {
  initial: { opacity: 0 },
  animate: {
    opacity: 1,
    transition: {
      opacity: { duration: 0.24, delay: 0.03, ease: [0.22, 1, 0.36, 1] as const },
    },
  },
  exit: {
    opacity: 0,
    transition: {
      opacity: { duration: 0.12, ease: [0.4, 0, 1, 1] as const },
    },
  },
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
 * Scheme A (Finalized) — Cymic official "4 · 双纹声核 C" open-stroke vector mark:
 * - Clean covers: pure bare open mark with exact-footprint multi-color contrast adaptive ink
 * - Cluttered/PA-sticker corners: automatically backed by a frosted obsidian micro-disc shield
 */
function MonochromePlatformLogo({ size = 18 }: { sourceApp?: string; size?: number }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} fill="none" aria-hidden="true">
      <path
        d="M47 18C43 13 37.5 11 31 11C19.5 11 11.5 20 11.5 32C11.5 44 19.5 53 31 53C37.5 53 43 51 47 46"
        stroke="currentColor"
        strokeWidth="6.8"
        strokeLinecap="round"
      />
      <path
        d="M40 25.5A10 10 0 1 0 40 38.5"
        stroke="currentColor"
        strokeOpacity="0.62"
        strokeWidth="5.8"
        strokeLinecap="round"
      />
      <circle cx="33" cy="32" r="4.8" fill="currentColor" />
    </svg>
  );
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
 * Cymic-signature solid monochrome checked circle (optical twin of 14px CirclePlus):
 * pure white solid disc with razor-sharp obsidian cutout checkmark, zero Spotify green.
 */
function CymicCheckCircleIcon({ size = 14 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="10" fill="currentColor" />
      <path
        d="M8.1 12.25l2.65 2.75 5.35-5.65"
        stroke="#0a0a0e"
        strokeWidth="2.45"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Crisp 13px minimal vinyl album disc (two clean concentric circles, zero visual clutter) */
function AlbumDiscIcon({ size = 13 }: { size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9.2" strokeWidth="1.95" />
      <circle cx="12" cy="12" r="2.9" strokeWidth="1.85" />
    </svg>
  );
}

type LyricMotionStyle = "beam" | "wave" | "sweep";

const LYRIC_MOTION_ORDER: LyricMotionStyle[] = ["beam", "wave", "sweep"];
const LYRIC_MOTION_LABELS: Record<LyricMotionStyle, string> = {
  beam: "流光",
  wave: "涟漪",
  sweep: "扫光",
};
const LYRIC_MOTION_STORAGE_KEY = "pulse_island_lyric_motion_v1";

function loadSavedLyricMotion(): LyricMotionStyle {
  try {
    const v = window.localStorage.getItem(LYRIC_MOTION_STORAGE_KEY);
    if (v === "beam" || v === "wave" || v === "sweep") return v;
    if (v === "calm" || v === "focus") return "sweep";
  } catch {
    // ignore
  }
  return "beam";
}

/**
 * Bespoke minimalist Cymic SVG glyphs mirroring each of the 3 live spectrum styles:
 * - caps:    3 rising bars with detached bright floating gravity peak caps
 * - matrix:  3 segmented Hi-Fi VFD LED block columns
 * - needles: 5 center-mirrored vertical micro-needles
 */
function SpectrumStyleIcon({
  mode,
  size = 15.5,
}: {
  mode: SpectrumStyle;
  size?: number;
}) {
  if (mode === "caps") {
    return (
      <svg viewBox="0 0 24 24" width={size} height={size} fill="none" aria-hidden="true">
        {/* Detached bright gravity peak caps */}
        <rect x="2.8" y="7.4" width="4" height="2.3" rx="1" fill="currentColor" />
        <rect x="10" y="2.6" width="4" height="2.3" rx="1" fill="currentColor" />
        <rect x="17.2" y="10.4" width="4" height="2.3" rx="1" fill="currentColor" />
        {/* Lower weighted bar bodies */}
        <rect x="2.8" y="12.2" width="4" height="9.2" rx="1.1" fill="currentColor" fillOpacity="0.54" />
        <rect x="10" y="7.4" width="4" height="14" rx="1.1" fill="currentColor" fillOpacity="0.54" />
        <rect x="17.2" y="15.2" width="4" height="6.2" rx="1.1" fill="currentColor" fillOpacity="0.54" />
      </svg>
    );
  }
  if (mode === "matrix") {
    return (
      <svg viewBox="0 0 24 24" width={size} height={size} fill="none" aria-hidden="true">
        {/* Column 1 (3 LED blocks) */}
        <rect x="2.6" y="18.9" width="4.4" height="2.3" rx="0.75" fill="currentColor" fillOpacity="0.52" />
        <rect x="2.6" y="14.9" width="4.4" height="2.3" rx="0.75" fill="currentColor" fillOpacity="0.7" />
        <rect x="2.6" y="10.9" width="4.4" height="2.3" rx="0.75" fill="currentColor" />
        {/* Column 2 (5 LED blocks) */}
        <rect x="9.8" y="18.9" width="4.4" height="2.3" rx="0.75" fill="currentColor" fillOpacity="0.46" />
        <rect x="9.8" y="14.9" width="4.4" height="2.3" rx="0.75" fill="currentColor" fillOpacity="0.6" />
        <rect x="9.8" y="10.9" width="4.4" height="2.3" rx="0.75" fill="currentColor" fillOpacity="0.74" />
        <rect x="9.8" y="6.9" width="4.4" height="2.3" rx="0.75" fill="currentColor" fillOpacity="0.86" />
        <rect x="9.8" y="2.9" width="4.4" height="2.3" rx="0.75" fill="currentColor" />
        {/* Column 3 (2 LED blocks) */}
        <rect x="17" y="18.9" width="4.4" height="2.3" rx="0.75" fill="currentColor" fillOpacity="0.56" />
        <rect x="17" y="14.9" width="4.4" height="2.3" rx="0.75" fill="currentColor" />
      </svg>
    );
  }
  // Mirrored center needles
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" aria-hidden="true">
      <rect x="2.4" y="9.2" width="2.3" height="5.6" rx="1.15" fill="currentColor" fillOpacity="0.56" />
      <rect x="6.6" y="6.2" width="2.3" height="11.6" rx="1.15" fill="currentColor" fillOpacity="0.82" />
      <rect x="10.85" y="2.8" width="2.3" height="18.4" rx="1.15" fill="currentColor" />
      <rect x="15.1" y="6.8" width="2.3" height="10.4" rx="1.15" fill="currentColor" fillOpacity="0.82" />
      <rect x="19.3" y="9.2" width="2.3" height="5.6" rx="1.15" fill="currentColor" fillOpacity="0.56" />
    </svg>
  );
}

/**
 * Finalized Lyric Motion Switcher — "5 · 同心三环声核" (Concentric Acoustic Core):
 * - Constant outer silhouette (22.15 units) and strictly invariant radial padding (2.6875 units = ~1.8px at 16px)
 *   between Core ↔ Mid and Mid ↔ Outer across ALL 3 modes, even as the active layer thickens.
 */
function LyricConcentricIcon({
  mode,
  size = 16,
}: {
  mode: LyricMotionStyle;
  size?: number;
}) {
  const isBeam = mode === "beam";
  const isWave = mode === "wave";
  const isSweep = mode === "sweep";

  const rCore = isBeam ? 2.4 : 1.9;
  const rMid = isBeam ? 5.9125 : isWave ? 5.6625 : 5.4125;
  const rOut = isSweep ? 10.0 : 10.25;
  const swMid = isWave ? 2.15 : 1.65;
  const swOut = isSweep ? 2.15 : 1.65;

  return (
    <svg
      className="lyric-concentric-svg"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      aria-hidden="true"
    >
      <circle
        cx="12"
        cy="12"
        r={rOut}
        stroke="currentColor"
        strokeOpacity={isSweep ? 1 : 0.28}
        strokeWidth={swOut}
      />
      <circle
        cx="12"
        cy="12"
        r={rMid}
        stroke="currentColor"
        strokeOpacity={isWave ? 1 : 0.28}
        strokeWidth={swMid}
      />
      <circle
        cx="12"
        cy="12"
        r={rCore}
        fill="currentColor"
        fillOpacity={isBeam ? 1 : 0.32}
      />
    </svg>
  );
}

type ReleaseLayoutMode = "grid" | "list";

const DIE_FACE_STORAGE_KEY = "cymic_queue_die_face_v1";
const RELEASE_LAYOUT_STORAGE_KEY = "cymic_artist_releases_layout_v1";

function loadSavedDieFace(): DieFace {
  try {
    const n = Number(window.localStorage.getItem(DIE_FACE_STORAGE_KEY));
    if (n === 1 || n === 2 || n === 3 || n === 4 || n === 5 || n === 6) return n;
  } catch {
    // ignore
  }
  return 5;
}

function saveDieFace(face: DieFace): void {
  try {
    window.localStorage.setItem(DIE_FACE_STORAGE_KEY, String(face));
  } catch {
    // ignore
  }
}

function loadSavedReleaseLayout(): ReleaseLayoutMode {
  try {
    const v = window.localStorage.getItem(RELEASE_LAYOUT_STORAGE_KEY);
    if (v === "list" || v === "grid") return v;
  } catch {
    // ignore
  }
  return "grid";
}

function saveReleaseLayout(mode: ReleaseLayoutMode): void {
  try {
    window.localStorage.setItem(RELEASE_LAYOUT_STORAGE_KEY, mode);
  } catch {
    // ignore
  }
}

/** Custom Minimal Split-Grid / Dot-Track List SVG (Scheme 2) for Artist All Releases view toggle */
function ReleaseLayoutIcon({
  targetMode,
  size = 14,
}: {
  targetMode: ReleaseLayoutMode;
  size?: number;
}) {
  if (targetMode === "grid") {
    return (
      <svg
        viewBox="0 0 24 24"
        width={size}
        height={size}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <rect x="4" y="4" width="6.2" height="6.2" rx="1.6" />
        <rect x="13.8" y="4" width="6.2" height="6.2" rx="1.6" />
        <rect x="4" y="13.8" width="6.2" height="6.2" rx="1.6" />
        <rect x="13.8" y="13.8" width="6.2" height="6.2" rx="1.6" />
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="5" cy="6.5" r="1.35" fill="currentColor" stroke="none" />
      <path d="M9.5 6.5h10.5" />
      <circle cx="5" cy="12" r="1.35" fill="currentColor" stroke="none" />
      <path d="M9.5 12h10.5" />
      <circle cx="5" cy="17.5" r="1.35" fill="currentColor" stroke="none" />
      <path d="M9.5 17.5h10.5" />
    </svg>
  );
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

  useLayoutEffect(() => {
    const measure = () => {
      const w = wrapRef.current;
      const inner = innerRef.current;
      if (!w || !inner) return;
      const diff = Math.ceil(inner.scrollWidth - w.clientWidth);
      setOverflowPx((prev) => {
        const next = diff > 2 ? diff : 0;
        return prev === next ? prev : next;
      });
    };
    measure();
    const ro =
      typeof ResizeObserver !== "undefined" && wrapRef.current
        ? new ResizeObserver(measure)
        : null;
    if (ro && wrapRef.current) ro.observe(wrapRef.current);
    return () => {
      ro?.disconnect();
    };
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
 * Multi-artist main player link bar: each collaborator is independently hoverable & clickable
 * while preserving Apple-style horizontal overflow glide on long artist rosters.
 */
function HoverGlideArtists({
  artists,
  fallbackText,
  className = "",
  activeArtistId,
  onSelectArtist,
  onFallbackClick,
}: {
  artists?: TrackArtistRef[];
  fallbackText: string;
  className?: string;
  activeArtistId?: string | null;
  onSelectArtist: (artist: TrackArtistRef, e: React.MouseEvent) => void;
  onFallbackClick: (e: React.MouseEvent) => void;
}) {
  const validArtists = useMemo(
    () => (artists ?? []).filter((a) => Boolean(a.id && a.name)),
    [artists]
  );

  if (validArtists.length <= 1) {
    return (
      <HoverGlideText
        text={fallbackText}
        className={className}
        onClick={(e) => {
          if (validArtists.length === 1) {
            onSelectArtist(validArtists[0], e);
          } else {
            onFallbackClick(e);
          }
        }}
      />
    );
  }

  return (
    <HoverGlideArtistsMulti
      artists={validArtists}
      className={className}
      activeArtistId={activeArtistId}
      onSelectArtist={onSelectArtist}
    />
  );
}

function HoverGlideArtistsMulti({
  artists,
  className,
  activeArtistId,
  onSelectArtist,
}: {
  artists: TrackArtistRef[];
  className: string;
  activeArtistId?: string | null;
  onSelectArtist: (artist: TrackArtistRef, e: React.MouseEvent) => void;
}) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLSpanElement | null>(null);
  const [overflowPx, setOverflowPx] = useState(0);
  const [gliding, setGliding] = useState(false);
  const keyStr = artists.map((a) => a.name).join(", ");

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
    const ro =
      typeof ResizeObserver !== "undefined" && wrapRef.current
        ? new ResizeObserver(measure)
        : null;
    if (ro && wrapRef.current) ro.observe(wrapRef.current);
    return () => {
      window.clearTimeout(id);
      ro?.disconnect();
    };
  }, [keyStr]);

  const durationSec = Math.max(1.2, Math.min(4.8, overflowPx / 42));

  return (
    <div
      ref={wrapRef}
      className={`glide-wrap ${overflowPx > 0 ? "is-overflow" : ""} ${className} is-multi-artist`}
      onMouseEnter={() => {
        if (overflowPx > 0) setGliding(true);
      }}
      onMouseLeave={() => setGliding(false)}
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
        {artists.map((ar, idx) => (
          <span key={`${ar.id}-${idx}`} className="artist-chip-pair">
            {idx > 0 && <span className="artist-name-sep">, </span>}
            <button
              type="button"
              className={`artist-name-chip ${activeArtistId === ar.id ? "is-active" : ""}`}
              onClick={(e) => {
                e.stopPropagation();
                onSelectArtist(ar, e);
              }}
            >
              {ar.name}
            </button>
          </span>
        ))}
      </span>
    </div>
  );
}

/**
 * Zero-overhead hover-glide text for high-density lists (Queue, Recent, Playlists, Search, Artist, Album).
 * - ZERO ResizeObservers, ZERO React state, ZERO per-row closures at rest (safe for 600+ track playlists)
 * - Measures overflow lazily on mouseenter only, gliding left with the exact same speed/curve as Now Playing.
 */
function handleListGlideEnter(e: React.MouseEvent<HTMLDivElement>) {
  const wrap = e.currentTarget;
  const inner = wrap.firstElementChild as HTMLElement | null;
  if (!inner) return;
  const diff = Math.ceil(inner.scrollWidth - wrap.clientWidth);
  if (diff <= 2) return;
  const durationSec = Math.max(1.2, Math.min(4.8, diff / 42));
  inner.style.transition = `transform ${durationSec}s cubic-bezier(0.25, 0.1, 0.25, 1) 0.18s`;
  inner.style.transform = `translate3d(-${diff + 18}px, 0, 0)`;
}

function handleListGlideLeave(e: React.MouseEvent<HTMLDivElement>) {
  const inner = e.currentTarget.firstElementChild as HTMLElement | null;
  if (!inner || !inner.style.transform || inner.style.transform === "translate3d(0px, 0, 0)") {
    return;
  }
  inner.style.transition = "transform 0.35s ease-out";
  inner.style.transform = "translate3d(0px, 0, 0)";
}

function isErrorToastMessage(msg: string): boolean {
  return /(失败|缺少|错误|请先|无法|过期|受限|未获取|未找到|不支持|仅在|中断|无写入权限|failed|error|connect|reconnect|unavailable|missing|invalid|no active|not found|disabled|rate-limited|timed out|read-only|mismatch|interrupted|400|401|403|404|429|500|502|503)/i.test(
    msg
  );
}

function ListGlideText({
  className,
  children,
}: {
  className: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={`${className} list-glide-wrap`}
      onMouseEnter={handleListGlideEnter}
      onMouseLeave={handleListGlideLeave}
    >
      <span className="list-glide-inner">{children}</span>
    </div>
  );
}

/**
 * 120fps GPU-composited Progress Bar:
 * - Drives fill (`scaleX`) and luminous leading tip (`translate3d`) inside a lightweight rAF loop
 *   for silky sub-pixel continuous extension at native monitor refresh rate (60/120/144Hz)
 * - Self-contained pointer capture with instant scrubbing and zero shared-ref unmount bugs
 */
function SmoothProgressBar({
  positionSec,
  durationSec,
  isPlaying,
  showRemaining,
  onToggleRemaining,
  onSeek,
}: {
  positionSec: number;
  durationSec: number;
  isPlaying: boolean;
  showRemaining: boolean;
  onToggleRemaining: () => void;
  onSeek: (sec: number) => void;
}) {
  const [draggingPct, setDraggingPct] = useState<number | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const fillRef = useRef<HTMLDivElement | null>(null);
  const thumbRef = useRef<HTMLDivElement | null>(null);

  const safeDur = Math.max(1, durationSec);
  const anchorRef = useRef({
    posSec: positionSec,
    durSec: safeDur,
    capturedAt: performance.now(),
    isPlaying,
    draggingPct: null as number | null,
  });

  // Sync smooth rAF anchor whenever authoritative position/play state changes
  const prevSyncRef = useRef({ positionSec, safeDur, isPlaying });
  if (
    prevSyncRef.current.positionSec !== positionSec ||
    prevSyncRef.current.safeDur !== safeDur ||
    prevSyncRef.current.isPlaying !== isPlaying
  ) {
    prevSyncRef.current = { positionSec, safeDur, isPlaying };
    anchorRef.current.posSec = positionSec;
    anchorRef.current.durSec = safeDur;
    anchorRef.current.capturedAt = performance.now();
    anchorRef.current.isPlaying = isPlaying;
  }
  anchorRef.current.draggingPct = draggingPct;

  useLayoutEffect(() => {
    const trackEl = trackRef.current;
    let cachedW = trackEl?.clientWidth || 0;
    const ro =
      trackEl && typeof ResizeObserver !== "undefined"
        ? new ResizeObserver((entries) => {
            const w = entries[0]?.contentRect.width;
            if (w && w > 0) cachedW = w;
          })
        : null;
    if (trackEl && ro) ro.observe(trackEl);

    const paintOnce = (now: number) => {
      const a = anchorRef.current;
      let pct: number;
      if (a.draggingPct !== null) {
        pct = a.draggingPct;
      } else {
        const elapsed = a.isPlaying ? Math.max(0, (now - a.capturedAt) / 1000) : 0;
        const liveSec = Math.min(a.durSec, Math.max(0, a.posSec + elapsed));
        pct = liveSec / a.durSec;
      }

      // Use ResizeObserver-cached track width so 60-144Hz rAF NEVER forces per-frame layout reads!
      const trackW = cachedW || trackEl?.clientWidth || 0;
      const offsetPx = ((pct - 1) * trackW).toFixed(2);
      if (fillRef.current) {
        fillRef.current.style.transform = `translate3d(${offsetPx}px, 0, 0)`;
      }
      const px = (pct * trackW).toFixed(2);
      if (thumbRef.current) {
        thumbRef.current.style.transform = `translate3d(${px}px, -50%, 0)`;
      }
    };

    paintOnce(performance.now());
    if (!isPlaying && draggingPct === null) {
      return () => {
        ro?.disconnect();
      }; // 0% GPU idle sleep when paused!
    }

    let rafId = 0;
    const loop = (now: number) => {
      paintOnce(now);
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(rafId);
      ro?.disconnect();
    };
  }, [isPlaying, draggingPct]);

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
    const pct = calcPct(e);
    anchorRef.current.draggingPct = pct;
    setDraggingPct(pct);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (draggingPct === null) return;
    const pct = calcPct(e);
    anchorRef.current.draggingPct = pct;
    setDraggingPct(pct);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (draggingPct === null) return;
    const pct = calcPct(e);
    anchorRef.current.draggingPct = null;
    anchorRef.current.posSec = pct * safeDur;
    anchorRef.current.capturedAt = performance.now();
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
        onPointerCancel={() => {
          anchorRef.current.draggingPct = null;
          setDraggingPct(null);
        }}
        role="slider"
        aria-label="播放进度"
        aria-valuemin={0}
        aria-valuemax={Math.round(safeDur)}
        aria-valuenow={Math.round(currentDisplaySec)}
      >
        <div ref={trackRef} className="progress-track">
          <div className="progress-fill-clip">
            <div ref={fillRef} className="progress-fill" />
          </div>
          <div ref={thumbRef} className="progress-thumb">
            <span className="progress-thumb-dot" />
          </div>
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

function buildOrderedQueueUris(tracks: QueueTrackItem[], startIdx: number): string[] {
  if (tracks.length === 0) return [];
  const ordered = [...tracks.slice(startIdx), ...tracks.slice(0, startIdx)];
  return ordered
    .map((tr) => tr.uri || (tr.id ? `spotify:track:${tr.id}` : ""))
    .filter((u) => Boolean(u) && !u.startsWith("spotify:local:"));
}

/**
 * Shared scroll-preserving 2D GPU FLIP hook for Queue, Recently Played, and Library (both 1D list & 2D grid):
 * - Tracks live viewport `scrollTop` via a zero-cost passive scroll listener so clicking items deep
 *   inside a scrolled list NEVER snaps the viewport to top (`scrollTop` stays anchored in place,
 *   clamped only when the list shrinks shorter than the previous scroll offset).
 * - Computes exact viewport-relative `(dx, dy)` using `offsetLeft`/`offsetTop` (immune to CSS `zoom`),
 *   skipping off-screen items so only visible cards/rows get GPU layers -> locked 60-120fps.
 * - Releases the inverted `translate3d` on `requestAnimationFrame` with Cymic's soft deceleration curve.
 */
function useViewportFlip(
  listRef: MutableRefObject<HTMLDivElement | null>,
  keySignature: string,
  skipNewcomers = false
) {
  const prevRectsRef = useRef<Map<string, { left: number; top: number; height: number }>>(new Map());
  const lastListElRef = useRef<HTMLDivElement | null>(null);
  const liveScrollTopRef = useRef<number>(0);
  const animsRef = useRef<Animation[]>([]);

  // Bind passive scroll tracker to the enclosing SmoothScrollArea viewport (self-cleaning, StrictMode-safe)
  useEffect(() => {
    const listEl = listRef.current;
    const scrollEl = (listEl?.closest(".smooth-scroll-viewport") as HTMLElement | null) ?? null;
    if (!scrollEl) {
      liveScrollTopRef.current = 0;
      return;
    }
    liveScrollTopRef.current = scrollEl.scrollTop;
    const onScroll = () => {
      liveScrollTopRef.current = scrollEl.scrollTop;
    };
    scrollEl.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      scrollEl.removeEventListener("scroll", onScroll);
    };
  }, [listRef, keySignature]);

  useLayoutEffect(() => {
    const listEl = listRef.current;
    if (!listEl) {
      prevRectsRef.current = new Map();
      lastListElRef.current = null;
      return;
    }

    // Cancel any in-flight WAAPI animations before measuring true resting layout positions
    for (const a of animsRef.current) a.cancel();
    animsRef.current = [];

    const scrollEl = (listEl.closest(".smooth-scroll-viewport") as HTMLElement | null) ?? null;
    const isFreshMount = lastListElRef.current !== listEl;
    lastListElRef.current = listEl;

    const prevScrollTop = isFreshMount
      ? (scrollEl?.scrollTop ?? 0)
      : liveScrollTopRef.current;

    // Anchor viewport strictly at previous coordinate (only clamping if list shrunk shorter)
    let nextScrollTop = scrollEl?.scrollTop ?? 0;
    if (scrollEl && !isFreshMount) {
      const maxScroll = Math.max(0, scrollEl.scrollHeight - scrollEl.clientHeight);
      const pinned = Math.max(0, Math.min(prevScrollTop, maxScroll));
      if (Math.abs(scrollEl.scrollTop - pinned) >= 0.5) {
        scrollEl.scrollTop = pinned;
      }
      nextScrollTop = scrollEl.scrollTop;
      liveScrollTopRef.current = nextScrollTop;
    } else if (scrollEl) {
      liveScrollTopRef.current = nextScrollTop;
    }

    const viewportH = scrollEl?.clientHeight || 420;
    const rows = Array.from(listEl.children) as HTMLElement[];

    const prevRects = isFreshMount ? new Map() : prevRectsRef.current;
    const nextRects = new Map<string, { left: number; top: number; height: number }>();
    const moved: Array<{ el: HTMLElement; dx: number; dy: number }> = [];
    const newcomers: Array<{ el: HTMLElement; top: number }> = [];

    for (const el of rows) {
      const k = el.dataset.flipKey;
      if (!k) continue;
      const left = el.offsetLeft;
      const top = el.offsetTop;
      const height = el.offsetHeight || 44;
      nextRects.set(k, { left, top, height });

      const prev = prevRects.get(k);
      if (prev !== undefined) {
        const prevVisY = prev.top - prevScrollTop;
        const nextVisY = top - nextScrollTop;
        const dx = prev.left - left;
        const dy = prevVisY - nextVisY;

        if (Math.abs(dx) >= 1 || Math.abs(dy) >= 1) {
          // Skip animating elements that are completely off-screen BOTH before & after
          const wasVisible = prevVisY + prev.height >= -48 && prevVisY <= viewportH + 48;
          const isVisible = nextVisY + height >= -48 && nextVisY <= viewportH + 48;
          if (wasVisible || isVisible) {
            const maxY = viewportH * 2.1;
            moved.push({
              el,
              dx,
              dy: Math.max(-maxY, Math.min(maxY, dy)),
            });
          }
        }
      } else if (!skipNewcomers && prevRects.size > 0) {
        const nextVisY = top - nextScrollTop;
        if (nextVisY + height >= -48 && nextVisY <= viewportH + 48) {
          newcomers.push({ el, top });
        }
      }
    }

    prevRectsRef.current = nextRects;

    if (moved.length === 0 && newcomers.length === 0) {
      return;
    }

    // Sort newcomers top-to-bottom so staggered entrance always cascades naturally downwards
    newcomers.sort((a, b) => a.top - b.top);

    const dominantDy = moved.length > 0 ? moved[0].dy : 16;
    const running: Animation[] = [];

    for (const { el, dx, dy } of moved) {
      const anim = el.animate(
        [
          { transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)` },
          { transform: "translate3d(0, 0, 0)" },
        ],
        {
          duration: 520,
          easing: "cubic-bezier(0.16, 1, 0.3, 1)",
          fill: "none",
        }
      );
      running.push(anim);
    }

    for (let i = 0; i < newcomers.length; i++) {
      const { el } = newcomers[i];
      const enterDy = Math.max(-48, Math.min(48, dominantDy > 0 ? Math.max(16, dominantDy * 0.35) : 16));
      const delayMs = Math.min(i, 9) * 38;
      const anim = el.animate(
        [
          { transform: `translate3d(0, ${enterDy.toFixed(1)}px, 0)`, opacity: 0 },
          { transform: "translate3d(0, 0, 0)", opacity: 1 },
        ],
        {
          duration: 480,
          delay: delayMs,
          easing: "cubic-bezier(0.16, 1, 0.3, 1)",
          fill: "backwards",
        }
      );
      running.push(anim);
    }

    animsRef.current = running;

    return () => {
      for (const a of running) a.cancel();
    };
  }, [listRef, keySignature]);
}

/**
 * Isolated memoized Queue list:
 * - Zero React re-renders during 250ms playhead ticks
 * - Key-matched GPU FLIP linear glide on manual skip or track pop (any jump distance)
 */
const QueueTrackList = memo(function QueueTrackList({
  items,
  activeMenuUri,
  localTag,
  cascadeEnter,
  onPlayTrack,
  onOpenMenu,
}: {
  items: Array<{ key: string; item: QueueTrackItem }>;
  activeMenuUri: string | null;
  localTag: string;
  cascadeEnter: boolean;
  onPlayTrack: (idx: number) => void;
  onOpenMenu: (e: React.MouseEvent<HTMLButtonElement>, item: QueueTrackItem) => void;
}) {
  const listRef = useRef<HTMLDivElement | null>(null);
  const keySig = useMemo(() => items.map((x) => x.key).join("|"), [items]);
  useViewportFlip(listRef, keySig, cascadeEnter);

  return (
    <div ref={listRef} className="queue-list-inner">
      {items.map(({ key, item }, idx) => {
        const trUri = item.uri || (item.id ? `spotify:track:${item.id}` : "");
        const canDirectPlay = !item.is_local || idx === 0;
        const useCascade = cascadeEnter && idx < 11;
        return (
          <div
            key={key}
            data-flip-key={key}
            className={`queue-item is-cover-play-only ${useCascade ? "is-cascade-enter" : ""}`}
            style={
              useCascade
                ? ({ "--cascade-delay": `${idx * 42}ms` } as React.CSSProperties)
                : undefined
            }
          >
            <div className="queue-cover-wrap">
              {item.cover_url ? (
                <img src={item.cover_url} alt={item.title} className="queue-cover" decoding="async" />
              ) : (
                <div className="queue-cover queue-cover-empty" />
              )}
              {canDirectPlay && (
                <button
                  type="button"
                  className="queue-cover-play"
                  onClick={(e) => {
                    e.stopPropagation();
                    e.currentTarget.blur();
                    onPlayTrack(idx);
                  }}
                  aria-label={`播放 ${item.title}`}
                >
                  <Play size={13} fill="currentColor" style={{ marginLeft: 1 }} />
                </button>
              )}
            </div>
            <div className="queue-meta">
              <ListGlideText className="queue-title">{item.title}</ListGlideText>
              <ListGlideText className="queue-artist">
                {item.is_local ? (
                  <>
                    <span className="local-track-tag">{localTag}</span>
                    {item.artist}
                  </>
                ) : (
                  item.artist
                )}
              </ListGlideText>
            </div>
            {!item.is_local && trUri && (
              <button
                type="button"
                className={`row-more-btn ${activeMenuUri === trUri ? "is-open" : ""}`}
                onClick={(e) => onOpenMenu(e, item)}
                aria-label="更多操作"
              >
                <MoreHorizontal size={14} strokeWidth={2.1} />
              </button>
            )}
            <span className="queue-dur">{formatTime(item.duration_sec)}</span>
          </div>
        );
      })}
    </div>
  );
});

/**
 * Isolated memoized Recently Played list with identical GPU FLIP linear glide
 */
const RecentTrackList = memo(function RecentTrackList({
  items,
  activeMenuUri,
  onPlayUri,
  onOpenMenu,
}: {
  items: Array<{ key: string; item: QueueTrackItem }>;
  activeMenuUri: string | null;
  onPlayUri: (uri: string, queueUris?: string[], options?: { preserveQueue?: boolean }) => void;
  onOpenMenu: (e: React.MouseEvent<HTMLButtonElement>, item: QueueTrackItem) => void;
}) {
  const listRef = useRef<HTMLDivElement | null>(null);
  const keySig = useMemo(() => items.map((x) => x.key).join("|"), [items]);
  useViewportFlip(listRef, keySig);

  return (
    <div ref={listRef} className="queue-list-inner">
      {items.map(({ key, item }, idx) => {
        const trUri = item.uri || (item.id ? `spotify:track:${item.id}` : "");
        return (
          <div key={key} data-flip-key={key} className="queue-item is-cover-play-only">
            <div className="queue-cover-wrap">
              {item.cover_url ? (
                <img src={item.cover_url} alt={item.title} className="queue-cover" decoding="async" />
              ) : (
                <div className="queue-cover queue-cover-empty" />
              )}
              {trUri && !item.is_local && (
                <button
                  type="button"
                  className="queue-cover-play"
                  onClick={(e) => {
                    e.stopPropagation();
                    e.currentTarget.blur();
                    onPlayUri(
                      trUri,
                      buildOrderedQueueUris(
                        items.map((x) => x.item),
                        idx
                      ),
                      { preserveQueue: true }
                    );
                  }}
                  aria-label={`播放 ${item.title}`}
                >
                  <Play size={13} fill="currentColor" style={{ marginLeft: 1 }} />
                </button>
              )}
            </div>
            <div className="queue-meta">
              <ListGlideText className="queue-title">{item.title}</ListGlideText>
              <ListGlideText className="queue-artist">{item.artist}</ListGlideText>
            </div>
            {!item.is_local && trUri && (
              <button
                type="button"
                className={`row-more-btn ${activeMenuUri === trUri ? "is-open" : ""}`}
                onClick={(e) => onOpenMenu(e, item)}
                aria-label="更多操作"
              >
                <MoreHorizontal size={14} strokeWidth={2.1} />
              </button>
            )}
            <span className="queue-dur">{formatTime(item.duration_sec)}</span>
          </div>
        );
      })}
    </div>
  );
});

/**
 * Isolated memoized Playlist Detail Track List:
 * Prevents 250ms `media.positionSec` playhead ticks from diffing 500-650+ playlist track rows 4x/sec!
 */
const PlaylistDetailTrackList = memo(function PlaylistDetailTrackList({
  tracks,
  playlistId,
  playlistUri,
  activeMenuTrackId,
  localTag,
  onPlayTrack,
  onOpenMenu,
}: {
  tracks: QueueTrackItem[];
  playlistId: string;
  playlistUri: string;
  activeMenuTrackId: string | null;
  localTag: string;
  onPlayTrack: (plId: string, plUri: string, tr: QueueTrackItem) => void;
  onOpenMenu: (
    e: React.MouseEvent<HTMLButtonElement>,
    tr: QueueTrackItem,
    plId: string
  ) => void;
}) {
  return (
    <div className="queue-list-inner">
      {tracks.map((tr, idx) => (
        <div
          key={`${tr.uri || tr.id || tr.title}-${tr.playlist_position ?? idx}`}
          className="queue-item is-cover-play-only is-virtualized"
        >
          <div className="queue-cover-wrap">
            {tr.cover_url ? (
              <img src={tr.cover_url} alt={tr.title} className="queue-cover" loading="lazy" decoding="async" />
            ) : (
              <div className="queue-cover queue-cover-empty" />
            )}
            <button
              type="button"
              className="queue-cover-play"
              onClick={(e) => {
                e.stopPropagation();
                onPlayTrack(playlistId, playlistUri, tr);
              }}
              aria-label={`播放 ${tr.title}`}
            >
              <Play size={13} fill="currentColor" style={{ marginLeft: 1 }} />
            </button>
          </div>
          <div className="queue-meta">
            <ListGlideText className="queue-title">{tr.title}</ListGlideText>
            <ListGlideText className="queue-artist">
              {tr.is_local ? (
                <>
                  <span className="local-track-tag">{localTag}</span>
                  {tr.artist}
                </>
              ) : (
                tr.artist
              )}
            </ListGlideText>
          </div>
          {!tr.is_local && (tr.uri || tr.id) && (
            <button
              type="button"
              className={`row-more-btn ${activeMenuTrackId === tr.id ? "is-open" : ""}`}
              onClick={(e) => onOpenMenu(e, tr, playlistId)}
              aria-label="更多操作"
            >
              <MoreHorizontal size={14} strokeWidth={2.1} />
            </button>
          )}
          <span className="queue-dur">{formatTime(tr.duration_sec)}</span>
        </div>
      ))}
    </div>
  );
});

export function DynamicIsland({
  isTauri = false,
  visible = true,
  promoPreset,
  media,
  spectrumRef,
  lyrics,
  queue,
  queueLoading,
  history,
  artistDetail,
  artistLoading,
  artistReleases = null,
  artistReleasesLoading = false,
  albumDetail,
  albumLoading,
  playlists,
  playlistsLoading,
  playlistDetail,
  playlistDetailLoading,
  devices,
  devicesLoading,
  recentTracks,
  recentLoading,
  recentNeedsReauth,
  searchResults,
  searchLoading,
  byokStatus,
  byokConnecting,
  toast,
  forcedMode,
  spectrumStyle,
  liquidEnabled = false,
  connectSpotifyTick = 0,
  onCycleSpectrumStyle,
  onTogglePlay,
  onNext,
  onPrev,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onToggleShuffle,
  onReshuffleQueue,
  onCycleRepeat,
  onToggleLike,
  onCheckTrackLiked,
  onCheckTracksSaved,
  onToggleTrackLike,
  onFindTrackPlaylists,
  onRefreshLyrics,
  onRefreshQueue,
  onLoadRecentlyPlayed,
  onSearchCatalog,
  onClearSearch,
  onPlayQueueTrack,
  onLoadArtistDetail,
  onLoadArtistReleases,
  onLoadAlbumDetail,
  onLoadAlbumByTrackId,
  onLoadPlaylists,
  onLoadPlaylistDetail,
  onClearPlaylistDetail,
  onFollowPlaylist,
  onUnfollowPlaylist,
  onUpdatePlaylist,
  onLoadDevices,
  onTransferDevice,
  onAddCurrentToPlaylist,
  onRemoveFromPlaylist,
  onCreatePlaylist,
  onPlayUri,
  onPlayAlbumTrack,
  onPlayContext,
  onConnectByok,
  onShowToast,
  onClearToast,
  onBoundsChange,
}: DynamicIslandProps) {
  const locale = useLocale();
  const [hovered, setHovered] = useState(Boolean(promoPreset?.pinned));
  const [pinned, setPinned] = useState(Boolean(promoPreset?.pinned));
  const [posterMode, setPosterMode] = useState(Boolean(promoPreset?.posterMode));
  const [drawer, setDrawer] = useState<ActiveDrawer>(promoPreset?.drawer ?? "none");
  const [sidePanel, setSidePanel] = useState<SidePanelMode>(promoPreset?.sidePanel ?? "none");
  const [showRemaining, setShowRemaining] = useState(false);
  const [lyricOffsetSec, setLyricOffsetSec] = useState(0);
  const [lyricMotionMode, setLyricMotionMode] = useState<LyricMotionStyle>(
    () => promoPreset?.lyricMotionMode ?? loadSavedLyricMotion()
  );
  const [lyricReturnTick, setLyricReturnTick] = useState(0);
  const [checkedPlaylists, setCheckedPlaylists] = useState<Record<string, boolean>>({});
  const [membershipRefreshTick, setMembershipRefreshTick] = useState(0);
  const [spectrumBtnVisible, setSpectrumBtnVisible] = useState(false);
  const lastToastRef = useRef<string>("");
  if (toast) {
    lastToastRef.current = toast;
  }
  const [creatingPlaylist, setCreatingPlaylist] = useState(false);
  const [newPlName, setNewPlName] = useState("");
  const [newPlDesc, setNewPlDesc] = useState("");
  const [newPlPublic, setNewPlPublic] = useState(false);
  const [newPlSubmitting, setNewPlSubmitting] = useState(false);
  const [playlistSearchOpen, setPlaylistSearchOpen] = useState(false);
  const [playlistSearchQuery, setPlaylistSearchQuery] = useState("");
  const [catalogSearchOpen, setCatalogSearchOpen] = useState(false);
  const [catalogSearchQuery, setCatalogSearchQuery] = useState("");
  const [shortcutBarOpen, setShortcutBarOpen] = useState(false);
  const [shortcutLinkInput, setShortcutLinkInput] = useState("");
  const [shortcutSubmitting, setShortcutSubmitting] = useState(false);
  const [playlistShortcuts, setPlaylistShortcuts] =
    useState<PlaylistShortcutItem[]>(loadPlaylistShortcuts);
  const [shortcutMenu, setShortcutMenu] = useState<{
    kind: "shortcut" | "library";
    id: string;
    name: string;
    isOfficial: boolean;
    isOwner?: boolean;
    description?: string;
    isPublic?: boolean;
    left: number;
    top: number;
    openUpward: boolean;
  } | null>(null);
  const [editingPlaylist, setEditingPlaylist] = useState<{
    id: string;
    name: string;
    description: string;
    isPublic: boolean;
  } | null>(null);
  const [editPlSubmitting, setEditPlSubmitting] = useState(false);
  const [confirmAction, setConfirmAction] = useState<{
    message: string;
    onConfirm: () => unknown;
  } | null>(null);
  const lastConfirmMsgRef = useRef<string>("");
  if (confirmAction?.message) {
    lastConfirmMsgRef.current = confirmAction.message;
  }
  const [uiScale, setUiScale] = useState<number>(loadSavedUiScale);
  const [resizingScale, setResizingScale] = useState<number | null>(null);
  const [resizeHandleStage, setResizeHandleStage] = useState<"hidden" | "dim" | "bright">("hidden");
  const resizeStageRef = useRef<"hidden" | "dim" | "bright">("hidden");
  const resizeInsideShellRef = useRef(false);
  const resizeInsideHandleRef = useRef(false);
  const resizeFadeTimerRef = useRef<number | null>(null);
  const isResizingRef = useRef(false);
  const resizeDragRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startScale: number;
    baseW: number;
    baseH: number;
  } | null>(null);
  const [searchTab, setSearchTab] = useState<"tracks" | "artists" | "albums">("tracks");
  const [queueTab, setQueueTab] = useState<"queue" | "recent">(promoPreset?.queueTab ?? "queue");
  const [pendingAddTrack, setPendingAddTrack] = useState<{
    uri: string;
    title: string;
    artist?: string;
  } | null>(null);
  const [addSheetMode, setAddSheetMode] = useState<"add" | "remove">("add");
  const [membershipLoading, setMembershipLoading] = useState(false);
  const [addTargetLiked, setAddTargetLiked] = useState(false);
  const [savedTrackUris, setSavedTrackUris] = useState<Record<string, boolean>>(
    () => promoPreset?.savedTrackUris ?? {}
  );
  const [recentPlaylistTs, setRecentPlaylistTs] =
    useState<Record<string, number>>(loadRecentPlaylistTs);
  const [navStack, setNavStack] = useState<
    Array<
      | { kind: "playlists"; playlistId?: string }
      | { kind: "queue" }
      | { kind: "lyrics" }
      | { kind: "devices" }
      | { kind: "artist"; artistId?: string; artistName?: string }
      | {
          kind: "artist_releases";
          artistId: string;
          artistName: string;
          group: ArtistReleaseGroup;
        }
      | { kind: "album"; albumId?: string }
    >
  >([]);
  const [queueDieFace, setQueueDieFace] = useState<DieFace>(loadSavedDieFace);
  const [artistReleasesTarget, setArtistReleasesTarget] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [artistReleasesGroup, setArtistReleasesGroup] = useState<ArtistReleaseGroup>("album");
  const [artistReleasesLayout, setArtistReleasesLayout] = useState<ReleaseLayoutMode>(
    loadSavedReleaseLayout
  );
  const [artistTopTracksExpanded, setArtistTopTracksExpanded] = useState(false);
  const [trackMenu, setTrackMenu] = useState<{
    trackId: string;
    trackUri: string;
    title: string;
    artistId?: string;
    artistName?: string;
    artists?: TrackArtistRef[];
    albumId?: string;
    allowTrackAlbumLookup?: boolean;
    playlistId?: string;
    left: number;
    top: number;
    bottom?: number;
    subLeft: number;
    subSide: "right" | "left";
    openUpward: boolean;
  } | null>(null);
  const [trackMenuArtistsOpen, setTrackMenuArtistsOpen] = useState(false);
  const shellRef = useRef<HTMLDivElement | null>(null);
  const [clientIdInput, setClientIdInput] = useState(byokStatus.client_id);
  const lastSyncedClientIdRef = useRef(byokStatus.client_id);
  const [copiedUri, setCopiedUri] = useState(false);
  const [inputFocused, setInputFocused] = useState(false);
  const [dropSignal, setDropSignal] = useState(0);
  const dropQueueRef = useRef<WaterDropImpulse[]>([]);
  const refractQueueRef = useRef<RefractWaveImpulse[]>([]);
  const refractStageRef = useRef<HTMLDivElement | null>(null);
  const rippleTapRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
  } | null>(null);
  const [dockPos, setDockPos] = useState<DockPositionState>(() => {
    if (promoPreset?.dockEdge) {
      return { dockEdge: promoPreset.dockEdge, cxRatio: 0.5, cyRatio: 0.5 };
    }
    return loadSavedDockPos();
  });
  const lastPromoDropIdRef = useRef<number>(0);
  useEffect(() => {
    if (!promoPreset) return;
    if (promoPreset.posterMode !== undefined) setPosterMode(promoPreset.posterMode);
    if (promoPreset.drawer !== undefined) setDrawer(promoPreset.drawer);
    if (promoPreset.sidePanel !== undefined) setSidePanel(promoPreset.sidePanel);
    if (promoPreset.lyricMotionMode !== undefined) setLyricMotionMode(promoPreset.lyricMotionMode);
    if (promoPreset.queueTab !== undefined) setQueueTab(promoPreset.queueTab);
    if (promoPreset.pinned !== undefined) {
      setPinned(promoPreset.pinned);
      setHovered(promoPreset.pinned);
    }
    if (promoPreset.dockEdge !== undefined) {
      setDockPos((prev) =>
        prev.dockEdge === promoPreset.dockEdge
          ? prev
          : { ...prev, dockEdge: promoPreset.dockEdge! }
      );
    }
    if (promoPreset.savedTrackUris !== undefined) {
      setSavedTrackUris(promoPreset.savedTrackUris);
    }
    if (promoPreset.dropPulse && promoPreset.dropPulse.id !== lastPromoDropIdRef.current) {
      lastPromoDropIdRef.current = promoPreset.dropPulse.id;
      dropQueueRef.current.push({
        u: promoPreset.dropPulse.u,
        v: promoPreset.dropPulse.v,
        strength: promoPreset.dropPulse.strength ?? -0.92,
      });
      refractQueueRef.current.push({
        x: promoPreset.dropPulse.x,
        y: promoPreset.dropPulse.y,
      });
      setDropSignal((s) => s + 1);
    }
  }, [
    promoPreset?.posterMode,
    promoPreset?.drawer,
    promoPreset?.sidePanel,
    promoPreset?.lyricMotionMode,
    promoPreset?.queueTab,
    promoPreset?.pinned,
    promoPreset?.dockEdge,
    promoPreset?.savedTrackUris,
    promoPreset?.dropPulse?.id,
  ]);
  const [viewSize, setViewSize] = useState(() => ({
    w: typeof window !== "undefined" ? window.innerWidth : 1920,
    h: typeof window !== "undefined" ? window.innerHeight : 1080,
  }));
  const [snapTick, setSnapTick] = useState(0);
  const reboundPendingRef = useRef(false);
  const skipAnimNextRef = useRef(false);
  const hasMountedPosRef = useRef(false);
  const isDraggingRef = useRef(false);
  const shellDragRef = useRef<{
    active: boolean;
    moved: boolean;
    fromExpandZone: boolean;
    fromPosterHero: boolean;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startIslandX: number;
    startIslandY: number;
    localX: number;
    localY: number;
  } | null>(null);
  const prevEffectiveModeRef = useRef<IslandMode>("compact");

  const enterTimerRef = useRef<number | null>(null);
  const leaveTimerRef = useRef<number | null>(null);
  const spectrumBtnTimerRef = useRef<number | null>(null);
  const lyricsScrollRef = useRef<HTMLDivElement | null>(null);
  const lyricsSheetRef = useRef<HTMLDivElement | null>(null);
  const lyricsAnimRef = useRef<Animation | null>(null);
  const posterCardRef = useRef<HTMLDivElement | null>(null);
  const posterSidePanelRef = useRef<HTMLDivElement | null>(null);
  const posterSwapAnimsRef = useRef<Animation[]>([]);
  const prevPosterSwapRef = useRef<{ open: boolean; unfoldLeft: boolean }>({
    open: false,
    unfoldLeft: false,
  });
  const activeLyricRef = useRef<HTMLButtonElement | null>(null);
  const wasLyricsVisibleRef = useRef<boolean>(false);
  const lyricUserScrollUntilRef = useRef<number>(0);
  const isUserDraggingLyricsRef = useRef<boolean>(false);
  const lyricReturnTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (byokStatus.client_id && byokStatus.client_id !== lastSyncedClientIdRef.current) {
      lastSyncedClientIdRef.current = byokStatus.client_id;
      setClientIdInput((cur) => (cur ? cur : byokStatus.client_id));
    }
  }, [byokStatus.client_id]);

  useEffect(() => {
    setLyricOffsetSec(0);
    setCheckedPlaylists({});
  }, [lyrics.trackKey]);

  useEffect(() => {
    setPlaylistSearchOpen(false);
    setPlaylistSearchQuery("");
  }, [playlistDetail?.id]);

  // Debounced full-catalog Spotify search (tracks / artists / albums)
  useEffect(() => {
    if (!catalogSearchOpen) return;
    const q = catalogSearchQuery.trim();
    if (!q) {
      onClearSearch();
      return;
    }
    const id = window.setTimeout(() => {
      void onSearchCatalog(q);
    }, 280);
    return () => window.clearTimeout(id);
  }, [catalogSearchOpen, catalogSearchQuery, onSearchCatalog, onClearSearch]);

  // Window-scoped Spotify-parity keyboard shortcuts (active ONLY while Cymic window has focus;
  // automatically bypassed while typing in any input/textarea so text editing is never interrupted)
  const shortcutCtxRef = useRef({
    volume: media.volume,
    onTogglePlay,
    onNext,
    onPrev,
    onVolumeChange,
    onToggleMute,
    onToggleShuffle,
    onCycleRepeat,
  });
  shortcutCtxRef.current = {
    volume: media.volume,
    onTogglePlay,
    onNext,
    onPrev,
    onVolumeChange,
    onToggleMute,
    onToggleShuffle,
    onCycleRepeat,
  };

  useEffect(() => {
    const isEditableTarget = (el: EventTarget | null): boolean => {
      if (!(el instanceof HTMLElement)) return false;
      const tag = el.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.defaultPrevented || e.altKey || e.metaKey) return;
      if (isEditableTarget(e.target) || isEditableTarget(document.activeElement)) return;

      const ctx = shortcutCtxRef.current;

      // Space: Play / Pause
      if (!e.ctrlKey && !e.shiftKey && (e.code === "Space" || e.key === " ")) {
        e.preventDefault();
        if (!e.repeat) ctx.onTogglePlay();
        return;
      }

      if (!e.ctrlKey) return;

      // Ctrl + Shift + ArrowDown: Toggle Mute (Spotify Desktop parity)
      if (e.shiftKey && e.key === "ArrowDown") {
        e.preventDefault();
        if (!e.repeat) ctx.onToggleMute();
        return;
      }

      if (e.shiftKey) return;

      // Ctrl + ArrowRight / ArrowLeft: Next / Previous Track
      if (e.key === "ArrowRight") {
        e.preventDefault();
        if (!e.repeat) ctx.onNext();
        return;
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        if (!e.repeat) ctx.onPrev();
        return;
      }

      // Ctrl + ArrowUp / ArrowDown: Volume +5% / -5% (supports smooth hold-to-repeat)
      if (e.key === "ArrowUp") {
        e.preventDefault();
        const nextVol = Math.min(1, Math.round((ctx.volume + 0.05) * 100) / 100);
        ctx.onVolumeChange(nextVol);
        return;
      }
      if (e.key === "ArrowDown") {
        e.preventDefault();
        const nextVol = Math.max(0, Math.round((ctx.volume - 0.05) * 100) / 100);
        ctx.onVolumeChange(nextVol);
        return;
      }

      const lower = e.key.toLowerCase();
      // Ctrl + S: Toggle Shuffle
      if (lower === "s") {
        e.preventDefault();
        if (!e.repeat) ctx.onToggleShuffle();
        return;
      }
      // Ctrl + R: Cycle Repeat (F5 remains available for WebView reload)
      if (lower === "r") {
        e.preventDefault();
        if (!e.repeat) ctx.onCycleRepeat();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Close floating track/shortcut menus on panel/mode switches or Escape key
  useEffect(() => {
    setTrackMenu(null);
    setShortcutMenu(null);
  }, [posterMode, drawer, sidePanel, playlistDetail?.id, queueTab]);

  useEffect(() => {
    if (!trackMenu && !shortcutMenu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setTrackMenu(null);
        setShortcutMenu(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [trackMenu, shortcutMenu]);

  const effectiveMode: IslandMode = forcedMode
    ? forcedMode
    : pinned ||
        hovered ||
        resizingScale !== null ||
        drawer !== "none" ||
        posterMode ||
        sidePanel !== "none" ||
        inputFocused
      ? "expanded"
      : "compact";

  const isPoster = effectiveMode === "expanded" && posterMode;
  const posterSideOpen = isPoster && sidePanel !== "none";
  const drawerOpen = effectiveMode === "expanded" && !isPoster && drawer !== "none";
  const anyPanelOpen = drawerOpen || posterSideOpen;
  const prevAnyPanelOpenRef = useRef(anyPanelOpen);

  // Reset all drawer-internal sub-views, search bars, inline forms & popovers whenever the drawer/side panel closes
  useEffect(() => {
    const wasAnyOpen = prevAnyPanelOpenRef.current;
    prevAnyPanelOpenRef.current = anyPanelOpen;
    if (wasAnyOpen && !anyPanelOpen) {
      // Immediately clear interactive overlays/focus, but defer visual sub-state resets until
      // the 430ms curtain-cover collapse finishes so closing from Recent / Playlist Detail / Search
      // stays frozen and crisp behind the closing curtain instead of jumping mid-animation!
      setTrackMenu(null);
      setShortcutMenu(null);
      setConfirmAction(null);
      setInputFocused(false);
      const resetTimer = window.setTimeout(() => {
        setCatalogSearchOpen(false);
        setCatalogSearchQuery("");
        setSearchTab("tracks");
        onClearSearch();
        setPlaylistSearchOpen(false);
        setPlaylistSearchQuery("");
        onClearPlaylistDetail();
        setShortcutBarOpen(false);
        setShortcutLinkInput("");
        setCreatingPlaylist(false);
        setNewPlName("");
        setNewPlDesc("");
        setNewPlPublic(false);
        setEditingPlaylist(null);
        setPendingAddTrack(null);
        setAddSheetMode("add");
        setQueueTab("queue");
        setNavStack([]);
      }, 480);
      return () => window.clearTimeout(resetTimer);
    }
  }, [anyPanelOpen, onClearSearch, onClearPlaylistDetail]);

  // Retain last active side panel / compact drawer during curtain-cover exit so content stays
  // 100% crisp while `.island-shell` smoothly sweeps closed over it (never erasing into a blank box!)
  const lastSidePanelRef = useRef<SidePanelMode>("none");
  if (sidePanel !== "none") lastSidePanelRef.current = sidePanel;
  const renderedSidePanel = sidePanel !== "none" ? sidePanel : lastSidePanelRef.current;

  const lastDrawerRef = useRef<ActiveDrawer>("none");
  if (drawer !== "none") lastDrawerRef.current = drawer;
  const renderedDrawer = drawer !== "none" ? drawer : lastDrawerRef.current;

  // Keep `.has-drawer` top-anchored while a drawer closes (468px -> 214px) on left/right/free
  // so `.island-expanded` never jumps +127px downward for 1 frame before shrinking!
  const [drawerClosing, setDrawerClosing] = useState(false);
  const prevDrawerOpenRef = useRef(drawerOpen);
  const drawerCloseTimerRef = useRef<number | null>(null);
  const justClosedDrawer = prevDrawerOpenRef.current && !drawerOpen && effectiveMode === "expanded";
  const keepDrawerLayout = drawerOpen || drawerClosing || justClosedDrawer;

  useEffect(() => {
    const wasOpen = prevDrawerOpenRef.current;
    prevDrawerOpenRef.current = drawerOpen;
    if (drawerCloseTimerRef.current !== null) {
      window.clearTimeout(drawerCloseTimerRef.current);
      drawerCloseTimerRef.current = null;
    }
    if (wasOpen && !drawerOpen && effectiveMode === "expanded") {
      setDrawerClosing(true);
      drawerCloseTimerRef.current = window.setTimeout(() => {
        drawerCloseTimerRef.current = null;
        setDrawerClosing(false);
      }, 500);
    } else if (drawerOpen || effectiveMode !== "expanded") {
      setDrawerClosing(false);
    }
    return () => {
      if (drawerCloseTimerRef.current !== null) {
        window.clearTimeout(drawerCloseTimerRef.current);
        drawerCloseTimerRef.current = null;
      }
    };
  }, [drawerOpen, effectiveMode]);
  const liquidActive = liquidEnabled && effectiveMode === "expanded";
  const addPanelOpen =
    (isPoster && sidePanel === "add_playlist") || (!isPoster && drawer === "add_playlist");

  // Full multi-playlist membership sync: live Liked status + ALL user playlists containing target track
  useEffect(() => {
    if (!addPanelOpen) return;
    const isCurrentTrack = !pendingAddTrack;
    const targetUri =
      pendingAddTrack?.uri ||
      media.trackUri ||
      (media.trackId ? `spotify:track:${media.trackId}` : "");
    const targetId = targetUri.startsWith("spotify:track:")
      ? targetUri.slice("spotify:track:".length)
      : pendingAddTrack?.uri || media.trackId || "";
    const targetTitle = pendingAddTrack?.title || media.title;
    const targetArtist = pendingAddTrack?.artist || media.artist;

    const ctxPlId = media.contextUri?.startsWith("spotify:playlist:")
      ? media.contextUri.slice("spotify:playlist:".length)
      : null;
    const seedFromContext = Boolean(
      ctxPlId && (isCurrentTrack || pendingAddTrack.uri === media.trackUri)
    );

    setCheckedPlaylists(seedFromContext && ctxPlId ? { [ctxPlId]: true } : {});

    let cancelled = false;
    // Only show syncing dim if resolution actually takes > 90ms (cold index);
    // warm RAM hits resolve in < 5ms with ZERO gray overlay flash!
    let settled = false;
    const dimTimer = window.setTimeout(() => {
      if (!cancelled && !settled) setMembershipLoading(true);
    }, 90);
    const tasks: Array<Promise<unknown>> = [];

    if (!targetId) {
      setAddTargetLiked(Boolean(media.isLiked));
    } else {
      if (isCurrentTrack && media.trackId === targetId) {
        setAddTargetLiked(Boolean(media.isLiked));
      }
      tasks.push(
        onCheckTrackLiked(targetId, false).then((liked) => {
          if (!cancelled) setAddTargetLiked(liked);
        })
      );
    }

    if (byokStatus.connected) {
      tasks.push(
        onFindTrackPlaylists(
          targetUri || undefined,
          targetTitle,
          targetArtist
        ).then((matchedIds) => {
          if (cancelled) return;
          const next: Record<string, boolean> = {};
          for (const id of matchedIds) {
            next[id] = true;
          }
          setCheckedPlaylists(next);
          if (targetUri) {
            setSavedTrackUris((prev) => ({
              ...prev,
              [targetUri]: matchedIds.length > 0 || prev[targetUri] === true,
            }));
          }
        })
      );
    }

    void Promise.allSettled(tasks).then(() => {
      settled = true;
      window.clearTimeout(dimTimer);
      if (!cancelled) setMembershipLoading(false);
    });

    return () => {
      cancelled = true;
      window.clearTimeout(dimTimer);
    };
  }, [
    addPanelOpen,
    pendingAddTrack,
    media.title,
    media.artist,
    byokStatus.connected,
    membershipRefreshTick,
    onCheckTrackLiked,
    onFindTrackPlaylists,
  ]);

  // Keep Liked indicator synced immediately once live `syncSpotifyExtra` refreshes `media.isLiked`
  useEffect(() => {
    if (addPanelOpen && !pendingAddTrack) {
      setAddTargetLiked(Boolean(media.isLiked));
    }
  }, [addPanelOpen, pendingAddTrack, media.isLiked]);

  // Tray "Connect Spotify" shortcut: fire ONCE per new tick (never re-pin on Small <-> Big toggle!)
  const posterModeRef = useRef(posterMode);
  posterModeRef.current = posterMode;
  const lastConnectTickRef = useRef(0);
  useEffect(() => {
    if (!connectSpotifyTick || connectSpotifyTick === lastConnectTickRef.current) return;
    lastConnectTickRef.current = connectSpotifyTick;
    setPinned(true);
    setHovered(true);
    onClearPlaylistDetail();
    if (posterModeRef.current) {
      setSidePanel("playlists");
    } else {
      setDrawer("playlists");
    }
  }, [connectSpotifyTick, onClearPlaylistDetail]);

  // Reset navigation stack cleanly whenever all side panels & compact drawers are closed
  useEffect(() => {
    if (sidePanel === "none" && drawer === "none") {
      setNavStack([]);
      setConfirmAction(null);
      setArtistReleasesGroup("album");
      setArtistTopTracksExpanded(false);
    }
  }, [sidePanel, drawer]);

  // Reset Artist Top Tracks expand state whenever viewing a different artist
  useEffect(() => {
    setArtistTopTracksExpanded(false);
  }, [artistDetail?.id]);

  // Auto-backfill track_count & cover onto saved external shortcuts once their detail loads
  useEffect(() => {
    if (!playlistDetail || playlistDetail.tracks.length === 0) return;
    const targetId = playlistDetail.id;
    const count = playlistDetail.tracks.length;
    setPlaylistShortcuts((prev) => {
      const idx = prev.findIndex((x) => x.id === targetId);
      if (idx < 0) return prev;
      const cur = prev[idx];
      const nextCover = cur.cover_url || playlistDetail.cover_url || "";
      if (cur.track_count === count && cur.cover_url === nextCover) return prev;
      const next = [...prev];
      next[idx] = { ...cur, track_count: count, cover_url: nextCover };
      savePlaylistShortcuts(next);
      return next;
    });
  }, [playlistDetail]);

  // Dismiss secondary confirmation bar on Escape or clicking outside the confirm card
  useEffect(() => {
    if (!confirmAction) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setConfirmAction(null);
      }
    };
    const onPointerDown = (e: PointerEvent) => {
      if (e.target instanceof Element && e.target.closest(".island-confirm-card")) {
        return;
      }
      setConfirmAction(null);
    };
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("pointerdown", onPointerDown, true);
    };
  }, [confirmAction]);

  // Zero-extra-quota recently played playlist tracker:
  // Combines Spotify's `recently-played` context URIs, live `media.contextUri`, and local Cymic plays.
  const recordPlaylistPlay = useCallback((ctxOrId?: string | null, atMs?: number) => {
    if (!ctxOrId) return;
    const plId =
      ctxOrId === "__liked__"
        ? "__liked__"
        : extractPlaylistIdFromContext(ctxOrId) ??
          (/^[A-Za-z0-9]{15,32}$/.test(ctxOrId) ? ctxOrId : null);
    if (!plId) return;
    const ts = atMs && Number.isFinite(atMs) ? atMs : Date.now();
    setRecentPlaylistTs((prev) => {
      if ((prev[plId] ?? 0) >= ts) return prev;
      const next = { ...prev, [plId]: ts };
      saveRecentPlaylistTs(next);
      return next;
    });
  }, []);

  useEffect(() => {
    if (media.contextUri) {
      recordPlaylistPlay(media.contextUri);
    }
  }, [media.contextUri, recordPlaylistPlay]);

  useEffect(() => {
    if (recentTracks.length === 0) return;
    setRecentPlaylistTs((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const tr of recentTracks) {
        const plId = extractPlaylistIdFromContext(tr.context_uri);
        if (!plId) continue;
        const parsed = tr.added_at ? Date.parse(tr.added_at) : 0;
        const ts = Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
        if (ts > (next[plId] ?? 0)) {
          next[plId] = ts;
          changed = true;
        }
      }
      if (!changed) return prev;
      saveRecentPlaylistTs(next);
      return next;
    });
  }, [recentTracks]);

  // Sort ALL playlists (including `__liked__`) by most recently played DESC, keeping Spotify order as tiebreaker
  const sortedPlaylists = useMemo(() => {
    if (playlists.length <= 1) return playlists;
    return playlists
      .map((pl, idx) => ({ pl, idx, ts: recentPlaylistTs[pl.id] ?? 0 }))
      .sort((a, b) => (b.ts !== a.ts ? b.ts - a.ts : a.idx - b.idx))
      .map((x) => x.pl);
  }, [playlists, recentPlaylistTs]);

  const libraryListRef = useRef<HTMLDivElement | null>(null);
  const queueScrollRef = useRef<HTMLDivElement | null>(null);
  const [queueCascadeEnter, setQueueCascadeEnter] = useState(false);

  // Declarative, StrictMode-immune empty-to-filled cascade trigger:
  // Whenever Queue empties (e.g. user clicked the last song), snap scrollTop=0 & flip `queueCascadeEnter=true`
  // BEFORE new tracks mount so pure CSS @keyframes cascades rows 0..10 top-to-bottom from Frame 0.
  const isQueuePanelOpen =
    (isPoster && sidePanel === "queue") || (!isPoster && drawer === "queue");
  useLayoutEffect(() => {
    if (queue.length === 0) {
      if (queueScrollRef.current) {
        queueScrollRef.current.scrollTop = 0;
      }
      if (isQueuePanelOpen) {
        setQueueCascadeEnter(true);
      }
    } else if (!isQueuePanelOpen) {
      setQueueCascadeEnter(false);
    }
  }, [queue.length, isQueuePanelOpen]);

  useEffect(() => {
    if (queue.length > 0 && queueCascadeEnter) {
      const tId = window.setTimeout(() => setQueueCascadeEnter(false), 1050);
      return () => window.clearTimeout(tId);
    }
  }, [queue.length, queueCascadeEnter]);
  const libraryKeySig = useMemo(
    () =>
      `${isPoster ? "grid" : "list"}:${sidePanel === "playlists" || drawer === "playlists" ? "1" : "0"}:${playlistDetail ? "d" : "h"}:${catalogSearchQuery.trim() ? "s" : "n"}:${sortedPlaylists
        .map((p) => p.id)
        .join("|")}`,
    [isPoster, sidePanel, drawer, playlistDetail, catalogSearchQuery, sortedPlaylists]
  );
  useViewportFlip(libraryListRef, libraryKeySig);

  // Writable playlists for the Add/Remove picker (own playlists + Liked Songs only)
  const writableSortedPlaylists = useMemo(() => {
    const writable = sortedPlaylists.filter(
      (pl) => pl.id === "__liked__" || pl.is_owner !== false
    );
    if (addSheetMode !== "remove") return writable;
    // In "Remove from Playlist" mode, pin playlists containing this track to the very top
    return [...writable].sort((a, b) => {
      const aIn = a.id === "__liked__" ? addTargetLiked : Boolean(checkedPlaylists[a.id]);
      const bIn = b.id === "__liked__" ? addTargetLiked : Boolean(checkedPlaylists[b.id]);
      return Number(bIn) - Number(aIn);
    });
  }, [sortedPlaylists, addSheetMode, addTargetLiked, checkedPlaylists]);
  const dockEdge = promoPreset?.dockEdge ?? dockPos.dockEdge;
  const isSideDocked =
    (isTauri || Boolean(promoPreset?.dockEdge)) && (dockEdge === "left" || dockEdge === "right");
  const isLeftDocked =
    (isTauri || Boolean(promoPreset?.dockEdge)) &&
    (dockEdge === "left" || dockEdge === "top-left" || dockEdge === "bottom-left");
  const isRightDocked =
    (isTauri || Boolean(promoPreset?.dockEdge)) &&
    (dockEdge === "right" || dockEdge === "top-right" || dockEdge === "bottom-right");
  const isTopDocked =
    (isTauri || Boolean(promoPreset?.dockEdge)) &&
    (dockEdge === "top" || dockEdge === "top-left" || dockEdge === "top-right");
  const isBottomDocked =
    (isTauri || Boolean(promoPreset?.dockEdge)) &&
    (dockEdge === "bottom" || dockEdge === "bottom-left" || dockEdge === "bottom-right");

  const shellAnchorClasses = useMemo(() => {
    if (!isTauri) return "is-anchor-hcenter is-anchor-top";
    const hCls = isLeftDocked
      ? "is-anchor-left"
      : isRightDocked
        ? "is-anchor-right"
        : "is-anchor-hcenter";
    const vCls = isTopDocked
      ? "is-anchor-top"
      : isBottomDocked
        ? "is-anchor-bottom"
        : "is-anchor-vcenter";
    return `${hCls} ${vCls}`;
  }, [isTauri, isLeftDocked, isRightDocked, isTopDocked, isBottomDocked]);

  const directionalMorphVariants = useMemo(
    () => getDirectionalMorphVariants(isTauri ? dockEdge : "top"),
    [isTauri, dockEdge]
  );

  const visTransformOrigin = useMemo(() => {
    if (!isTauri) return "center center";
    switch (dockEdge) {
      case "top":
        return "top center";
      case "top-left":
        return "top left";
      case "top-right":
        return "top right";
      case "bottom":
        return "bottom center";
      case "bottom-left":
        return "bottom left";
      case "bottom-right":
        return "bottom right";
      case "left":
        return "left center";
      case "right":
        return "right center";
      default:
        return "center center";
    }
  }, [isTauri, dockEdge]);

  const displayCover = media.hdCoverUrl || media.coverUrl;
  const keyedQueue = useMemo(() => withStableQueueKeys(queue), [queue]);
  const keyedRecent = useMemo(() => {
    // Merge real-time local play history (newest first, immune to Spotify's 30s threshold & API lag)
    // ahead of Spotify cloud `/recently-played`, enriching any metadata-sparse local entries from cloud!
    const normKey = (t: QueueTrackItem) => {
      const title = (t.title || "").trim().toLowerCase();
      const artist = (t.artist || "").split(",")[0].trim().toLowerCase();
      return `${title}|${artist}`;
    };
    const cloudByKey = new Map<string, QueueTrackItem>();
    for (const c of recentTracks) {
      const k = normKey(c);
      if (k !== "|" && !cloudByKey.has(k)) cloudByKey.set(k, c);
    }
    const merged: QueueTrackItem[] = [];
    const seenUri = new Set<string>();
    const seenKey = new Set<string>();
    const pushDedup = (raw: QueueTrackItem, enrichFromCloud: boolean) => {
      const k = normKey(raw);
      const cloudMatch = enrichFromCloud && !raw.uri ? cloudByKey.get(k) : undefined;
      const item: QueueTrackItem = cloudMatch
        ? {
            ...cloudMatch,
            cover_url: raw.cover_url || cloudMatch.cover_url,
            hd_cover_url: raw.hd_cover_url || cloudMatch.hd_cover_url,
            added_at: raw.added_at || cloudMatch.added_at,
          }
        : raw;
      const u = item.uri || (item.id && !item.id.startsWith("local-") ? `spotify:track:${item.id}` : "");
      if ((u && seenUri.has(u)) || (k !== "|" && seenKey.has(k))) return;
      if (u) seenUri.add(u);
      if (k !== "|") seenKey.add(k);
      merged.push(item);
    };
    for (const h of history) pushDedup(h, true);
    for (const r of recentTracks) pushDedup(r, false);
    return withStableQueueKeys(merged.slice(0, 40));
  }, [recentTracks, history]);

  const baseDims = useMemo(() => {
    if (effectiveMode === "idle") {
      return { width: 124, height: 14, borderRadius: 999, offsetX: 0 };
    }
    if (effectiveMode === "compact") {
      return isSideDocked
        ? { width: 54, height: 78, borderRadius: 20, offsetX: 0 }
        : { width: 300, height: 48, borderRadius: 24, offsetX: 0 };
    }
    if (isPoster) {
      return posterSideOpen
        ? {
            width: 628,
            height: 494,
            borderRadius: 26,
            offsetX: isTauri || promoPreset?.inlineLayout ? 0 : 164,
          }
        : { width: 300, height: 494, borderRadius: 26, offsetX: 0 };
    }
    if (drawerOpen) {
      return { width: 412, height: 468, borderRadius: 30, offsetX: 0 };
    }
    return { width: 412, height: 214, borderRadius: 32, offsetX: 0 };
  }, [effectiveMode, isSideDocked, isTauri, isPoster, posterSideOpen, drawerOpen]);

  const maxFitScale = useMemo(() => {
    const maxW = (viewSize.w - EDGE_MARGIN * 2) / Math.max(1, baseDims.width);
    const maxH = (viewSize.h - EDGE_MARGIN * 2) / Math.max(1, baseDims.height);
    return Math.max(MIN_UI_SCALE, Math.min(MAX_UI_SCALE, maxW, maxH));
  }, [viewSize.w, viewSize.h, baseDims.width, baseDims.height]);

  const effectiveScale = effectiveMode === "expanded" ? Math.min(uiScale, maxFitScale) : 1;

  const currentDpr = Math.max(
    1,
    typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1
  );

  // Single-source-of-truth exact physical-pixel shell dimensions (floored so shell NEVER exceeds
  // inner zoomed content by +1px on fractional uiScale x DPI, eliminating both 1px cover seams
  // and `restRect` vs `targetW/H` endpoint snaps across every mode & dock position!)
  const dims = useMemo(() => {
    if (effectiveScale === 1) return baseDims;
    return {
      width: Math.floor(baseDims.width * effectiveScale * currentDpr + 1e-6) / currentDpr,
      height: Math.floor(baseDims.height * effectiveScale * currentDpr + 1e-6) / currentDpr,
      borderRadius: Math.round(baseDims.borderRadius * effectiveScale),
      offsetX: Math.round(baseDims.offsetX * effectiveScale),
    };
  }, [baseDims, effectiveScale, currentDpr]);

  const smallDrawerBaseH = drawerOpen
    ? Math.floor(214 * effectiveScale * currentDpr + 1e-6) / currentDpr
    : 0;
  const posterBaseW = Math.floor(300 * effectiveScale * currentDpr + 1e-6) / currentDpr;
  const posterDrawerW = Math.floor(328 * effectiveScale * currentDpr + 1e-6) / currentDpr;
  const posterUnfoldLeft = useMemo(
    () =>
      isTauri
        ? resolvePosterUnfoldLeft(dockPos, viewSize.w, posterBaseW, posterDrawerW)
        : false,
    [isTauri, dockPos, viewSize.w, posterBaseW, posterDrawerW]
  );

  const restRect = useMemo(
    () =>
      computeRestRect(
        dockPos,
        viewSize.w,
        viewSize.h,
        dims.width,
        dims.height,
        isPoster,
        posterSideOpen,
        smallDrawerBaseH,
        posterBaseW,
        posterUnfoldLeft,
        currentDpr
      ),
    [
      dockPos,
      viewSize.w,
      viewSize.h,
      dims.width,
      dims.height,
      isPoster,
      posterSideOpen,
      smallDrawerBaseH,
      posterBaseW,
      posterUnfoldLeft,
      currentDpr,
    ]
  );

  const xMV = useMotionValue(isTauri ? restRect.left : dims.offsetX);
  const yMV = useMotionValue(isTauri ? restRect.top : 0);
  const wMV = useMotionValue(dims.width);
  const hMV = useMotionValue(dims.height);
  const rMV = useMotionValue(dims.borderRadius);
  // Raw spring drivers snapped to exact physical device pixels (`Math.round(v * dpr) / dpr`)
  // before committing to `xMV/yMV/wMV/hMV`, eliminating Blink layout vs GPU compositor ±1px jitter!
  const xRawMV = useMotionValue(isTauri ? restRect.left : dims.offsetX);
  const yRawMV = useMotionValue(isTauri ? restRect.top : 0);
  const wRawMV = useMotionValue(dims.width);
  const hRawMV = useMotionValue(dims.height);
  const prevMorphShapeRef = useRef({ effectiveMode, isPoster, posterSideOpen, drawerOpen });

  const visScaleMV = useMotionValue(visible ? 1 : 0.72);
  const visOpacityMV = useMotionValue(visible ? 1 : 0);
  const hasMountedVisRef = useRef(false);

  // Symmetrical, interruptible 120fps Show/Hide bloom & shrink (0ms instant mid-flight velocity reversal)
  useLayoutEffect(() => {
    if (!hasMountedVisRef.current) {
      hasMountedVisRef.current = true;
      visScaleMV.set(visible ? 1 : 0.72);
      visOpacityMV.set(visible ? 1 : 0);
      return;
    }
    const animScale = animate(visScaleMV, visible ? 1 : 0.72, {
      type: "spring",
      stiffness: 195,
      damping: 25,
      mass: 1.0,
    });
    const animOpacity = animate(visOpacityMV, visible ? 1 : 0, {
      duration: visible ? 0.38 : 0.3,
      ease: visible ? [0.22, 1, 0.36, 1] : [0.4, 0, 0.2, 1],
    });
    return () => {
      animScale.stop();
      animOpacity.stop();
    };
  }, [visible, visScaleMV, visOpacityMV]);

  // Track overlay work-area viewport size (DPI / monitor changes) without flying across screen on resize.
  // CRITICAL: Only arm `skipAnimNextRef` when dimensions ACTUALLY change — never on cold-start mount
  // when `window.innerWidth/innerHeight` already matches initial state, otherwise the very first Pill
  // hover consumes the stale flag and hard-cuts instead of animating smoothly!
  useEffect(() => {
    if (!isTauri) return;
    const onResize = () => {
      const nextW = window.innerWidth;
      const nextH = window.innerHeight;
      setViewSize((prev) => {
        if (prev.w === nextW && prev.h === nextH) return prev;
        skipAnimNextRef.current = true;
        return { w: nextW, h: nextH };
      });
    };
    onResize();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [isTauri]);

  // Single-engine physical-pixel-locked 120-240fps geometry morphing:
  // Snaps both layout (`width`/`height`) and GPU transform (`x`/`y`) to exact integer physical pixels
  // on every frame (`Math.round(v * dpr) / dpr`) with exact edge/center anchoring so Small↔Big Card
  // switches and Big Card side-panel unfolds NEVER jitter by ±1px at 100%/125%/150%/200% DPI!
  useLayoutEffect(() => {
    if (isDraggingRef.current) return;

    const dpr = currentDpr;
    const snapPhys = (v: number) => Math.round(v * dpr) / dpr;
    const targetW = dims.width;
    const targetH = dims.height;
    const targetX = isTauri ? restRect.left : dims.offsetX;
    const targetY = isTauri ? restRect.top : 0;
    const targetWPhys = Math.round(targetW * dpr);
    const targetHPhys = Math.round(targetH * dpr);
    const targetXPhys = Math.round(targetX * dpr);
    const targetYPhys = Math.round(targetY * dpr);
    const targetRightPhys = targetXPhys + targetWPhys;
    const targetBottomPhys = targetYPhys + targetHPhys;
    const targetWSnapped = targetWPhys / dpr;
    const targetHSnapped = targetHPhys / dpr;
    const targetXSnapped = targetXPhys / dpr;
    const targetYSnapped = targetYPhys / dpr;

    if (!hasMountedPosRef.current || skipAnimNextRef.current || promoPreset?.instantGeometry) {
      hasMountedPosRef.current = true;
      skipAnimNextRef.current = false;
      prevMorphShapeRef.current = { effectiveMode, isPoster, posterSideOpen, drawerOpen };
      xRawMV.jump(targetXSnapped);
      yRawMV.jump(targetYSnapped);
      wRawMV.jump(targetWSnapped);
      hRawMV.jump(targetHSnapped);
      xMV.set(targetXSnapped);
      yMV.set(targetYSnapped);
      wMV.set(targetWSnapped);
      hMV.set(targetHSnapped);
      rMV.set(dims.borderRadius);
      return;
    }

    // Re-sync raw drivers cleanly to exact current values so sub-pixel residuals (<1.5px)
    // can NEVER cause a 1px micro-jump on stationary axes (e.g. Small Card `yMV` on drawer open!)
    if (Math.abs(xRawMV.get() - xMV.get()) > 0.05) xRawMV.jump(xMV.get());
    if (Math.abs(yRawMV.get() - yMV.get()) > 0.05) yRawMV.jump(yMV.get());
    if (Math.abs(wRawMV.get() - wMV.get()) > 0.05) wRawMV.jump(wMV.get());
    if (Math.abs(hRawMV.get() - hMV.get()) > 0.05) hRawMV.jump(hMV.get());

    const prevShape = prevMorphShapeRef.current;
    const isPosterDrawerOpen =
      !reboundPendingRef.current &&
      prevShape.effectiveMode === effectiveMode &&
      prevShape.isPoster === isPoster &&
      isPoster &&
      !prevShape.posterSideOpen &&
      posterSideOpen;
    prevMorphShapeRef.current = { effectiveMode, isPoster, posterSideOpen, drawerOpen };

    const useRebound = reboundPendingRef.current;
    reboundPendingRef.current = false;
    // DPI-matched spring rest thresholds (`< 0.5` physical px) stop the spring the instant
    // quantization lands on the final physical pixel — eliminating delayed 1px post-morph tail ticks!
    const geomSpring = useRebound
      ? { ...REBOUND_SPRING, restDelta: 0.45 / dpr, restSpeed: 2.2 }
      : isPosterDrawerOpen
        ? DRAWER_OPEN_TRANSITION
        : { ...SPRING_TRANSITION, restDelta: 0.45 / dpr, restSpeed: 2.2 };
    const radiusSpring = useRebound
      ? REBOUND_SPRING
      : isPosterDrawerOpen
        ? DRAWER_OPEN_TRANSITION
        : SPRING_TRANSITION;
    const anims: Array<{ stop: () => void }> = [];

    const rightAnchorX = targetRightPhys / dpr;
    const bottomAnchorY = targetBottomPhys / dpr;

    // Exact integer physical right-edge lock: `xPhys + wPhys === targetRightPhys` (0.000px drift & 0px endpoint snap!)
    const lockRightEdge =
      isTauri &&
      (isRightDocked || (isPoster && posterUnfoldLeft)) &&
      !useRebound &&
      Math.abs(xMV.get() + wMV.get() - rightAnchorX) <= 4 &&
      Math.abs(wMV.get() - targetWSnapped) > 0.5;

    // Symmetric even-delta horizontal-center lock: `wPhys = targetWPhys + 2k` and `xPhys = targetXPhys - k`
    // so BOTH edges move symmetrically by 1 physical px per tick, `wPhys` preserves exact target parity
    // on every frame, and `xPhys + wPhys/2` cancels `k` to 0.000px against CSS `left: 50%` at all DPIs!
    const curCenterX = xMV.get() + wMV.get() / 2;
    const targetCenterX = targetXSnapped + targetWSnapped / 2;
    const lockCenterX =
      isTauri &&
      !lockRightEdge &&
      !useRebound &&
      Math.abs(curCenterX - targetCenterX) <= 4 &&
      Math.abs(wMV.get() - targetWSnapped) > 0.5;

    // Exact integer physical bottom-edge lock: `yPhys + hPhys === targetBottomPhys` (0.000px drift & 0px endpoint snap!)
    const lockBottomEdge =
      isTauri &&
      isBottomDocked &&
      !useRebound &&
      Math.abs(yMV.get() + hMV.get() - bottomAnchorY) <= 4 &&
      Math.abs(hMV.get() - targetHSnapped) > 0.5;

    // Symmetric even-delta vertical-center lock: `hPhys = targetHPhys + 2k` and `yPhys = targetYPhys - k`
    const curCenterY = yMV.get() + hMV.get() / 2;
    const targetCenterY = targetYSnapped + targetHSnapped / 2;
    const lockCenterY =
      isTauri &&
      !lockBottomEdge &&
      !useRebound &&
      Math.abs(curCenterY - targetCenterY) <= 4 &&
      Math.abs(hMV.get() - targetHSnapped) > 0.5;

    if (Math.abs(wMV.get() - targetWSnapped) > 0.05) {
      anims.push(
        animate(wRawMV, targetWSnapped, {
          ...geomSpring,
          onUpdate: (latestW) => {
            if (isDraggingRef.current) return;
            if (lockCenterX) {
              const diffPhys = Math.round(((latestW - targetWSnapped) * dpr) / 2) * 2;
              const wPhys = Math.max(2, targetWPhys + diffPhys);
              wMV.set(wPhys / dpr);
              const nextX = (targetXPhys - diffPhys / 2) / dpr;
              xMV.set(nextX);
              xRawMV.jump(nextX);
            } else {
              const wPhys = Math.round(latestW * dpr);
              wMV.set(wPhys / dpr);
              if (lockRightEdge) {
                const nextX = (targetRightPhys - wPhys) / dpr;
                xMV.set(nextX);
                xRawMV.jump(nextX);
              }
            }
          },
          onComplete: () => {
            if (isDraggingRef.current) return;
            wMV.set(targetWSnapped);
            wRawMV.jump(targetWSnapped);
            if (lockRightEdge || lockCenterX) {
              xMV.set(targetXSnapped);
              xRawMV.jump(targetXSnapped);
            }
          },
        })
      );
    }

    if (Math.abs(hMV.get() - targetHSnapped) > 0.05) {
      anims.push(
        animate(hRawMV, targetHSnapped, {
          ...geomSpring,
          onUpdate: (latestH) => {
            if (isDraggingRef.current) return;
            if (lockCenterY) {
              const diffPhys = Math.round(((latestH - targetHSnapped) * dpr) / 2) * 2;
              const hPhys = Math.max(2, targetHPhys + diffPhys);
              hMV.set(hPhys / dpr);
              const nextY = (targetYPhys - diffPhys / 2) / dpr;
              yMV.set(nextY);
              yRawMV.jump(nextY);
            } else {
              const hPhys = Math.round(latestH * dpr);
              hMV.set(hPhys / dpr);
              if (lockBottomEdge) {
                const nextY = (targetBottomPhys - hPhys) / dpr;
                yMV.set(nextY);
                yRawMV.jump(nextY);
              }
            }
          },
          onComplete: () => {
            if (isDraggingRef.current) return;
            hMV.set(targetHSnapped);
            hRawMV.jump(targetHSnapped);
            if (lockBottomEdge || lockCenterY) {
              yMV.set(targetYSnapped);
              yRawMV.jump(targetYSnapped);
            }
          },
        })
      );
    }

    if (Math.abs(rMV.get() - dims.borderRadius) > 0.05) {
      anims.push(animate(rMV, dims.borderRadius, radiusSpring));
    }

    if (!lockRightEdge && !lockCenterX && Math.abs(xMV.get() - targetXSnapped) > 0.05) {
      anims.push(
        animate(xRawMV, targetXSnapped, {
          ...geomSpring,
          onUpdate: (latestX) => {
            if (!isDraggingRef.current) xMV.set(snapPhys(latestX));
          },
          onComplete: () => {
            if (!isDraggingRef.current) {
              xMV.set(targetXSnapped);
              xRawMV.jump(targetXSnapped);
            }
          },
        })
      );
    }
    if (isTauri && !lockBottomEdge && !lockCenterY && Math.abs(yMV.get() - targetYSnapped) > 0.05) {
      anims.push(
        animate(yRawMV, targetYSnapped, {
          ...geomSpring,
          onUpdate: (latestY) => {
            if (!isDraggingRef.current) yMV.set(snapPhys(latestY));
          },
          onComplete: () => {
            if (!isDraggingRef.current) {
              yMV.set(targetYSnapped);
              yRawMV.jump(targetYSnapped);
            }
          },
        })
      );
    }

    return () => {
      for (const a of anims) a.stop();
    };
  }, [
    isTauri,
    isRightDocked,
    isBottomDocked,
    effectiveMode,
    isPoster,
    posterSideOpen,
    drawerOpen,
    posterUnfoldLeft,
    viewSize.w,
    viewSize.h,
    restRect.left,
    restRect.top,
    dims.width,
    dims.height,
    dims.borderRadius,
    dims.offsetX,
    currentDpr,
    snapTick,
    xMV,
    yMV,
    wMV,
    hMV,
    rMV,
    xRawMV,
    yRawMV,
    wRawMV,
    hRawMV,
  ]);

  // Sync exact logical hitbox rect to Rust click-through poller
  useEffect(() => {
    if (!isTauri) return;
    onBoundsChange?.(restRect.left, restRect.top, dims.width, dims.height);
  }, [isTauri, restRect.left, restRect.top, dims.width, dims.height, onBoundsChange]);

  // Dual-Track 120fps GPU FLIP Cross-Glide when an open Big Card + Side Drawer swaps left <-> right
  // on magnetic edge snap: Main Poster glides cleanly across the upper track (328px, solid) while the
  // Side Drawer tucks behind and re-emerges from the opposite edge with zero transparent text overlap!
  useLayoutEffect(() => {
    const nowOpen = isPoster && posterSideOpen;
    const prev = prevPosterSwapRef.current;
    prevPosterSwapRef.current = { open: nowOpen, unfoldLeft: posterUnfoldLeft };

    if (!nowOpen) {
      for (const a of posterSwapAnimsRef.current) a.cancel();
      posterSwapAnimsRef.current = [];
      return;
    }

    if (
      !prev.open ||
      prev.unfoldLeft === posterUnfoldLeft ||
      promoPreset?.instantGeometry
    ) {
      return;
    }

    for (const a of posterSwapAnimsRef.current) a.cancel();
    posterSwapAnimsRef.current = [];

    const posterEl = posterCardRef.current;
    const sideEl = posterSidePanelRef.current;
    const running: Animation[] = [];

    const posterStartX = posterUnfoldLeft ? -328 : 328;
    if (posterEl) {
      posterEl.style.zIndex = "4";
      const anim = posterEl.animate(
        [
          { transform: `translate3d(${posterStartX}px, 0, 0)` },
          { transform: "translate3d(0px, 0, 0)" },
        ],
        {
          duration: 420,
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          fill: "none",
        }
      );
      const resetZ = () => {
        if (posterCardRef.current === posterEl) {
          posterEl.style.zIndex = "";
        }
      };
      anim.onfinish = resetZ;
      anim.oncancel = resetZ;
      running.push(anim);
    }

    if (sideEl) {
      const oldStartX = posterUnfoldLeft ? 300 : -300;
      const oldTuckX = posterUnfoldLeft ? 246 : -246;
      const newEmergeX = posterUnfoldLeft ? 44 : -44;
      const anim = sideEl.animate(
        [
          { transform: `translate3d(${oldStartX}px, 0, 0)`, opacity: 1, offset: 0 },
          { transform: `translate3d(${oldTuckX}px, 0, 0)`, opacity: 0, offset: 0.28 },
          { transform: `translate3d(${newEmergeX}px, 0, 0)`, opacity: 0, offset: 0.5 },
          { transform: "translate3d(0px, 0, 0)", opacity: 1, offset: 1 },
        ],
        {
          duration: 440,
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          fill: "none",
        }
      );
      running.push(anim);
    }

    posterSwapAnimsRef.current = running;
  }, [isPoster, posterSideOpen, posterUnfoldLeft, promoPreset?.instantGeometry]);

  // Listen for tray "Reset Position to Top-Center"
  useEffect(() => {
    if (!isTauri) return;
    let unlistenReset: (() => void) | undefined;
    (async () => {
      const { listen } = await import("@tauri-apps/api/event");
      unlistenReset = await listen("app://reset-position", () => {
        const next: DockPositionState = { dockEdge: "top", cxRatio: 0.5, cyRatio: 0.05 };
        reboundPendingRef.current = true;
        setDockPos(next);
        setSnapTick((n) => n + 1);
        try {
          window.localStorage.removeItem(POS_STORAGE_KEY);
        } catch {
          // ignore
        }
      });
    })();
    return () => unlistenReset?.();
  }, [isTauri]);

  // Auto-snap when a free-floating card retracts back to Compact Pill near any edge
  useEffect(() => {
    const prev = prevEffectiveModeRef.current;
    prevEffectiveModeRef.current = effectiveMode;
    if (isTauri && prev !== "compact" && effectiveMode === "compact" && dockPos.dockEdge === "free") {
      const pillRect = computeRestRect(dockPos, viewSize.w, viewSize.h, 300, 48, false, false);
      const snapped = computeMagneticSnap(
        pillRect.left,
        pillRect.top,
        300,
        48,
        viewSize.w,
        viewSize.h,
        68
      );
      if (snapped.dockEdge !== "free") {
        reboundPendingRef.current = true;
        setDockPos(snapped);
        setSnapTick((n) => n + 1);
        saveDockPos(snapped);
      }
    }
  }, [isTauri, effectiveMode, dockPos, viewSize.w, viewSize.h]);

  const spawnCardRipple = (x: number, y: number, containerW: number, containerH: number) => {
    const w = Math.max(1, containerW);
    const h = Math.max(1, containerH);
    const u = Math.max(0.02, Math.min(0.98, x / w));
    // WebGL UV origin is bottom-left, DOM origin is top-left
    const v = Math.max(0.02, Math.min(0.98, 1 - y / h));
    dropQueueRef.current.push({ u, v, strength: -0.82 });
    if (dropQueueRef.current.length > 16) {
      dropQueueRef.current.splice(0, dropQueueRef.current.length - 16);
    }
    refractQueueRef.current.push({ x, y });
    if (refractQueueRef.current.length > 12) {
      refractQueueRef.current.splice(0, refractQueueRef.current.length - 12);
    }
    setDropSignal((n) => n + 1);
  };

  const isNoRippleTarget = (target: EventTarget | null): boolean => {
    if (!(target instanceof Element)) return false;
    if (target.closest('[data-no-ripple="true"]')) return true;
    // Exclude Small Card album cover
    if (target.closest(".expanded-cover-wrap")) return true;
    // Exclude Big Card album cover surface (keep non-collapse buttons like Pin interactive)
    if (target.closest(".poster-hero") && !target.closest(".poster-top-controls button")) {
      return true;
    }
    return false;
  };

  const handleShellPointerDownCapture = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if (!liquidActive || isNoRippleTarget(e.target)) {
      rippleTapRef.current = null;
      return;
    }
    rippleTapRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
    };
  };

  const handleShellPointerUpCapture = (e: React.PointerEvent<HTMLDivElement>) => {
    const tap = rippleTapRef.current;
    rippleTapRef.current = null;
    if (!tap || tap.pointerId !== e.pointerId) return;
    if (!liquidActive || isDraggingRef.current) return;
    if (Math.hypot(e.clientX - tap.startClientX, e.clientY - tap.startClientY) >= 6) {
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    spawnCardRipple(e.clientX - rect.left, e.clientY - rect.top, rect.width, rect.height);
  };

  const isPillExpandZone = (target: EventTarget | null): boolean => {
    if (!(target instanceof Element)) return false;
    return Boolean(target.closest('[data-pill-expand-zone="true"]'));
  };

  const isInteractiveTarget = (target: EventTarget | null): boolean => {
    if (!(target instanceof Element)) return false;
    return Boolean(
      target.closest(
        'button, input, textarea, select, a, [role="slider"], .smooth-scroll-rail, .cover-clickable, .poster-artist-link, .poster-album-link, .expanded-artist-link, .expanded-album-link, .queue-cover-play, .album-track-row, .release-card, .playlist-grid-play-btn, .queue-item.is-playable, .island-toast, .island-confirm-card, .island-resize-handle'
      )
    );
  };

  const handleResizePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || effectiveMode !== "expanded") return;
    e.stopPropagation();
    e.preventDefault();
    clearTimers();
    isResizingRef.current = true;
    resizeDragRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startScale: uiScale,
      baseW: baseDims.width,
      baseH: baseDims.height,
    };
    setResizingScale(uiScale);
    e.currentTarget.setPointerCapture(e.pointerId);
    if (isTauri) {
      void import("@tauri-apps/api/core").then(({ invoke }) =>
        invoke("set_island_dragging", { dragging: true }).catch(() => {})
      );
    }
  };

  const handleResizePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = resizeDragRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    e.stopPropagation();
    const dx = e.clientX - st.startClientX;
    const dy = e.clientY - st.startClientY;
    const ratioDelta = (dx / st.baseW + dy / st.baseH) * 0.5;
    const next = clampUiScale(st.startScale + ratioDelta);
    if (next !== uiScale) {
      skipAnimNextRef.current = true;
      setUiScale(next);
      setResizingScale(next);
    }
  };

  const clearResizeFadeTimer = useCallback(() => {
    if (resizeFadeTimerRef.current !== null) {
      window.clearTimeout(resizeFadeTimerRef.current);
      resizeFadeTimerRef.current = null;
    }
  }, []);

  const setResizeStage = useCallback((next: "hidden" | "dim" | "bright") => {
    resizeStageRef.current = next;
    setResizeHandleStage(next);
  }, []);

  const triggerShellLeaveResizeExit = useCallback(() => {
    clearResizeFadeTimer();
    if (resizeStageRef.current === "bright") {
      // Two-stage exit from handle straight outside canvas:
      // Stage 1: bright (0.96) -> dim (0.36) over 620ms + 420ms hold; Stage 2: dim -> hidden (0) over 760ms
      setResizeStage("dim");
      resizeFadeTimerRef.current = window.setTimeout(() => {
        resizeFadeTimerRef.current = null;
        if (!resizeInsideShellRef.current && !isResizingRef.current) {
          setResizeStage("hidden");
        }
      }, 1040);
    } else if (resizeStageRef.current === "dim") {
      // Linger 420ms at dim (0.36), then slowly fade to hidden (0) over 760ms
      resizeFadeTimerRef.current = window.setTimeout(() => {
        resizeFadeTimerRef.current = null;
        if (!resizeInsideShellRef.current && !isResizingRef.current) {
          setResizeStage("hidden");
        }
      }, 420);
    }
  }, [clearResizeFadeTimer, setResizeStage]);

  useEffect(() => {
    if (effectiveMode !== "expanded") {
      clearResizeFadeTimer();
      resizeInsideShellRef.current = false;
      resizeInsideHandleRef.current = false;
      setResizeStage("hidden");
    }
  }, [effectiveMode, clearResizeFadeTimer, setResizeStage]);

  const finishResizeDrag = (e?: React.PointerEvent<HTMLDivElement>) => {
    const st = resizeDragRef.current;
    if (!st) return;
    if (e && e.currentTarget.hasPointerCapture(st.pointerId)) {
      e.currentTarget.releasePointerCapture(st.pointerId);
    }
    resizeDragRef.current = null;
    isResizingRef.current = false;
    setResizingScale(null);
    saveUiScale(uiScale);
    if (resizeInsideHandleRef.current) {
      setResizeStage("bright");
    } else if (resizeInsideShellRef.current) {
      setResizeStage("dim");
    } else {
      triggerShellLeaveResizeExit();
    }
    if (isTauri) {
      void import("@tauri-apps/api/core").then(({ invoke }) =>
        invoke("set_island_dragging", { dragging: false }).catch(() => {})
      );
    }
  };

  const handleResizeDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    if (uiScale !== 1) {
      setUiScale(1);
      saveUiScale(1);
      onShowToast(t("scaleResetToast", locale));
    }
  };

  const handleAddPlaylistShortcut = async () => {
    const raw = shortcutLinkInput.trim();
    if (!raw || shortcutSubmitting) return;
    setShortcutSubmitting(true);
    try {
      let item: PlaylistShortcutItem | null = null;
      if (isTauri) {
        const { invoke } = await import("@tauri-apps/api/core");
        item = await invoke<PlaylistShortcutItem>("spotify_resolve_playlist_shortcut", {
          rawInput: raw,
        });
      } else {
        const id = parseLocalPlaylistId(raw);
        if (!id) throw new Error(t("playlistShortcutInvalidToast", locale));
        item = {
          id,
          uri: `spotify:playlist:${id}`,
          name: `Spotify · ${id.slice(-6)}`,
          cover_url: "",
        };
      }
      if (item) {
        setPlaylistShortcuts((prev) => {
          const next = [item!, ...prev.filter((x) => x.id !== item!.id)].slice(0, 24);
          savePlaylistShortcuts(next);
          return next;
        });
        setShortcutLinkInput("");
        setShortcutBarOpen(false);
        setInputFocused(false);
        onShowToast(t("playlistShortcutAddedToast", locale));
      }
    } catch {
      onShowToast(t("playlistShortcutInvalidToast", locale));
    } finally {
      setShortcutSubmitting(false);
    }
  };

  const handleRemovePlaylistShortcut = (id: string) => {
    setPlaylistShortcuts((prev) => {
      const next = prev.filter((x) => x.id !== id);
      savePlaylistShortcuts(next);
      return next;
    });
    onShowToast(t("playlistShortcutRemovedToast", locale));
  };

  const handleShellPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if (isInteractiveTarget(e.target)) return;

    const fromExpandZone = effectiveMode === "compact" && isPillExpandZone(e.target);
    const fromPosterHero =
      isPoster &&
      e.target instanceof Element &&
      Boolean(e.target.closest(".poster-hero")) &&
      !e.target.closest(".poster-top-controls");
    if (enterTimerRef.current !== null) {
      window.clearTimeout(enterTimerRef.current);
      enterTimerRef.current = null;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    shellDragRef.current = {
      active: true,
      moved: false,
      fromExpandZone,
      fromPosterHero,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startIslandX: xMV.get(),
      startIslandY: yMV.get(),
      localX: e.clientX - rect.left,
      localY: e.clientY - rect.top,
    };
  };

  const handleShellPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = shellDragRef.current;
    // Scheme 1: when pinned, lock the UI firmly to its current screen position (no accidental dragging)
    if (!st || !st.active || !isTauri || pinned) return;

    const dx = e.clientX - st.startClientX;
    const dy = e.clientY - st.startClientY;

    if (!st.moved && Math.hypot(dx, dy) >= 3) {
      st.moved = true;
      isDraggingRef.current = true;
      xMV.stop();
      yMV.stop();
      xRawMV.stop();
      yRawMV.stop();
      if (enterTimerRef.current !== null) {
        window.clearTimeout(enterTimerRef.current);
        enterTimerRef.current = null;
      }
      try {
        e.currentTarget.setPointerCapture(st.pointerId);
      } catch {
        // ignore
      }
      void import("@tauri-apps/api/core").then(({ invoke }) =>
        invoke("set_island_dragging", { dragging: true }).catch(() => {})
      );
    }

    if (st.moved) {
      const minX = EDGE_MARGIN;
      const maxX = Math.max(minX, viewSize.w - EDGE_MARGIN - dims.width);
      const minY = EDGE_MARGIN;
      const maxY = Math.max(minY, viewSize.h - EDGE_MARGIN - dims.height);

      // Pure-GPU 120-240fps tracking with soft elastic rubber-band past the 10px edge!
      const nextX = applyRubberBand(st.startIslandX + dx, minX, maxX);
      const nextY = applyRubberBand(st.startIslandY + dy, minY, maxY);
      xMV.set(nextX);
      yMV.set(nextY);
    }
  };

  const handleShellPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = shellDragRef.current;
    shellDragRef.current = null;
    if (!st || !st.active) return;

    if (st.moved && isTauri) {
      isDraggingRef.current = false;
      try {
        e.currentTarget.releasePointerCapture(st.pointerId);
      } catch {
        // ignore
      }

      const curX = xMV.get();
      const curY = yMV.get();
      const snapped = computeMagneticSnap(
        curX,
        curY,
        dims.width,
        dims.height,
        viewSize.w,
        viewSize.h,
        effectiveMode === "compact" ? 68 : 56,
        posterSideOpen,
        smallDrawerBaseH,
        posterBaseW,
        posterUnfoldLeft
      );

      // Trigger lush ~460ms GPU magnetic rebound spring right back to the 10px margin!
      reboundPendingRef.current = true;
      setDockPos(snapped);
      setSnapTick((n) => n + 1);
      saveDockPos(snapped);

      void import("@tauri-apps/api/core").then(({ invoke }) =>
        invoke("set_island_dragging", { dragging: false }).catch(() => {})
      );
      return;
    }

    // Pure click (< 6px movement) on non-interactive area
    const movedDist = Math.hypot(e.clientX - st.startClientX, e.clientY - st.startClientY);
    if (movedDist < 6) {
      if (effectiveMode === "compact" && !forcedMode) {
        if (st.fromExpandZone) {
          setHovered(true);
        }
      } else if (isPoster && st.fromPosterHero) {
        togglePosterMode();
      }
    }
  };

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

  // Unified Cohesive Whole-Canvas GPU Lyric Scroll Engine across ALL 3 styles (Beam / Wave / Sweep):
  // - Treats every lyric line in the viewport as ONE single floating sheet (`.lyrics-sheet`)
  // - Uses Web Animations API (`780ms`, gentle S-curve `cubic-bezier(0.38, 0.04, 0.22, 1)`) so rapid
  //   consecutive lines seamlessly blend from the exact live interpolated Y (`m42`) with ZERO frame-jump
  //   or visual shock, while top/bottom CSS alpha feather masks dissolve entering/exiting lines softly!
  useLayoutEffect(() => {
    const lyricsVisible =
      (isPoster && sidePanel === "lyrics") || (!isPoster && drawer === "lyrics");
    const justOpened = lyricsVisible && !wasLyricsVisibleRef.current;
    wasLyricsVisibleRef.current = lyricsVisible;

    if (!lyricsVisible) {
      if (lyricsAnimRef.current) {
        lyricsAnimRef.current.cancel();
        lyricsAnimRef.current = null;
      }
      return;
    }

    const container = lyricsScrollRef.current;
    const sheet = lyricsSheetRef.current;
    const target = activeLyricRef.current;
    if (!container || !sheet || !target) return;

    if (
      !justOpened &&
      (isUserDraggingLyricsRef.current || performance.now() < lyricUserScrollUntilRef.current)
    ) {
      return;
    }

    const z = effectiveScale;
    const settledH = isPoster ? 416 : 216;
    const viewH = justOpened ? Math.max(container.clientHeight, settledH) : container.clientHeight;
    if (viewH < 40) return;

    // Capture exact live visual Y offset BEFORE cancelling any in-flight glide so consecutive
    // lyric transitions blend seamlessly at 120fps with zero jump!
    let liveOffsetY = 0;
    if (!justOpened && lyricsAnimRef.current) {
      const m = new DOMMatrixReadOnly(window.getComputedStyle(sheet).transform);
      if (Number.isFinite(m.m42)) {
        liveOffsetY = m.m42;
      }
    }
    if (lyricsAnimRef.current) {
      lyricsAnimRef.current.cancel();
      lyricsAnimRef.current = null;
    }
    sheet.style.transform = "";

    const cRect = container.getBoundingClientRect();
    const tRect = target.getBoundingClientRect();
    const targetCenterInScroll =
      container.scrollTop + (tRect.top - cRect.top) / z + tRect.height / (2 * z);
    const maxScroll = Math.max(0, container.scrollHeight - viewH);
    const nextTop = Math.max(0, Math.min(maxScroll, targetCenterInScroll - viewH / 2));

    if (justOpened) {
      container.scrollTop = nextTop;
      return;
    }

    const scrollDelta = nextTop - container.scrollTop;
    const startOffsetY = Math.max(-280, Math.min(280, liveOffsetY + scrollDelta));
    if (Math.abs(startOffsetY) < 0.5) {
      container.scrollTop = nextTop;
      return;
    }

    container.scrollTop = nextTop;
    const anim = sheet.animate(
      [
        { transform: `translate3d(0, ${startOffsetY.toFixed(2)}px, 0)` },
        { transform: "translate3d(0, 0px, 0)" },
      ],
      {
        duration: 780,
        easing: "cubic-bezier(0.38, 0.04, 0.22, 1)",
        fill: "none",
      }
    );
    lyricsAnimRef.current = anim;
    anim.onfinish = () => {
      if (lyricsAnimRef.current === anim) {
        lyricsAnimRef.current = null;
      }
    };
    anim.oncancel = () => {
      if (lyricsAnimRef.current === anim) {
        lyricsAnimRef.current = null;
      }
    };

    // Wave (涟漪) signature overlay: on top of the silky whole-sheet glide, propagate a soft
    // liquid ripple outward from the newly sung line so Style 2 stays unmistakably distinct from Beam!
    if (lyricMotionMode === "wave") {
      const dir = scrollDelta >= 0 ? 1 : -1;
      const rows = Array.from(sheet.querySelectorAll<HTMLElement>(".lyric-row"));
      const minI = Math.max(0, activeLyricIdx - 5);
      const maxI = Math.min(rows.length - 1, activeLyricIdx + 6);
      for (let i = minI; i <= maxI; i++) {
        const dist = Math.abs(i - activeLyricIdx);
        if (dist === 0) continue;
        const rowEl = rows[i];
        const amp = Math.min(11, 4.5 + dist * 1.45) * dir;
        const delayMs = Math.min(150, dist * 28);
        rowEl.animate(
          [
            { transform: "translate3d(0, 0px, 0)" },
            { transform: `translate3d(0, ${amp.toFixed(1)}px, 0)`, offset: 0.34 },
            { transform: "translate3d(0, 0px, 0)" },
          ],
          {
            duration: 840,
            delay: delayMs,
            easing: "cubic-bezier(0.37, 0, 0.22, 1)",
            fill: "none",
          }
        );
      }
    }
  }, [
    isPoster,
    sidePanel,
    drawer,
    activeLyricIdx,
    lyrics.lines.length,
    lyricMotionMode,
    lyricReturnTick,
    effectiveScale,
  ]);

  const clearTimers = () => {
    if (enterTimerRef.current !== null) {
      window.clearTimeout(enterTimerRef.current);
      enterTimerRef.current = null;
    }
    if (leaveTimerRef.current !== null) {
      window.clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
    if (lyricReturnTimerRef.current !== null) {
      window.clearTimeout(lyricReturnTimerRef.current);
      lyricReturnTimerRef.current = null;
    }
  };

  const hideSpectrumBtnNow = () => {
    if (spectrumBtnTimerRef.current !== null) {
      window.clearTimeout(spectrumBtnTimerRef.current);
      spectrumBtnTimerRef.current = null;
    }
    setSpectrumBtnVisible(false);
  };

  const wakeSpectrumBtn = () => {
    if (spectrumBtnTimerRef.current !== null) {
      window.clearTimeout(spectrumBtnTimerRef.current);
      spectrumBtnTimerRef.current = null;
    }
    setSpectrumBtnVisible(true);
  };

  const scheduleHideSpectrumBtn = (delayMs = 500) => {
    if (spectrumBtnTimerRef.current !== null) {
      window.clearTimeout(spectrumBtnTimerRef.current);
    }
    spectrumBtnTimerRef.current = window.setTimeout(() => {
      spectrumBtnTimerRef.current = null;
      setSpectrumBtnVisible(false);
    }, delayMs);
  };

  useEffect(() => {
    if (effectiveMode !== "expanded" || isPoster) {
      hideSpectrumBtnNow();
    }
  }, [effectiveMode, isPoster]);

  // Failsafe cleanup when cursor swiftly exits the transparent overlay window or window loses focus:
  // use the same relaxed 1.6s delay instead of snapping hidden abruptly
  useEffect(() => {
    const onExit = () => scheduleHideSpectrumBtn(1600);
    window.addEventListener("blur", onExit);
    document.addEventListener("mouseleave", onExit);
    return () => {
      window.removeEventListener("blur", onExit);
      document.removeEventListener("mouseleave", onExit);
      if (spectrumBtnTimerRef.current !== null) {
        window.clearTimeout(spectrumBtnTimerRef.current);
        spectrumBtnTimerRef.current = null;
      }
    };
  }, []);

  const pauseLyricsAutoScroll = (scheduleReturn: boolean) => {
    // Immediately yield the unified WAAPI sheet glide back to native manual scroll
    if (lyricsAnimRef.current) {
      lyricsAnimRef.current.cancel();
      lyricsAnimRef.current = null;
    }
    if (lyricsSheetRef.current) {
      lyricsSheetRef.current.style.transform = "";
    }
    if (lyricReturnTimerRef.current !== null) {
      window.clearTimeout(lyricReturnTimerRef.current);
      lyricReturnTimerRef.current = null;
    }
    if (!scheduleReturn) {
      lyricUserScrollUntilRef.current = Number.POSITIVE_INFINITY;
      return;
    }
    lyricUserScrollUntilRef.current = performance.now() + 2200;
    lyricReturnTimerRef.current = window.setTimeout(() => {
      lyricReturnTimerRef.current = null;
      if (isUserDraggingLyricsRef.current) return;
      lyricUserScrollUntilRef.current = 0;
      setLyricReturnTick((n) => n + 1);
    }, 2200);
  };

  const cycleLyricMotionMode = () => {
    setLyricMotionMode((cur) => {
      const next =
        LYRIC_MOTION_ORDER[(LYRIC_MOTION_ORDER.indexOf(cur) + 1) % LYRIC_MOTION_ORDER.length];
      try {
        window.localStorage.setItem(LYRIC_MOTION_STORAGE_KEY, next);
      } catch {
        // ignore
      }
      return next;
    });
  };

  useEffect(() => clearTimers, []);

  const handleMouseEnter = (e: React.MouseEvent<HTMLDivElement>) => {
    clearTimers();
    if (!visible || shellDragRef.current?.active) return;
    if (effectiveMode === "expanded") {
      resizeInsideShellRef.current = true;
      clearResizeFadeTimer();
      if (!resizeInsideHandleRef.current && !isResizingRef.current) {
        setResizeStage("dim");
      }
    }
    // Reverse design: ONLY hovering inside the album cover expands the Compact Pill;
    // the entire rest of the pill stays compact for effortless free dragging!
    if (effectiveMode === "compact" && !isPillExpandZone(e.target)) return;
    enterTimerRef.current = window.setTimeout(() => {
      setHovered(true);
    }, 90);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!visible || shellDragRef.current?.active) return;
    if (effectiveMode === "expanded") {
      if (!resizeInsideShellRef.current) {
        resizeInsideShellRef.current = true;
        clearResizeFadeTimer();
        if (!resizeInsideHandleRef.current && !isResizingRef.current) {
          setResizeStage("dim");
        }
      }
      return;
    }
    if (effectiveMode !== "compact") return;
    if (!isPillExpandZone(e.target)) {
      if (enterTimerRef.current !== null) {
        window.clearTimeout(enterTimerRef.current);
        enterTimerRef.current = null;
      }
      return;
    }
    if (!hovered && enterTimerRef.current === null) {
      enterTimerRef.current = window.setTimeout(() => {
        setHovered(true);
      }, 90);
    }
  };

  const handleMouseLeave = () => {
    resizeInsideShellRef.current = false;
    resizeInsideHandleRef.current = false;
    if (isResizingRef.current) return;
    triggerShellLeaveResizeExit();
    clearTimers();
    if (spectrumBtnVisible) {
      scheduleHideSpectrumBtn(1600);
    }
    if (inputFocused) return;
    leaveTimerRef.current = window.setTimeout(() => {
      setHovered(false);
    }, 280);
  };

  const captureCurrentNavEntry = () => {
    const active = isPoster ? sidePanel : drawer;
    if (active === "playlists") {
      return { kind: "playlists" as const, playlistId: playlistDetail?.id || undefined };
    }
    if (active === "queue") return { kind: "queue" as const };
    if (active === "lyrics") return { kind: "lyrics" as const };
    if (active === "devices") return { kind: "devices" as const };
    if (active === "artist") {
      return {
        kind: "artist" as const,
        artistId: artistDetail?.id || undefined,
        artistName: artistDetail?.name || undefined,
      };
    }
    if (active === "artist_releases" && artistReleasesTarget) {
      return {
        kind: "artist_releases" as const,
        artistId: artistReleasesTarget.id,
        artistName: artistReleasesTarget.name,
        group: artistReleasesGroup,
      };
    }
    if (active === "album") {
      return { kind: "album" as const, albumId: albumDetail?.id || undefined };
    }
    return null;
  };

  const pushNavHistory = () => {
    const entry = captureCurrentNavEntry();
    if (!entry) return;
    setNavStack((prev) => {
      const last = prev[prev.length - 1];
      const sameAsLast =
        last &&
        last.kind === entry.kind &&
        ("playlistId" in last ? last.playlistId : undefined) ===
          ("playlistId" in entry ? entry.playlistId : undefined) &&
        ("artistId" in last ? last.artistId : undefined) ===
          ("artistId" in entry ? entry.artistId : undefined) &&
        ("albumId" in last ? last.albumId : undefined) ===
          ("albumId" in entry ? entry.albumId : undefined);
      if (sameAsLast) return prev;
      const next = [...prev, entry];
      return next.length > 24 ? next.slice(-24) : next;
    });
  };

  const handleNavBack = () => {
    if (navStack.length === 0) return;
    const prevEntry = navStack[navStack.length - 1];
    setNavStack((s) => s.slice(0, -1));
    setPendingAddTrack(null);
    setTrackMenu(null);

    if (prevEntry.kind === "artist") {
      setPosterMode(true);
      setDrawer("none");
      setSidePanel("artist");
      onLoadArtistDetail(prevEntry.artistId, prevEntry.artistName);
      return;
    }
    if (prevEntry.kind === "artist_releases") {
      setPosterMode(true);
      setDrawer("none");
      setArtistReleasesTarget({ id: prevEntry.artistId, name: prevEntry.artistName });
      setArtistReleasesGroup(prevEntry.group);
      setSidePanel("artist_releases");
      onLoadArtistReleases?.(prevEntry.artistId, prevEntry.group, false);
      return;
    }
    if (prevEntry.kind === "album") {
      setPosterMode(true);
      setDrawer("none");
      setSidePanel("album");
      onLoadAlbumDetail(prevEntry.albumId);
      return;
    }
    if (prevEntry.kind === "playlists") {
      if (isPoster) {
        setSidePanel("playlists");
      } else {
        setDrawer("playlists");
      }
      if (prevEntry.playlistId) {
        onLoadPlaylistDetail(prevEntry.playlistId);
      } else {
        onClearPlaylistDetail();
      }
      return;
    }
    if (isPoster) {
      setSidePanel(prevEntry.kind);
    } else {
      setDrawer(prevEntry.kind);
    }
  };

  const toggleCompactDrawer = (
    target: ActiveDrawer,
    preservePendingTrack = false,
    pushHistory = false
  ) => {
    if (target === "add_playlist" && !preservePendingTrack) {
      setPendingAddTrack(null);
      setAddSheetMode("add");
    }
    if (pushHistory) {
      pushNavHistory();
    } else {
      setNavStack([]);
    }
    setDrawer((cur) => {
      const next = cur === target && !preservePendingTrack ? "none" : target;
      if (next === "queue") {
        if (queueTab === "recent") {
          onLoadRecentlyPlayed(recentTracks.length > 0);
        } else {
          onRefreshQueue(queue.length > 0);
        }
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

  const activeDevice = useMemo(() => devices.find((d) => d.is_active) ?? null, [devices]);
  const liveDeviceType = (activeDevice?.device_type || media.activeDeviceType || "").toLowerCase();
  const isPhoneDeviceActive = liveDeviceType === "smartphone";

  const normLabel = (s?: string | null) => (s ?? "").trim().toLowerCase();
  const primaryMediaArtist = normLabel(media.artist.split(/[,&/]|feat\.|ft\./i)[0]);

  const isShowingCurrentArtist =
    sidePanel === "artist" &&
    (artistDetail
      ? media.artistId
        ? artistDetail.id === media.artistId
        : normLabel(artistDetail.name) === primaryMediaArtist
      : artistLoading && navStack.length === 0);

  const isShowingCurrentAlbum =
    sidePanel === "album" &&
    (albumDetail
      ? media.albumId
        ? albumDetail.id === media.albumId
        : normLabel(albumDetail.name) === normLabel(media.album)
      : albumLoading && navStack.length === 0);

  const openPosterSide = (
    target: SidePanelMode,
    albumIdOverride?: string,
    artistIdOverride?: string,
    artistNameOverride?: string,
    preservePendingTrack = false,
    pushHistory = false
  ) => {
    if (target === "add_playlist" && !preservePendingTrack) {
      setPendingAddTrack(null);
      setAddSheetMode("add");
    }
    if (pushHistory) {
      pushNavHistory();
    } else {
      setNavStack([]);
    }
    setPosterMode(true);
    setDrawer("none");
    const forceOpen = Boolean(albumIdOverride || artistIdOverride || preservePendingTrack);
    const shouldToggleClose =
      !forceOpen &&
      sidePanel === target &&
      (target === "artist"
        ? isShowingCurrentArtist
        : target === "album"
          ? isShowingCurrentAlbum
          : true);
    const next = shouldToggleClose ? "none" : target;
    setSidePanel(next);
    if (next === "queue") {
      if (queueTab === "recent") {
        onLoadRecentlyPlayed(recentTracks.length > 0);
      } else {
        onRefreshQueue(queue.length > 0);
      }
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
      onLoadArtistDetail(artistIdOverride, artistNameOverride);
    } else if (next === "album") {
      onLoadAlbumDetail(albumIdOverride);
    }
  };

  const openTrackMenu = (
    e: React.MouseEvent<HTMLButtonElement>,
    track: QueueTrackItem,
    playlistId?: string
  ) => {
    e.stopPropagation();
    setShortcutMenu(null);
    const trackUri = track.uri || (track.id ? `spotify:track:${track.id}` : "");
    const trackId =
      track.id ||
      (trackUri.startsWith("spotify:track:") ? trackUri.slice("spotify:track:".length) : "");
    if (!trackId || !trackUri || track.is_local || trackUri.startsWith("spotify:local:")) {
      return;
    }

    // Toggle closed if clicking the same button
    if (trackMenu && trackMenu.trackUri === trackUri && trackMenu.playlistId === playlistId) {
      setTrackMenu(null);
      setTrackMenuArtistsOpen(false);
      return;
    }

    const shellEl = shellRef.current;
    const btnRect = e.currentTarget.getBoundingClientRect();
    const shellRect = shellEl?.getBoundingClientRect() ?? {
      left: 0,
      top: 0,
      width: dims.width,
      height: dims.height,
    };
    const scale = effectiveScale || 1;
    const shellW = shellRect.width / scale;
    const shellH = shellRect.height / scale;

    // Build deduplicated artist targets (preserving full featuring list when available)
    const resolvedArtists: TrackArtistRef[] = [];
    if (track.artists && track.artists.length > 0) {
      const seenA = new Set<string>();
      for (const a of track.artists) {
        if (a.id && a.name && !seenA.has(a.id)) {
          seenA.add(a.id);
          resolvedArtists.push(a);
        }
      }
    } else if (track.artist_id) {
      resolvedArtists.push({
        id: track.artist_id,
        name: track.artist || "",
      });
    }

    const showDirectRemove = Boolean(playlistId && !playlistId.startsWith("37i9d"));
    const showPickerRemove = !playlistId && Boolean(savedTrackUris[trackUri]);
    const hasArtist = resolvedArtists.length > 0;
    const allowTrackAlbumLookup = Boolean(
      !track.album_id &&
        trackId &&
        (playlistId?.startsWith("37i9d") || sidePanel === "artist")
    );
    const hasAlbum = Boolean(track.album_id || allowTrackAlbumLookup);
    const menuW = 148;
    const subW = 146;
    const itemCount =
      (hasArtist ? 1 : 0) +
      (hasAlbum ? 1 : 0) +
      1 + // 加入歌单
      (showDirectRemove || showPickerRemove ? 1 : 0);
    const menuH = Math.max(1, itemCount) * 31 + 12;

    const btnRight = (btnRect.right - shellRect.left) / scale;
    const btnTop = (btnRect.top - shellRect.top) / scale;
    const btnBottom = (btnRect.bottom - shellRect.top) / scale;

    const rawLeft = btnRight - menuW;
    const left = Math.round(Math.max(8, Math.min(shellW - menuW - 8, rawLeft)));
    const spaceBelow = shellH - btnBottom - 8;
    const openUpward = spaceBelow < menuH + 6;
    const top = Math.round(
      openUpward
        ? Math.max(8, btnTop - menuH - 5)
        : Math.min(shellH - menuH - 8, btnBottom + 5)
    );
    const bottom = openUpward
      ? Math.round(Math.max(8, shellH - btnTop + 5))
      : undefined;

    // Right-side cascading submenu card for multi-artist collaborations (auto-flips left if near right edge)
    const fitsRight = left + menuW + 6 + subW <= shellW - 8;
    const subSide: "right" | "left" = fitsRight ? "right" : "left";
    const subLeft = Math.round(
      fitsRight ? left + menuW + 6 : Math.max(8, left - subW - 6)
    );

    setTrackMenuArtistsOpen(false);
    setTrackMenu({
      trackId,
      trackUri,
      title: track.title,
      artistId: resolvedArtists[0]?.id || undefined,
      artistName: resolvedArtists[0]?.name || track.artist || undefined,
      artists: resolvedArtists.length > 0 ? resolvedArtists : undefined,
      albumId: track.album_id || undefined,
      allowTrackAlbumLookup,
      playlistId,
      left,
      top,
      bottom,
      subLeft,
      subSide,
      openUpward,
    });

    // On-demand single-track membership lookup (0 background calls while browsing!)
    if (!playlistId && byokStatus.connected) {
      void onCheckTracksSaved([
        { id: trackId, uri: trackUri, title: track.title, artist: track.artist },
      ]).then((map) => {
        if (!map || typeof map[trackUri] !== "boolean") return;
        setSavedTrackUris((prev) =>
          prev[trackUri] === map[trackUri] ? prev : { ...prev, [trackUri]: map[trackUri] }
        );
      });
    }
  };
  const openTrackMenuRef = useRef(openTrackMenu);
  openTrackMenuRef.current = openTrackMenu;
  const stableOpenTrackMenu = useCallback(
    (e: React.MouseEvent<HTMLButtonElement>, track: QueueTrackItem, playlistId?: string) => {
      openTrackMenuRef.current(e, track, playlistId);
    },
    []
  );

  const playPlaylistTrackRef = useRef((plId: string, plUri: string, tr: QueueTrackItem) => {
    recordPlaylistPlay(plId);
    if (tr.is_local) {
      onPlayContext(plUri, undefined, tr.uri || "spotify:local:unsupported");
      return;
    }
    onPlayContext(
      plUri,
      tr.playlist_position ?? undefined,
      tr.uri || (tr.id ? `spotify:track:${tr.id}` : undefined)
    );
  });
  playPlaylistTrackRef.current = (plId: string, plUri: string, tr: QueueTrackItem) => {
    recordPlaylistPlay(plId);
    if (tr.is_local) {
      onPlayContext(plUri, undefined, tr.uri || "spotify:local:unsupported");
      return;
    }
    onPlayContext(
      plUri,
      tr.playlist_position ?? undefined,
      tr.uri || (tr.id ? `spotify:track:${tr.id}` : undefined)
    );
  };
  const stablePlayPlaylistTrack = useCallback(
    (plId: string, plUri: string, tr: QueueTrackItem) => {
      playPlaylistTrackRef.current(plId, plUri, tr);
    },
    []
  );

  const openShortcutMenu = (
    e: React.MouseEvent<HTMLButtonElement>,
    sc: PlaylistShortcutItem
  ) => {
    e.stopPropagation();
    setTrackMenu(null);
    if (shortcutMenu && shortcutMenu.id === sc.id) {
      setShortcutMenu(null);
      return;
    }
    const isOfficial = sc.id.startsWith("37i9d");
    const shellEl = shellRef.current;
    const btnRect = e.currentTarget.getBoundingClientRect();
    const shellRect = shellEl?.getBoundingClientRect() ?? {
      left: 0,
      top: 0,
      width: dims.width,
      height: dims.height,
    };
    const scale = effectiveScale || 1;
    const shellW = shellRect.width / scale;
    const shellH = shellRect.height / scale;
    const btnRight = (btnRect.right - shellRect.left) / scale;
    const btnTop = (btnRect.top - shellRect.top) / scale;
    const btnBottom = (btnRect.bottom - shellRect.top) / scale;
    const menuW = 148;
    const itemCount = isOfficial ? 1 : 2;
    const menuH = itemCount * 31 + 12;
    const rawLeft = btnRight - menuW;
    const left = Math.round(Math.max(8, Math.min(shellW - menuW - 8, rawLeft)));
    const spaceBelow = shellH - btnBottom - 8;
    const openUpward = spaceBelow < menuH + 6;
    const top = Math.round(
      openUpward
        ? Math.max(8, btnTop - menuH - 5)
        : Math.min(shellH - menuH - 8, btnBottom + 5)
    );

    setShortcutMenu({
      kind: "shortcut",
      id: sc.id,
      name: sc.name,
      isOfficial,
      left,
      top,
      openUpward,
    });
  };

  const openLibraryPlaylistMenu = (
    e: React.MouseEvent<HTMLButtonElement>,
    pl: PlaylistItem
  ) => {
    e.stopPropagation();
    setTrackMenu(null);
    if (shortcutMenu && shortcutMenu.kind === "library" && shortcutMenu.id === pl.id) {
      setShortcutMenu(null);
      return;
    }
    const isOwner = Boolean(pl.is_owner);
    const shellEl = shellRef.current;
    const btnRect = e.currentTarget.getBoundingClientRect();
    const shellRect = shellEl?.getBoundingClientRect() ?? {
      left: 0,
      top: 0,
      width: dims.width,
      height: dims.height,
    };
    const scale = effectiveScale || 1;
    const shellW = shellRect.width / scale;
    const shellH = shellRect.height / scale;
    const btnRight = (btnRect.right - shellRect.left) / scale;
    const btnTop = (btnRect.top - shellRect.top) / scale;
    const btnBottom = (btnRect.bottom - shellRect.top) / scale;
    const menuW = 148;
    const itemCount = isOwner ? 2 : 1;
    const menuH = itemCount * 31 + 12;
    const rawLeft = btnRight - menuW;
    const left = Math.round(Math.max(8, Math.min(shellW - menuW - 8, rawLeft)));
    const spaceBelow = shellH - btnBottom - 8;
    const openUpward = spaceBelow < menuH + 6;
    const top = Math.round(
      openUpward
        ? Math.max(8, btnTop - menuH - 5)
        : Math.min(shellH - menuH - 8, btnBottom + 5)
    );

    setShortcutMenu({
      kind: "library",
      id: pl.id,
      name: pl.name,
      isOfficial: false,
      isOwner,
      description: pl.description ?? "",
      isPublic: Boolean(pl.is_public),
      left,
      top,
      openUpward,
    });
  };

  const handleEditPlaylistSubmit = async () => {
    if (!editingPlaylist || !editingPlaylist.name.trim() || editPlSubmitting) return;
    setEditPlSubmitting(true);
    try {
      const ok = await onUpdatePlaylist(
        editingPlaylist.id,
        editingPlaylist.name,
        editingPlaylist.description,
        editingPlaylist.isPublic
      );
      if (ok) {
        setEditingPlaylist(null);
        setInputFocused(false);
      }
    } finally {
      setEditPlSubmitting(false);
    }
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
    const targetUri = pendingAddTrack?.uri || media.trackUri || "";
    if (pl.id === "__liked__") {
      const targetId = targetUri.startsWith("spotify:track:")
        ? targetUri.slice("spotify:track:".length)
        : pendingAddTrack?.uri || media.trackId || "";
      if (targetId) {
        const nextLike = !addTargetLiked;
        const ok = await onToggleTrackLike(targetId, nextLike);
        if (ok) {
          setAddTargetLiked(nextLike);
          if (targetUri) {
            const anyOther = Object.values(checkedPlaylists).some(Boolean);
            setSavedTrackUris((prev) => ({ ...prev, [targetUri]: nextLike || anyOther }));
          }
        }
        return;
      }
      onToggleLike();
      return;
    }

    // Scheme A: clicking an already-checked playlist (e.g. active playing playlist or just-added)
    // immediately removes the song from that playlist; clicking unchecked adds it!
    if (checkedPlaylists[pl.id]) {
      if (!targetUri) return;
      const targetTitle = pendingAddTrack?.title || media.title;
      const targetArtist = pendingAddTrack?.artist || media.artist;
      const ok = await onRemoveFromPlaylist(pl.id, targetUri, targetTitle, targetArtist);
      if (ok) {
        const nextChecked = { ...checkedPlaylists, [pl.id]: false };
        setCheckedPlaylists(nextChecked);
        const stillSaved = addTargetLiked || Object.values(nextChecked).some(Boolean);
        setSavedTrackUris((prev) => ({ ...prev, [targetUri]: stillSaved }));
      }
      return;
    }

    const ok = await onAddCurrentToPlaylist(pl.id, pl.name, pendingAddTrack?.uri);
    if (ok) {
      setCheckedPlaylists((prev) => ({ ...prev, [pl.id]: true }));
      if (targetUri) {
        setSavedTrackUris((prev) => ({ ...prev, [targetUri]: true }));
      }
    }
  };

  const handleCreatePlaylistSubmit = async () => {
    if (!newPlName.trim() || newPlSubmitting) return;
    setNewPlSubmitting(true);
    try {
      const ok = await onCreatePlaylist(
        newPlName,
        newPlDesc,
        newPlPublic,
        true,
        pendingAddTrack?.uri
      );
      if (ok) {
        setNewPlName("");
        setNewPlDesc("");
        setCreatingPlaylist(false);
        setInputFocused(false);
        setMembershipRefreshTick((n) => n + 1);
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

  // Double-buffered seamless cover + metadata cross-dissolve (Big Card, Small Card, Compact Pill):
  // - Pre-decodes remote HD covers off-screen before swapping -> 0 progressive tear & 0 blurry->HD snap jitter!
  // - Smooth 540ms cross-dissolve works for BOTH track changes AND same-track blurry SMTC -> HD upgrades!
  const trackDissolveKey = `${media.title}|${media.artist}|${media.album}`;
  interface TrackVisualSnap {
    key: string;
    coverUrl: string;
    coverFitScale: number;
    title: string;
    artist: string;
    album: string;
    compactSubtext: string;
    isLongTitle: boolean;
  }
  const [trackDissolve, setTrackDissolve] = useState<{
    prev: TrackVisualSnap;
    seq: number;
  } | null>(null);
  const lastCommittedTrackRef = useRef<TrackVisualSnap | null>(null);
  const dissolveSeqRef = useRef(0);
  const dissolveTimerRef = useRef<number | null>(null);

  const [settledCover, setSettledCover] = useState<string>(displayCover);
  const [coverDissolve, setCoverDissolve] = useState<{
    prevUrl: string;
    prevScale: number;
    seq: number;
    fastHd: boolean;
  } | null>(null);
  const settledCoverRef = useRef<string>(displayCover);
  const settledCoverKeyRef = useRef<string>(trackDissolveKey);
  const settledCoverScaleRef = useRef<number>(media.coverFitScale ?? 1.035);
  const coverDissolveSeqRef = useRef(0);
  const coverDissolveTimerRef = useRef<number | null>(null);

  useLayoutEffect(() => {
    const targetUrl = displayCover;
    const targetKey = trackDissolveKey;
    if (targetUrl === settledCoverRef.current) {
      settledCoverKeyRef.current = targetKey;
      settledCoverScaleRef.current = media.coverFitScale ?? 1.035;
      return;
    }

    let cancelled = false;
    const commitCover = (nextUrl: string) => {
      if (cancelled) return;
      const prevUrl = settledCoverRef.current;
      const prevKey = settledCoverKeyRef.current;
      const prevScale = settledCoverScaleRef.current;
      const isTrackSwitch = prevKey !== targetKey;
      const isHdUpgrade =
        !isTrackSwitch && prevUrl.startsWith("data:") && nextUrl.startsWith("http");
      settledCoverRef.current = nextUrl;
      settledCoverKeyRef.current = targetKey;
      settledCoverScaleRef.current = media.coverFitScale ?? 1.035;
      setSettledCover(nextUrl);

      // Single outer mask guarantees 0 shadow flash:
      // - Different track: 260ms cross-dissolve synced with metadata
      // - Same-track SMTC -> pre-decoded HD: whisper-soft 180ms focus-in absorbs any SMTC framing offset cleanly
      if ((isTrackSwitch || isHdUpgrade) && prevUrl && nextUrl && prevUrl !== nextUrl) {
        const nextSeq = ++coverDissolveSeqRef.current;
        setCoverDissolve({ prevUrl, prevScale, seq: nextSeq, fastHd: isHdUpgrade });
        if (coverDissolveTimerRef.current !== null) {
          window.clearTimeout(coverDissolveTimerRef.current);
        }
        coverDissolveTimerRef.current = window.setTimeout(
          () => {
            coverDissolveTimerRef.current = null;
            setCoverDissolve((cur) => (cur && cur.seq === nextSeq ? null : cur));
          },
          isHdUpgrade ? 200 : 280
        );
      }
    };

    if (!targetUrl || targetUrl.startsWith("data:")) {
      commitCover(targetUrl);
      return;
    }

    // Off-screen decode remote HD cover before swapping -> 0 progressive JPEG tear & 0 jitter
    const preImg = new Image();
    preImg.decoding = "async";
    preImg.src = targetUrl;
    const finish = () => commitCover(targetUrl);
    if (typeof preImg.decode === "function") {
      preImg.decode().then(finish, finish);
    } else {
      preImg.onload = finish;
      preImg.onerror = finish;
    }
    return () => {
      cancelled = true;
    };
  }, [displayCover, trackDissolveKey, media.coverFitScale]);

  useLayoutEffect(() => {
    const curSnap: TrackVisualSnap = {
      key: trackDissolveKey,
      coverUrl: settledCoverRef.current,
      coverFitScale: media.coverFitScale ?? 1.035,
      title: media.title,
      artist: media.artist,
      album: media.album,
      compactSubtext,
      isLongTitle,
    };
    const prev = lastCommittedTrackRef.current;
    if (
      prev &&
      prev.key !== trackDissolveKey &&
      prev.title &&
      prev.title !== "等待播放..." &&
      prev.title !== "Waiting..." &&
      media.title &&
      media.title !== "等待播放..." &&
      media.title !== "Waiting..."
    ) {
      const nextSeq = ++dissolveSeqRef.current;
      setTrackDissolve({ prev, seq: nextSeq });
      if (dissolveTimerRef.current !== null) {
        window.clearTimeout(dissolveTimerRef.current);
      }
      dissolveTimerRef.current = window.setTimeout(() => {
        dissolveTimerRef.current = null;
        setTrackDissolve((cur) => (cur && cur.seq === nextSeq ? null : cur));
      }, 280);
    }
    lastCommittedTrackRef.current = curSnap;
  }, [
    trackDissolveKey,
    displayCover,
    media.coverFitScale,
    media.title,
    media.artist,
    media.album,
    compactSubtext,
    isLongTitle,
  ]);

  useEffect(() => {
    return () => {
      if (dissolveTimerRef.current !== null) {
        window.clearTimeout(dissolveTimerRef.current);
      }
      if (coverDissolveTimerRef.current !== null) {
        window.clearTimeout(coverDissolveTimerRef.current);
      }
      if (resizeFadeTimerRef.current !== null) {
        window.clearTimeout(resizeFadeTimerRef.current);
      }
    };
  }, []);

  const renderDissolveCover = (imgClass: string, placeholderClass: string) => {
    const activeUrl = settledCover;
    if (!activeUrl && !coverDissolve?.prevUrl) {
      return <div className={placeholderClass} />;
    }
    const prevCover = coverDissolve?.prevUrl;
    if (coverDissolve && prevCover && prevCover !== activeUrl) {
      return (
        <div className="cover-dissolve-box">
          <img
            src={prevCover}
            alt=""
            aria-hidden="true"
            className={`${imgClass} is-dissolve-base`}
            style={
              {
                "--cover-fit-scale": coverDissolve.prevScale,
              } as React.CSSProperties
            }
            draggable={false}
          />
          {activeUrl ? (
            <img
              key={`cov-${coverDissolve.seq}`}
              src={activeUrl}
              alt={media.title}
              className={`${imgClass} is-dissolve-in ${coverDissolve.fastHd ? "is-hd-focus" : ""}`}
              draggable={false}
            />
          ) : (
            <div className={`${placeholderClass} is-dissolve-in`} />
          )}
        </div>
      );
    }
    return activeUrl ? (
      <img src={activeUrl} alt={media.title} className={imgClass} draggable={false} />
    ) : (
      <div className={placeholderClass} />
    );
  };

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

  // Lyrics Panel (finalized Concentric Acoustic Core 3-mode switcher)
  const renderLyricsBody = (inSideCard = false) => (
    <>
      <div className="drawer-header">
        <div className="drawer-title-group">
          <span className="drawer-title">{t("lyrics", locale)}</span>
          <button
            type="button"
            className="flat-icon-btn compact-cell lyric-mode-btn"
            onClick={cycleLyricMotionMode}
            aria-label={`切换歌词动效（当前：${LYRIC_MOTION_LABELS[lyricMotionMode]}）`}
          >
            <LyricConcentricIcon mode={lyricMotionMode} size={16} />
          </button>
        </div>
        <div className="drawer-header-actions">
          {lyrics.synced && (() => {
            const negActive = lyricOffsetSec < 0;
            const posActive = lyricOffsetSec > 0;
            const negLabel = negActive ? lyricOffsetSec.toFixed(1) : "-0.5";
            const posLabel = posActive ? `+${lyricOffsetSec.toFixed(1)}` : "+0.5";
            return (
              <div className="lyric-offset-group">
                <button
                  type="button"
                  className={`offset-btn ${negActive ? "is-active" : ""}`}
                  onClick={() => setLyricOffsetSec((v) => +(v - 0.5).toFixed(1))}
                  aria-label="歌词提前 0.5 秒"
                >
                  <span className="offset-dissolve-slot">
                    <AnimatePresence mode="sync" initial={false}>
                      <motion.span
                        key={negLabel}
                        className="offset-dissolve-layer"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={PANEL_DISSOLVE_TRANSITION}
                      >
                        {negLabel}
                      </motion.span>
                    </AnimatePresence>
                  </span>
                </button>
                <button
                  type="button"
                  className={`offset-btn ${posActive ? "is-active" : ""}`}
                  onClick={() => setLyricOffsetSec((v) => +(v + 0.5).toFixed(1))}
                  aria-label="歌词延后 0.5 秒"
                >
                  <span className="offset-dissolve-slot">
                    <AnimatePresence mode="sync" initial={false}>
                      <motion.span
                        key={posLabel}
                        className="offset-dissolve-layer"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={PANEL_DISSOLVE_TRANSITION}
                      >
                        {posLabel}
                      </motion.span>
                    </AnimatePresence>
                  </span>
                </button>
              </div>
            );
          })()}
          {inSideCard && (
            <button
              type="button"
              className="flat-icon-btn"
              onClick={() => setSidePanel("none")}
              aria-label="关闭侧栏"
            >
              <X size={14} strokeWidth={2.05} />
            </button>
          )}
        </div>
      </div>

      <SmoothScrollArea
        scrollRef={lyricsScrollRef}
        className={`lyrics-scroll lyrics-clean lyric-scheme-${lyricMotionMode} ${
          inSideCard ? "is-tall" : ""
        }`}
        onWheel={() => pauseLyricsAutoScroll(true)}
        onDragStart={() => {
          isUserDraggingLyricsRef.current = true;
          pauseLyricsAutoScroll(false);
        }}
        onDragEnd={() => {
          isUserDraggingLyricsRef.current = false;
          pauseLyricsAutoScroll(true);
        }}
      >
        {lyrics.loading ? (
          <div className="drawer-empty">{t("loadingLyrics", locale)}</div>
        ) : lyrics.lines.length === 0 ? (
          <div className="drawer-empty drawer-empty-col">
            <span>
              {lyrics.instrumental
                ? t("instrumentalNoLyrics", locale)
                : t("noLyrics", locale)}
            </span>
            {!lyrics.instrumental && (
              <button
                type="button"
                className="flat-icon-btn"
                onClick={onRefreshLyrics}
                aria-label="重试加载歌词"
              >
                <RefreshCw size={inSideCard ? 14 : 12.5} strokeWidth={2.05} />
              </button>
            )}
          </div>
        ) : (
          <div ref={lyricsSheetRef} className="lyrics-sheet">
            {lyrics.lines.map((line, idx) => {
            const isCurrent = idx === activeLyricIdx;
            const rel = activeLyricIdx >= 0 ? idx - activeLyricIdx : 0;
            const absDist = Math.abs(rel);
            const isPast = activeLyricIdx >= 0 && rel < 0;

            // Distance-attenuated opacity per motion style
            let rowOpacity = 1;
            if (!isCurrent && activeLyricIdx >= 0) {
              if (lyricMotionMode === "beam") {
                // High base row opacity so the 0.36 -> 1.00 vertical beam contrast reads vividly
                rowOpacity = absDist === 1 ? 1.0 : absDist === 2 ? 0.68 : 0.44;
              } else if (lyricMotionMode === "wave") {
                rowOpacity = isPast
                  ? absDist === 1
                    ? 0.32
                    : 0.2
                  : absDist === 1
                    ? 0.56
                    : absDist === 2
                      ? 0.38
                      : 0.24;
              } else {
                // Sweep (Karaoke) mode: crisp dim context while current line sweeps white left-to-right
                rowOpacity = isPast
                  ? absDist === 1
                    ? 0.28
                    : 0.16
                  : absDist === 1
                    ? 0.46
                    : absDist === 2
                      ? 0.28
                      : 0.16;
              }
            }

            // Real-time top-to-bottom progress (0..1) for Style 3 (Sweep)
            let sweepPosPct = isPast ? 0 : 100;
            if (lyricMotionMode === "sweep" && isCurrent && lyrics.synced) {
              const startT = line.time_sec;
              const nextT =
                idx + 1 < lyrics.lines.length
                  ? lyrics.lines[idx + 1].time_sec
                  : Math.max(startT + 4, media.durationSec);
              const span = Math.max(0.8, Math.min(12, nextT - startT));
              const effPos = media.positionSec + lyricOffsetSec;
              const prog = Math.max(0.05, Math.min(1, (effPos - startT) / span));
              sweepPosPct = +(100 * (1 - prog)).toFixed(1);
            }

            return (
              <button
                key={`${line.time_sec}-${idx}`}
                ref={isCurrent ? activeLyricRef : null}
                type="button"
                className={`lyric-row ${isCurrent ? "is-current" : ""} ${
                  isPast ? "is-past" : ""
                }`}
                style={
                  {
                    "--lyric-op": rowOpacity,
                    "--sweep-pos": `${sweepPosPct}%`,
                  } as React.CSSProperties
                }
                onClick={() => {
                  if (lyrics.synced) {
                    isUserDraggingLyricsRef.current = false;
                    lyricUserScrollUntilRef.current = 0;
                    if (lyricReturnTimerRef.current !== null) {
                      window.clearTimeout(lyricReturnTimerRef.current);
                      lyricReturnTimerRef.current = null;
                    }
                    onSeek(line.time_sec);
                  }
                }}
              >
                <span className="lyric-line-text">{line.text}</span>
              </button>
            );
          })}
          </div>
        )}
      </SmoothScrollArea>
    </>
  );

  const openArtistAllReleases = (artistId: string, artistName: string) => {
    pushNavHistory();
    setPosterMode(true);
    setDrawer("none");
    setArtistReleasesTarget({ id: artistId, name: artistName });
    setArtistReleasesGroup("album");
    setSidePanel("artist_releases");
    onLoadArtistReleases?.(artistId, "album", false);
  };

  const switchArtistReleasesGroup = (nextGroup: ArtistReleaseGroup) => {
    if (!artistReleasesTarget) return;
    setArtistReleasesGroup(nextGroup);
    onLoadArtistReleases?.(artistReleasesTarget.id, nextGroup, false);
  };

  const toggleArtistReleasesLayout = () => {
    setArtistReleasesLayout((prev) => {
      const next: ReleaseLayoutMode = prev === "grid" ? "list" : "grid";
      saveReleaseLayout(next);
      return next;
    });
  };

  // Queue & Recently Played Panel
  const renderQueueBody = (inSideCard = false) => (
    <>
      <div className="drawer-header">
        <div className="drawer-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={queueTab === "queue"}
            className={`drawer-tab-btn ${queueTab === "queue" ? "is-active" : ""}`}
            onClick={() => {
              setQueueTab("queue");
              if (byokStatus.connected) onRefreshQueue(queue.length > 0);
            }}
          >
            {t("queue", locale)}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={queueTab === "recent"}
            className={`drawer-tab-btn ${queueTab === "recent" ? "is-active" : ""}`}
            onClick={() => {
              setQueueTab("recent");
              if (byokStatus.connected) onLoadRecentlyPlayed(recentTracks.length > 0);
            }}
          >
            {t("recentHistory", locale)}
          </button>
        </div>
        <div className="drawer-header-actions">
          {byokStatus.connected && queueTab === "queue" && onReshuffleQueue && (
            <QueueReshuffleDieButton
              face={queueDieFace}
              size={inSideCard ? 14 : 13.5}
              title={t("reshuffleQueue", locale)}
              shuffleEnabled={media.shuffle}
              onBlockedWhenShuffleOff={() => onShowToast(t("enableShuffleFirstToast", locale))}
              onFaceChange={(nextFace) => {
                setQueueDieFace(nextFace);
                saveDieFace(nextFace);
              }}
              onReshuffle={onReshuffleQueue}
            />
          )}
          {inSideCard && (
            <button
              type="button"
              className="flat-icon-btn"
              onClick={() => setSidePanel("none")}
              aria-label="关闭侧栏"
            >
              <X size={14} strokeWidth={2.05} />
            </button>
          )}
        </div>
      </div>

      {byokStatus.connected ? (
        queueTab === "recent" ? (
          <SmoothScrollArea className="queue-scroll">
            {recentNeedsReauth && (
              <div className="recent-reauth-note">{t("recentNeedReauth", locale)}</div>
            )}
            {recentLoading && keyedRecent.length === 0 ? (
              <div className="drawer-empty">{t("loading", locale)}</div>
            ) : keyedRecent.length === 0 ? (
              <div className="drawer-empty">{t("emptyRecent", locale)}</div>
            ) : (
              <RecentTrackList
                items={keyedRecent}
                activeMenuUri={trackMenu && !trackMenu.playlistId ? trackMenu.trackUri : null}
                onPlayUri={onPlayUri}
                onOpenMenu={stableOpenTrackMenu}
              />
            )}
          </SmoothScrollArea>
        ) : (
          <SmoothScrollArea className="queue-scroll" scrollRef={queueScrollRef}>
            {queueLoading && keyedQueue.length === 0 ? (
              <div className="drawer-empty">{t("loading", locale)}</div>
            ) : keyedQueue.length === 0 ? (
              <div className="drawer-empty">{t("emptyQueue", locale)}</div>
            ) : (
              <QueueTrackList
                items={keyedQueue}
                activeMenuUri={trackMenu && !trackMenu.playlistId ? trackMenu.trackUri : null}
                localTag={t("localTag", locale)}
                cascadeEnter={queueCascadeEnter}
                onPlayTrack={onPlayQueueTrack}
                onOpenMenu={stableOpenTrackMenu}
              />
            )}
          </SmoothScrollArea>
        )
      ) : (
        <SmoothScrollArea className="queue-scroll">
          <div className="byok-card">
            <div className="byok-desc">{t("connectInPlaylistsHint", locale)}</div>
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
              <div className="history-label">{t("recentHistory", locale)}</div>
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
                    <ListGlideText className="queue-title">{item.title}</ListGlideText>
                    <ListGlideText className="queue-artist">{item.artist}</ListGlideText>
                  </div>
                  <span className="queue-dur">{formatTime(item.duration_sec)}</span>
                </div>
              ))}
            </div>
          )}
        </SmoothScrollArea>
      )}
    </>
  );

  const filteredPlaylistTracks = useMemo(() => {
    if (!playlistDetail) return [];
    const norm = (s: string) =>
      s
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[\u2018\u2019'`·.,/\\\-_()[\]{}!?&+]+/g, " ")
        .replace(/\s+/g, " ")
        .trim();
    const qNorm = norm(playlistSearchQuery);
    if (!qNorm) return playlistDetail.tracks;
    const tokens = qNorm.split(" ").filter(Boolean);
    const qCompact = qNorm.replace(/\s+/g, "");

    const scored: Array<{ tr: QueueTrackItem; score: number; idx: number }> = [];
    playlistDetail.tracks.forEach((tr, idx) => {
      const tNorm = norm(tr.title || "");
      const aNorm = norm(tr.artist || "");
      const bNorm = norm(tr.album || "");
      const combined = `${tNorm} ${aNorm} ${bNorm}`;
      const combinedCompact = combined.replace(/\s+/g, "");

      const matched =
        tokens.every((tok) => combined.includes(tok)) ||
        (qCompact.length >= 2 && combinedCompact.includes(qCompact));
      if (!matched) return;

      let score = 10;
      if (tNorm === qNorm) score = 100;
      else if (tNorm.startsWith(qNorm)) score = 85;
      else if (tNorm.includes(qNorm)) score = 70;
      else if (aNorm === qNorm || aNorm.startsWith(qNorm)) score = 60;
      else if (aNorm.includes(qNorm)) score = 50;
      else if (bNorm.startsWith(qNorm)) score = 40;
      else if (bNorm.includes(qNorm)) score = 30;
      scored.push({ tr, score, idx });
    });

    scored.sort((a, b) => b.score - a.score || a.idx - b.idx);
    return scored.map((s) => s.tr);
  }, [playlistDetail, playlistSearchQuery]);

  // Playlists Panel
  const renderPlaylistsBody = (inSideCard = false) => {
    if (playlistDetail) {
      const filteredTracks = filteredPlaylistTracks;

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
                <ArrowLeft size={inSideCard ? 14 : 12.5} strokeWidth={2.05} />
              </button>
              <ListGlideText className="drawer-title">{playlistDetail.name}</ListGlideText>
            </div>
            <div className="drawer-header-actions">
              <button
                type="button"
                className={`flat-icon-btn ${playlistSearchOpen ? "is-active" : ""}`}
                onClick={() => {
                  setPlaylistSearchOpen((v) => {
                    if (v) {
                      setPlaylistSearchQuery("");
                      setInputFocused(false);
                    }
                    return !v;
                  });
                }}
                aria-label="搜索歌单内曲目"
              >
                <Search size={inSideCard ? 14 : 12.5} strokeWidth={2.05} />
              </button>
              <button
                type="button"
                className="flat-icon-btn"
                onClick={() =>
                  onLoadPlaylistDetail(
                    playlistDetail.id,
                    { name: playlistDetail.name, cover_url: playlistDetail.cover_url },
                    true
                  )
                }
                aria-label={t("refreshPlaylists", locale)}
              >
                <RefreshCw size={inSideCard ? 14 : 12.5} strokeWidth={2.05} className={playlistDetailLoading ? "spin" : ""} />
              </button>
              {inSideCard && (
                <button
                  type="button"
                  className="flat-icon-btn"
                  onClick={() => setSidePanel("none")}
                  aria-label="关闭侧栏"
                >
                  <X size={14} strokeWidth={2.05} />
                </button>
              )}
            </div>
          </div>

          <div className="gpu-search-stage">
            <div className={`gpu-search-bar-slot ${playlistSearchOpen ? "is-open" : ""}`}>
              <div className="playlist-search-bar">
                <Search size={11.5} className="playlist-search-icon" />
                <input
                  type="text"
                  value={playlistSearchQuery}
                  tabIndex={playlistSearchOpen ? 0 : -1}
                  onChange={(e) => setPlaylistSearchQuery(e.target.value)}
                  onFocus={() => setInputFocused(true)}
                  onBlur={() => setInputFocused(false)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      setPlaylistSearchQuery("");
                      setPlaylistSearchOpen(false);
                      setInputFocused(false);
                    }
                  }}
                  placeholder={t("searchPlaylistPlaceholder", locale)}
                  className="playlist-search-input"
                />
                {playlistSearchQuery && (
                  <button
                    type="button"
                    className="flat-icon-btn compact-cell"
                    onClick={() => setPlaylistSearchQuery("")}
                    aria-label="清空搜索"
                  >
                    <X size={11} />
                  </button>
                )}
              </div>
            </div>

            <div className={`gpu-search-list-wrap ${playlistSearchOpen ? "is-shifted" : ""}`}>
              <div className="panel-dissolve-stage">
                <AnimatePresence mode="sync" initial={false}>
                  <motion.div
                    key={
                      playlistSearchOpen && playlistSearchQuery.trim().length > 0
                        ? "pl-search-results"
                        : "pl-track-list"
                    }
                    className="panel-dissolve-layer"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={PANEL_DISSOLVE_TRANSITION}
                  >
                    <SmoothScrollArea className="queue-scroll">
                      {playlistDetailLoading ? (
                        <div className="drawer-empty">{t("loadingTracks", locale)}</div>
                      ) : playlistDetail.tracks.length === 0 ? (
                        <div className="drawer-empty">
                          {playlistDetail.id.startsWith("37i9d")
                            ? t("editorialTracksHint", locale)
                            : t("emptyPlaylistTracks", locale)}
                        </div>
                      ) : filteredTracks.length === 0 ? (
                        <div className="drawer-empty">{t("noMatchingTracks", locale)}</div>
                      ) : (
                        <PlaylistDetailTrackList
                          tracks={filteredTracks}
                          playlistId={playlistDetail.id}
                          playlistUri={playlistDetail.uri}
                          activeMenuTrackId={
                            trackMenu && trackMenu.playlistId === playlistDetail.id
                              ? trackMenu.trackId
                              : null
                          }
                          localTag={t("localTag", locale)}
                          onPlayTrack={stablePlayPlaylistTrack}
                          onOpenMenu={stableOpenTrackMenu}
                        />
                      )}
                    </SmoothScrollArea>
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>
          </div>
        </>
      );
    }

    const hasCatalogQuery = catalogSearchOpen && catalogSearchQuery.trim().length > 0;
    const hasAnySearchHit =
      Boolean(searchResults) &&
      (searchResults!.tracks.length > 0 ||
        searchResults!.artists.length > 0 ||
        searchResults!.albums.length > 0);

    return (
      <>
        <div className="drawer-header">
          <div className="drawer-title-group">
            <span className="drawer-title">{t("playlists", locale)}</span>
            {byokStatus.connected && (
              <button
                type="button"
                className="flat-icon-btn"
                onClick={() => onLoadPlaylists(false, true)}
                aria-label={t("refreshPlaylists", locale)}
              >
                <RefreshCw size={inSideCard ? 14 : 12.5} strokeWidth={2.05} className={playlistsLoading ? "spin" : ""} />
              </button>
            )}
          </div>
          <div className="drawer-header-actions">
            {byokStatus.connected && (
              <button
                type="button"
                className={`flat-icon-btn ${catalogSearchOpen ? "is-active" : ""}`}
                onClick={() => {
                  setCatalogSearchOpen((v) => {
                    if (v) {
                      setCatalogSearchQuery("");
                      setInputFocused(false);
                      onClearSearch();
                    } else {
                      if (shortcutBarOpen) {
                        setShortcutBarOpen(false);
                        setShortcutLinkInput("");
                      }
                      if (editingPlaylist) setEditingPlaylist(null);
                    }
                    return !v;
                  });
                }}
                aria-label="搜索曲库"
              >
                <Search size={inSideCard ? 14 : 12.5} strokeWidth={2.05} />
              </button>
            )}
            {byokStatus.connected && (
              <button
                type="button"
                className={`flat-icon-btn ${shortcutBarOpen ? "is-active" : ""}`}
                onClick={() => {
                  setShortcutBarOpen((v) => {
                    if (v) {
                      setShortcutLinkInput("");
                      setInputFocused(false);
                    } else {
                      if (catalogSearchOpen) {
                        setCatalogSearchOpen(false);
                        setCatalogSearchQuery("");
                        onClearSearch();
                      }
                      if (editingPlaylist) setEditingPlaylist(null);
                    }
                    return !v;
                  });
                }}
                aria-label="粘贴歌单链接快捷播放"
              >
                <Link2 size={inSideCard ? 14 : 12.5} strokeWidth={2.05} />
              </button>
            )}
            {inSideCard && (
              <button
                type="button"
                className="flat-icon-btn"
                onClick={() => setSidePanel("none")}
                aria-label="关闭侧栏"
              >
                <X size={14} strokeWidth={2.05} />
              </button>
            )}
          </div>
        </div>

        <div className="gpu-search-stage">
          <div
            className={`gpu-search-bar-slot is-form ${
              editingPlaylist && byokStatus.connected ? "is-open" : ""
            }`}
          >
            <div className="create-pl-form">
              <div className="create-pl-row">
                <input
                  type="text"
                  value={editingPlaylist?.name ?? ""}
                  tabIndex={editingPlaylist ? 0 : -1}
                  onChange={(e) =>
                    setEditingPlaylist((prev) => (prev ? { ...prev, name: e.target.value } : prev))
                  }
                  onFocus={() => setInputFocused(true)}
                  onBlur={() => setInputFocused(false)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void handleEditPlaylistSubmit();
                    } else if (e.key === "Escape") {
                      setEditingPlaylist(null);
                      setInputFocused(false);
                    }
                  }}
                  placeholder={t("newPlaylistName", locale)}
                  className="byok-input"
                />
                <button
                  type="button"
                  className="flat-icon-btn"
                  tabIndex={editingPlaylist ? 0 : -1}
                  onClick={() =>
                    setEditingPlaylist((prev) =>
                      prev ? { ...prev, isPublic: !prev.isPublic } : prev
                    )
                  }
                  aria-label={editingPlaylist?.isPublic ? "公开歌单" : "私密歌单"}
                >
                  {editingPlaylist?.isPublic ? <Globe size={13} /> : <Lock size={13} />}
                </button>
                <button
                  type="button"
                  tabIndex={editingPlaylist ? 0 : -1}
                  disabled={editPlSubmitting || !editingPlaylist?.name.trim()}
                  className="byok-connect-btn"
                  onClick={() => void handleEditPlaylistSubmit()}
                  aria-label="保存歌单修改"
                >
                  <Check size={13} />
                </button>
                <button
                  type="button"
                  tabIndex={editingPlaylist ? 0 : -1}
                  className="flat-icon-btn compact-cell"
                  onClick={() => {
                    setEditingPlaylist(null);
                    setInputFocused(false);
                  }}
                  aria-label={t("confirmCancel", locale)}
                >
                  <X size={11.5} />
                </button>
              </div>
              <input
                type="text"
                value={editingPlaylist?.description ?? ""}
                tabIndex={editingPlaylist ? 0 : -1}
                onChange={(e) =>
                  setEditingPlaylist((prev) =>
                    prev ? { ...prev, description: e.target.value } : prev
                  )
                }
                onFocus={() => setInputFocused(true)}
                onBlur={() => setInputFocused(false)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void handleEditPlaylistSubmit();
                  } else if (e.key === "Escape") {
                    setEditingPlaylist(null);
                    setInputFocused(false);
                  }
                }}
                placeholder={t("newPlaylistDesc", locale)}
                className="byok-input is-sub"
              />
            </div>
          </div>

          <div className={`gpu-search-bar-slot ${shortcutBarOpen && byokStatus.connected ? "is-open" : ""}`}>
            <div className="create-pl-row">
              <input
                type="text"
                value={shortcutLinkInput}
                tabIndex={shortcutBarOpen ? 0 : -1}
                onChange={(e) => setShortcutLinkInput(e.target.value)}
                onFocus={() => setInputFocused(true)}
                onBlur={() => setInputFocused(false)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void handleAddPlaylistShortcut();
                  } else if (e.key === "Escape") {
                    setShortcutLinkInput("");
                    setShortcutBarOpen(false);
                    setInputFocused(false);
                  }
                }}
                placeholder={t("playlistLinkPlaceholder", locale)}
                className="byok-input"
              />
              <button
                type="button"
                className="byok-connect-btn"
                disabled={shortcutSubmitting || !shortcutLinkInput.trim()}
                onClick={() => void handleAddPlaylistShortcut()}
                aria-label="确认添加外部歌单"
              >
                <Check size={13} />
              </button>
            </div>
          </div>

          <div className={`gpu-search-bar-slot ${catalogSearchOpen && byokStatus.connected ? "is-open" : ""}`}>
            <div className="playlist-search-bar">
              <Search size={11.5} className="playlist-search-icon" />
              <input
                type="text"
                value={catalogSearchQuery}
                tabIndex={catalogSearchOpen ? 0 : -1}
                onChange={(e) => setCatalogSearchQuery(e.target.value)}
                onFocus={() => setInputFocused(true)}
                onBlur={() => setInputFocused(false)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    setCatalogSearchQuery("");
                    setCatalogSearchOpen(false);
                    setInputFocused(false);
                    onClearSearch();
                  }
                }}
                placeholder={t("searchCatalogPlaceholder", locale)}
                className="playlist-search-input"
              />
              {catalogSearchQuery && (
                <button
                  type="button"
                  className="flat-icon-btn compact-cell"
                  onClick={() => {
                    setCatalogSearchQuery("");
                    onClearSearch();
                  }}
                  aria-label="清空搜索"
                >
                  <X size={11} />
                </button>
              )}
            </div>
          </div>

          <div
            className={`gpu-search-list-wrap ${
              byokStatus.connected && editingPlaylist
                ? "is-shifted-form"
                : byokStatus.connected && (catalogSearchOpen || shortcutBarOpen)
                  ? "is-shifted"
                  : ""
            }`}
          >
            <div className="panel-dissolve-stage">
              <AnimatePresence mode="sync" initial={false}>
                <motion.div
                  key={!byokStatus.connected ? "lib-byok" : hasCatalogQuery ? "lib-search" : "lib-home"}
                  className="panel-dissolve-layer"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={PANEL_DISSOLVE_TRANSITION}
                >
                  <SmoothScrollArea className="queue-scroll">
          {!byokStatus.connected ? (
            <div className="byok-card">
              <div className="byok-desc">{t("connectInPlaylistsHint", locale)}</div>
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
          ) : hasCatalogQuery ? (
            <div className="catalog-search-results">
              <div className="catalog-tabs" role="tablist">
                {(
                  [
                    {
                      id: "tracks",
                      label: t("searchTracksTitle", locale),
                      count: searchResults?.tracks.length,
                    },
                    {
                      id: "artists",
                      label: t("searchArtistsTitle", locale),
                      count: searchResults?.artists.length,
                    },
                    {
                      id: "albums",
                      label: t("searchAlbumsTitle", locale),
                      count: searchResults?.albums.length,
                    },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={searchTab === tab.id}
                    className={`catalog-tab-btn ${searchTab === tab.id ? "is-active" : ""}`}
                    onClick={() => setSearchTab(tab.id)}
                  >
                    <span>{tab.label}</span>
                    {tab.count !== undefined && (
                      <span className="catalog-tab-count">{tab.count}</span>
                    )}
                  </button>
                ))}
              </div>

              {searchLoading && !searchResults ? (
                <div className="drawer-empty">{t("searchingCatalog", locale)}</div>
              ) : !hasAnySearchHit ? (
                <div className="drawer-empty">{t("noMatchingTracks", locale)}</div>
              ) : searchTab === "tracks" ? (
                searchResults!.tracks.length === 0 ? (
                  <div className="drawer-empty">{t("noMatchingTracks", locale)}</div>
                ) : (
                  <div className="catalog-section">
                    {searchResults!.tracks.map((tr, idx) => {
                      const trUri = tr.uri || (tr.id ? `spotify:track:${tr.id}` : "");
                      return (
                        <div key={tr.id} className="queue-item is-cover-play-only">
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
                                onPlayUri(trUri, buildOrderedQueueUris(searchResults!.tracks, idx));
                              }}
                              aria-label={`播放 ${tr.title}`}
                            >
                              <Play size={13} fill="currentColor" style={{ marginLeft: 1 }} />
                            </button>
                          </div>
                          <div className="queue-meta">
                            <ListGlideText className="queue-title">{tr.title}</ListGlideText>
                            <ListGlideText className="queue-artist">{tr.artist}</ListGlideText>
                          </div>
                          {!tr.is_local && trUri && (
                            <button
                              type="button"
                              className={`row-more-btn ${
                                trackMenu && !trackMenu.playlistId && trackMenu.trackUri === trUri
                                  ? "is-open"
                                  : ""
                              }`}
                              onClick={(e) => openTrackMenu(e, tr)}
                              aria-label="更多操作"
                            >
                              <MoreHorizontal size={14} strokeWidth={2.1} />
                            </button>
                          )}
                          <span className="queue-dur">{formatTime(tr.duration_sec)}</span>
                        </div>
                      );
                    })}
                  </div>
                )
              ) : searchTab === "artists" ? (
                searchResults!.artists.length === 0 ? (
                  <div className="drawer-empty">{t("noMatchingTracks", locale)}</div>
                ) : (
                  <div className="search-artist-list">
                    {searchResults!.artists.map((ar) => (
                      <button
                        key={ar.id}
                        type="button"
                        className="search-artist-row"
                        onClick={() => openPosterSide("artist", undefined, ar.id, ar.name, false, true)}
                      >
                        {ar.image_url ? (
                          <img src={ar.image_url} alt={ar.name} className="search-artist-avatar" loading="lazy" />
                        ) : (
                          <div className="search-artist-avatar queue-cover-empty" />
                        )}
                        <ListGlideText className="search-artist-name">{ar.name}</ListGlideText>
                      </button>
                    ))}
                  </div>
                )
              ) : searchResults!.albums.length === 0 ? (
                <div className="drawer-empty">{t("noMatchingTracks", locale)}</div>
              ) : inSideCard ? (
                <div className="release-grid is-search-albums">
                  {searchResults!.albums.map((alb) => (
                    <button
                      key={alb.id}
                      type="button"
                      className="release-card"
                      onClick={() => openPosterSide("album", alb.id, undefined, undefined, false, true)}
                    >
                      <div className="release-cover-wrap">
                        {alb.cover_url ? (
                          <img src={alb.cover_url} alt={alb.name} className="release-cover" loading="lazy" />
                        ) : (
                          <div className="release-cover queue-cover-empty" />
                        )}
                      </div>
                      <ListGlideText className="release-name">{alb.name}</ListGlideText>
                      <div className="release-year">{alb.release_date.slice(0, 4)}</div>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="catalog-section">
                  {searchResults!.albums.map((alb) => (
                    <button
                      key={alb.id}
                      type="button"
                      className="search-album-row"
                      onClick={() => openPosterSide("album", alb.id, undefined, undefined, false, true)}
                    >
                      {alb.cover_url ? (
                        <img src={alb.cover_url} alt={alb.name} className="search-album-cover" loading="lazy" />
                      ) : (
                        <div className="search-album-cover queue-cover-empty" />
                      )}
                      <div className="queue-meta">
                        <ListGlideText className="queue-title">{alb.name}</ListGlideText>
                        <div className="queue-artist">{alb.release_date.slice(0, 4)}</div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : playlistsLoading && playlists.length === 0 ? (
            <div className="drawer-empty">{t("loadingPlaylists", locale)}</div>
          ) : playlists.length === 0 ? (
            <div className="drawer-empty">{t("emptyPlaylists", locale)}</div>
          ) : inSideCard ? (
            <>
              <div ref={libraryListRef} className="release-grid">
                {sortedPlaylists.map((pl) => (
                  <div
                    key={pl.id}
                    data-flip-key={pl.id}
                    className="release-card"
                    onClick={() => onLoadPlaylistDetail(pl.id)}
                  >
                    <div className="release-cover-wrap">
                      {pl.id === "__liked__" ? (
                        <div className="release-cover liked-songs-cover">
                          <Heart size={30} strokeWidth={1.9} fill="currentColor" />
                        </div>
                      ) : pl.cover_url ? (
                        <img src={pl.cover_url} alt={pl.name} className="release-cover" decoding="async" />
                      ) : (
                        <div className="release-cover queue-cover-empty" />
                      )}
                      {pl.id !== "__liked__" && (
                        <button
                          type="button"
                          className={`shortcut-remove-btn ${
                            shortcutMenu?.kind === "library" && shortcutMenu.id === pl.id
                              ? "is-open"
                              : ""
                          }`}
                          onClick={(e) => openLibraryPlaylistMenu(e, pl)}
                          aria-label="更多操作"
                        >
                          <MoreHorizontal size={12} strokeWidth={2.2} />
                        </button>
                      )}
                      <button
                        type="button"
                        className="playlist-grid-play-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          e.currentTarget.blur();
                          recordPlaylistPlay(pl.id);
                          onPlayContext(pl.uri);
                        }}
                        aria-label={`播放歌单 ${pl.name}`}
                      >
                        <Play size={14} fill="currentColor" style={{ marginLeft: 1.5 }} />
                      </button>
                    </div>
                    <ListGlideText className="release-name">
                      {pl.id === "__liked__" ? t("likedSongs", locale) : pl.name}
                    </ListGlideText>
                    <div className="release-year">{formatTrackCount(pl.track_count, locale)}</div>
                  </div>
                ))}
              </div>
              {playlistShortcuts.length > 0 && (
                <div className="shortcut-section">
                  <div className="shortcut-section-label">{t("playlistShortcutsTitle", locale)}</div>
                  <div className="release-grid">
                    {playlistShortcuts.map((sc) => (
                      <div
                        key={sc.id}
                        className="release-card is-shortcut"
                        onClick={() =>
                          onLoadPlaylistDetail(sc.id, { name: sc.name, cover_url: sc.cover_url })
                        }
                      >
                        <div className="release-cover-wrap">
                          {sc.cover_url ? (
                            <img src={sc.cover_url} alt={sc.name} className="release-cover" decoding="async" />
                          ) : (
                            <div className="release-cover shortcut-cover-placeholder">
                              <Link2 size={24} strokeWidth={1.9} />
                            </div>
                          )}
                          <button
                            type="button"
                            className={`shortcut-remove-btn ${shortcutMenu?.id === sc.id ? "is-open" : ""}`}
                            onClick={(e) => openShortcutMenu(e, sc)}
                            aria-label="更多操作"
                          >
                            <MoreHorizontal size={12} strokeWidth={2.2} />
                          </button>
                          <button
                            type="button"
                            className="playlist-grid-play-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              e.currentTarget.blur();
                              onPlayContext(sc.uri);
                            }}
                            aria-label={`播放快捷歌单 ${sc.name}`}
                          >
                            <Play size={14} fill="currentColor" style={{ marginLeft: 1.5 }} />
                          </button>
                        </div>
                        <ListGlideText className="release-name">{sc.name}</ListGlideText>
                        <div className="release-year">
                          {sc.track_count && sc.track_count > 0
                            ? formatTrackCount(sc.track_count, locale)
                            : t("playlistShortcutTag", locale)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div ref={libraryListRef} className="playlist-list-compact">
              {sortedPlaylists.map((pl) => (
                <div
                  key={pl.id}
                  data-flip-key={pl.id}
                  className="queue-item is-playable"
                  onClick={() => onLoadPlaylistDetail(pl.id)}
                >
                  <div className="queue-cover-wrap is-playlist">
                    {pl.id === "__liked__" ? (
                      <div className="queue-cover liked-songs-cover is-sm">
                        <Heart size={15} strokeWidth={2.1} fill="currentColor" />
                      </div>
                    ) : pl.cover_url ? (
                      <img src={pl.cover_url} alt={pl.name} className="queue-cover" decoding="async" />
                    ) : (
                      <div className="queue-cover queue-cover-empty" />
                    )}
                    <button
                      type="button"
                      className="queue-cover-play"
                      onClick={(e) => {
                        e.stopPropagation();
                        e.currentTarget.blur();
                        recordPlaylistPlay(pl.id);
                        onPlayContext(pl.uri);
                      }}
                      aria-label={`播放歌单 ${pl.name}`}
                    >
                      <Play size={14} fill="currentColor" style={{ marginLeft: 1 }} />
                    </button>
                  </div>
                  <div className="queue-meta">
                    <ListGlideText className="queue-title">
                      {pl.id === "__liked__" ? t("likedSongs", locale) : pl.name}
                    </ListGlideText>
                    <ListGlideText className="queue-artist">{pl.owner || "Spotify"}</ListGlideText>
                  </div>
                  {pl.id !== "__liked__" && (
                    <button
                      type="button"
                      className={`row-more-btn ${
                        shortcutMenu?.kind === "library" && shortcutMenu.id === pl.id
                          ? "is-open"
                          : ""
                      }`}
                      onClick={(e) => openLibraryPlaylistMenu(e, pl)}
                      aria-label="更多操作"
                    >
                      <MoreHorizontal size={13} strokeWidth={2.15} />
                    </button>
                  )}
                  <span className="queue-dur">{formatTrackCount(pl.track_count, locale)}</span>
                </div>
              ))}
              {playlistShortcuts.length > 0 && (
                <>
                  <div className="shortcut-section-label is-compact">
                    {t("playlistShortcutsTitle", locale)}
                  </div>
                  {playlistShortcuts.map((sc) => (
                    <div
                      key={sc.id}
                      className="queue-item is-playable is-shortcut-row"
                      onClick={() =>
                        onLoadPlaylistDetail(sc.id, { name: sc.name, cover_url: sc.cover_url })
                      }
                    >
                      <div className="queue-cover-wrap is-playlist">
                        {sc.cover_url ? (
                          <img src={sc.cover_url} alt={sc.name} className="queue-cover" loading="lazy" />
                        ) : (
                          <div className="queue-cover shortcut-cover-placeholder is-sm">
                            <Link2 size={13} strokeWidth={2.1} />
                          </div>
                        )}
                        <button
                          type="button"
                          className="queue-cover-play"
                          onClick={(e) => {
                            e.stopPropagation();
                            e.currentTarget.blur();
                            onPlayContext(sc.uri);
                          }}
                          aria-label={`播放快捷歌单 ${sc.name}`}
                        >
                          <Play size={14} fill="currentColor" style={{ marginLeft: 1 }} />
                        </button>
                      </div>
                      <div className="queue-meta">
                        <ListGlideText className="queue-title">{sc.name}</ListGlideText>
                        <ListGlideText className="queue-artist">
                          {sc.track_count && sc.track_count > 0 ? "Spotify" : t("playlistShortcutTag", locale)}
                        </ListGlideText>
                      </div>
                      <button
                        type="button"
                        className={`row-more-btn ${
                          shortcutMenu?.id === sc.id ? "is-open" : ""
                        }`}
                        onClick={(e) => openShortcutMenu(e, sc)}
                        aria-label="更多操作"
                      >
                        <MoreHorizontal size={14} strokeWidth={2.1} />
                      </button>
                      <span className="queue-dur">
                        {sc.track_count && sc.track_count > 0
                          ? formatTrackCount(sc.track_count, locale)
                          : t("playlistShortcutTag", locale)}
                      </span>
                    </div>
                  ))}
                </>
              )}
            </div>
          )}
                  </SmoothScrollArea>
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </div>
      </>
    );
  };

  // Connect Devices Switcher Panel
  const renderDevicesBody = (inSideCard = false) => (
    <>
      <div className="drawer-header">
        <span className="drawer-title">{t("devices", locale)}</span>
        <div className="drawer-header-actions">
          {byokStatus.connected && (
            <button
              type="button"
              className="flat-icon-btn"
              onClick={onLoadDevices}
              aria-label={t("refreshDevices", locale)}
            >
              <RefreshCw size={inSideCard ? 14 : 12.5} strokeWidth={2.05} />
            </button>
          )}
          {inSideCard && (
            <button
              type="button"
              className="flat-icon-btn"
              onClick={() => setSidePanel("none")}
              aria-label="关闭侧栏"
            >
              <X size={14} strokeWidth={2.05} />
            </button>
          )}
        </div>
      </div>

      <SmoothScrollArea className="queue-scroll">
        {!byokStatus.connected ? (
          <div className="drawer-empty">{t("connectInQueueHint", locale)}</div>
        ) : devicesLoading && devices.length === 0 ? (
          <div className="drawer-empty">{t("scanningDevices", locale)}</div>
        ) : devices.length === 0 ? (
          <div className="drawer-empty">{t("noDevices", locale)}</div>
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
                <span className="device-type">{formatDeviceType(d.device_type, locale)}</span>
              </span>
              {d.is_active && <span className="device-active-dot" />}
            </button>
          ))
        )}
      </SmoothScrollArea>
    </>
  );

  // Add Current Track to Playlist Picker Panel (with inline Create Playlist `+` button)
  const renderAddToPlaylistBody = (inSideCard = false) => (
    <>
      <div className="drawer-header">
        <div className="playlist-detail-head-left">
          {navStack.length > 0 && (
            <button
              type="button"
              className="flat-icon-btn"
              onClick={handleNavBack}
              aria-label={t("backLabel", locale)}
            >
              <ArrowLeft size={inSideCard ? 14 : 12.5} strokeWidth={2.05} />
            </button>
          )}
          <span className="drawer-title">
            {addSheetMode === "remove"
              ? t("menuRemoveFromPlaylist", locale)
              : t("addToPlaylist", locale)}
          </span>
        </div>
        <div className="drawer-header-actions">
          {byokStatus.connected && (
            <button
              type="button"
              className={`flat-icon-btn ${creatingPlaylist ? "is-active" : ""}`}
              onClick={() => setCreatingPlaylist((v) => !v)}
              aria-label="新建歌单"
            >
              <Plus size={inSideCard ? 14 : 12.5} strokeWidth={2.05} />
            </button>
          )}
          {inSideCard && (
            <button
              type="button"
              className="flat-icon-btn"
              onClick={() => setSidePanel("none")}
              aria-label="关闭侧栏"
            >
              <X size={14} strokeWidth={2.05} />
            </button>
          )}
        </div>
      </div>

      <div className="gpu-search-stage">
        <div
          className={`gpu-search-bar-slot is-form ${
            creatingPlaylist && byokStatus.connected ? "is-open" : ""
          }`}
        >
          <div className="create-pl-form">
            <div className="create-pl-row">
              <input
                type="text"
                value={newPlName}
                tabIndex={creatingPlaylist ? 0 : -1}
                onChange={(e) => setNewPlName(e.target.value)}
                onFocus={() => setInputFocused(true)}
                onBlur={() => setInputFocused(false)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void handleCreatePlaylistSubmit();
                }}
                placeholder={t("newPlaylistName", locale)}
                className="byok-input"
              />
              <button
                type="button"
                className="flat-icon-btn"
                tabIndex={creatingPlaylist ? 0 : -1}
                onClick={() => setNewPlPublic((v) => !v)}
                aria-label={newPlPublic ? "公开歌单" : "私密歌单"}
              >
                {newPlPublic ? <Globe size={13} /> : <Lock size={13} />}
              </button>
              <button
                type="button"
                tabIndex={creatingPlaylist ? 0 : -1}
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
              tabIndex={creatingPlaylist ? 0 : -1}
              onChange={(e) => setNewPlDesc(e.target.value)}
              onFocus={() => setInputFocused(true)}
              onBlur={() => setInputFocused(false)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void handleCreatePlaylistSubmit();
              }}
              placeholder={t("newPlaylistDesc", locale)}
              className="byok-input is-sub"
            />
          </div>
        </div>

        <div
          className={`gpu-search-list-wrap ${
            creatingPlaylist && byokStatus.connected ? "is-shifted-form" : ""
          }`}
        >
          <SmoothScrollArea className="queue-scroll">
            {!byokStatus.connected ? (
              <div className="drawer-empty">{t("connectInQueueHint", locale)}</div>
            ) : playlistsLoading && playlists.length === 0 ? (
              <div className="drawer-empty">{t("loadingPlaylists", locale)}</div>
            ) : writableSortedPlaylists.length === 0 ? (
              <div className="drawer-empty">{t("emptyWritablePlaylists", locale)}</div>
            ) : (
              writableSortedPlaylists.map((pl) => {
                const isLikedRow = pl.id === "__liked__";
                const isChecked = isLikedRow ? addTargetLiked : Boolean(checkedPlaylists[pl.id]);
                return (
                  <div
                    key={pl.id}
                    className={`queue-item is-playable ${membershipLoading ? "is-syncing" : ""}`}
                    onClick={() => {
                      if (membershipLoading) return;
                      void handleAddToPlaylistClick(pl);
                    }}
                  >
                    <div className="queue-cover-wrap">
                      {isLikedRow ? (
                        <div className="queue-cover liked-songs-cover is-sm">
                          <Heart size={14} strokeWidth={2.1} fill="currentColor" />
                        </div>
                      ) : pl.cover_url ? (
                        <img src={pl.cover_url} alt={pl.name} className="queue-cover" />
                      ) : (
                        <div className="queue-cover queue-cover-empty" />
                      )}
                    </div>
                    <div className="queue-meta">
                      <ListGlideText className="queue-title">
                        {isLikedRow ? t("likedSongs", locale) : pl.name}
                      </ListGlideText>
                      <div className="queue-artist">{formatTrackCount(pl.track_count, locale)}</div>
                    </div>
                    <span
                      className={`add-pl-indicator ${isChecked ? "is-done" : ""} ${
                        membershipLoading ? "is-syncing" : ""
                      }`}
                    >
                      {isChecked ? (
                        <CymicCheckCircleIcon size={14} />
                      ) : (
                        <CirclePlus size={14} strokeWidth={2.15} />
                      )}
                    </span>
                  </div>
                );
              })
            )}
          </SmoothScrollArea>
        </div>
      </div>
    </>
  );

  // Shared top-left Back (`←`) & top-right Close (`×`) chrome for Artist & Album detail pages
  // Pixel-locked at top: 14px, left: 14px, right: 14px — exact match with `.side-panel-inner` headers!
  const renderSideDetailChrome = (overPhoto: boolean) => (
    <div className={`side-detail-chrome ${overPhoto ? "is-over-photo" : ""}`}>
      {navStack.length > 0 && (
        <button
          type="button"
          className={overPhoto ? "overlay-icon-btn" : "flat-icon-btn"}
          onClick={handleNavBack}
          aria-label={t("backLabel", locale)}
        >
          <ArrowLeft size={14} strokeWidth={2.05} />
        </button>
      )}
      <button
        type="button"
        className={`${overPhoto ? "overlay-icon-btn" : "flat-icon-btn"} is-chrome-close`}
        onClick={() => setSidePanel("none")}
        aria-label="关闭侧栏"
      >
        <X size={14} strokeWidth={2.05} />
      </button>
    </div>
  );

  // Artist Page Side Card
  const renderArtistSideCard = () => (
    <div className="side-detail-frame">
      {renderSideDetailChrome(true)}
      <SmoothScrollArea className="side-panel-scroll">
        {artistLoading && !artistDetail ? (
          <div className="drawer-empty">{t("loadingArtist", locale)}</div>
        ) : !artistDetail ? (
          <div className="drawer-empty">{t("noArtist", locale)}</div>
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
                {(() => {
                  const parts = formatMonthlyListenersParts(artistDetail.monthly_listeners, locale);
                  if (parts) {
                    return (
                      <div className="artist-listeners">
                        {parts.prefix && <span>{parts.prefix}</span>}
                        <span className="artist-listeners-num">{parts.num}</span>
                        {parts.suffix && <span>{parts.suffix}</span>}
                      </div>
                    );
                  }
                  return artistDetail.genres.length > 0 ? (
                    <div className="artist-genres">{artistDetail.genres.join(" · ")}</div>
                  ) : null;
                })()}
              </div>
            </div>

            {artistDetail.top_tracks.length > 0 && (() => {
              const primaryTracks = artistDetail.top_tracks.slice(0, 5);
              const extraTracks = artistDetail.top_tracks.slice(5, 10);
              const renderArtistTrackRow = (tr: QueueTrackItem, idx: number) => {
                const trUri = tr.uri || (tr.id ? `spotify:track:${tr.id}` : "");
                return (
                  <div
                    key={`${tr.id}-${idx}`}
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
                          onPlayUri(trUri, buildOrderedQueueUris(artistDetail.top_tracks, idx));
                        }}
                        aria-label={`播放 ${tr.title}`}
                      >
                        <Play size={13} fill="currentColor" style={{ marginLeft: 1 }} />
                      </button>
                    </div>
                    <div className="queue-meta">
                      <ListGlideText className="queue-title">{tr.title}</ListGlideText>
                      <ListGlideText className="queue-artist">
                        {((tr.artists && tr.artists.length > 1) ||
                          (tr.artist && tr.artist.includes(","))) &&
                        tr.artist
                          ? tr.album
                            ? `${tr.artist} · ${tr.album}`
                            : tr.artist
                          : tr.album}
                      </ListGlideText>
                    </div>
                    {byokStatus.connected && trUri && (
                      <button
                        type="button"
                        className={`row-more-btn ${
                          trackMenu && !trackMenu.playlistId && trackMenu.trackUri === trUri
                            ? "is-open"
                            : ""
                        }`}
                        onClick={(e) => {
                          const otherArtists = (tr.artists ?? []).filter(
                            (a) => a.id && a.id !== artistDetail.id
                          );
                          openTrackMenu(e, {
                            ...tr,
                            // Omit current artist; preserve all featuring collaborators for quick jump
                            artist_id:
                              otherArtists[0]?.id ||
                              (tr.artist_id && tr.artist_id !== artistDetail.id
                                ? tr.artist_id
                                : ""),
                            artists: otherArtists,
                          });
                        }}
                        aria-label="更多操作"
                      >
                        <MoreHorizontal size={14} strokeWidth={2.1} />
                      </button>
                    )}
                    <span className="queue-dur">{formatTime(tr.duration_sec)}</span>
                  </div>
                );
              };

              return (
                <div className="side-section">
                  <div className="side-section-header">
                    <div className="side-section-title">
                      <span>{t("topTracks", locale)}</span>
                      <span className="side-section-count">{artistDetail.top_tracks.length}</span>
                    </div>
                  </div>
                  {primaryTracks.map((tr, i) => renderArtistTrackRow(tr, i))}
                  {extraTracks.length > 0 && (
                    <>
                      <div
                        className={`top-tracks-extra-wrap ${
                          artistTopTracksExpanded ? "is-open" : ""
                        }`}
                        aria-hidden={!artistTopTracksExpanded}
                      >
                        <div className="top-tracks-extra-inner">
                          {extraTracks.map((tr, i) => renderArtistTrackRow(tr, i + 5))}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="side-section-expand-btn"
                        onClick={() => setArtistTopTracksExpanded((v) => !v)}
                        aria-expanded={artistTopTracksExpanded}
                      >
                        {artistTopTracksExpanded ? t("showLess", locale) : t("showMore", locale)}
                      </button>
                    </>
                  )}
                </div>
              );
            })()}

            {artistDetail.releases.length > 0 && (
              <div className="side-section">
                <div className="side-section-header">
                  <div className="side-section-title">{t("albumsAndSingles", locale)}</div>
                  {onLoadArtistReleases && (
                    <button
                      type="button"
                      className="side-section-more-btn"
                      onClick={() => openArtistAllReleases(artistDetail.id, artistDetail.name)}
                    >
                      <span>{t("seeAll", locale)}</span>
                      <ChevronRight size={12} strokeWidth={2.2} />
                    </button>
                  )}
                </div>
                <div className="release-grid">
                  {artistDetail.releases.slice(0, 6).map((rel) => (
                    <button
                      key={rel.id}
                      type="button"
                      className="release-card"
                      onClick={() => openPosterSide("album", rel.id, undefined, undefined, false, true)}
                    >
                      <div className="release-cover-wrap">
                        {rel.cover_url ? (
                          <img
                            src={rel.cover_url}
                            alt={rel.name}
                            className="release-cover"
                            loading="lazy"
                          />
                        ) : (
                          <div className="release-cover queue-cover-empty" />
                        )}
                      </div>
                      <ListGlideText className="release-name">{rel.name}</ListGlideText>
                      <div className="release-year">{rel.release_date.slice(0, 4)}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </SmoothScrollArea>
    </div>
  );

  // Artist All Releases Secondary Page (Paginated Albums / Singles, Year-Desc, Grid / List Toggle)
  const renderArtistReleasesSideCard = () => {
    const activeData =
      artistReleases &&
      artistReleasesTarget &&
      artistReleases.artistId === artistReleasesTarget.id &&
      artistReleases.group === artistReleasesGroup
        ? artistReleases
        : null;
    const items = activeData?.items ?? [];
    const hasMore = Boolean(activeData?.hasMore);
    const totalCount = activeData?.total ?? 0;
    const targetToggleMode: ReleaseLayoutMode = artistReleasesLayout === "grid" ? "list" : "grid";

    return (
      <div className="side-panel-inner">
        <div className="drawer-header">
          <div className="drawer-title-group">
            {navStack.length > 0 && (
              <button
                type="button"
                className="flat-icon-btn"
                onClick={handleNavBack}
                aria-label={t("backLabel", locale)}
              >
                <ArrowLeft size={14} strokeWidth={2.05} />
              </button>
            )}
            <span className="drawer-title">{t("allReleases", locale)}</span>
          </div>
          <div className="drawer-header-actions">
            <button
              type="button"
              className="flat-icon-btn"
              onClick={toggleArtistReleasesLayout}
              title={
                targetToggleMode === "list"
                  ? t("switchToList", locale)
                  : t("switchToGrid", locale)
              }
              aria-label={
                targetToggleMode === "list"
                  ? t("switchToList", locale)
                  : t("switchToGrid", locale)
              }
            >
              <ReleaseLayoutIcon targetMode={targetToggleMode} size={14} />
            </button>
            <button
              type="button"
              className="flat-icon-btn"
              onClick={() => setSidePanel("none")}
              aria-label="关闭侧栏"
            >
              <X size={14} strokeWidth={2.05} />
            </button>
          </div>
        </div>

        <div className="catalog-tabs releases-filter-tabs" role="tablist">
          {(
            [
              { id: "album", label: t("releaseTabAlbums", locale) },
              { id: "single", label: t("releaseTabSingles", locale) },
            ] as const
          ).map((tab) => {
            const isActive = artistReleasesGroup === tab.id;
            const showCount = isActive && activeData && (!artistReleasesLoading || totalCount > 0);
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                className={`catalog-tab-btn ${isActive ? "is-active" : ""}`}
                onClick={() => switchArtistReleasesGroup(tab.id)}
              >
                <span>{tab.label}</span>
                {showCount && <span className="catalog-tab-count">{totalCount}</span>}
              </button>
            );
          })}
        </div>

        <SmoothScrollArea className="releases-scroll">
          {artistReleasesLoading && items.length === 0 ? (
            <div className="drawer-empty">{t("loading", locale)}</div>
          ) : items.length === 0 ? (
            <div className="drawer-empty">{t("emptyReleases", locale)}</div>
          ) : artistReleasesLayout === "grid" ? (
            <div className="release-grid releases-page-grid">
              {items.map((rel) => (
                <button
                  key={rel.id}
                  type="button"
                  className="release-card"
                  onClick={() => openPosterSide("album", rel.id, undefined, undefined, false, true)}
                >
                  <div className="release-cover-wrap">
                    {rel.cover_url ? (
                      <img
                        src={rel.cover_url}
                        alt={rel.name}
                        className="release-cover"
                        loading="lazy"
                      />
                    ) : (
                      <div className="release-cover queue-cover-empty" />
                    )}
                  </div>
                  <ListGlideText className="release-name">{rel.name}</ListGlideText>
                  <div className="release-year">{rel.release_date.slice(0, 4)}</div>
                </button>
              ))}
            </div>
          ) : (
            <div className="releases-list">
              {items.map((rel) => {
                const year = rel.release_date.slice(0, 4);
                const metaParts = [
                  year,
                  rel.total_tracks ? formatTrackCount(rel.total_tracks, locale) : "",
                ].filter(Boolean);
                return (
                  <button
                    key={rel.id}
                    type="button"
                    className="queue-item release-list-row"
                    onClick={() =>
                      openPosterSide("album", rel.id, undefined, undefined, false, true)
                    }
                  >
                    <div className="queue-cover-wrap">
                      {rel.cover_url ? (
                        <img
                          src={rel.cover_url}
                          alt={rel.name}
                          className="queue-cover"
                          loading="lazy"
                        />
                      ) : (
                        <div className="queue-cover queue-cover-empty" />
                      )}
                    </div>
                    <div className="queue-meta">
                      <ListGlideText className="queue-title">{rel.name}</ListGlideText>
                      <div className="queue-artist">{metaParts.join(" · ")}</div>
                    </div>
                    <ChevronRight size={13} strokeWidth={2} className="release-row-chevron" />
                  </button>
                );
              })}
            </div>
          )}

          {hasMore && artistReleasesTarget && (
            <div className="releases-load-more-wrap">
              <button
                type="button"
                className="releases-load-more-btn"
                disabled={artistReleasesLoading}
                onClick={() =>
                  onLoadArtistReleases?.(artistReleasesTarget.id, artistReleasesGroup, true)
                }
              >
                {artistReleasesLoading ? t("loadingMore", locale) : t("loadMore", locale)}
              </button>
            </div>
          )}
        </SmoothScrollArea>
      </div>
    );
  };

  // Album Page Side Card
  const renderAlbumSideCard = () => (
    <div className="side-detail-frame">
      {renderSideDetailChrome(false)}
      <SmoothScrollArea className="side-panel-scroll">
        {albumLoading && !albumDetail ? (
          <div className="drawer-empty">{t("loadingAlbum", locale)}</div>
        ) : !albumDetail ? (
          <div className="drawer-empty">{t("noAlbum", locale)}</div>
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
                <button
                  type="button"
                  className="album-side-artist-btn"
                  onClick={() =>
                    openPosterSide(
                      "artist",
                      undefined,
                      albumDetail.artist_id || undefined,
                      albumDetail.artist,
                      false,
                      true
                    )
                  }
                  aria-label={`${t("menuViewArtist", locale)} ${albumDetail.artist}`}
                >
                  <span>{albumDetail.artist}</span>
                </button>
                <div className="album-side-stats">
                  <span>
                    {albumDetail.release_date.slice(0, 4)} ·{" "}
                    {formatTrackCount(albumDetail.total_tracks, locale)}
                  </span>
                </div>
              </div>
            </div>

            <div className="side-section">
              {albumDetail.tracks.map((tr, idx) => {
                const trUri = tr.uri || (tr.id ? `spotify:track:${tr.id}` : "");
                return (
                  <div
                    key={`${tr.id}-${idx}`}
                    className="album-track-row"
                  >
                    <button
                      type="button"
                      className="track-num-wrap track-num-play-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        onPlayAlbumTrack(albumDetail.uri, idx);
                      }}
                      aria-label={`播放 ${tr.title}`}
                    >
                      <span className="track-num">{tr.track_number}</span>
                      <Play size={11} fill="currentColor" className="track-num-play" />
                    </button>
                    <div className="queue-meta">
                      <ListGlideText className="queue-title">{tr.title}</ListGlideText>
                      {tr.artist && tr.artist !== albumDetail.artist && (
                        <ListGlideText className="queue-artist">{tr.artist}</ListGlideText>
                      )}
                    </div>
                    {byokStatus.connected && trUri && (
                      <button
                        type="button"
                        className={`row-more-btn ${
                          trackMenu && !trackMenu.playlistId && trackMenu.trackUri === trUri
                            ? "is-open"
                            : ""
                        }`}
                        onClick={(e) =>
                          openTrackMenu(e, {
                            id: tr.id,
                            uri: trUri,
                            title: tr.title,
                            artist: tr.artist || albumDetail.artist,
                            artist_id: tr.artists?.[0]?.id || albumDetail.artist_id || undefined,
                            artists: tr.artists,
                            album: albumDetail.name,
                            // Omit redundant "View Album" since user is already inside this album
                            album_id: undefined,
                            cover_url: albumDetail.cover_url,
                            duration_sec: tr.duration_sec,
                          })
                        }
                        aria-label="更多操作"
                      >
                        <MoreHorizontal size={14} strokeWidth={2.1} />
                      </button>
                    )}
                    <span className="queue-dur">{formatTime(tr.duration_sec)}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </SmoothScrollArea>
    </div>
  );

  const sidePanelDissolveKey =
    renderedSidePanel === "playlists"
      ? playlistDetail
        ? `playlists-detail-${playlistDetail.id}`
        : "playlists-list"
      : renderedSidePanel === "queue"
        ? `queue-${queueTab}`
        : renderedSidePanel === "artist"
          ? `artist-${artistDetail?.id ?? "loading"}`
          : renderedSidePanel === "artist_releases"
            ? `artist-releases-${artistReleasesTarget?.id ?? "loading"}-${artistReleasesGroup}`
            : renderedSidePanel === "album"
              ? `album-${albumDetail?.id ?? "loading"}`
              : renderedSidePanel;

  const compactDrawerDissolveKey =
    renderedDrawer === "playlists"
      ? playlistDetail
        ? `playlists-detail-${playlistDetail.id}`
        : "playlists-list"
      : renderedDrawer === "queue"
        ? `queue-${queueTab}`
        : renderedDrawer;

  const renderToastOverlay = (anchorSidePanel = false) => {
    const confirmOpen = Boolean(confirmAction);
    const isVisible = Boolean(toast) && !confirmOpen;
    const displayText = toast ?? lastToastRef.current;
    const isErr = Boolean(displayText && isErrorToastMessage(displayText));
    const confirmMsg = confirmAction?.message ?? lastConfirmMsgRef.current;
    return (
      <div
        className={`island-toast-anchor ${anchorSidePanel ? "is-side-anchored" : ""}`}
        aria-live="polite"
      >
        <div
          className={`island-toast ${isVisible ? "is-visible" : ""} ${isErr ? "is-error" : ""}`}
          role={isErr ? "alert" : "status"}
          aria-hidden={!isVisible}
          data-no-ripple="true"
          onClick={isVisible ? onClearToast : undefined}
        >
          <div className="track-menu-glow" aria-hidden="true" />
          <div className="track-menu-grain" aria-hidden="true" />
          <span className="island-toast-text">{displayText}</span>
        </div>

        <div
          className={`island-confirm-card ${confirmOpen ? "is-visible" : ""}`}
          role="alertdialog"
          aria-hidden={!confirmOpen}
          data-no-ripple="true"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="track-menu-glow" aria-hidden="true" />
          <div className="track-menu-grain" aria-hidden="true" />
          <div className="island-confirm-inner">
            <span className="island-confirm-text">{confirmMsg}</span>
            <div className="island-confirm-actions">
              <button
                type="button"
                className="island-confirm-cancel"
                tabIndex={confirmOpen ? 0 : -1}
                onClick={() => setConfirmAction(null)}
              >
                {t("confirmCancel", locale)}
              </button>
              <button
                type="button"
                className="island-confirm-ok"
                tabIndex={confirmOpen ? 0 : -1}
                onClick={() => {
                  const action = confirmAction;
                  setConfirmAction(null);
                  if (action) void action.onConfirm();
                }}
              >
                {t("confirmOk", locale)}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <motion.div
      ref={shellRef}
      className={`island-shell ${isTauri ? "is-tauri-overlay" : ""} ${
        isRightDocked ? "is-right-docked" : ""
      } ${shellAnchorClasses}`}
      onDragStart={(e) => e.preventDefault()}
      onMouseEnter={handleMouseEnter}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      onPointerDownCapture={handleShellPointerDownCapture}
      onPointerUpCapture={handleShellPointerUpCapture}
      onPointerCancelCapture={() => {
        rippleTapRef.current = null;
      }}
      onPointerDown={handleShellPointerDown}
      onPointerMove={handleShellPointerMove}
      onPointerUp={handleShellPointerUp}
      onPointerCancel={() => {
        const st = shellDragRef.current;
        shellDragRef.current = null;
        isDraggingRef.current = false;
        if (st?.moved && isTauri) {
          reboundPendingRef.current = true;
          setSnapTick((n) => n + 1);
          void import("@tauri-apps/api/core").then(({ invoke }) =>
            invoke("set_island_dragging", { dragging: false }).catch(() => {})
          );
        }
      }}
      style={
        {
          x: xMV,
          ...(isTauri ? { y: yMV } : {}),
          width: wMV,
          height: hMV,
          borderRadius: rMV,
          scale: visScaleMV,
          opacity: visOpacityMV,
          transformOrigin: visTransformOrigin,
          pointerEvents: visible ? "auto" : "none",
          "--accent-1": primaryColor,
          "--accent-2": secondaryColor,
          "--accent-3": media.palette[2],
          "--cover-fit-scale": media.coverFitScale ?? 1.025,
          "--ui-scale": effectiveScale,
        } as MotionStyle
      }
    >
      <FluidAmbientCanvas
        palette={media.palette}
        spectrumRef={spectrumRef}
        intensity={
          isPoster || effectiveMode === "expanded"
            ? 0.72
            : effectiveMode === "compact"
              ? 0.38
              : 0.14
        }
        surfaceMode={isPoster || effectiveMode === "expanded" ? "card" : "pill"}
        isPlaying={visible && media.isPlaying}
        waterEnabled={visible && liquidActive}
        dropQueueRef={dropQueueRef}
        dropSignal={dropSignal}
      />

      <div className="island-grain" aria-hidden="true" />

      <WaterRefractFilter
        enabled={visible && liquidActive}
        width={dims.width}
        height={dims.height}
        bleed={14}
        waveQueueRef={refractQueueRef}
        waveSignal={dropSignal}
        targetRef={refractStageRef}
      />

      <div ref={refractStageRef} className="island-refract-stage">
        <div className="island-content">
        <AnimatePresence mode="sync" initial={false}>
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

          {effectiveMode === "compact" && isSideDocked && (
            <motion.div
              key="compact-side"
              className="island-compact-side"
              variants={directionalMorphVariants}
              initial="initial"
              animate="animate"
              exit="exit"
            >
              <div
                data-pill-expand-zone="true"
                className={`compact-side-cover-wrap ${media.isPlaying ? "" : "is-paused"}`}
              >
                {renderDissolveCover("compact-cover", "compact-cover-placeholder")}
              </div>

              <MiniSpectrum
                spectrumRef={spectrumRef}
                palette={media.palette}
                spectrumGradient={media.spectrumGradient}
                isPlaying={visible && media.isPlaying && !media.muted}
              />
            </motion.div>
          )}

          {effectiveMode === "compact" && !isSideDocked && (
            <motion.div
              key="compact"
              className="island-compact"
              variants={directionalMorphVariants}
              initial="initial"
              animate="animate"
              exit="exit"
            >
              <div
                data-pill-expand-zone="true"
                className={`compact-cover-wrap ${media.isPlaying ? "" : "is-paused"}`}
              >
                {renderDissolveCover("compact-cover", "compact-cover-placeholder")}
              </div>

              <div className="track-meta-dissolve-host is-compact">
                {trackDissolve && (
                  <div
                    key={`cmp-out-${trackDissolve.seq}`}
                    className="compact-meta track-meta-layer is-dissolve-out"
                    aria-hidden="true"
                  >
                    <div
                      className={`compact-title track-meta-clip ${
                        trackDissolve.prev.isLongTitle ? "is-long" : ""
                      }`}
                    >
                      {trackDissolve.prev.title}
                    </div>
                    <div className="compact-sub track-meta-clip">
                      {trackDissolve.prev.compactSubtext}
                    </div>
                  </div>
                )}
                <div
                  key={trackDissolve ? `cmp-in-${trackDissolve.seq}` : "cmp-cur"}
                  className={`compact-meta track-meta-layer ${
                    trackDissolve ? "is-dissolve-in" : ""
                  }`}
                >
                  <HoverGlideText
                    text={media.title}
                    className={`compact-title ${isLongTitle ? "is-long" : ""}`}
                  />
                  <HoverGlideText text={compactSubtext} className="compact-sub" />
                </div>
              </div>

              <MiniSpectrum
                spectrumRef={spectrumRef}
                palette={media.palette}
                spectrumGradient={media.spectrumGradient}
                isPlaying={visible && media.isPlaying && !media.muted}
                bars={7}
              />
            </motion.div>
          )}

          {/* Full-Bleed 1:1 Poster Card + Optional Right/Left Side Panel */}
          {isPoster && (
            <motion.div
              key="poster-layout"
              className={`poster-shell-row ${posterSideOpen ? "has-side-panel" : ""} ${
                posterUnfoldLeft ? "is-dock-right" : ""
              } ${promoPreset?.instantGeometry ? "is-instant-geo" : ""}`}
              style={
                effectiveScale !== 1
                  ? ({
                      minWidth: 300,
                      height: 494,
                      zoom: effectiveScale,
                    } as MotionStyle)
                  : undefined
              }
              variants={MORPH_CONTENT_VARIANTS}
              initial="initial"
              animate="animate"
              exit="exit"
            >
              <div ref={posterCardRef} className="island-poster">
                <div className="poster-hero">
                  <div className="poster-hero-mask">
                    <div className="poster-hero-main">
                      <div className="poster-hero-zoom">
                        {renderDissolveCover("poster-hero-img", "poster-hero-placeholder")}
                      </div>
                    </div>
                  </div>
                  <div className="poster-hero-fade" />

                  <div
                    className="poster-top-controls"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <span
                      className={`poster-mono-logo ${
                        media.coverCorners?.topLeft.shield ? "is-shielded" : ""
                      }`}
                      style={
                        media.coverCorners?.topLeft
                          ? {
                              color: media.coverCorners.topLeft.color,
                              filter: media.coverCorners.topLeft.shadow,
                            }
                          : undefined
                      }
                    >
                      <MonochromePlatformLogo
                        sourceApp={media.sourceApp}
                        size={media.coverCorners?.topLeft.shield ? 15 : 17}
                      />
                    </span>

                    <div
                      className={`poster-top-right ${
                        media.coverCorners?.topRight.shield ? "is-shielded" : ""
                      }`}
                      style={
                        media.coverCorners?.topRight
                          ? ({
                              "--corner-ink": media.coverCorners.topRight.color,
                              "--corner-shadow": media.coverCorners.topRight.shadow,
                            } as React.CSSProperties)
                          : undefined
                      }
                    >
                      <button
                        type="button"
                        className={`overlay-icon-btn ${pinned ? "is-active" : ""}`}
                        onClick={() => setPinned((v) => !v)}
                        aria-label={pinned ? "取消钉住位置" : "钉住当前位置"}
                      >
                        <Pin size={14} strokeWidth={2.05} fill={pinned ? "currentColor" : "none"} />
                      </button>
                      <button
                        type="button"
                        className="overlay-icon-btn"
                        data-no-ripple="true"
                        onClick={togglePosterMode}
                        aria-label="返回标准浮岛"
                      >
                        <Minimize2 size={14} strokeWidth={2.05} />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Poster Deck: Left 3-line text stack | Right strict vertical [Heart] + [+] top-aligned with title */}
                <div className="poster-deck">
                  <div className="poster-meta-header">
                    <div className="track-meta-dissolve-host">
                      {trackDissolve && (
                        <div
                          key={`pst-out-${trackDissolve.seq}`}
                          className="poster-text-stack track-meta-layer is-dissolve-out"
                          aria-hidden="true"
                        >
                          <div
                            className={`poster-title track-meta-clip ${
                              trackDissolve.prev.isLongTitle ? "is-long" : ""
                            }`}
                          >
                            {trackDissolve.prev.title}
                          </div>
                          <div className="poster-artist-link track-meta-clip">
                            {trackDissolve.prev.artist}
                          </div>
                          {trackDissolve.prev.album && (
                            <div className="poster-album-link track-meta-clip">
                              {trackDissolve.prev.album}
                            </div>
                          )}
                        </div>
                      )}
                      <div
                        key={trackDissolve ? `pst-in-${trackDissolve.seq}` : "pst-cur"}
                        className={`poster-text-stack track-meta-layer ${
                          trackDissolve ? "is-dissolve-in" : ""
                        }`}
                      >
                        <HoverGlideText
                          text={media.title}
                          className={`poster-title ${isLongTitle ? "is-long" : ""}`}
                        />
                        <HoverGlideArtists
                          artists={media.artists}
                          fallbackText={media.artist}
                          className={`poster-artist-link ${isShowingCurrentArtist ? "is-active" : ""}`}
                          activeArtistId={sidePanel === "artist" ? artistDetail?.id ?? null : null}
                          onSelectArtist={(ar) => {
                            openPosterSide("artist", undefined, ar.id, ar.name, false, sidePanel !== "none");
                          }}
                          onFallbackClick={(e) => {
                            e.stopPropagation();
                            openPosterSide("artist");
                          }}
                        />
                        {media.album && (
                          <HoverGlideText
                            text={media.album}
                            className={`poster-album-link ${isShowingCurrentAlbum ? "is-active" : ""}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              openPosterSide("album");
                            }}
                          />
                        )}
                      </div>
                    </div>

                    <div className="poster-right-stack">
                      <button
                        type="button"
                        className={`flat-icon-btn ${
                          sidePanel === "add_playlist" ? "is-active" : ""
                        }`}
                        onClick={() => openPosterSide("add_playlist")}
                        aria-label="加入歌单"
                      >
                        <CirclePlus size={16} strokeWidth={2.05} />
                      </button>
                    </div>
                  </div>

                  <SmoothProgressBar
                    positionSec={media.positionSec}
                    durationSec={media.durationSec}
                    isPlaying={media.isPlaying}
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
                        className={`flat-icon-btn panel-trigger-btn ${sidePanel === "lyrics" ? "is-active" : ""}`}
                        onClick={() => openPosterSide("lyrics")}
                        aria-label="歌词"
                      >
                        <LyricsIcon size={15} />
                      </button>
                      <button
                        type="button"
                        className={`flat-icon-btn panel-trigger-btn ${sidePanel === "queue" ? "is-active" : ""}`}
                        onClick={() => openPosterSide("queue")}
                        aria-label="队列"
                      >
                        <ListMusic size={15} strokeWidth={1.95} />
                      </button>
                      <button
                        type="button"
                        className={`flat-icon-btn panel-trigger-btn ${sidePanel === "playlists" ? "is-active" : ""}`}
                        onClick={() => openPosterSide("playlists")}
                        aria-label="曲库"
                      >
                        <Library size={15} strokeWidth={1.95} />
                      </button>
                    </div>

                    <div className="poster-mini-vol">
                      <button
                        type="button"
                        className={`flat-icon-btn panel-trigger-btn ${
                          sidePanel === "devices" ? "is-active" : ""
                        }`}
                        onClick={() => openPosterSide("devices")}
                        aria-label="切换播放设备"
                      >
                        {isPhoneDeviceActive ? (
                          <Smartphone size={15} strokeWidth={1.95} />
                        ) : (
                          <MonitorSpeaker size={15} strokeWidth={1.95} />
                        )}
                      </button>
                      <button
                        type="button"
                        className="volume-btn"
                        onClick={onToggleMute}
                        aria-label={media.muted ? "取消静音" : "静音"}
                      >
                        {media.muted || media.volume <= 0.01 ? (
                          <VolumeX size={15} strokeWidth={1.95} />
                        ) : (
                          <Volume2 size={15} strokeWidth={1.95} />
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

              <AnimatePresence custom={posterUnfoldLeft ? 328 : -328}>
                {posterSideOpen && (
                  <motion.div
                    ref={posterSidePanelRef}
                    key="poster-side-shell"
                    className="poster-side-clip"
                    custom={posterUnfoldLeft ? 328 : -328}
                    initial={promoPreset?.instantGeometry ? false : "initial"}
                    animate="animate"
                    exit="exit"
                    variants={DRAWER_CLIP_VARIANTS}
                  >
                    <motion.div
                      className="poster-side-panel"
                      custom={posterUnfoldLeft ? 328 : -328}
                      variants={POSTER_DRAWER_SLIDE_VARIANTS}
                    >
                      <div className="panel-dissolve-stage">
                        <AnimatePresence mode="sync" initial={false}>
                          <motion.div
                            key={sidePanelDissolveKey}
                            className="panel-dissolve-layer"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={PANEL_DISSOLVE_TRANSITION}
                          >
                            {renderedSidePanel === "lyrics" && (
                              <div className="side-panel-inner">{renderLyricsBody(true)}</div>
                            )}
                            {renderedSidePanel === "queue" && (
                              <div className="side-panel-inner">{renderQueueBody(true)}</div>
                            )}
                            {renderedSidePanel === "playlists" && (
                              <div className="side-panel-inner">{renderPlaylistsBody(true)}</div>
                            )}
                            {renderedSidePanel === "devices" && (
                              <div className="side-panel-inner">{renderDevicesBody(true)}</div>
                            )}
                            {renderedSidePanel === "add_playlist" && (
                              <div className="side-panel-inner">{renderAddToPlaylistBody(true)}</div>
                            )}
                            {renderedSidePanel === "artist" && renderArtistSideCard()}
                            {renderedSidePanel === "artist_releases" && renderArtistReleasesSideCard()}
                            {renderedSidePanel === "album" && renderAlbumSideCard()}
                          </motion.div>
                        </AnimatePresence>
                      </div>
                    </motion.div>
                  </motion.div>
                )}
              </AnimatePresence>

              {renderToastOverlay(posterSideOpen)}
            </motion.div>
          )}

          {/* Standard Expanded Dynamic Island with strict 2x2 top-right matrix & symmetric bottom bar */}
          {effectiveMode === "expanded" && !isPoster && (
            <motion.div
              key="expanded"
              className={`island-expanded ${keepDrawerLayout ? "has-drawer" : ""}`}
              style={
                effectiveScale !== 1
                  ? ({
                      width: baseDims.width,
                      height: keepDrawerLayout ? 468 : baseDims.height,
                      zoom: effectiveScale,
                    } as MotionStyle)
                  : undefined
              }
              variants={directionalMorphVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              onPointerMove={(e) => {
                if (
                  spectrumBtnVisible &&
                  spectrumBtnTimerRef.current === null &&
                  e.target instanceof Element &&
                  !e.target.closest(".expanded-spectrum-wrap, .spectrum-style-btn")
                ) {
                  scheduleHideSpectrumBtn(1600);
                }
              }}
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
                    {renderDissolveCover("expanded-cover", "expanded-cover-placeholder")}
                    <span
                      className={`cover-mono-corner ${
                        media.coverCorners?.bottomLeft.shield ? "is-shielded" : ""
                      }`}
                      style={
                        media.coverCorners?.bottomLeft
                          ? {
                              color: media.coverCorners.bottomLeft.color,
                              filter: media.coverCorners.bottomLeft.shadow,
                            }
                          : undefined
                      }
                      aria-hidden="true"
                    >
                      <MonochromePlatformLogo
                        sourceApp={media.sourceApp}
                        size={media.coverCorners?.bottomLeft.shield ? 11 : 13}
                      />
                    </span>
                    <span className="cover-expand-hint" aria-hidden="true">
                      <Maximize2 size={11} />
                    </span>
                  </motion.button>

                  {/* 3-line stack (Title / Artist / Album) matching 56px cover height, zero double truncation */}
                  <div className="track-meta-dissolve-host">
                    {trackDissolve && (
                      <div
                        key={`exp-out-${trackDissolve.seq}`}
                        className="expanded-meta-grid track-meta-layer is-dissolve-out"
                        aria-hidden="true"
                      >
                        <div
                          className={`expanded-title track-meta-clip ${
                            trackDissolve.prev.isLongTitle ? "is-long" : ""
                          }`}
                        >
                          {trackDissolve.prev.title}
                        </div>
                        <div className="expanded-artist-link track-meta-clip">
                          {trackDissolve.prev.artist}
                        </div>
                        {trackDissolve.prev.album && (
                          <div className="expanded-album-link track-meta-clip">
                            {trackDissolve.prev.album}
                          </div>
                        )}
                      </div>
                    )}
                    <div
                      key={trackDissolve ? `exp-in-${trackDissolve.seq}` : "exp-cur"}
                      className={`expanded-meta-grid track-meta-layer ${
                        trackDissolve ? "is-dissolve-in" : ""
                      }`}
                    >
                      <HoverGlideText
                        text={media.title}
                        className={`expanded-title ${isLongTitle ? "is-long" : ""}`}
                      />
                      <HoverGlideArtists
                        artists={media.artists}
                        fallbackText={media.artist}
                        className="expanded-artist-link"
                        activeArtistId={null}
                        onSelectArtist={(ar) => {
                          openPosterSide("artist", undefined, ar.id, ar.name, false, false);
                        }}
                        onFallbackClick={(e) => {
                          e.stopPropagation();
                          openPosterSide("artist");
                        }}
                      />
                      {media.album && (
                        <HoverGlideText
                          text={media.album}
                          className="expanded-album-link"
                          onClick={(e) => {
                            e.stopPropagation();
                            openPosterSide("album");
                          }}
                        />
                      )}
                    </div>
                  </div>

                  {/* Top UI layer: Spectrum Switcher (woken ONLY by spectrum hover, left of Pin) + Window Pin | Bottom Track layer: Add */}
                  <div className="expanded-header-rail">
                    <div className="expanded-rail-top">
                      <button
                        type="button"
                        className={`spectrum-style-btn ${spectrumBtnVisible ? "is-visible" : ""}`}
                        onMouseEnter={wakeSpectrumBtn}
                        onMouseLeave={() => scheduleHideSpectrumBtn(480)}
                        onClick={(e) => {
                          e.stopPropagation();
                          wakeSpectrumBtn();
                          onCycleSpectrumStyle();
                        }}
                        onFocus={wakeSpectrumBtn}
                        onBlur={() => scheduleHideSpectrumBtn(360)}
                        aria-label="切换频谱形态"
                      >
                        <SpectrumStyleIcon mode={spectrumStyle} size={13.5} />
                      </button>
                      <button
                        type="button"
                        className={`flat-icon-btn expanded-rail-pin ${pinned ? "is-active" : ""}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setPinned((v) => !v);
                        }}
                        aria-label={pinned ? "取消钉住位置与展开" : "钉住位置并保持展开"}
                      >
                        <Pin size={13.5} strokeWidth={2.15} fill={pinned ? "currentColor" : "none"} />
                      </button>
                    </div>
                    <button
                      type="button"
                      className={`flat-icon-btn expanded-rail-add ${
                        drawer === "add_playlist" ? "is-active" : ""
                      }`}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleCompactDrawer("add_playlist");
                      }}
                      aria-label={t("addToPlaylist", locale)}
                    >
                      <CirclePlus size={14.5} strokeWidth={2.1} />
                    </button>
                  </div>
                </div>

                <div
                  className="expanded-spectrum-wrap"
                  onMouseEnter={wakeSpectrumBtn}
                  onMouseLeave={() => scheduleHideSpectrumBtn(1600)}
                >
                  <ExpandedSpectrum
                    spectrumRef={spectrumRef}
                    palette={media.palette}
                    styleMode={spectrumStyle}
                    isPlaying={visible && media.isPlaying && !media.muted}
                  />
                </div>

                <SmoothProgressBar
                  positionSec={media.positionSec}
                  durationSec={media.durationSec}
                  isPlaying={media.isPlaying}
                  showRemaining={showRemaining}
                  onToggleRemaining={() => setShowRemaining((v) => !v)}
                  onSeek={onSeek}
                />

                {/* Symmetric Bottom Bar: Left (98px) [Lyrics][Queue][Playlists] | Center 5-btn Transport | Right (98px) [Device][Mute][Vol] */}
                <div className="controls-row">
                  <div className="left-utility-group">
                    <button
                      type="button"
                      className={`flat-icon-btn compact-cell panel-trigger-btn ${drawer === "lyrics" ? "is-active" : ""}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleCompactDrawer("lyrics");
                      }}
                      aria-label="歌词"
                    >
                      <LyricsIcon size={13.5} />
                    </button>
                    <button
                      type="button"
                      className={`flat-icon-btn compact-cell panel-trigger-btn ${drawer === "queue" ? "is-active" : ""}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleCompactDrawer("queue");
                      }}
                      aria-label="队列"
                    >
                      <ListMusic size={13.5} strokeWidth={1.95} />
                    </button>
                    <button
                      type="button"
                      className={`flat-icon-btn compact-cell panel-trigger-btn ${
                        drawer === "playlists" ? "is-active" : ""
                      }`}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleCompactDrawer("playlists");
                      }}
                      aria-label="曲库"
                    >
                      <Library size={13.5} strokeWidth={1.95} />
                    </button>
                  </div>

                  {renderTransportControls("md")}

                  <div className="volume-group">
                    <button
                      type="button"
                      className={`flat-icon-btn compact-cell panel-trigger-btn ${
                        drawer === "devices" ? "is-active" : ""
                      }`}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleCompactDrawer("devices");
                      }}
                      aria-label="切换播放设备"
                    >
                      {isPhoneDeviceActive ? (
                        <Smartphone size={13.5} strokeWidth={1.95} />
                      ) : (
                        <MonitorSpeaker size={13.5} strokeWidth={1.95} />
                      )}
                    </button>
                    <button
                      type="button"
                      className="volume-btn"
                      onClick={onToggleMute}
                      aria-label={media.muted ? "取消静音" : "静音"}
                    >
                      {media.muted || media.volume <= 0.01 ? (
                        <VolumeX size={13.5} strokeWidth={1.95} />
                      ) : (
                        <Volume2 size={13.5} strokeWidth={1.95} />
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

              {renderToastOverlay()}

              <AnimatePresence>
                {drawer !== "none" && (
                  <motion.div
                    key="compact-drawer-shell"
                    className="compact-drawer-clip"
                    initial={promoPreset?.instantGeometry ? false : "initial"}
                    animate="animate"
                    exit="exit"
                    variants={DRAWER_CLIP_VARIANTS}
                  >
                    <motion.div
                      className="island-drawer"
                      variants={COMPACT_DRAWER_SLIDE_VARIANTS}
                    >
                      <div className="panel-dissolve-stage">
                        <AnimatePresence mode="sync" initial={false}>
                          <motion.div
                            key={compactDrawerDissolveKey}
                            className="panel-dissolve-layer"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={PANEL_DISSOLVE_TRANSITION}
                          >
                            {renderedDrawer === "lyrics" && renderLyricsBody(false)}
                            {renderedDrawer === "queue" && renderQueueBody(false)}
                            {renderedDrawer === "playlists" && renderPlaylistsBody(false)}
                            {renderedDrawer === "devices" && renderDevicesBody(false)}
                            {renderedDrawer === "add_playlist" && renderAddToPlaylistBody(false)}
                          </motion.div>
                        </AnimatePresence>
                      </div>
                    </motion.div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          )}
        </AnimatePresence>
        </div>
      </div>

      {/* Bottom-right single-corner aspect-ratio-locked resize handle (0.75x ~ 1.25x, double-click resets) */}
      {effectiveMode === "expanded" && (
        <div
          className={`island-resize-handle ${isPoster ? "is-poster" : "is-compact-card"} ${
            resizingScale !== null
              ? "is-resizing is-bright"
              : resizeHandleStage === "bright"
                ? "is-bright"
                : resizeHandleStage === "dim"
                  ? "is-dim"
                  : ""
          }`}
          data-no-ripple="true"
          role="presentation"
          onMouseEnter={() => {
            resizeInsideShellRef.current = true;
            resizeInsideHandleRef.current = true;
            clearResizeFadeTimer();
            setResizeStage("bright");
          }}
          onMouseLeave={() => {
            resizeInsideHandleRef.current = false;
            if (isResizingRef.current) return;
            clearResizeFadeTimer();
            if (resizeInsideShellRef.current) {
              // Left handle but still inside canvas -> gentle stage-1 dim back to 0.36 and hold
              setResizeStage("dim");
            }
          }}
          onPointerDown={handleResizePointerDown}
          onPointerMove={handleResizePointerMove}
          onPointerUp={finishResizeDrag}
          onPointerCancel={finishResizeDrag}
          onDoubleClick={handleResizeDoubleClick}
        >
          <svg
            viewBox="0 0 28 28"
            width="24"
            height="24"
            fill="none"
            className="island-resize-arc"
            aria-hidden="true"
          >
            <circle cx="22.8" cy="10.2" r="1.85" fill="currentColor" fillOpacity="0.68" />
            <circle cx="18.6" cy="18.6" r="2.35" fill="currentColor" />
            <circle cx="10.2" cy="22.8" r="1.85" fill="currentColor" fillOpacity="0.68" />
          </svg>
        </div>
      )}

      {/* Subtle transient scale readout pill shown ONLY while actively dragging the resize corner */}
      <div
        className={`island-scale-badge ${resizingScale !== null ? "is-visible" : ""}`}
        aria-hidden="true"
      >
        {Math.round((resizingScale ?? uiScale) * 100)}%
      </div>

      {/* Unified Cymic Anodized Obsidian Floating Track Context Menu (zero scroll-clipping) */}
      <AnimatePresence>
        {trackMenu && (
          <div
            className="track-menu-backdrop"
            data-no-ripple="true"
            onPointerDown={(e) => {
              if (e.target === e.currentTarget) {
                e.stopPropagation();
                setTrackMenu(null);
              }
            }}
          >
            <motion.div
              className="track-menu-card"
              role="menu"
              style={{
                left: trackMenu.left,
                top: trackMenu.openUpward && trackMenu.bottom !== undefined ? undefined : trackMenu.top,
                bottom: trackMenu.openUpward ? trackMenu.bottom : undefined,
              }}
              initial={{ opacity: 0, y: trackMenu.openUpward ? 5 : -5 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: trackMenu.openUpward ? 4 : -4 }}
              transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              onPointerDown={(e) => e.stopPropagation()}
            >
              <div className="track-menu-glow" aria-hidden="true" />
              <div className="track-menu-grain" aria-hidden="true" />
              <div className="track-menu-inner">
                {trackMenu.artists && trackMenu.artists.length > 1 ? (
                  <button
                    type="button"
                    className={`track-menu-item track-menu-expand-trigger ${
                      trackMenuArtistsOpen ? "is-expanded" : ""
                    }`}
                    role="menuitem"
                    aria-haspopup="menu"
                    aria-expanded={trackMenuArtistsOpen}
                    onMouseEnter={() => setTrackMenuArtistsOpen(true)}
                    onClick={() => setTrackMenuArtistsOpen((v) => !v)}
                  >
                    <User size={13} strokeWidth={2.1} />
                    <span className="track-menu-label">{t("menuViewArtist", locale)}</span>
                    <ChevronRight
                      size={12}
                      strokeWidth={2.1}
                      className={`track-menu-chevron ${trackMenuArtistsOpen ? "is-open" : ""}`}
                    />
                  </button>
                ) : (
                  trackMenu.artistId && (
                    <button
                      type="button"
                      className="track-menu-item"
                      role="menuitem"
                      onClick={() => {
                        const cur = trackMenu;
                        setTrackMenu(null);
                        if (cur.artistId) {
                          openPosterSide("artist", undefined, cur.artistId, cur.artistName, false, true);
                        }
                      }}
                    >
                      <User size={13} strokeWidth={2.1} />
                      <span className="track-menu-label">
                        {sidePanel === "artist" && trackMenu.artistName
                          ? trackMenu.artistName
                          : t("menuViewArtist", locale)}
                      </span>
                    </button>
                  )
                )}

                {(trackMenu.albumId || trackMenu.allowTrackAlbumLookup) && (
                  <button
                    type="button"
                    className="track-menu-item"
                    role="menuitem"
                    onMouseEnter={() => setTrackMenuArtistsOpen(false)}
                    onClick={() => {
                      const cur = trackMenu;
                      setTrackMenu(null);
                      setTrackMenuArtistsOpen(false);
                      if (cur.albumId) {
                        openPosterSide("album", cur.albumId, undefined, undefined, false, true);
                      } else if (cur.trackId) {
                        pushNavHistory();
                        setPosterMode(true);
                        setDrawer("none");
                        setSidePanel("album");
                        onLoadAlbumByTrackId(cur.trackId);
                      }
                    }}
                  >
                    <AlbumDiscIcon size={13} />
                    <span>{t("menuViewAlbum", locale)}</span>
                  </button>
                )}

                <button
                  type="button"
                  className="track-menu-item"
                  role="menuitem"
                  onMouseEnter={() => setTrackMenuArtistsOpen(false)}
                  onClick={() => {
                    const cur = trackMenu;
                    setTrackMenu(null);
                    setTrackMenuArtistsOpen(false);
                    setAddSheetMode("add");
                    setPendingAddTrack({
                      uri: cur.trackUri,
                      title: cur.title,
                      artist: cur.artistName,
                    });
                    if (isPoster) {
                      openPosterSide("add_playlist", undefined, undefined, undefined, true, true);
                    } else {
                      toggleCompactDrawer("add_playlist", true, true);
                    }
                  }}
                >
                  <CirclePlus size={13} strokeWidth={2.15} />
                  <span>{t("menuAddToPlaylist", locale)}</span>
                </button>

                {trackMenu.playlistId && !trackMenu.playlistId.startsWith("37i9d") ? (
                  <button
                    type="button"
                    className="track-menu-item is-danger"
                    role="menuitem"
                    onMouseEnter={() => setTrackMenuArtistsOpen(false)}
                    onClick={() => {
                      const cur = trackMenu;
                      setTrackMenu(null);
                      setTrackMenuArtistsOpen(false);
                      if (cur.playlistId) {
                        const plId = cur.playlistId;
                        setConfirmAction({
                          message: t("confirmRemoveTrackMsg", locale),
                          onConfirm: () =>
                            onRemoveFromPlaylist(
                              plId,
                              cur.trackUri,
                              cur.title,
                              cur.artistName
                            ),
                        });
                      }
                    }}
                  >
                    <Trash2 size={13} strokeWidth={2.1} />
                    <span>{t("menuRemoveFromPlaylist", locale)}</span>
                  </button>
                ) : (
                  !trackMenu.playlistId &&
                  savedTrackUris[trackMenu.trackUri] && (
                    <button
                      type="button"
                      className="track-menu-item is-danger"
                      role="menuitem"
                      onMouseEnter={() => setTrackMenuArtistsOpen(false)}
                      onClick={() => {
                        const cur = trackMenu;
                        setTrackMenu(null);
                        setTrackMenuArtistsOpen(false);
                        setAddSheetMode("remove");
                        setPendingAddTrack({
                          uri: cur.trackUri,
                          title: cur.title,
                          artist: cur.artistName,
                        });
                        if (isPoster) {
                          openPosterSide("add_playlist", undefined, undefined, undefined, true, true);
                        } else {
                          toggleCompactDrawer("add_playlist", true, true);
                        }
                      }}
                    >
                      <Trash2 size={13} strokeWidth={2.1} />
                      <span>{t("menuRemoveFromPlaylist", locale)}</span>
                    </button>
                  )
                )}
              </div>
            </motion.div>

            {/* Side-cascading multi-artist submenu card (opens right by default, flips left near edge) */}
            <AnimatePresence>
              {trackMenuArtistsOpen && trackMenu.artists && trackMenu.artists.length > 1 && (
                <motion.div
                  key="artist-submenu-card"
                  className={`track-menu-card track-menu-subcard is-${trackMenu.subSide}`}
                  role="menu"
                  style={{
                    left: trackMenu.subLeft,
                    top:
                      trackMenu.openUpward && trackMenu.bottom !== undefined
                        ? undefined
                        : trackMenu.top,
                    bottom: trackMenu.openUpward ? trackMenu.bottom : undefined,
                  }}
                  initial={{ opacity: 0, x: trackMenu.subSide === "right" ? -5 : 5 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: trackMenu.subSide === "right" ? -4 : 4 }}
                  transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
                  onPointerDown={(e) => e.stopPropagation()}
                >
                  <div className="track-menu-glow" aria-hidden="true" />
                  <div className="track-menu-grain" aria-hidden="true" />
                  <div className="track-menu-inner">
                    {trackMenu.artists.map((ar) => (
                      <button
                        key={ar.id}
                        type="button"
                        className="track-menu-item"
                        role="menuitem"
                        onClick={() => {
                          setTrackMenu(null);
                          setTrackMenuArtistsOpen(false);
                          openPosterSide("artist", undefined, ar.id, ar.name, false, true);
                        }}
                      >
                        <User size={12.5} strokeWidth={2.05} />
                        <span className="track-menu-label">{ar.name}</span>
                      </button>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}
      </AnimatePresence>

      {/* Unified Cymic Anodized Obsidian Floating Shortcut Menu (reuses exact .track-menu-card spec) */}
      <AnimatePresence>
        {shortcutMenu && (
          <div
            className="track-menu-backdrop"
            data-no-ripple="true"
            onPointerDown={(e) => {
              if (e.target === e.currentTarget) {
                e.stopPropagation();
                setShortcutMenu(null);
              }
            }}
          >
            <motion.div
              className="track-menu-card"
              role="menu"
              style={{
                left: shortcutMenu.left,
                top: shortcutMenu.top,
              }}
              initial={{ opacity: 0, y: shortcutMenu.openUpward ? 5 : -5 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: shortcutMenu.openUpward ? 4 : -4 }}
              transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              onPointerDown={(e) => e.stopPropagation()}
            >
              <div className="track-menu-glow" aria-hidden="true" />
              <div className="track-menu-grain" aria-hidden="true" />
              <div className="track-menu-inner">
                {shortcutMenu.kind === "shortcut" ? (
                  <>
                    {!shortcutMenu.isOfficial && (
                      <button
                        type="button"
                        className="track-menu-item"
                        role="menuitem"
                        onClick={() => {
                          const cur = shortcutMenu;
                          setShortcutMenu(null);
                          void onFollowPlaylist(cur.id);
                        }}
                      >
                        <CirclePlus size={13} strokeWidth={2.15} />
                        <span>{t("menuSaveToLibrary", locale)}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      className="track-menu-item is-danger"
                      role="menuitem"
                      onClick={() => {
                        const cur = shortcutMenu;
                        setShortcutMenu(null);
                        setConfirmAction({
                          message: t("confirmRemoveShortcutMsg", locale),
                          onConfirm: () => handleRemovePlaylistShortcut(cur.id),
                        });
                      }}
                    >
                      <Trash2 size={13} strokeWidth={2.1} />
                      <span>{t("menuRemoveShortcut", locale)}</span>
                    </button>
                  </>
                ) : (
                  <>
                    {shortcutMenu.isOwner && (
                      <button
                        type="button"
                        className="track-menu-item"
                        role="menuitem"
                        onClick={() => {
                          const cur = shortcutMenu;
                          setShortcutMenu(null);
                          setShortcutBarOpen(false);
                          setCatalogSearchOpen(false);
                          setEditingPlaylist({
                            id: cur.id,
                            name: cur.name,
                            description: cur.description ?? "",
                            isPublic: Boolean(cur.isPublic),
                          });
                        }}
                      >
                        <Pencil size={13} strokeWidth={2.05} />
                        <span>{t("menuEditPlaylist", locale)}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      className="track-menu-item is-danger"
                      role="menuitem"
                      onClick={() => {
                        const cur = shortcutMenu;
                        setShortcutMenu(null);
                        setConfirmAction({
                          message: t("confirmRemoveLibraryPlaylistMsg", locale),
                          onConfirm: () => onUnfollowPlaylist(cur.id),
                        });
                      }}
                    >
                      <Trash2 size={13} strokeWidth={2.1} />
                      <span>{t("menuRemoveFromLibrary", locale)}</span>
                    </button>
                  </>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
