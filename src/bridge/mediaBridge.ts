import { useCallback, useEffect, useRef, useState } from "react";
import type { MutableRefObject } from "react";
import type {
  AlbumDetail,
  ArtistDetail,
  ArtistReleaseGroup,
  ArtistReleaseItem,
  ArtistReleasesPage,
  ArtistReleasesState,
  ByokStatus,
  CornerInkStyle,
  CoverCornerContrast,
  DeviceItem,
  LyricsState,
  MediaState,
  PlaylistDetail,
  PlaylistItem,
  QueueTrackItem,
  RepeatMode,
  SearchResultPayload,
  SpectrumFrame,
  SpectrumGradientSpec,
  TrackArtistRef,
} from "../types/media";
import { createProceduralSpectrumSampler, DEMO_TRACKS } from "./mockTracks";
import {
  loadBuiltinVolume,
  SpotifyWebPlayerEngine,
  type SpotifyWebPlayerSnapshot,
} from "./spotifyWebPlayer";
import type { ReshuffleRollHandle } from "../components/QueueReshuffleDie";
import { getResolvedLocale, localizeRuntimeMessage, setAppLocalePref, t } from "../i18n";
import type { LocalePref } from "../i18n";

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

const SESSION_CACHE_KEY = "pulse_island_session_cache_v1";
const HD_COVER_CACHE_KEY = "cymic_hd_cover_cache_v1";
const MAX_HD_COVER_CACHE = 400;

function loadPersistedHdCovers(): Map<string, string> {
  const map = new Map<string, string>();
  try {
    const raw = window.localStorage.getItem(HD_COVER_CACHE_KEY);
    if (!raw) return map;
    const entries = JSON.parse(raw);
    if (!Array.isArray(entries)) return map;
    for (const pair of entries) {
      if (
        Array.isArray(pair) &&
        typeof pair[0] === "string" &&
        typeof pair[1] === "string" &&
        pair[1].startsWith("https://")
      ) {
        map.set(pair[0], pair[1]);
      }
    }
  } catch {
    // ignore storage errors
  }
  return map;
}

let hdCoverSaveTimer: number | null = null;
function schedulePersistHdCovers(cache: Map<string, string>): void {
  if (hdCoverSaveTimer !== null) return;
  hdCoverSaveTimer = window.setTimeout(() => {
    hdCoverSaveTimer = null;
    try {
      const entries = Array.from(cache.entries()).slice(-MAX_HD_COVER_CACHE);
      window.localStorage.setItem(HD_COVER_CACHE_KEY, JSON.stringify(entries));
    } catch {
      // ignore quota errors
    }
  }, 1200);
}

function isWaitingPlaceholder(title?: string | null): boolean {
  if (!title) return true;
  const trimmed = title.trim();
  return !trimmed || trimmed === "等待播放" || trimmed === "等待播放..." || trimmed === "Waiting...";
}

interface CachedSessionSnapshot {
  savedAt: number;
  media: MediaState;
  queue: QueueTrackItem[];
  playlists: PlaylistItem[];
}

function loadCachedSession(): CachedSessionSnapshot | null {
  try {
    const raw = window.localStorage.getItem(SESSION_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedSessionSnapshot>;
    if (!parsed || !parsed.media || isWaitingPlaceholder(parsed.media.title)) {
      return null;
    }
    return {
      savedAt: typeof parsed.savedAt === "number" ? parsed.savedAt : Date.now(),
      media: {
        ...parsed.media,
        isPlaying: false, // Never fake playing state on cold startup before live SMTC confirms
        palette:
          Array.isArray(parsed.media.palette) && parsed.media.palette.length === 3
            ? parsed.media.palette
            : ["#7c3aed", "#22d3ee", "#ec4899"],
        durationSec: Math.max(1, Number(parsed.media.durationSec) || 1),
        positionSec: Math.max(0, Number(parsed.media.positionSec) || 0),
        volume:
          typeof parsed.media.volume === "number"
            ? Math.max(0, Math.min(1, parsed.media.volume))
            : 1,
        muted: Boolean(parsed.media.muted),
        shuffle: Boolean(parsed.media.shuffle),
        repeatMode: normalizeRepeat(String(parsed.media.repeatMode || "off")),
        sourceApp: parsed.media.sourceApp || "Spotify",
      },
      queue: Array.isArray(parsed.queue) ? parsed.queue.slice(0, 25) : [],
      playlists: Array.isArray(parsed.playlists) ? parsed.playlists.slice(0, 60) : [],
    };
  } catch {
    return null;
  }
}

function lruGet<K, V>(map: Map<K, V>, key: K): V | undefined {
  const hit = map.get(key);
  if (hit !== undefined) {
    map.delete(key);
    map.set(key, hit);
  }
  return hit;
}

function lruSet<K, V>(map: Map<K, V>, key: K, value: V, maxSize: number): void {
  if (map.has(key)) {
    map.delete(key);
  }
  map.set(key, value);
  while (map.size > maxSize) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
}

function saveCachedSession(
  media: MediaState,
  queue: QueueTrackItem[],
  playlists: PlaylistItem[]
): void {
  if (isWaitingPlaceholder(media.title)) return;
  try {
    // Keep storage light: if HD HTTPS cover is available, avoid persisting giant base64 SMTC blobs
    const safeCover =
      media.hdCoverUrl && media.coverUrl.startsWith("data:")
        ? ""
        : media.coverUrl.length > 420_000
          ? ""
          : media.coverUrl;

    // Never overwrite a previously saved non-empty queue with [] while Spotify is paused/dormant
    let persistedQueue = queue.slice(0, 25);
    if (persistedQueue.length === 0 && !media.isPlaying) {
      const prevRaw = window.localStorage.getItem(SESSION_CACHE_KEY);
      if (prevRaw) {
        const prevParsed = JSON.parse(prevRaw) as Partial<CachedSessionSnapshot>;
        if (Array.isArray(prevParsed?.queue) && prevParsed.queue.length > 0) {
          persistedQueue = prevParsed.queue.slice(0, 25);
        }
      }
    }

    const payload: CachedSessionSnapshot = {
      savedAt: Date.now(),
      media: {
        ...media,
        coverUrl: safeCover,
        isPlaying: false,
      },
      queue: persistedQueue,
      playlists: playlists.slice(0, 60),
    };
    window.localStorage.setItem(SESSION_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    "#" +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, "0"))
      .join("")
  );
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) * 0.5;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h * 60, s, l];
}

function hslToHex(h: number, s: number, l: number): string {
  const hn = ((h % 360) + 360) % 360;
  const sn = Math.max(0, Math.min(1, s));
  const ln = Math.max(0, Math.min(1, l));
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = ln - c * 0.5;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hn < 60) [r, g, b] = [c, x, 0];
  else if (hn < 120) [r, g, b] = [x, c, 0];
  else if (hn < 180) [r, g, b] = [0, c, x];
  else if (hn < 240) [r, g, b] = [0, x, c];
  else if (hn < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return rgbToHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
}

function hueDist(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

function linearMidHex(hexA: string, hexB: string): string {
  const parse = (h: string): [number, number, number] => {
    const clean = h.replace("#", "");
    const n = parseInt(clean, 16);
    if (Number.isNaN(n)) return [160, 165, 180];
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const [r1, g1, b1] = parse(hexA);
  const [r2, g2, b2] = parse(hexB);
  return rgbToHex((r1 + r2) * 0.5, (g1 + g2) * 0.5, (b1 + b2) * 0.5);
}

interface ExtractedCoverPalette {
  palette: [string, string, string];
  spectrumGradient: SpectrumGradientSpec;
  coverCorners: CoverCornerContrast;
  coverFitScale: number;
}

/**
 * Faithful 36-bin Whole-Cover Area Clustering + Spectrum-Ordered Proportional 2-Color Gradient:
 * - Samples interior 28x28 (784px) of a 32x32 canvas to skip white/black borders
 * - Measures cluster dominance against WHOLE cover area (totalInterior), not chromatic-only pixels,
 *   so small skin/glint spots on dark/B&W covers never masquerade as primary colors
 * - Preserves true cover saturation (zero artificial neon boost)
 * - For 2-color covers: sorts endpoints by optical spectrum order (Red -> Violet, ascending Hue)
 *   and passes exact proportional area split to MiniSpectrum for smooth junction distribution!
 */
async function extractPaletteFromImage(
  src: string
): Promise<ExtractedCoverPalette | null> {
  if (!src) return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        // High-precision 64x64 cover decode for exact icon-footprint pixel contrast analysis
        const SIZE = 64;
        const canvas = document.createElement("canvas");
        canvas.width = SIZE;
        canvas.height = SIZE;
        const ctx = canvas.getContext("2d");
        if (!ctx) return resolve(null);
        ctx.drawImage(img, 0, 0, SIZE, SIZE);
        const data = ctx.getImageData(0, 0, SIZE, SIZE).data;

        // Perceptual redmean color distance (fast CIELAB-grade deltaE, range ~0..765)
        const perceptualDist = (
          r1: number,
          g1: number,
          b1: number,
          r2: number,
          g2: number,
          b2: number
        ): number => {
          const rMean = (r1 + r2) * 0.5;
          const dr = r1 - r2;
          const dg = g1 - g2;
          const db = b1 - b2;
          const dColor = Math.sqrt(
            (2 + rMean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rMean) / 256) * db * db
          );
          const l1 = (0.299 * r1 + 0.587 * g1 + 0.114 * b1) / 255;
          const l2 = (0.299 * r2 + 0.587 * g2 + 0.114 * b2) / 255;
          return dColor + Math.abs(l1 - l2) * 240;
        };

        /**
         * Precision multi-color adaptive contrast solver for an exact icon pixel footprint:
         * - Samples EVERY pixel directly underneath the icon on the 64x64 cover
         * - Scores curated luxury monochrome + chromatic + dynamic complementary inks by their
         *   15th-percentile worst-case contrast (so mixed black+white text NEVER fools the solver!)
         * - Keeps clean monochrome white/obsidian on uniform dark/light covers, and automatically
         *   steps into vivid high-contrast inks (ice cyan, champagne gold, coral, violet, complementary)
         *   whenever monochrome would blend into cluttered or saturated cover textures!
         */
        const pickAdaptiveCornerInk = (
          x0: number,
          y0: number,
          x1: number,
          y1: number
        ): CornerInkStyle => {
          const pixels: Array<[number, number, number]> = [];
          const lumas: number[] = [];
          let sumR = 0;
          let sumG = 0;
          let sumB = 0;
          let sumL = 0;
          for (let py = y0; py < y1; py++) {
            for (let px = x0; px < x1; px++) {
              const idx = (py * SIZE + px) * 4;
              const r = data[idx];
              const g = data[idx + 1];
              const b = data[idx + 2];
              const l = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
              pixels.push([r, g, b]);
              lumas.push(l);
              sumR += r;
              sumG += g;
              sumB += b;
              sumL += l;
            }
          }
          if (pixels.length === 0) {
            return {
              color: "rgba(255, 255, 255, 0.90)",
              shadow: "drop-shadow(0 1px 3px rgba(0, 0, 0, 0.72))",
              shield: false,
            };
          }

          const nPx = pixels.length;
          const meanL = sumL / nPx;
          let varSum = 0;
          for (let i = 0; i < nPx; i++) {
            const dl = lumas[i] - meanL;
            varSum += dl * dl;
          }
          const stdDev = Math.sqrt(varSum / nPx);
          const sortedL = [...lumas].sort((a, b) => a - b);
          const lumaRange =
            sortedL[Math.floor((nPx - 1) * 0.9)] - sortedL[Math.floor((nPx - 1) * 0.1)];

          const avgR = sumR / nPx;
          const avgG = sumG / nPx;
          const avgB = sumB / nPx;
          const [avgH, avgS, avgL] = rgbToHsl(avgR, avgG, avgB);

          // Measure 3D RGB spread and local pixel-to-pixel RGB edge energy to catch
          // colored handwritten text / logos on bright or grey covers (e.g. THE POLICE / SYNCHRONICITY)
          // while staying strictly false on smooth gradients & uniform solid corners!
          let rgbVarSum = 0;
          const edges: number[] = [];
          for (let py = y0; py < y1; py++) {
            for (let px = x0; px < x1; px++) {
              const idx = (py * SIZE + px) * 4;
              const r = data[idx];
              const g = data[idx + 1];
              const b = data[idx + 2];
              const dr = r - avgR;
              const dg = g - avgG;
              const db = b - avgB;
              rgbVarSum += dr * dr + dg * dg + db * db;

              if (px + 1 < x1) {
                const idxR = (py * SIZE + (px + 1)) * 4;
                edges.push(
                  Math.hypot(r - data[idxR], g - data[idxR + 1], b - data[idxR + 2])
                );
              }
              if (py + 1 < y1) {
                const idxD = ((py + 1) * SIZE + px) * 4;
                edges.push(
                  Math.hypot(r - data[idxD], g - data[idxD + 1], b - data[idxD + 2])
                );
              }
            }
          }
          const rgbSpread = Math.sqrt(rgbVarSum / nPx);
          let meanRgbEdge = 0;
          let p90RgbEdge = 0;
          if (edges.length > 0) {
            for (let i = 0; i < edges.length; i++) meanRgbEdge += edges[i];
            meanRgbEdge /= edges.length;
            edges.sort((a, b) => a - b);
            p90RgbEdge = edges[Math.floor((edges.length - 1) * 0.9)];
          }

          // Check monochrome worst-case contrast first to detect zebra/cluttered text (e.g. Parental Advisory)
          const monoP15 = (rgb: [number, number, number]): number => {
            const d = new Float32Array(nPx);
            for (let i = 0; i < nPx; i++) {
              const p = pixels[i];
              d[i] = perceptualDist(rgb[0], rgb[1], rgb[2], p[0], p[1], p[2]);
            }
            d.sort();
            return d[Math.floor(nPx * 0.15)];
          };
          const bestMonoP15 = Math.max(monoP15([248, 250, 252]), monoP15([12, 13, 18]));

          // Scheme A: on high-variance clutter (Parental Advisory zebra sticker, colored text/logos),
          // automatically materialize a restrained frosted obsidian micro-disc + crisp pure-white icon!
          const isCluttered =
            stdDev >= 0.19 ||
            lumaRange >= 0.44 ||
            bestMonoP15 < 210 ||
            meanRgbEdge >= 30 ||
            (p90RgbEdge >= 68 && rgbSpread >= 36);
          if (isCluttered) {
            return {
              color: "rgba(255, 255, 255, 0.94)",
              shadow: "none",
              shield: true,
            };
          }

          // Clean/uniform corner: bare open icon with multi-color perceptual contrast solver
          const candidates: Array<{
            rgb: [number, number, number];
            css: string;
            isDark: boolean;
            bonus: number;
          }> = [
            { rgb: [248, 250, 252], css: "rgba(250, 251, 255, 0.92)", isDark: false, bonus: 34 },
            { rgb: [12, 13, 18], css: "rgba(12, 13, 18, 0.90)", isDark: true, bonus: 30 },
            { rgb: [104, 236, 246], css: "rgba(104, 236, 246, 0.94)", isDark: false, bonus: 6 },
            { rgb: [246, 204, 102], css: "rgba(246, 204, 102, 0.94)", isDark: false, bonus: 6 },
            { rgb: [255, 114, 104], css: "rgba(255, 114, 104, 0.94)", isDark: false, bonus: 4 },
            { rgb: [148, 162, 255], css: "rgba(148, 162, 255, 0.94)", isDark: false, bonus: 2 },
          ];

          if (avgS >= 0.18) {
            const compHex = hslToHex((avgH + 180) % 360, 0.86, avgL > 0.5 ? 0.34 : 0.72);
            const clean = compHex.replace("#", "");
            const n = parseInt(clean, 16);
            const cr = (n >> 16) & 255;
            const cg = (n >> 8) & 255;
            const cb = n & 255;
            candidates.push({
              rgb: [cr, cg, cb],
              css: `rgba(${cr}, ${cg}, ${cb}, 0.94)`,
              isDark: avgL > 0.5,
              bonus: 8,
            });
          }

          let best = candidates[0];
          let bestScore = -1;

          for (const cand of candidates) {
            const dists = new Float32Array(nPx);
            let meanSum = 0;
            for (let i = 0; i < nPx; i++) {
              const p = pixels[i];
              const d = perceptualDist(cand.rgb[0], cand.rgb[1], cand.rgb[2], p[0], p[1], p[2]);
              dists[i] = d;
              meanSum += d;
            }
            dists.sort();
            const p15 = dists[Math.floor(nPx * 0.15)];
            const mean = meanSum / nPx;
            const score = p15 * 0.74 + mean * 0.26 + cand.bonus;
            if (score > bestScore) {
              bestScore = score;
              best = cand;
            }
          }

          return {
            color: best.css,
            shadow: best.isDark
              ? "drop-shadow(0 0 2.5px rgba(255, 255, 255, 0.72)) drop-shadow(0 1px 2px rgba(255, 255, 255, 0.45))"
              : "drop-shadow(0 1px 3px rgba(0, 0, 0, 0.82)) drop-shadow(0 0 2px rgba(0, 0, 0, 0.55))",
            shield: false,
          };
        };

        // Exact pixel footprints mapped from 300x300 Big Card & 54x54 Small Card cover onto 64x64 canvas:
        // - Top-left Cymic logo: left 11..30px, top 10..29px -> x: 2..7, y: 2..7
        // - Top-right Pin/Minimize: right 10..56px, top 10..29px -> x: 52..62, y: 2..7
        // - Bottom-left Small Card badge: left 4..18px, bottom 4..18px -> x: 4..22, y: 42..60
        // Auto-detect baked-in solid dark/white letterbox strips (common in SMTC thumbnails & CD scans)
        // on all 4 sides of the 64x64 cover so `.poster-hero-img` always fills edge-to-edge cleanly.
        // Measure interior mean luminance (12..52) so minimalist all-white (e.g. Jason Mraz)
        // or all-black (e.g. Discovery / The Heist) covers are NEVER mistaken for letterbox bars!
        let intSumL = 0;
        let intCount = 0;
        for (let y = 12; y < SIZE - 12; y += 2) {
          for (let x = 12; x < SIZE - 12; x += 2) {
            const p = (y * SIZE + x) * 4;
            intSumL += (0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]) / 255;
            intCount++;
          }
        }
        const interiorMeanL = intCount > 0 ? intSumL / intCount : 0.5;
        const allowDarkLetterbox = interiorMeanL > 0.16;
        const allowWhiteBorder = interiorMeanL < 0.72;

        const isUniformBorderStrip = (isCol: boolean, idx: number, whiteOnly = false): boolean => {
          let sumL = 0;
          let sumL2 = 0;
          let sumR = 0;
          let sumG = 0;
          let sumB = 0;
          let count = 0;
          for (let k = 6; k < SIZE - 6; k++) {
            const px = isCol ? idx : k;
            const py = isCol ? k : idx;
            const p = (py * SIZE + px) * 4;
            const r = data[p];
            const g = data[p + 1];
            const b = data[p + 2];
            const l = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
            sumL += l;
            sumL2 += l * l;
            sumR += r;
            sumG += g;
            sumB += b;
            count++;
          }
          if (count === 0) return false;
          const meanL = sumL / count;
          const variance = Math.max(0, sumL2 / count - meanL * meanL);
          const stdL = Math.sqrt(variance);
          const avgR = sumR / count;
          const avgG = sumG / count;
          const avgB = sumB / count;
          const maxC = Math.max(avgR, avgG, avgB);
          const minC = Math.min(avgR, avgG, avgB);
          const isNearNeutral = maxC - minC < 18;
          if (whiteOnly) {
            return allowWhiteBorder && isNearNeutral && stdL < 0.048 && meanL > 0.89;
          }
          // Only flag dark/white uniform strips when they contrast with the interior artwork
          const isDarkBar = allowDarkLetterbox && meanL < 0.095;
          const isWhiteBar = allowWhiteBorder && meanL > 0.945;
          return isNearNeutral && stdL < 0.032 && (isDarkBar || isWhiteBar);
        };
        const MAX_STRIP = 8; // up to 12.5% per edge
        let leftStrip = 0;
        while (leftStrip < MAX_STRIP && isUniformBorderStrip(true, leftStrip)) leftStrip++;
        let rightStrip = 0;
        while (rightStrip < MAX_STRIP && isUniformBorderStrip(true, SIZE - 1 - rightStrip)) rightStrip++;
        let topStrip = 0;
        while (topStrip < MAX_STRIP && isUniformBorderStrip(false, topStrip)) topStrip++;
        let bottomStrip = 0;
        while (bottomStrip < MAX_STRIP && isUniformBorderStrip(false, SIZE - 1 - bottomStrip)) bottomStrip++;
        // If a strip spans the entire probe depth (== MAX_STRIP), it's solid canvas background, not a border
        if (leftStrip >= MAX_STRIP) leftStrip = 0;
        if (rightStrip >= MAX_STRIP) rightStrip = 0;
        if (topStrip >= MAX_STRIP) topStrip = 0;
        if (bottomStrip >= MAX_STRIP) bottomStrip = 0;
        // Also detect thin single-side bright white CD scan borders (e.g. left/top only on dark covers)
        const MAX_WHITE_SINGLE = 3;
        let singleWhiteStrip = 0;
        if (allowWhiteBorder) {
          for (const [isCol, start, step] of [
            [true, 0, 1],
            [true, SIZE - 1, -1],
            [false, 0, 1],
            [false, SIZE - 1, -1],
          ] as const) {
            let w = 0;
            while (w <= MAX_WHITE_SINGLE && isUniformBorderStrip(isCol, start + w * step, true)) w++;
            if (w > 0 && w <= MAX_WHITE_SINGLE && w > singleWhiteStrip) singleWhiteStrip = w;
          }
        }
        // Dark letterboxes require opposite edges; white scan edges on darker covers crop even if single-sided
        const horizStrip = leftStrip > 0 && rightStrip > 0 ? Math.max(leftStrip, rightStrip) : 0;
        const vertStrip = topStrip > 0 && bottomStrip > 0 ? Math.max(topStrip, bottomStrip) : 0;
        const maxBorderPx = Math.max(horizStrip, vertStrip, singleWhiteStrip);
        // Stable baseline 1.035 eliminates 1-2px SMTC edge bleed without jittering on normal covers
        const coverFitScale =
          maxBorderPx >= 2
            ? Math.min(1.20, Math.max(1.035, 1 / Math.max(0.80, 1 - (2 * (maxBorderPx + 0.5)) / SIZE)))
            : 1.035;

        const coverCorners: CoverCornerContrast = {
          topLeft: pickAdaptiveCornerInk(1, 1, 9, 9),
          topRight: pickAdaptiveCornerInk(49, 1, 63, 9),
          bottomLeft: pickAdaptiveCornerInk(4, 42, 22, 60),
        };

        const BINS = 36;
        const bins = Array.from({ length: BINS }, (_, idx) => ({
          idx,
          count: 0,
          vividCount: 0,
          accentCount: 0,
          sumW: 0,
          sumR: 0,
          sumG: 0,
          sumB: 0,
          sumSat: 0,
          sumLum: 0,
          vividSumW: 0,
          vividSumR: 0,
          vividSumG: 0,
          vividSumB: 0,
          vividSumSat: 0,
          vividSumLum: 0,
          accentSumW: 0,
          accentSumR: 0,
          accentSumG: 0,
          accentSumB: 0,
          accentSumSat: 0,
          accentSumLum: 0,
        }));

        let totalInterior = 0;
        let totalChromatic = 0;
        let totalAccent = 0;
        let nearBlackCount = 0;
        // Sample every pixel (margin 2px -> 60x60 = 3600px) so edge-placed emblems/typography
        // on dark covers (e.g. Dr. Dre "2001" green text/leaf, "The Heist" gold serif) are never skipped.
        const SAMPLE_MARGIN = 2;

        for (let y = SAMPLE_MARGIN; y < SIZE - SAMPLE_MARGIN; y++) {
          for (let x = SAMPLE_MARGIN; x < SIZE - SAMPLE_MARGIN; x++) {
            const p = (y * SIZE + x) * 4;
            const r = data[p];
            const g = data[p + 1];
            const b = data[p + 2];
            const [h, s, l] = rgbToHsl(r, g, b);
            totalInterior++;

            if (l < 0.14 && s < 0.28) {
              nearBlackCount++;
            }

            if (s >= 0.16 && l >= 0.07 && l <= 0.92) {
              totalChromatic++;
              const bi = Math.floor(h / 10) % BINS;
              const bin = bins[bi];
              const w = (0.35 + s * 0.65) * Math.max(0.2, 1 - Math.abs(l - 0.5) * 0.7);
              bin.count++;
              bin.sumW += w;
              bin.sumR += r * w;
              bin.sumG += g * w;
              bin.sumB += b * w;
              bin.sumSat += s;
              bin.sumLum += l;

              // Track moderate-saturation metallic / dark-gold / bronze accents (e.g. "The Heist")
              if (s >= 0.22 && l >= 0.08 && l <= 0.85) {
                const aw = s * (0.4 + s * 0.6) * Math.max(0.22, 1 - Math.abs(l - 0.45) * 0.75);
                totalAccent++;
                bin.accentCount++;
                bin.accentSumW += aw;
                bin.accentSumR += r * aw;
                bin.accentSumG += g * aw;
                bin.accentSumB += b * aw;
                bin.accentSumSat += s;
                bin.accentSumLum += l;
              }

              // Track genuinely vivid intentional accent pixels separately from low-sat grey/skin tints
              if (s >= 0.34 && l >= 0.10 && l <= 0.85) {
                const vw = s * s * Math.max(0.25, 1 - Math.abs(l - 0.48) * 0.75);
                bin.vividCount++;
                bin.vividSumW += vw;
                bin.vividSumR += r * vw;
                bin.vividSumG += g * vw;
                bin.vividSumB += b * vw;
                bin.vividSumSat += s;
                bin.vividSumLum += l;
              }
            }
          }
        }

        // Faithful saturation (zero artificial neon boost); gently keep lightness legible on obsidian
        const calibrateFaithful = (
          h: number,
          s: number,
          l: number,
          minL: number,
          maxL: number
        ): string => {
          const normS = Math.max(0.05, Math.min(0.84, s));
          const normL = Math.max(minL, Math.min(maxL, l));
          return hslToHex(h, normS, normL);
        };

        // Low overall chromatic share (<12%): distinguish TRUE B&W covers from Dark-Canvas + Focal Accent
        // covers (both vivid emerald/red emblems AND metallic gold/bronze lettering like "The Heist")
        if (totalInterior === 0 || totalChromatic / totalInterior < 0.12) {
          const nearBlackRatio = totalInterior > 0 ? nearBlackCount / totalInterior : 0;
          interface AccentCandidate {
            h: number;
            s: number;
            l: number;
            area: number;
            score: number;
            isMetallicDark: boolean;
          }
          let bestAccent: AccentCandidate | null = null;
          const vividPeaks: AccentCandidate[] = [];

          if (totalInterior > 0) {
            // Pass 1: Vivid focal emblems (emerald, crimson, neon blue, bright gold, prism rims)
            for (let i = 0; i < BINS; i++) {
              const b = bins[i];
              if (b.vividCount < 8 || b.vividSumW <= 0) continue;
              const prev = bins[(i - 1 + BINS) % BINS];
              const next = bins[(i + 1) % BINS];
              const clusterVividCount = b.vividCount + prev.vividCount + next.vividCount;
              const vividArea = clusterVividCount / totalInterior;

              const totalVW = b.vividSumW + prev.vividSumW * 0.7 + next.vividSumW * 0.7;
              const avgR = (b.vividSumR + prev.vividSumR * 0.7 + next.vividSumR * 0.7) / totalVW;
              const avgG = (b.vividSumG + prev.vividSumG * 0.7 + next.vividSumG * 0.7) / totalVW;
              const avgB = (b.vividSumB + prev.vividSumB * 0.7 + next.vividSumB * 0.7) / totalVW;
              const [ah, as, al] = rgbToHsl(avgR, avgG, avgB);
              const meanSat =
                (b.vividSumSat + prev.vividSumSat + next.vividSumSat) /
                Math.max(1, clusterVividCount);

              const minArea = nearBlackRatio >= 0.42 ? 0.006 : 0.022;
              if (vividArea >= minArea && as >= 0.34 && meanSat >= 0.38) {
                // Balance area vs saturation so larger sapphire/emerald clusters aren't beaten by tiny red glints
                const score = Math.pow(vividArea, 0.88) * Math.pow(meanSat, 1.0);
                const cand: AccentCandidate = {
                  h: ah,
                  s: Math.max(as, meanSat * 0.92),
                  l: al,
                  area: vividArea,
                  score,
                  isMetallicDark: false,
                };
                vividPeaks.push(cand);
                if (!bestAccent || score > bestAccent.score) {
                  bestAccent = cand;
                }
              }
            }

            // Pass 2: Dark/black canvas (>=50% near-black) + single-hue metallic/moderate-sat accent
            // (e.g. black leather + antique gold typography where anti-aliasing onto black compresses S to ~0.28-0.36).
            // Hue purity (>=52% of all accent pixels inside one 30-degree cluster) cleanly excludes B&W film grain.
            if (!bestAccent && nearBlackRatio >= 0.50 && totalAccent >= 24) {
              for (let i = 0; i < BINS; i++) {
                const b = bins[i];
                if (b.accentCount < 12 || b.accentSumW <= 0) continue;
                const prev = bins[(i - 1 + BINS) % BINS];
                const next = bins[(i + 1) % BINS];
                const clusterAccentCount = b.accentCount + prev.accentCount + next.accentCount;
                const accentArea = clusterAccentCount / totalInterior;
                const huePurity = clusterAccentCount / totalAccent;

                const totalAW = b.accentSumW + prev.accentSumW * 0.75 + next.accentSumW * 0.75;
                const avgR = (b.accentSumR + prev.accentSumR * 0.75 + next.accentSumR * 0.75) / totalAW;
                const avgG = (b.accentSumG + prev.accentSumG * 0.75 + next.accentSumG * 0.75) / totalAW;
                const avgB = (b.accentSumB + prev.accentSumB * 0.75 + next.accentSumB * 0.75) / totalAW;
                const [ah, as, al] = rgbToHsl(avgR, avgG, avgB);
                const meanSat =
                  (b.accentSumSat + prev.accentSumSat + next.accentSumSat) /
                  Math.max(1, clusterAccentCount);

                if (
                  accentArea >= 0.012 &&
                  huePurity >= 0.52 &&
                  as >= 0.24 &&
                  meanSat >= 0.26
                ) {
                  const score =
                    Math.pow(accentArea, 0.65) * Math.pow(meanSat, 1.3) * Math.pow(huePurity, 0.8);
                  if (!bestAccent || score > bestAccent.score) {
                    bestAccent = {
                      h: ah,
                      s: Math.max(as, meanSat),
                      l: al,
                      area: accentArea,
                      score,
                      isMetallicDark: true,
                    };
                  }
                }
              }
            }
          }

          if (bestAccent) {
            // Check if this dark cover actually has TWO distinct vivid prism poles (e.g. Daft Punk "Discovery":
            // red-amber on left + electric sapphire-violet on right over black+chrome).
            vividPeaks.sort((a, b) => b.score - a.score);
            const secondPeak =
              !bestAccent.isMetallicDark && vividPeaks.length >= 2
                ? vividPeaks.find(
                    (c) =>
                      hueDist(c.h, bestAccent!.h) >= 55 &&
                      c.area >= bestAccent!.area * 0.45 &&
                      c.area >= 0.008
                  ) ?? null
                : null;

            if (secondPeak) {
              // Multi-color prism on black: anchor card background to the larger-area (cooler/cleaner) peak
              // at restrained metallic chroma, while giving the spectrum a faithful dual-color optical sweep!
              const bgAnchor = bestAccent.area >= secondPeak.area ? bestAccent : secondPeak;
              const bgBright = calibrateFaithful(
                bgAnchor.h,
                Math.min(0.42, bgAnchor.s * 0.82),
                Math.max(0.52, Math.min(0.66, bgAnchor.l + 0.16)),
                0.50,
                0.66
              );
              const bgCore = calibrateFaithful(
                bgAnchor.h,
                Math.min(0.38, bgAnchor.s * 0.74),
                bgAnchor.l,
                0.40,
                0.54
              );
              const bgDeep = calibrateFaithful(
                bgAnchor.h,
                Math.min(0.34, bgAnchor.s * 0.65),
                Math.max(0.24, bgAnchor.l - 0.14),
                0.24,
                0.36
              );
              const hexA = calibrateFaithful(bestAccent.h, Math.min(0.76, bestAccent.s), bestAccent.l, 0.50, 0.66);
              const hexB = calibrateFaithful(secondPeak.h, Math.min(0.76, secondPeak.s), secondPeak.l, 0.50, 0.66);
              const aIsLeft = bestAccent.h <= secondPeak.h;
              return resolve({
                palette: [bgBright, bgCore, bgDeep],
                spectrumGradient: {
                  left: aIsLeft ? hexA : hexB,
                  right: aIsLeft ? hexB : hexA,
                  split: 0.5,
                  isDual: true,
                },
                coverCorners,
                coverFitScale,
              });
            }

            // Restore brushed metallic chroma when thin strokes anti-aliased onto black lowered lightness (<0.28)
            const effectiveS =
              bestAccent.isMetallicDark && bestAccent.l < 0.28
                ? Math.min(0.56, Math.max(bestAccent.s * 1.38, 0.42))
                : bestAccent.s;
            const brightHex = calibrateFaithful(
              bestAccent.h,
              Math.min(0.84, effectiveS),
              Math.max(0.54, Math.min(0.68, bestAccent.l + 0.14)),
              0.52,
              0.68
            );
            const coreHex = calibrateFaithful(
              bestAccent.h,
              Math.min(0.80, effectiveS * 0.92),
              bestAccent.l,
              0.40,
              0.56
            );
            const deepHex = calibrateFaithful(
              bestAccent.h,
              Math.min(0.72, effectiveS * 0.78),
              Math.max(0.22, bestAccent.l - 0.18),
              0.24,
              0.36
            );
            return resolve({
              palette: [brightHex, coreHex, deepHex],
              spectrumGradient: {
                left: brightHex,
                right: deepHex,
                split: 0.5,
                isDual: false,
              },
              coverCorners,
              coverFitScale,
            });
          }

          const mono: [string, string, string] = ["#eef1f6", "#9ca4b3", "#4a5160"];
          return resolve({
            palette: mono,
            spectrumGradient: { left: mono[0], right: mono[2], split: 0.5, isDual: false },
            coverCorners,
            coverFitScale,
          });
        }

        interface ScoredCluster {
          h: number;
          s: number;
          l: number;
          fullArea: number;
          score: number;
        }

        const nearBlackRatio = totalInterior > 0 ? nearBlackCount / totalInterior : 0;
        const clusters: ScoredCluster[] = [];
        for (let i = 0; i < BINS; i++) {
          const b = bins[i];
          if (b.count < 16 || b.sumW <= 0) continue;
          const prev = bins[(i - 1 + BINS) % BINS];
          const next = bins[(i + 1) % BINS];
          // Whole-cover 3-bin aggregated area & RGB so broad cool/silver hues beat tiny muddy fringes
          const fullArea = (b.count + (prev.count + next.count) * 0.45) / totalInterior;
          const totalW = b.sumW + (prev.sumW + next.sumW) * 0.45;
          const avgR = (b.sumR + (prev.sumR + next.sumR) * 0.45) / totalW;
          const avgG = (b.sumG + (prev.sumG + next.sumG) * 0.45) / totalW;
          const avgB = (b.sumB + (prev.sumB + next.sumB) * 0.45) / totalW;
          const [ch, cs, cl] = rgbToHsl(avgR, avgG, avgB);
          const totalC = b.count + (prev.count + next.count) * 0.45;
          const avgSat = (b.sumSat + (prev.sumSat + next.sumSat) * 0.45) / totalC;
          const avgLum = (b.sumLum + (prev.sumLum + next.sumLum) * 0.45) / totalC;
          const lumBell = Math.max(0.18, 1 - Math.pow((avgLum - 0.5) / 0.48, 2));
          const score =
            Math.pow(fullArea, 0.78) * (0.24 + Math.pow(avgSat, 1.2)) * lumBell;
          clusters.push({ h: ch, s: cs, l: cl, fullArea, score });
        }

        clusters.sort((a, b) => b.score - a.score);
        if (clusters.length === 0) {
          const mono: [string, string, string] = ["#eef1f6", "#9ca4b3", "#4a5160"];
          return resolve({
            palette: mono,
            spectrumGradient: { left: mono[0], right: mono[2], split: 0.5, isDual: false },
            coverCorners,
            coverFitScale,
          });
        }

        const primary = clusters[0];
        // Second endpoint: >=10% on colorful covers, or >=2.5% on dark/black multi-accent covers
        const minSecArea = nearBlackRatio >= 0.38 ? 0.025 : 0.10;
        let secondary =
          clusters.find(
            (c) =>
              c.fullArea >= minSecArea &&
              c.fullArea >= primary.fullArea * 0.42 &&
              c.s >= 0.22 &&
              hueDist(c.h, primary.h) >= 40
          ) ?? null;

        // Prism/rainbow-on-black fallback (e.g. Daft Punk "Discovery"): when a mostly black+chrome cover
        // has two distinct vivid prism rims (e.g. amber-red + electric sapphire), keep card background
        // anchored to the cool dominant hue while giving the spectrum a faithful dual-color prism sweep!
        let prismSpectrumSecondary: ScoredCluster | null = null;
        if (!secondary && nearBlackRatio >= 0.35 && primary.fullArea < 0.08) {
          let bestPrism: ScoredCluster | null = null;
          for (let i = 0; i < BINS; i++) {
            const b = bins[i];
            if (b.vividCount < 8 || b.vividSumW <= 0) continue;
            const prev = bins[(i - 1 + BINS) % BINS];
            const next = bins[(i + 1) % BINS];
            const vc = b.vividCount + prev.vividCount + next.vividCount;
            const vArea = vc / totalInterior;
            if (vArea < 0.009) continue;
            const tw = b.vividSumW + prev.vividSumW * 0.7 + next.vividSumW * 0.7;
            const vr = (b.vividSumR + prev.vividSumR * 0.7 + next.vividSumR * 0.7) / tw;
            const vg = (b.vividSumG + prev.vividSumG * 0.7 + next.vividSumG * 0.7) / tw;
            const vb = (b.vividSumB + prev.vividSumB * 0.7 + next.vividSumB * 0.7) / tw;
            const [vh, vs, vl] = rgbToHsl(vr, vg, vb);
            if (vs < 0.36 || hueDist(vh, primary.h) < 55) continue;
            const score = Math.pow(vArea, 0.7) * Math.pow(vs, 1.3);
            if (!bestPrism || score > bestPrism.score) {
              bestPrism = { h: vh, s: vs, l: vl, fullArea: vArea, score };
            }
          }
          prismSpectrumSecondary = bestPrism;
        }

        if (secondary) {
          const hexPrimary = calibrateFaithful(primary.h, primary.s, primary.l, 0.46, 0.68);
          const hexSecondary = calibrateFaithful(secondary.h, secondary.s, secondary.l, 0.46, 0.68);
          // Optical spectrum order (Red 0° -> Orange -> Yellow -> Green -> Cyan -> Blue -> Violet 360°)
          const primaryIsLeft = primary.h <= secondary.h;
          const leftCluster = primaryIsLeft ? primary : secondary;
          const rightCluster = primaryIsLeft ? secondary : primary;
          const leftHex = primaryIsLeft ? hexPrimary : hexSecondary;
          const rightHex = primaryIsLeft ? hexSecondary : hexPrimary;
          const rawSplit =
            leftCluster.fullArea / Math.max(0.001, leftCluster.fullArea + rightCluster.fullArea);
          const split = Math.max(0.22, Math.min(0.78, rawSplit));
          resolve({
            // Keep card background anchored to dominant primary color
            palette: [hexPrimary, linearMidHex(hexPrimary, hexSecondary), hexSecondary],
            spectrumGradient: {
              left: leftHex,
              right: rightHex,
              split,
              isDual: true,
            },
            coverCorners,
            coverFitScale,
          });
        } else if (prismSpectrumSecondary) {
          // Dark chrome + prism cover: restrained cool/dominant obsidian background + dual prism spectrum
          const bgBright = calibrateFaithful(
            primary.h,
            Math.min(0.45, primary.s * 0.95),
            Math.min(0.72, primary.l + 0.14),
            0.54,
            0.70
          );
          const bgCore = calibrateFaithful(
            primary.h,
            Math.min(0.42, primary.s),
            primary.l,
            0.44,
            0.58
          );
          const bgDeep = calibrateFaithful(
            primary.h,
            Math.min(0.38, primary.s * 0.85),
            Math.max(0.28, primary.l - 0.14),
            0.30,
            0.44
          );
          const hexPriSpec = calibrateFaithful(
            primary.h,
            Math.max(primary.s, 0.42),
            primary.l,
            0.50,
            0.66
          );
          const hexPrism = calibrateFaithful(
            prismSpectrumSecondary.h,
            prismSpectrumSecondary.s,
            prismSpectrumSecondary.l,
            0.50,
            0.66
          );
          const primaryIsLeft = primary.h <= prismSpectrumSecondary.h;
          resolve({
            palette: [bgBright, bgCore, bgDeep],
            spectrumGradient: {
              left: primaryIsLeft ? hexPriSpec : hexPrism,
              right: primaryIsLeft ? hexPrism : hexPriSpec,
              split: 0.5,
              isDual: true,
            },
            coverCorners,
            coverFitScale,
          });
        } else {
          // Single dominant hue (or restrained low-sat cover like The Fame): cohesive bright -> deep tonal sweep
          const brightHex = calibrateFaithful(
            primary.h,
            primary.s * 0.92,
            Math.min(0.76, primary.l + 0.14),
            0.58,
            0.76
          );
          const coreHex = calibrateFaithful(primary.h, primary.s, primary.l, 0.46, 0.62);
          const deepHex = calibrateFaithful(
            primary.h,
            primary.s * 0.88,
            Math.max(0.32, primary.l - 0.14),
            0.34,
            0.48
          );
          resolve({
            palette: [brightHex, coreHex, deepHex],
            spectrumGradient: {
              left: brightHex,
              right: deepHex,
              split: 0.5,
              isDual: false,
            },
            coverCorners,
            coverFitScale,
          });
        }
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
  track_title: string | null;
  track_artist: string | null;
  hd_cover_url: string | null;
  artist_id: string | null;
  artists?: TrackArtistRef[];
  album_id: string | null;
  album_uri: string | null;
  context_uri: string | null;
  shuffle: boolean;
  repeat_mode: string;
  is_liked: boolean;
  device_type: string | null;
}

export interface MediaBridgeApi {
  isTauri: boolean;
  media: MediaState;
  spectrumRef: MutableRefObject<SpectrumFrame>;
  lyrics: LyricsState;
  queue: QueueTrackItem[];
  queueLoading: boolean;
  history: QueueTrackItem[];
  artistDetail: ArtistDetail | null;
  artistLoading: boolean;
  artistReleases: ArtistReleasesState | null;
  artistReleasesLoading: boolean;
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
  trackIndex: number;
  togglePlay: () => void;
  nextTrack: () => void;
  prevTrack: () => void;
  seekTo: (positionSec: number) => void;
  setVolume: (volume: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  reshuffleQueue: () => Promise<ReshuffleRollHandle>;
  cycleRepeat: () => void;
  toggleLike: () => void;
  checkTrackLiked: (trackId: string, forceFresh?: boolean) => Promise<boolean>;
  checkTracksSaved: (
    tracks: Array<{ id?: string; uri?: string; title?: string; artist?: string }>
  ) => Promise<Record<string, boolean>>;
  toggleTrackLike: (trackId: string, nextLike: boolean) => Promise<boolean>;
  findTrackPlaylists: (
    trackUri?: string,
    trackTitle?: string,
    trackArtist?: string
  ) => Promise<string[]>;
  refreshLyrics: () => void;
  refreshQueue: (silent?: boolean) => void;
  loadRecentlyPlayed: (silent?: boolean) => void;
  searchCatalog: (query: string) => Promise<void>;
  clearSearch: () => void;
  playQueueTrack: (index: number) => void;
  loadArtistDetail: (artistIdOverride?: string, artistNameOverride?: string) => void;
  loadArtistReleases: (
    artistId: string,
    group: ArtistReleaseGroup,
    append?: boolean
  ) => void;
  loadAlbumDetail: (albumIdOverride?: string) => void;
  loadAlbumByTrackId: (trackId: string) => void;
  loadPlaylists: (silent?: boolean, force?: boolean) => void;
  loadPlaylistDetail: (
    playlistId: string,
    fallbackMeta?: { name?: string; cover_url?: string },
    force?: boolean
  ) => void;
  followPlaylist: (playlistId: string) => Promise<boolean>;
  unfollowPlaylist: (playlistId: string) => Promise<boolean>;
  updatePlaylist: (
    playlistId: string,
    name: string,
    description: string,
    isPublic: boolean
  ) => Promise<boolean>;
  clearPlaylistDetail: () => void;
  loadDevices: () => void;
  transferDevice: (deviceId: string, deviceName: string) => void;
  addCurrentToPlaylist: (
    playlistId: string,
    playlistName: string,
    trackUriOverride?: string
  ) => Promise<boolean>;
  removeFromPlaylist: (
    playlistId: string,
    trackUri: string,
    trackTitle?: string,
    trackArtist?: string
  ) => Promise<boolean>;
  createPlaylist: (
    name: string,
    description: string,
    isPublic: boolean,
    addCurrentTrack: boolean,
    trackUriOverride?: string
  ) => Promise<boolean>;
  playUri: (uri: string, queueUris?: string[], options?: { preserveQueue?: boolean }) => void;
  playAlbumTrack: (albumUri: string, offsetPosition: number) => void;
  playContext: (contextUri: string, offsetPosition?: number, offsetUri?: string) => void;
  connectByok: (clientId: string) => Promise<boolean>;
  disconnectByok: () => Promise<void>;
  selectDemoTrack: (index: number) => void;
  syncIslandBounds: (left: number, top: number, width: number, height: number) => void;
  showToast: (msg: string) => void;
  clearToast: () => void;
}

const PLAYBACK_MODES_STORAGE_KEY = "cymic_playback_modes_v1";
const LOCAL_HISTORY_STORAGE_KEY = "cymic_local_history_v1";

function loadPersistedHistory(): QueueTrackItem[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x): x is QueueTrackItem => Boolean(x) && typeof x.title === "string" && Boolean(x.title.trim()))
      .slice(0, 30);
  } catch {
    return [];
  }
}

function savePersistedHistory(items: QueueTrackItem[]): void {
  try {
    window.localStorage.setItem(LOCAL_HISTORY_STORAGE_KEY, JSON.stringify(items.slice(0, 30)));
  } catch {
    // ignore storage quota errors
  }
}

function normalizeRepeat(mode: string): RepeatMode {
  if (mode === "track" || mode === "context") return mode;
  return "off";
}

function loadSavedPlaybackModes(fallback?: {
  shuffle?: boolean;
  repeatMode?: RepeatMode;
}): { shuffle: boolean; repeatMode: RepeatMode } {
  try {
    const raw = window.localStorage.getItem(PLAYBACK_MODES_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<{ shuffle: boolean; repeatMode: string }>;
      return {
        shuffle: Boolean(parsed.shuffle),
        repeatMode: normalizeRepeat(String(parsed.repeatMode || "off")),
      };
    }
  } catch {
    // ignore
  }
  return {
    shuffle: Boolean(fallback?.shuffle),
    repeatMode: fallback?.repeatMode ?? "off",
  };
}

function savePlaybackModes(shuffle: boolean, repeatMode: RepeatMode): void {
  try {
    window.localStorage.setItem(
      PLAYBACK_MODES_STORAGE_KEY,
      JSON.stringify({ shuffle, repeatMode })
    );
  } catch {
    // ignore
  }
}

let modesReconciledThisBoot = false;
let liveQueueSyncedThisBoot = false;

function isSameTrackTitle(aTitle: string, aArtist: string, bTitle: string, bArtist: string): boolean {
  const ta = aTitle.trim().toLowerCase();
  const tb = bTitle.trim().toLowerCase();
  if (!ta || !tb || ta !== tb) return false;
  const aa = aArtist.trim().toLowerCase();
  const ab = bArtist.trim().toLowerCase();
  if (!aa || !ab) return true;
  return aa === ab || aa.includes(ab) || ab.includes(aa);
}

/**
 * Sequential-mode local track recovery for Queue:
 * Spotify's `/v1/me/player/queue` strips all `spotify:local:` entries.
 * When playing sequentially (`!shuffle`) inside a playlist whose tracks we have cached,
 * splice local tracks back in ONLY where adjacent cloud tracks in the queue straddle
 * exclusively local tracks in the playlist (supports both ascending & descending order).
 */
function interleavePlaylistLocalTracks(
  queue: QueueTrackItem[],
  cur: { trackId?: string; trackUri?: string; title: string; artist: string; shuffle: boolean },
  playlistTracks: QueueTrackItem[]
): QueueTrackItem[] {
  if (cur.shuffle || queue.length === 0 || playlistTracks.length === 0) return queue;
  if (!playlistTracks.some((t) => t.is_local)) return queue;

  const findIndices = (
    id: string | undefined,
    uri: string | undefined,
    title: string,
    artist: string
  ): number[] => {
    const out: number[] = [];
    for (let i = 0; i < playlistTracks.length; i++) {
      const p = playlistTracks[i];
      if (
        (uri && p.uri && p.uri === uri) ||
        (id && p.id && p.id === id) ||
        isSameTrackTitle(title, artist, p.title, p.artist)
      ) {
        out.push(i);
      }
    }
    return out;
  };

  const findPureLocalGap = (
    fromIndices: number[],
    toIndices: number[],
    preferredDir: number
  ): { items: QueueTrackItem[]; dir: number } | null => {
    let best: { items: QueueTrackItem[]; dir: number; score: number } | null = null;
    for (const a of fromIndices) {
      for (const b of toIndices) {
        const diff = b - a;
        const absDiff = Math.abs(diff);
        if (absDiff < 2 || absDiff > 9) continue; // 1..8 local tracks strictly between a and b
        const dir = diff > 0 ? 1 : -1;
        let allLocal = true;
        const locals: QueueTrackItem[] = [];
        for (let k = a + dir; k !== b; k += dir) {
          const entry = playlistTracks[k];
          if (!entry?.is_local) {
            allLocal = false;
            break;
          }
          locals.push(entry);
        }
        if (!allLocal || locals.length === 0) continue;
        const dirBonus = preferredDir === 0 || preferredDir === dir ? 0 : 100;
        const score = dirBonus + locals.length;
        if (!best || score < best.score) {
          best = { items: locals, dir, score };
        }
      }
    }
    return best ? { items: best.items, dir: best.dir } : null;
  };

  const queueIndices = queue.map((q) => findIndices(q.id, q.uri, q.title, q.artist));

  // Infer sequential playback direction (+1 or -1) from adjacent cloud items in the queue
  let dirVotes = 0;
  for (let i = 0; i < queueIndices.length - 1; i++) {
    const aList = queueIndices[i];
    const bList = queueIndices[i + 1];
    if (aList.length === 0 || bList.length === 0) continue;
    let bestDiff = 0;
    let bestAbs = 999;
    for (const a of aList) {
      for (const b of bList) {
        const d = b - a;
        const ad = Math.abs(d);
        if (ad >= 1 && ad <= 9 && ad < bestAbs) {
          bestAbs = ad;
          bestDiff = d;
        }
      }
    }
    if (bestDiff > 0) dirVotes += 1;
    else if (bestDiff < 0) dirVotes -= 1;
  }
  const preferredDir = dirVotes > 0 ? 1 : dirVotes < 0 ? -1 : 0;

  const result: QueueTrackItem[] = [];
  const alreadyPresent = (cand: QueueTrackItem) =>
    queue.some(
      (q) =>
        (cand.uri && q.uri && q.uri === cand.uri) ||
        isSameTrackTitle(cand.title, cand.artist, q.title, q.artist)
    );

  // 1. Check local tracks sitting right between currently playing track and queue[0]
  if (!isWaitingPlaceholder(cur.title) && queueIndices[0].length > 0) {
    const curIndices = findIndices(cur.trackId, cur.trackUri, cur.title, cur.artist);
    if (curIndices.length > 0) {
      const leadGap = findPureLocalGap(curIndices, queueIndices[0], preferredDir);
      if (leadGap) {
        for (const loc of leadGap.items) {
          if (!alreadyPresent(loc)) result.push(loc);
        }
      }
    }
  }

  // 2. Check local tracks sitting between each adjacent pair in the cloud queue
  for (let i = 0; i < queue.length; i++) {
    result.push(queue[i]);
    if (i + 1 < queue.length && queueIndices[i].length > 0 && queueIndices[i + 1].length > 0) {
      const midGap = findPureLocalGap(queueIndices[i], queueIndices[i + 1], preferredDir);
      if (midGap) {
        for (const loc of midGap.items) {
          if (!alreadyPresent(loc)) result.push(loc);
        }
      }
    }
  }

  return result;
}

export function useMediaBridge(options?: {
  builtinPlayerEnabled?: boolean;
}): MediaBridgeApi {
  const builtinPlayerEnabled = options?.builtinPlayerEnabled ?? true;
  const isTauri = isTauriRuntime();
  const initialCacheRef = useRef<CachedSessionSnapshot | null | undefined>(undefined);
  if (initialCacheRef.current === undefined) {
    initialCacheRef.current = isTauri ? loadCachedSession() : null;
  }
  const initialCache = initialCacheRef.current;

  const [trackIndex, setTrackIndex] = useState(0);
  const spectrumRef = useRef<SpectrumFrame>(ZERO_SPECTRUM);
  const [lyrics, setLyrics] = useState<LyricsState>(EMPTY_LYRICS);
  const [queue, setQueue] = useState<QueueTrackItem[]>(() => initialCache?.queue ?? []);
  const [queueLoading, setQueueLoading] = useState(false);
  const [history, setHistory] = useState<QueueTrackItem[]>(() => (isTauri ? loadPersistedHistory() : []));
  const recentRefreshTimerRef = useRef<number | null>(null);
  const [artistDetail, setArtistDetail] = useState<ArtistDetail | null>(null);
  const [artistLoading, setArtistLoading] = useState(false);
  const [artistReleases, setArtistReleases] = useState<ArtistReleasesState | null>(null);
  const [artistReleasesLoading, setArtistReleasesLoading] = useState(false);
  const [albumDetail, setAlbumDetail] = useState<AlbumDetail | null>(null);
  const [albumLoading, setAlbumLoading] = useState(false);
  const [playlists, setPlaylists] = useState<PlaylistItem[]>(() => initialCache?.playlists ?? []);
  const [playlistsLoading, setPlaylistsLoading] = useState(false);
  const [playlistDetail, setPlaylistDetail] = useState<PlaylistDetail | null>(null);
  const [playlistDetailLoading, setPlaylistDetailLoading] = useState(false);
  const [devices, setDevices] = useState<DeviceItem[]>([]);
  const [devicesLoading, setDevicesLoading] = useState(false);
  const deviceTransferHoldRef = useRef<{ deviceId: string; until: number } | null>(null);
  const deviceTransferTimersRef = useRef<number[]>([]);
  const [recentTracks, setRecentTracks] = useState<QueueTrackItem[]>([]);
  const [recentLoading, setRecentLoading] = useState(false);
  const [recentNeedsReauth, setRecentNeedsReauth] = useState(false);
  const [searchResults, setSearchResults] = useState<SearchResultPayload | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const searchSeqRef = useRef(0);
  const hdCoverCacheRef = useRef<Map<string, string>>(loadPersistedHdCovers());
  const paletteCacheRef = useRef<Map<string, ExtractedCoverPalette>>(new Map());
  const sdkEngineRef = useRef<SpotifyWebPlayerEngine | null>(null);
  const sdkDeviceIdRef = useRef<string | null>(null);
  const sdkActiveRef = useRef<boolean>(false);
  const sdkLiveContextRef = useRef<string | null>(null);
  const sdkNeedsReauthShownRef = useRef<boolean>(false);
  const builtinEnabledRef = useRef<boolean>(builtinPlayerEnabled);
  builtinEnabledRef.current = builtinPlayerEnabled;
  const prevBuiltinEnabledRef = useRef<boolean>(builtinPlayerEnabled);
  const pendingHotTransferToBuiltinRef = useRef<{ play: boolean } | null>(null);
  const hotSwitchSeqRef = useRef(0);
  const [byokSessionSeq, setByokSessionSeq] = useState(0);
  const fullArtistCacheRef = useRef<
    Map<string, { artist: string; artists?: TrackArtistRef[] }>
  >(new Map());
  const rememberHdCover = useCallback((title?: string, artist?: string, hdUrl?: string) => {
    if (!title || !hdUrl || !hdUrl.startsWith("https://")) return;
    const key = `${title}|${artist ?? ""}`;
    const cache = hdCoverCacheRef.current;
    const existing = cache.get(key);
    if (existing === hdUrl) return;
    if (existing !== undefined) cache.delete(key);
    cache.set(key, hdUrl);
    while (cache.size > MAX_HD_COVER_CACHE) {
      const first = cache.keys().next().value;
      if (first === undefined) break;
      cache.delete(first);
    }
    schedulePersistHdCovers(cache);
  }, []);
  const rememberHdTracks = useCallback(
    (
      tracks: Array<{ title?: string; artist?: string; hd_cover_url?: string }>,
      fallbackHdUrl?: string
    ) => {
      for (const tr of tracks) {
        const hd = tr.hd_cover_url || fallbackHdUrl;
        if (hd && hd.startsWith("https://")) {
          rememberHdCover(tr.title, tr.artist, hd);
        }
      }
    },
    [rememberHdCover]
  );
  const lastPaletteSrcRef = useRef<string>("");
  const preloadedHdRef = useRef<Set<string>>(new Set());
  const prevTrackMetaRef = useRef<{ title: string; artist: string } | null>(null);
  const lastTrackChangedAtRef = useRef<number>(0);
  const recentTracksRef = useRef(recentTracks);
  recentTracksRef.current = recentTracks;
  const [byokStatus, setByokStatus] = useState<ByokStatus>(() => {
    if (
      !isTauri &&
      typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).get("connected") === "1"
    ) {
      return { ...DEFAULT_BYOK, connected: true, client_id: "demo-preview" };
    }
    return DEFAULT_BYOK;
  });
  const [byokConnecting, setByokConnecting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const initialTrack = DEMO_TRACKS[0];
  const [media, setMedia] = useState<MediaState>(() => {
    const savedModes = loadSavedPlaybackModes(initialCache?.media);
    if (isTauri) {
      return initialCache?.media
        ? {
            ...initialCache.media,
            shuffle: savedModes.shuffle,
            repeatMode: savedModes.repeatMode,
          }
        : {
            title: t("waitingTitle"),
            artist: t("waitingSub"),
            album: "",
            coverUrl: "",
            palette: ["#7c3aed", "#22d3ee", "#ec4899"],
            isPlaying: false,
            positionSec: 0,
            durationSec: 1,
            volume: 1,
            muted: false,
            shuffle: savedModes.shuffle,
            repeatMode: savedModes.repeatMode,
            sourceApp: "Spotify",
          };
    }
    return {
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
      shuffle: savedModes.shuffle,
      repeatMode: savedModes.repeatMode,
      sourceApp: initialTrack.sourceApp,
      isLiked: false,
    };
  });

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
  const lastAutoAdvanceKeyRef = useRef<string>("");
  // Preserves logical Shuffle state while playing plugin-managed `uris` batches
  // (Spotify forcibly resets `shuffle_state=false` whenever `PUT /play { uris }` is called).
  const managedShuffleRef = useRef<boolean | null>(null);
  const lastTrackKeyRef = useRef<string>(
    initialCache ? `${initialCache.media.title}|${initialCache.media.artist}` : ""
  );
  const toastTimerRef = useRef<number | null>(null);
  const clockAnchorRef = useRef<{ posSec: number; capturedAtMs: number; isPlaying: boolean }>({
    posSec: initialCache?.media.positionSec ?? 0,
    capturedAtMs: performance.now(),
    isPlaying: false,
  });
  const hasLiveSessionRef = useRef<boolean>(false);
  const lastCacheSavedAtRef = useRef<number>(0);

  // Guard timestamps prevent stale SMTC polls from fighting live user gestures
  const volumeGuardUntilRef = useRef<number>(0);
  const modeGuardUntilRef = useRef<number>(0);
  const skipGuardRef = useRef<{
    oldTitle: string;
    targetTitle?: string;
    untilMs: number;
  }>({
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
  const extraSyncTimersRef = useRef<number[]>([]);
  const shuffleCoalesceTimerRef = useRef<number | null>(null);
  const repeatCoalesceTimerRef = useRef<number | null>(null);
  const shuffleInFlightRef = useRef<boolean>(false);
  const repeatInFlightRef = useRef<boolean>(false);
  const pendingShuffleRef = useRef<boolean | null>(null);
  const pendingRepeatRef = useRef<RepeatMode | null>(null);
  const modeVerifyTimerRef = useRef<number | null>(null);
  const pendingVerifyKindsRef = useRef<Set<"shuffle" | "repeat">>(new Set());
  const playlistCacheRef = useRef<Map<string, PlaylistDetail>>(new Map());
  const queuePlaylistFetchedRef = useRef<Set<string>>(new Set());
  const playlistLoadSeqRef = useRef<number>(0);
  const playlistsInFlightRef = useRef(false);
  const playlistsLastFetchRef = useRef(0);
  const artistCacheRef = useRef<Map<string, ArtistDetail>>(new Map());
  const artistReleasesCacheRef = useRef<Map<string, ArtistReleasesState>>(new Map());
  const artistReleasesReqSeqRef = useRef(0);
  const reshuffleInFlightRef = useRef(false);
  // Holds queue UI strictly frozen while the 3D reshuffle die is spinning/braking so no
  // background `refreshQueue` timer can reveal the new queue before the die lands!
  const reshuffleRevealLockedRef = useRef(false);
  const pendingReshuffledQueueRef = useRef<QueueTrackItem[] | null>(null);
  // Guards against Spotify Cloud `/me/player/queue` propagation lag echoing the pre-jump queue
  // right after the user manually clicks a track inside Queue (`playQueueTrack`).
  const queueJumpGuardRef = useRef<{
    expectedHeadUri: string;
    expectedHeadTitle: string;
    jumpedKeys: Set<string>;
    untilMs: number;
  } | null>(null);
  const degenerateQueueRetryAtRef = useRef<number>(0);
  const seqPlayedUrisRef = useRef<Set<string>>(new Set());
  const albumCacheRef = useRef<Map<string, AlbumDetail>>(new Map());
  const likedCacheRef = useRef<Map<string, { liked: boolean; ts: number }>>(new Map());
  const artistInFlightRef = useRef<string | null>(null);
  const artistReqSeqRef = useRef(0);
  const albumInFlightRef = useRef<string | null>(null);
  const albumReqSeqRef = useRef(0);

  const showToast = useCallback((msg: string) => {
    setToast(localizeRuntimeMessage(msg));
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

  const syncSpotifyExtra = useCallback(async (): Promise<RustSpotifyExtraState | null> => {
    if (!isTauri || !byokRef.current.connected) return null;
    if ((mediaRef.current.sourceApp || "Spotify") !== "Spotify") return null;
    try {
      const extra = await invokeTauri<RustSpotifyExtraState>("spotify_get_extra_state");
      if (!extra) return null;
      // User's saved Shuffle & Repeat preferences are authoritative and NEVER auto-reset
      // by SMTC, 204 idle responses, or Spotify's forced shuffle=false on `uris` batches.
      // On first active playback sync after app boot, silently align Spotify's player if drifted.
      if (!modesReconciledThisBoot && extra.track_id) {
        modesReconciledThisBoot = true;
        const desiredShuffle = mediaRef.current.shuffle;
        const desiredRepeat = mediaRef.current.repeatMode;
        if (extra.context_uri && extra.shuffle !== desiredShuffle) {
          void invokeTauri("media_set_shuffle", { active: desiredShuffle }).catch(() => {});
        }
        if (normalizeRepeat(extra.repeat_mode) !== desiredRepeat) {
          void invokeTauri("media_set_repeat", { mode: desiredRepeat }).catch(() => {});
        }
      }
      // Guard against Spotify Cloud propagation lag (~300-800ms after SMTC track change):
      // NEVER let a stale cloud response from the previous song overwrite the new song's HD cover or IDs!
      const curTitle = mediaRef.current.title;
      const curArtist = mediaRef.current.artist;
      const hasActiveLocalTrack =
        Boolean(curTitle) && curTitle !== "等待播放..." && curTitle !== "Waiting...";
      if (
        hasActiveLocalTrack &&
        extra.track_title &&
        !isSameTrackTitle(curTitle, curArtist, extra.track_title, extra.track_artist ?? "")
      ) {
        return null;
      }

      const applyHdPalette = (hdUrl: string, expectedTitle: string) => {
        if (!hdUrl || hdUrl === lastPaletteSrcRef.current) return;
        lastPaletteSrcRef.current = hdUrl;
        void extractPaletteFromImage(hdUrl).then((extracted) => {
          if (!extracted) return;
          if (mediaRef.current.title !== expectedTitle) return;
          setMedia((prev) => ({
            ...prev,
            palette: extracted.palette,
            spectrumGradient: extracted.spectrumGradient,
            coverCorners: extracted.coverCorners,
            coverFitScale: extracted.coverFitScale,
          }));
        });
      };

      setMedia((prev) => {
        if (
          prev.title &&
          prev.title !== "等待播放..." &&
          prev.title !== "Waiting..." &&
          extra.track_title &&
          !isSameTrackTitle(prev.title, prev.artist, extra.track_title, extra.track_artist ?? "")
        ) {
          return prev;
        }
        const nextTrackId = extra.track_id ?? prev.trackId;
        const nextTrackUri = extra.track_uri ?? prev.trackUri;
        const nextHdCover = extra.hd_cover_url ?? prev.hdCoverUrl;
        const apiArtist = extra.track_artist?.trim() || "";
        const nextArtist =
          apiArtist &&
          (!prev.artist ||
            apiArtist.includes(",") ||
            apiArtist.length > prev.artist.length)
            ? apiArtist
            : prev.artist;
        const nextArtists =
          extra.artists && extra.artists.length > 0 ? extra.artists : prev.artists;
        if (apiArtist && prev.title) {
          const rawKey = lastTrackKeyRef.current || `${prev.title}|${prev.artist}`;
          fullArtistCacheRef.current.set(rawKey, {
            artist: apiArtist,
            artists: extra.artists,
          });
          if (fullArtistCacheRef.current.size > 120) {
            const first = fullArtistCacheRef.current.keys().next().value;
            if (first !== undefined) fullArtistCacheRef.current.delete(first);
          }
        }
        if (nextHdCover && prev.title && extra.track_title) {
          rememberHdCover(prev.title, prev.artist, nextHdCover);
          if (nextArtist !== prev.artist) {
            rememberHdCover(prev.title, nextArtist, nextHdCover);
          }
          applyHdPalette(nextHdCover, prev.title);
        }
        const nextArtistId = extra.artist_id ?? prev.artistId;
        const nextAlbumId = extra.album_id ?? prev.albumId;
        const nextAlbumUri = extra.album_uri ?? prev.albumUri;
        const nextContextUri = extra.context_uri ?? prev.contextUri;
        const nextLiked = extra.is_liked;
        const nextDeviceType = extra.device_type ?? prev.activeDeviceType;

        if (
          prev.artist === nextArtist &&
          prev.artists === nextArtists &&
          prev.trackId === nextTrackId &&
          prev.trackUri === nextTrackUri &&
          prev.hdCoverUrl === nextHdCover &&
          prev.artistId === nextArtistId &&
          prev.albumId === nextAlbumId &&
          prev.albumUri === nextAlbumUri &&
          prev.contextUri === nextContextUri &&
          prev.isLiked === nextLiked &&
          prev.activeDeviceType === nextDeviceType
        ) {
          return prev;
        }
        return {
          ...prev,
          artist: nextArtist,
          artists: nextArtists,
          trackId: nextTrackId,
          trackUri: nextTrackUri,
          hdCoverUrl: nextHdCover,
          artistId: nextArtistId,
          albumId: nextAlbumId,
          albumUri: nextAlbumUri,
          contextUri: nextContextUri,
          isLiked: nextLiked,
          activeDeviceType: nextDeviceType,
        };
      });
      return extra;
    } catch {
      // Ignore transient network errors
      return null;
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

      // Never mutate visible queue while the 3D reshuffle die is still spinning/braking,
      // and preserve zero-stutter staged reshuffled queue until user advances / clicks / finishes current track
      if (
        reshuffleRevealLockedRef.current ||
        (pendingReshuffledQueueRef.current && pendingReshuffledQueueRef.current.length > 0)
      ) {
        return;
      }

      // Show loading spinner only when we have no cached items yet (instant render on repeat open)
      const showSpinner = !silent && queueRef.current.length === 0;
      if (showSpinner) setQueueLoading(true);
      try {
        const res = await invokeTauri<{
          currently_playing: QueueTrackItem | null;
          queue: QueueTrackItem[];
        }>("spotify_get_queue");
        if (res) {
          // Strip stale leading track(s) if Spotify's cloud queue hasn't popped the newly playing track yet,
          // and guard against Spotify Connect's transient degenerate single-track echo (where `/me/player/queue`
          // briefly returns 6-20 identical copies of the current track right after a manual queue jump!)
          const cur = mediaRef.current;
          let cleaned = Array.isArray(res.queue) ? res.queue : [];
          let curFoundInQueueHead = false;
          if (!isWaitingPlaceholder(cur.title)) {
            const isCurrentItem = (it: QueueTrackItem) =>
              (Boolean(cur.trackId) && Boolean(it.id) && it.id === cur.trackId) ||
              isSameTrackTitle(cur.title, cur.artist, it.title, it.artist);

            if (cleaned.length >= 2 && cleaned.every(isCurrentItem)) {
              // Transient Spotify Connect repeat/sync echo: NEVER replace a valid queue with N copies
              // of the current song; hold existing queue and schedule one delayed silent re-check.
              const nowMs = performance.now();
              if (nowMs - degenerateQueueRetryAtRef.current > 2500) {
                degenerateQueueRetryAtRef.current = nowMs;
                window.setTimeout(() => {
                  void refreshQueue(true);
                }, 900);
              }
              return;
            }

            let stripIdx = 0;
            while (stripIdx < cleaned.length && isCurrentItem(cleaned[stripIdx])) {
              stripIdx += 1;
              curFoundInQueueHead = true;
            }
            if (stripIdx > 0) cleaned = cleaned.slice(stripIdx);

            // Local-file playback fix: Spotify Cloud cannot represent `spotify:local:` tracks, so
            // `/v1/me/player/queue` promotes the REAL next cloud track into `currently_playing` and
            // omits it from `queue[]`. Restore it at index 0 unless it is the current track or a
            // transient (<1.8s) stale cloud echo of the just-left track.
            const cp = res.currently_playing;
            if (cp && cp.title && !curFoundInQueueHead) {
              const cpMatchesCurrent =
                (Boolean(cur.trackId) && Boolean(cp.id) && cp.id === cur.trackId) ||
                isSameTrackTitle(cur.title, cur.artist, cp.title, cp.artist);
              const prev = prevTrackMetaRef.current;
              const inCloudLagWindow = Date.now() - lastTrackChangedAtRef.current < 1800;
              const cpIsStalePrev =
                inCloudLagWindow &&
                Boolean(prev?.title) &&
                isSameTrackTitle(prev!.title, prev!.artist, cp.title, cp.artist);
              const alreadyHead =
                cleaned.length > 0 &&
                ((Boolean(cp.id) && cleaned[0].id === cp.id) ||
                  isSameTrackTitle(cp.title, cp.artist, cleaned[0].title, cleaned[0].artist));
              if (!cpMatchesCurrent && !cpIsStalePrev && !alreadyHead) {
                cleaned = [cp, ...cleaned];
              }
            }
          }

          // In sequential playback (shuffle OFF), interleave any local tracks omitted by Spotify Cloud
          // from the active playlist's cached track order (zero false insertions, 1 lazy fetch max per playlist).
          if (
            cleaned.length > 0 &&
            !cur.shuffle &&
            cur.contextUri?.startsWith("spotify:playlist:") &&
            !cur.contextUri.startsWith("spotify:playlist:37i9d")
          ) {
            const plId = cur.contextUri.slice("spotify:playlist:".length);
            const cachedPl = lruGet(playlistCacheRef.current, plId);
            if (cachedPl && cachedPl.tracks.length > 0) {
              cleaned = interleavePlaylistLocalTracks(cleaned, cur, cachedPl.tracks);
            } else if (!queuePlaylistFetchedRef.current.has(plId)) {
              queuePlaylistFetchedRef.current.add(plId);
              void invokeTauri<PlaylistDetail>("spotify_get_playlist_detail", {
                playlistId: plId,
              })
                .then((detail) => {
                  if (!detail || detail.tracks.length === 0) return;
                  lruSet(playlistCacheRef.current, plId, detail, 12);
                  const liveCur = mediaRef.current;
                  if (
                    !liveCur.shuffle &&
                    liveCur.contextUri === `spotify:playlist:${plId}` &&
                    queueRef.current.length > 0
                  ) {
                    setQueue((prevQ) => interleavePlaylistLocalTracks(prevQ, liveCur, detail.tracks));
                  }
                })
                .catch(() => {});
            }
          }

          // Preload upcoming 2 covers (both thumbnail + 640px HD) into WebView cache for 0ms HD switch
          for (const upcoming of cleaned.slice(0, 2)) {
            if (upcoming.cover_url) {
              const preload = new Image();
              preload.src = upcoming.cover_url;
            }
            if (upcoming.hd_cover_url && !preloadedHdRef.current.has(upcoming.hd_cover_url)) {
              if (preloadedHdRef.current.size > 64) preloadedHdRef.current.clear();
              preloadedHdRef.current.add(upcoming.hd_cover_url);
              const preloadHd = new Image();
              preloadHd.crossOrigin = "anonymous";
              preloadHd.src = upcoming.hd_cover_url;
            }
          }

          if (cleaned.length > 0) {
            // Suppress stale pre-jump Spotify Cloud queue echoes right after `playQueueTrack`
            // so the optimistically slid-up queue NEVER flashes back to the old queue!
            const jumpGuard = queueJumpGuardRef.current;
            if (jumpGuard) {
              if (performance.now() >= jumpGuard.untilMs) {
                queueJumpGuardRef.current = null;
              } else {
                const head = cleaned[0];
                const headUri = head.uri || (head.id ? `spotify:track:${head.id}` : "");
                const headTitleKey = head.title.trim().toLowerCase();
                const matchesExpected =
                  (Boolean(jumpGuard.expectedHeadUri) && headUri === jumpGuard.expectedHeadUri) ||
                  (Boolean(jumpGuard.expectedHeadTitle) &&
                    headTitleKey === jumpGuard.expectedHeadTitle);
                if (matchesExpected) {
                  queueJumpGuardRef.current = null;
                } else {
                  const headIsStaleJumped =
                    (Boolean(headUri) && jumpGuard.jumpedKeys.has(headUri)) ||
                    (Boolean(headTitleKey) && jumpGuard.jumpedKeys.has(headTitleKey));
                  if (headIsStaleJumped) {
                    return;
                  }
                  queueJumpGuardRef.current = null;
                }
              }
            }
            rememberHdTracks(cleaned);
            liveQueueSyncedThisBoot = true;
            setQueue(cleaned);
          } else if (mediaRef.current.isPlaying && hasLiveSessionRef.current) {
            // Only clear queue when Spotify is actively playing and genuinely reached the end
            setQueue([]);
          }
        }
      } catch (e) {
        if (!silent) showToast(String(e));
      } finally {
        setQueueLoading(false);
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
    let unlistenLocale: (() => void) | undefined;
    let unlistenDesktopClosed: (() => void) | undefined;
    let disposed = false;
    const startupQueueTimers: number[] = [];

    (async () => {
      const { listen } = await import("@tauri-apps/api/event");
      if (disposed) return;

      // Sync initial resolved locale (OS auto-detect or saved manual override) to Rust Accept-Language
      void invokeTauri("spotify_set_locale", { locale: getResolvedLocale() }).catch(() => {});

      unlistenLocale = await listen<string>("app://locale", (event) => {
        const p = event.payload;
        if (p === "auto" || p === "zh-CN" || p === "en") {
          const resolved = setAppLocalePref(p as LocalePref);
          void invokeTauri("spotify_set_locale", { locale: resolved }).catch(() => {});
          // Clear cached metadata so next visit fetches localized strings
          artistCacheRef.current.clear();
          artistReleasesCacheRef.current.clear();
          albumCacheRef.current.clear();
          playlistCacheRef.current.clear();
          if (byokRef.current.connected) {
            void refreshQueue(true);
            void loadPlaylists(true);
          }
        }
      });

      // Load saved BYOK status and warm up queue cache immediately in background
      try {
        const st = await invokeTauri<ByokStatus>("spotify_byok_status");
        if (st && !disposed) {
          setByokStatus(st);
          byokRef.current = st;
          if (st.connected) {
            void syncSpotifyExtra();
            void refreshQueue(true);
            // Silently fetch active device once on boot so device button shows phone/desktop icon & dot
            void invokeTauri<DeviceItem[]>("spotify_get_devices")
              .then((list) => {
                if (list && !disposed) setDevices(list);
              })
              .catch(() => {});
            // Retry silently while Spotify Desktop finishes warm-launching / Connect registration
            for (const delay of [1600, 4200]) {
              startupQueueTimers.push(
                window.setTimeout(() => {
                  if (!disposed && byokRef.current.connected && !liveQueueSyncedThisBoot) {
                    void refreshQueue(true);
                  }
                }, delay)
              );
            }
          }
        }
      } catch {
        // ignore
      }

      const applyPayload = async (payload: RustMediaPayload) => {
        const now = performance.now();
        // When Cymic's built-in Web Playback SDK owns playback, defer SMTC frames so WebView2's
        // own MediaSession or stale Spotify Desktop SMTC never fights the SDK's native stream state.
        if (
          sdkActiveRef.current &&
          (mediaRef.current.isPlaying ||
            (payload.source_app || "Spotify") === "Spotify" ||
            (payload.source_app || "").toLowerCase().includes("cymic") ||
            (payload.source_app || "").toLowerCase().includes("webview"))
        ) {
          return;
        }
        // If Spotify is still cold-booting and reports empty metadata, preserve cached last-session display
        if (!payload.title.trim()) {
          if (mediaRef.current.title && mediaRef.current.title !== "等待播放...") {
            return;
          }
        } else {
          hasLiveSessionRef.current = true;
        }

        // If user just clicked Next/Queue track optimistically, ignore stale or intermediate SMTC frames
        if (now < skipGuardRef.current.untilMs && payload.title) {
          const { oldTitle, targetTitle } = skipGuardRef.current;
          if (targetTitle) {
            if (payload.title !== targetTitle) {
              return;
            }
            skipGuardRef.current.untilMs = 0;
          } else if (payload.title === oldTitle) {
            return;
          } else {
            skipGuardRef.current.untilMs = 0;
          }
        } else if (payload.title && payload.title !== skipGuardRef.current.oldTitle) {
          skipGuardRef.current.untilMs = 0;
        }

        const cover = payload.cover_data_uri ?? "";
        if (cover && cover !== lastCoverRef.current) {
          lastCoverRef.current = cover;
          // Non-blocking async palette extraction so title & cover paint in 0ms without waiting for canvas decode!
          void extractPaletteFromImage(cover).then((extracted) => {
            if (extracted && lastCoverRef.current === cover) {
              setMedia((prev) => ({
                ...prev,
                palette: extracted.palette,
                spectrumGradient: extracted.spectrumGradient,
                coverCorners: extracted.coverCorners,
                coverFitScale: extracted.coverFitScale,
              }));
            }
          });
        }

        const trackKey = `${payload.title}|${payload.artist}`;
        const sourceChanged =
          (payload.source_app || "Spotify") !== (mediaRef.current.sourceApp || "Spotify");
        const trackChanged =
          Boolean(payload.title) && (trackKey !== lastTrackKeyRef.current || sourceChanged);

        if (trackChanged) {
          const prevMedia = mediaRef.current;
          if (
            prevMedia.title &&
            prevMedia.title !== "等待播放..." &&
            prevMedia.title !== "Waiting..." &&
            prevMedia.title !== "Waiting for playback..."
          ) {
            prevTrackMetaRef.current = { title: prevMedia.title, artist: prevMedia.artist };
            const prevUri =
              prevMedia.trackUri || (prevMedia.trackId ? `spotify:track:${prevMedia.trackId}` : "");
            const entry: QueueTrackItem = {
              id: prevMedia.trackId || `local-${Date.now()}`,
              uri: prevUri || undefined,
              title: prevMedia.title,
              artist: prevMedia.artist,
              artist_id: prevMedia.artistId,
              artists: prevMedia.artists,
              album: prevMedia.album,
              album_id: prevMedia.albumId,
              cover_url: prevMedia.hdCoverUrl || prevMedia.coverUrl,
              hd_cover_url: prevMedia.hdCoverUrl,
              duration_sec: prevMedia.durationSec,
              added_at: new Date().toISOString(),
            };
            setHistory((h) => {
              const next = [
                entry,
                ...h.filter(
                  (x) =>
                    !(
                      (prevUri && x.uri === prevUri) ||
                      isSameTrackTitle(x.title, x.artist, prevMedia.title, prevMedia.artist)
                    )
                ),
              ].slice(0, 30);
              savePersistedHistory(next);
              return next;
            });
            if (byokRef.current.connected) {
              if (recentRefreshTimerRef.current !== null) {
                window.clearTimeout(recentRefreshTimerRef.current);
              }
              recentRefreshTimerRef.current = window.setTimeout(() => {
                recentRefreshTimerRef.current = null;
                void invokeTauri<QueueTrackItem[]>("spotify_get_recently_played")
                  .then((list) => {
                    if (Array.isArray(list)) {
                      rememberHdTracks(list);
                      setRecentTracks(list);
                    }
                  })
                  .catch(() => {});
              }, 2600);
            }
          }
          lastTrackChangedAtRef.current = Date.now();
          lastTrackKeyRef.current = trackKey;

          // 0ms immediate queue pop + 640px HD cover reuse on ANY track advance:
          // eliminates misaligned SMTC->HD pixel shift completely for queued tracks!
          const curQ = queueRef.current;
          const stagedDesktop = pendingReshuffledQueueRef.current;
          let matchedQueueHd: string | undefined = undefined;
          if (stagedDesktop && stagedDesktop.length > 0 && mediaRef.current.repeatMode !== "track") {
            const matchesStagedHead = isSameTrackTitle(
              payload.title,
              payload.artist,
              stagedDesktop[0].title,
              stagedDesktop[0].artist
            );
            if (!matchesStagedHead) {
              pendingReshuffledQueueRef.current = null;
              const batchUris = stagedDesktop
                .map((it) => it.uri || (it.id ? `spotify:track:${it.id}` : ""))
                .filter((u) => Boolean(u) && !u.startsWith("spotify:local:"));
              if (batchUris.length > 0) {
                managedShuffleRef.current = true;
                modeGuardUntilRef.current = performance.now() + 2600;
                setQueue(stagedDesktop.slice(1));
                void invokeTauri("spotify_play_uris", { uris: batchUris })
                  .then(() => scheduleQueueAutoRefresh([550, 1400]))
                  .catch(() => {});
              }
            } else {
              pendingReshuffledQueueRef.current = null;
              matchedQueueHd = stagedDesktop[0].hd_cover_url || undefined;
              setQueue(stagedDesktop.slice(1));
            }
          } else {
            const matchedHeadIdx = curQ
              .slice(0, 3)
              .findIndex((item) =>
                isSameTrackTitle(payload.title, payload.artist, item.title, item.artist)
              );
            matchedQueueHd =
              matchedHeadIdx >= 0 ? curQ[matchedHeadIdx]?.hd_cover_url || undefined : undefined;
            if (matchedHeadIdx >= 0) {
              setQueue(curQ.slice(matchedHeadIdx + 1));
            }
          }

          void fetchLyricsForTrack(
            payload.title,
            payload.artist,
            payload.album,
            payload.duration_sec
          );
          const isSpotifySource = (payload.source_app || "Spotify") === "Spotify";
          if (isSpotifySource && byokRef.current.connected) {
            // Reuse queued/cached 640px HD cover immediately at t=0ms (zero SMTC->HD shift!),
            // and re-extract palette from the latest HD cover when available
            const immediateHd = matchedQueueHd || hdCoverCacheRef.current.get(trackKey);
            if (immediateHd) {
              hdCoverCacheRef.current.set(trackKey, immediateHd);
              lastPaletteSrcRef.current = immediateHd;
              void extractPaletteFromImage(immediateHd).then((extracted) => {
                if (!extracted) return;
                if (`${mediaRef.current.title}|${mediaRef.current.artist}` !== trackKey) return;
                setMedia((prev) => ({
                  ...prev,
                  palette: extracted.palette,
                  spectrumGradient: extracted.spectrumGradient,
                  coverCorners: extracted.coverCorners,
                  coverFitScale: extracted.coverFitScale,
                }));
              });
            }
            setMedia((prev) => ({
              ...prev,
              trackId: undefined,
              trackUri: undefined,
              hdCoverUrl: immediateHd,
              artistId: undefined,
              artists: undefined,
              albumId: undefined,
              albumUri: undefined,
            }));
            for (const id of extraSyncTimersRef.current) {
              window.clearTimeout(id);
            }
            extraSyncTimersRef.current = [350, 850, 1500, 2600].map((delay) =>
              window.setTimeout(() => void syncSpotifyExtra(), delay)
            );
            const jumpActive =
              Boolean(queueJumpGuardRef.current) &&
              performance.now() < (queueJumpGuardRef.current?.untilMs ?? 0);
            if (!jumpActive) {
              scheduleQueueAutoRefresh([850, 2000]);
            }
          } else {
            // Non-Spotify media source (e.g. YouTube / YouTube Music / local player):
            // clear previous Spotify HD cover & track IDs immediately and skip Spotify API polls.
            for (const id of extraSyncTimersRef.current) {
              window.clearTimeout(id);
            }
            extraSyncTimersRef.current = [];
            setMedia((prev) => ({
              ...prev,
              trackId: undefined,
              trackUri: undefined,
              hdCoverUrl: undefined,
              artistId: undefined,
              artists: undefined,
              albumId: undefined,
              albumUri: undefined,
            }));
          }
        }

        const nowTs = performance.now();
        const volumeGuarded = nowTs < volumeGuardUntilRef.current;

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

        setMedia((prev) => {
          const nextTitle = payload.title || t("waitingTitle");
          const rawSmtcArtist = payload.artist || "";
          const cachedFull = fullArtistCacheRef.current.get(trackKey);
          const keepEnrichedSameTrack =
            !trackChanged &&
            Boolean(prev.artist) &&
            Boolean(rawSmtcArtist) &&
            prev.artist.includes(",") &&
            prev.artist.toLowerCase().includes(rawSmtcArtist.toLowerCase());
          const nextArtist = cachedFull?.artist || (keepEnrichedSameTrack ? prev.artist : rawSmtcArtist);
          const nextArtists = cachedFull?.artists ?? (trackChanged ? undefined : prev.artists);
          const nextAlbum = payload.album || "";
          const nextCover = cover ? cover : trackChanged ? "" : prev.coverUrl;
          const nextDur = Math.max(1, payload.duration_sec || 1);
          const nextVol = volumeGuarded ? prev.volume : payload.volume;
          const nextMuted = volumeGuarded ? prev.muted : payload.muted;
          // Never let Windows SMTC dummy false/"off" overwrite user's persistent Shuffle & Repeat settings
          const nextShuffle = prev.shuffle;
          const nextRepeat = prev.repeatMode;
          const nextSource = payload.source_app || "Spotify";

          if (
            prev.title === nextTitle &&
            prev.artist === nextArtist &&
            prev.album === nextAlbum &&
            prev.coverUrl === nextCover &&
            prev.isPlaying === effectivePlaying &&
            Math.abs(prev.positionSec - effectivePos) <= 0.12 &&
            Math.abs(prev.durationSec - nextDur) <= 0.1 &&
            Math.abs(prev.volume - nextVol) <= 0.002 &&
            prev.muted === nextMuted &&
            prev.shuffle === nextShuffle &&
            prev.repeatMode === nextRepeat &&
            prev.sourceApp === nextSource
          ) {
            return prev;
          }

          return {
            ...prev,
            title: nextTitle,
            artist: nextArtist,
            artists: nextArtists,
            album: nextAlbum,
            coverUrl: nextCover,
            isPlaying: effectivePlaying,
            positionSec: effectivePos,
            durationSec: nextDur,
            volume: nextVol,
            muted: nextMuted,
            shuffle: nextShuffle,
            repeatMode: nextRepeat,
            sourceApp: nextSource,
          };
        });
      };

      unlistenState = await listen<RustMediaPayload>("media://state", (event) => {
        void applyPayload(event.payload);
      });

      // Seamless automatic handoff when user closes Spotify Desktop mid-playback while Built-in Player is enabled:
      // Transfers/resumes the exact track & second onto Cymic's warm WebView2 player and re-syncs WASAPI spectrum!
      unlistenDesktopClosed = await listen<{
        position_sec: number;
        title: string;
        artist: string;
      }>("app://smtc-spotify-closed", (event) => {
        if (disposed) return;
        if (!builtinEnabledRef.current || !byokRef.current.connected || sdkActiveRef.current) {
          return;
        }
        const cur = mediaRef.current;
        const posSec =
          typeof event.payload?.position_sec === "number" && Number.isFinite(event.payload.position_sec)
            ? Math.max(0, event.payload.position_sec)
            : Math.max(0, cur.positionSec);
        const fallbackPositionMs = Math.round(posSec * 1000);
        const fallbackUris: string[] = [];
        if (cur.trackUri && !cur.trackUri.startsWith("spotify:local:")) {
          fallbackUris.push(cur.trackUri);
        } else if (cur.trackId) {
          fallbackUris.push(`spotify:track:${cur.trackId}`);
        }
        for (const item of queueRef.current.slice(0, 20)) {
          const u = item.uri || (item.id ? `spotify:track:${item.id}` : "");
          if (u && !u.startsWith("spotify:local:") && !fallbackUris.includes(u)) {
            fallbackUris.push(u);
          }
        }

        void sdkEngineRef.current?.activateElement();
        playGuardRef.current = {
          targetPlaying: true,
          untilMs: performance.now() + 2400,
        };
        const resumeDirectOnBuiltin = () =>
          invokeTauri("media_toggle_play", {
            fallbackContextUri: cur.contextUri ?? null,
            fallbackTrackUri: cur.trackUri ?? (cur.trackId ? `spotify:track:${cur.trackId}` : null),
            fallbackUris: fallbackUris.length > 0 ? fallbackUris : null,
            fallbackPositionMs,
          });

        const warmId = sdkDeviceIdRef.current;
        const hasLiveCtx = Boolean(
          cur.contextUri &&
            (cur.contextUri.startsWith("spotify:playlist:") ||
              cur.contextUri.startsWith("spotify:album:"))
        );
        const handoffPromise = warmId
          ? invokeTauri("spotify_hot_switch_to_builtin", {
              deviceId: warmId,
              play: true,
              fallbackContextUri: cur.contextUri ?? null,
              fallbackUris,
              fallbackPositionMs,
              shuffle: cur.shuffle,
              hasLiveContext: hasLiveCtx,
            }).catch(() => resumeDirectOnBuiltin())
          : resumeDirectOnBuiltin();

        void handoffPromise
          .then(() => {
            if (!disposed) {
              showToast(t("desktopClosedAutoBuiltinToast"));
              scheduleQueueAutoRefresh([650, 1500]);
            }
          })
          .catch(() => {
            playGuardRef.current.untilMs = 0;
          });
      });

      unlistenSpectrum = await listen<RustSpectrumPayload>(
        "media://spectrum",
        (event) => {
          // Mutate ref directly at 60Hz — eliminates 60fps full-tree React re-renders!
          spectrumRef.current = {
            bins: event.payload.bins,
            bassEnergy: event.payload.bass_energy,
            overallEnergy: event.payload.overall_energy,
          };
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
      unlistenLocale?.();
      unlistenDesktopClosed?.();
      for (const id of startupQueueTimers) {
        window.clearTimeout(id);
      }
      for (const id of queueReloadTimersRef.current) {
        window.clearTimeout(id);
      }
      for (const id of extraSyncTimersRef.current) {
        window.clearTimeout(id);
      }
      if (shuffleCoalesceTimerRef.current !== null) {
        window.clearTimeout(shuffleCoalesceTimerRef.current);
      }
      if (repeatCoalesceTimerRef.current !== null) {
        window.clearTimeout(repeatCoalesceTimerRef.current);
      }
      if (modeVerifyTimerRef.current !== null) {
        window.clearTimeout(modeVerifyTimerRef.current);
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

  // Sync tray Built-in Player toggle to Rust AND execute seamless live hot-switches ON <-> OFF.
  // Because the embedded Spotify Web Playback SDK singleton stays connected across toggles
  // (never hitting Spotify SDK's `disconnect()` + `new Spotify.Player()` zombie-404 bug!),
  // switching back from Desktop -> Built-in transfers instantaneously over the already-warm device!
  useEffect(() => {
    if (!isTauri) return;
    const prevEnabled = prevBuiltinEnabledRef.current;
    prevBuiltinEnabledRef.current = builtinPlayerEnabled;
    const isUserHotSwitch = prevEnabled !== builtinPlayerEnabled;

    void invokeTauri("spotify_set_builtin_player", {
      enabled: builtinPlayerEnabled,
      deviceId: builtinPlayerEnabled ? sdkDeviceIdRef.current : null,
    }).catch(() => {});

    if (!isUserHotSwitch || !byokStatus.connected) return;

    const buildHandoffPayload = () => {
      const cur = mediaRef.current;
      const uris: string[] = [];
      if (cur.trackUri && !cur.trackUri.startsWith("spotify:local:")) {
        uris.push(cur.trackUri);
      } else if (cur.trackId) {
        uris.push(`spotify:track:${cur.trackId}`);
      }
      const sourceQ =
        pendingReshuffledQueueRef.current && pendingReshuffledQueueRef.current.length > 0
          ? pendingReshuffledQueueRef.current
          : queueRef.current;
      for (const item of sourceQ.slice(0, 40)) {
        const u = item.uri || (item.id ? `spotify:track:${item.id}` : "");
        if (u && !u.startsWith("spotify:local:") && !uris.includes(u)) {
          uris.push(u);
        }
      }
      const hasStaged = Boolean(
        pendingReshuffledQueueRef.current && pendingReshuffledQueueRef.current.length > 0
      );
      const hasLiveContext =
        !hasStaged &&
        (sdkActiveRef.current
          ? Boolean(
              sdkLiveContextRef.current &&
                (sdkLiveContextRef.current.startsWith("spotify:playlist:") ||
                  sdkLiveContextRef.current.startsWith("spotify:album:"))
            )
          : Boolean(
              cur.contextUri &&
                (cur.contextUri.startsWith("spotify:playlist:") ||
                  cur.contextUri.startsWith("spotify:album:"))
            ));
      return {
        fallbackContextUri: cur.contextUri ?? null,
        fallbackUris: uris,
        fallbackPositionMs: Math.max(0, Math.round(cur.positionSec * 1000)),
        shuffle: cur.shuffle,
        hasLiveContext,
      };
    };

    const seq = ++hotSwitchSeqRef.current;
    if (!builtinPlayerEnabled) {
      pendingHotTransferToBuiltinRef.current = null;
      if (sdkActiveRef.current && mediaRef.current.isPlaying) {
        const handoff = buildHandoffPayload();
        pendingReshuffledQueueRef.current = null;
        showToast(t("switchingToDesktopToast"));
        void invokeTauri<string>("spotify_hot_switch_to_desktop", {
          play: true,
          excludeDeviceId: sdkDeviceIdRef.current,
          ...handoff,
        })
          .then(() => {
            if (hotSwitchSeqRef.current !== seq) return;
            sdkActiveRef.current = false;
            void invokeTauri("media_set_builtin_playing", { playing: false }).catch(() => {});
            showToast(t("switchedToDesktopToast"));
            scheduleQueueAutoRefresh([650, 1500]);
          })
          .catch((e) => {
            if (hotSwitchSeqRef.current !== seq) return;
            showToast(localizeRuntimeMessage(String(e)));
          });
      }
      return;
    }

    // Hot-switch Desktop -> Built-in while actively playing
    if (mediaRef.current.isPlaying) {
      showToast(t("switchingToBuiltinToast"));
      const warmId = sdkDeviceIdRef.current;
      if (warmId && sdkEngineRef.current) {
        const handoff = buildHandoffPayload();
        pendingHotTransferToBuiltinRef.current = null;
        pendingReshuffledQueueRef.current = null;
        void sdkEngineRef.current.activateElement();
        void invokeTauri("spotify_hot_switch_to_builtin", {
          deviceId: warmId,
          play: true,
          ...handoff,
        })
          .then(() => {
            if (hotSwitchSeqRef.current !== seq) return;
            showToast(t("switchedToBuiltinToast"));
            scheduleQueueAutoRefresh([650, 1500]);
          })
          .catch((e) => {
            if (hotSwitchSeqRef.current !== seq) return;
            showToast(localizeRuntimeMessage(String(e)));
          });
      } else {
        // SDK is still connecting on cold boot: `onReady` will complete the hot-switch
        pendingHotTransferToBuiltinRef.current = { play: true };
      }
    }
  }, [
    isTauri,
    byokStatus.connected,
    builtinPlayerEnabled,
    invokeTauri,
    showToast,
    scheduleQueueAutoRefresh,
  ]);

  // Persistent singleton Spotify Web Playback SDK engine (lives for the entire BYOK session;
  // NEVER torn down & re-instantiated when toggling Built-in ON <-> OFF so `"Cymic"` stays
  // registered and immune to Spotify Web Playback SDK's reconnect zombie-404 bug!).
  useEffect(() => {
    if (!isTauri) return;
    if (!byokStatus.connected) {
      pendingHotTransferToBuiltinRef.current = null;
      sdkEngineRef.current?.disconnect();
      sdkEngineRef.current = null;
      sdkDeviceIdRef.current = null;
      sdkActiveRef.current = false;
      void invokeTauri("media_set_builtin_playing", { playing: false }).catch(() => {});
      return;
    }

    let cancelled = false;
    let retryTimer: number | null = null;
    let retryCount = 0;

    const applySdkSnapshot = (snap: SpotifyWebPlayerSnapshot | null) => {
      if (cancelled) return;
      if (!snap) {
        if (sdkActiveRef.current) {
          sdkActiveRef.current = false;
          sdkLiveContextRef.current = null;
          void invokeTauri("media_set_builtin_playing", { playing: false }).catch(() => {});
        }
        return;
      }

      const nowTs = performance.now();
      sdkActiveRef.current = true;
      sdkLiveContextRef.current = snap.contextUri ?? null;
      hasLiveSessionRef.current = true;
      // Never clear `managedShuffleRef` during an active mode-guard window (e.g. while
      // `play_uris_at_position` clears native shuffle right before `PUT /play { uris }` lands!)
      if (snap.contextUri && nowTs >= modeGuardUntilRef.current) {
        managedShuffleRef.current = false;
      }
      void invokeTauri("media_set_builtin_playing", { playing: snap.isPlaying }).catch(() => {});

      // Respect optimistic skip guard so stale pre-skip frames never flicker back
      if (nowTs < skipGuardRef.current.untilMs && snap.title) {
        const { oldTitle, targetTitle } = skipGuardRef.current;
        if (targetTitle) {
          if (snap.title !== targetTitle) return;
          skipGuardRef.current.untilMs = 0;
        } else if (snap.title === oldTitle) {
          return;
        } else {
          skipGuardRef.current.untilMs = 0;
        }
      } else if (snap.title && snap.title !== skipGuardRef.current.oldTitle) {
        skipGuardRef.current.untilMs = 0;
      }

      const trackKey = `${snap.title}|${snap.artist}`;
      const trackChanged = Boolean(snap.title) && trackKey !== lastTrackKeyRef.current;

      if (snap.artists.length > 0) {
        lruSet(
          fullArtistCacheRef.current,
          trackKey,
          { artist: snap.artist, artists: snap.artists },
          240
        );
      }

      const hdCover = snap.hdCoverUrl || hdCoverCacheRef.current.get(trackKey) || "";
      // Prefer the tiny 64x64 thumbnail (~2KB, often already cached from Queue!) for instant palette
      // extraction instead of waiting for a 640x640 HD JPEG just to downsample it to 64x64!
      const paletteSrc = snap.thumbCoverUrl || hdCover;
      const cachedPalette =
        paletteCacheRef.current.get(trackKey) ||
        (paletteSrc ? paletteCacheRef.current.get(paletteSrc) : undefined);

      if (hdCover) {
        hdCoverCacheRef.current.set(trackKey, hdCover);
        schedulePersistHdCovers(hdCoverCacheRef.current);
      }
      if (paletteSrc && paletteSrc !== lastPaletteSrcRef.current) {
        lastPaletteSrcRef.current = paletteSrc;
        lastCoverRef.current = hdCover || paletteSrc;
        if (!cachedPalette) {
          void extractPaletteFromImage(paletteSrc).then((extracted) => {
            if (!extracted || cancelled) return;
            lruSet(paletteCacheRef.current, trackKey, extracted, 160);
            lruSet(paletteCacheRef.current, paletteSrc, extracted, 160);
            if (lastPaletteSrcRef.current !== paletteSrc) return;
            setMedia((prev) => ({
              ...prev,
              palette: extracted.palette,
              spectrumGradient: extracted.spectrumGradient,
              coverCorners: extracted.coverCorners,
              coverFitScale: extracted.coverFitScale,
            }));
          });
        }
      }

      if (trackChanged) {
        const prevMedia = mediaRef.current;
        if (
          prevMedia.title &&
          prevMedia.title !== "等待播放..." &&
          prevMedia.title !== "Waiting..." &&
          prevMedia.title !== "Waiting for playback..."
        ) {
          prevTrackMetaRef.current = { title: prevMedia.title, artist: prevMedia.artist };
          const prevUri =
            prevMedia.trackUri || (prevMedia.trackId ? `spotify:track:${prevMedia.trackId}` : "");
          const entry: QueueTrackItem = {
            id: prevMedia.trackId || `local-${Date.now()}`,
            uri: prevUri || undefined,
            title: prevMedia.title,
            artist: prevMedia.artist,
            artist_id: prevMedia.artistId,
            artists: prevMedia.artists,
            album: prevMedia.album,
            album_id: prevMedia.albumId,
            cover_url: prevMedia.hdCoverUrl || prevMedia.coverUrl,
            hd_cover_url: prevMedia.hdCoverUrl,
            duration_sec: prevMedia.durationSec,
            added_at: new Date().toISOString(),
          };
          setHistory((h) => {
            const next = [
              entry,
              ...h.filter(
                (x) =>
                  !(
                    (prevUri && x.uri === prevUri) ||
                    isSameTrackTitle(x.title, x.artist, prevMedia.title, prevMedia.artist)
                  )
              ),
            ].slice(0, 30);
            savePersistedHistory(next);
            return next;
          });
          if (byokRef.current.connected) {
            if (recentRefreshTimerRef.current !== null) {
              window.clearTimeout(recentRefreshTimerRef.current);
            }
            recentRefreshTimerRef.current = window.setTimeout(() => {
              recentRefreshTimerRef.current = null;
              void invokeTauri<QueueTrackItem[]>("spotify_get_recently_played")
                .then((list) => {
                  if (Array.isArray(list)) {
                    rememberHdTracks(list);
                    setRecentTracks(list);
                  }
                })
                .catch(() => {});
            }, 2600);
          }
        }
        lastTrackChangedAtRef.current = Date.now();
        lastTrackKeyRef.current = trackKey;
        if (!snap.shuffle && snap.trackUri) {
          seqPlayedUrisRef.current.add(snap.trackUri);
        }

        const curQ = queueRef.current;
        // If user had a zero-stutter staged reshuffled queue and the previous track ended naturally
        // onto Spotify's old next track, seamlessly pivot to the staged reshuffled batch now!
        const staged = pendingReshuffledQueueRef.current;
        if (staged && staged.length > 0 && mediaRef.current.repeatMode !== "track") {
          const matchesStagedHead = isSameTrackTitle(
            snap.title,
            snap.artist,
            staged[0].title,
            staged[0].artist
          );
          if (!matchesStagedHead) {
            pendingReshuffledQueueRef.current = null;
            const batchUris = staged
              .map((it) => it.uri || (it.id ? `spotify:track:${it.id}` : ""))
              .filter((u) => Boolean(u) && !u.startsWith("spotify:local:"));
            if (batchUris.length > 0) {
              managedShuffleRef.current = true;
              modeGuardUntilRef.current = performance.now() + 2600;
              setQueue(staged.slice(1));
              void invokeTauri("spotify_play_uris", { uris: batchUris })
                .then(() => scheduleQueueAutoRefresh([550, 1400]))
                .catch(() => {});
            }
          } else {
            pendingReshuffledQueueRef.current = null;
            setQueue(staged.slice(1));
          }
        } else {
          const matchedHeadIdx = curQ
            .slice(0, 3)
            .findIndex((item) =>
              isSameTrackTitle(snap.title, snap.artist, item.title, item.artist)
            );
          if (matchedHeadIdx >= 0) {
            setQueue(curQ.slice(matchedHeadIdx + 1));
          }
        }

        void fetchLyricsForTrack(snap.title, snap.artist, snap.album, snap.durationSec);
        const jumpActive =
          Boolean(queueJumpGuardRef.current) &&
          performance.now() < (queueJumpGuardRef.current?.untilMs ?? 0);
        if (!jumpActive) {
          scheduleQueueAutoRefresh([420, 1300]);
        }
        window.setTimeout(() => {
          if (!cancelled) void syncSpotifyExtra();
        }, 280);
      }

      let effectivePlaying = snap.isPlaying;
      if (nowTs < playGuardRef.current.untilMs) {
        if (snap.isPlaying === playGuardRef.current.targetPlaying) {
          playGuardRef.current.untilMs = 0;
        } else {
          effectivePlaying = playGuardRef.current.targetPlaying;
        }
      }

      let effectivePos = snap.positionSec;
      let acceptClockAnchor = true;
      if (!trackChanged && nowTs < seekGuardRef.current.untilMs) {
        if (Math.abs(snap.positionSec - seekGuardRef.current.targetSec) <= 3.0) {
          seekGuardRef.current.untilMs = 0;
        } else {
          acceptClockAnchor = false;
          const anchor = clockAnchorRef.current;
          const elapsed = anchor.isPlaying ? (nowTs - anchor.capturedAtMs) / 1000 : 0;
          effectivePos = Math.min(
            Math.max(1, snap.durationSec || 1),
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

      const volumeGuarded = nowTs < volumeGuardUntilRef.current;
      const volState = sdkEngineRef.current?.getVolumeState() ?? {
        volume: loadBuiltinVolume(),
        muted: false,
      };

      setMedia((prev) => ({
        ...prev,
        title: snap.title,
        artist: snap.artist,
        artists: snap.artists.length > 0 ? snap.artists : prev.artists,
        artistId: snap.artistId || (trackChanged ? undefined : prev.artistId),
        album: snap.album || prev.album,
        albumId: snap.albumId || (trackChanged ? undefined : prev.albumId),
        albumUri: snap.albumUri || (trackChanged ? undefined : prev.albumUri),
        trackId: snap.trackId || (trackChanged ? undefined : prev.trackId),
        trackUri: snap.trackUri || (trackChanged ? undefined : prev.trackUri),
        contextUri: snap.contextUri || prev.contextUri,
        coverUrl: hdCover || prev.coverUrl,
        hdCoverUrl: hdCover || (trackChanged ? undefined : prev.hdCoverUrl),
        palette: cachedPalette ? cachedPalette.palette : prev.palette,
        spectrumGradient: cachedPalette ? cachedPalette.spectrumGradient : prev.spectrumGradient,
        coverCorners: cachedPalette ? cachedPalette.coverCorners : prev.coverCorners,
        coverFitScale: cachedPalette ? cachedPalette.coverFitScale : prev.coverFitScale,
        isPlaying: effectivePlaying,
        positionSec: effectivePos,
        durationSec: Math.max(1, snap.durationSec),
        volume: volumeGuarded ? prev.volume : volState.volume,
        muted: volumeGuarded ? prev.muted : volState.muted,
        // User's persistent Shuffle & Repeat toggles in Cymic are authoritative (matching Desktop
        // mode's `applyPayload`), so Spotify's internal `set_shuffle(false)` workaround for `uris`
        // queue jumps can NEVER extinguish the user's Shuffle button!
        shuffle: prev.shuffle,
        repeatMode: prev.repeatMode,
        sourceApp: "Spotify",
        activeDeviceType: "Computer",
      }));
    };

    const engine = new SpotifyWebPlayerEngine({
      getAccessToken: async () => {
        try {
          return await invokeTauri<string>("spotify_get_access_token");
        } catch {
          return null;
        }
      },
      onReady: (deviceId) => {
        if (cancelled) return;
        sdkDeviceIdRef.current = deviceId;
        void invokeTauri("spotify_set_builtin_player", {
          enabled: builtinEnabledRef.current,
          deviceId: builtinEnabledRef.current ? deviceId : null,
        }).catch(() => {});
        // Reflect Cymic's saved independent volume when idle before first playback
        if (!hasLiveSessionRef.current && builtinEnabledRef.current) {
          const v = engine.getVolumeState();
          setMedia((prev) => ({ ...prev, volume: v.volume, muted: v.muted }));
        }
        // Complete seamless Desktop -> Built-in hot-switch once the embedded Connect device comes online
        const pendingHot = pendingHotTransferToBuiltinRef.current;
        if (pendingHot && builtinEnabledRef.current) {
          pendingHotTransferToBuiltinRef.current = null;
          void engine.activateElement();
          const cur = mediaRef.current;
          const fallbackUris: string[] = [];
          if (cur.trackUri && !cur.trackUri.startsWith("spotify:local:")) {
            fallbackUris.push(cur.trackUri);
          } else if (cur.trackId) {
            fallbackUris.push(`spotify:track:${cur.trackId}`);
          }
          for (const item of queueRef.current.slice(0, 40)) {
            const u = item.uri || (item.id ? `spotify:track:${item.id}` : "");
            if (u && !u.startsWith("spotify:local:") && !fallbackUris.includes(u)) {
              fallbackUris.push(u);
            }
          }
          const hasLiveCtx = Boolean(
            cur.contextUri &&
              (cur.contextUri.startsWith("spotify:playlist:") ||
                cur.contextUri.startsWith("spotify:album:"))
          );
          void invokeTauri("spotify_hot_switch_to_builtin", {
            deviceId,
            play: pendingHot.play,
            fallbackContextUri: cur.contextUri ?? null,
            fallbackUris,
            fallbackPositionMs: Math.max(0, Math.round(cur.positionSec * 1000)),
            shuffle: cur.shuffle,
            hasLiveContext: hasLiveCtx,
          })
            .then(() => {
              if (!cancelled) {
                showToast(t("switchedToBuiltinToast"));
                scheduleQueueAutoRefresh([650, 1500]);
              }
            })
            .catch((e) => {
              if (!cancelled) showToast(localizeRuntimeMessage(String(e)));
            });
        }
      },
      onNotReady: () => {
        if (cancelled) return;
        sdkDeviceIdRef.current = null;
        sdkActiveRef.current = false;
        void invokeTauri("spotify_set_builtin_player", {
          enabled: builtinEnabledRef.current,
          deviceId: null,
        }).catch(() => {});
        void invokeTauri("media_set_builtin_playing", { playing: false }).catch(() => {});
      },
      onStateChange: applySdkSnapshot,
      onNeedsReauth: () => {
        if (cancelled) return;
        sdkDeviceIdRef.current = null;
        sdkActiveRef.current = false;
        void invokeTauri("spotify_set_builtin_player", {
          enabled: builtinEnabledRef.current,
          deviceId: null,
        }).catch(() => {});
        if (!sdkNeedsReauthShownRef.current) {
          sdkNeedsReauthShownRef.current = true;
          showToast(t("builtinNeedsReauthToast"));
        }
      },
      onUnsupported: (reason) => {
        if (cancelled) return;
        sdkDeviceIdRef.current = null;
        sdkActiveRef.current = false;
        void invokeTauri("spotify_set_builtin_player", {
          enabled: builtinEnabledRef.current,
          deviceId: null,
        }).catch(() => {});
        // Retry up to 3 times on transient cold-boot SDK script / Connect / ready-timeout hiccups
        if (
          retryCount < 3 &&
          (reason === "sdk_load_failed" ||
            reason === "connect_failed" ||
            reason === "connect_exception" ||
            reason === "ready_timeout")
        ) {
          retryCount += 1;
          const backoffMs = 2000 + (retryCount - 1) * 1200;
          retryTimer = window.setTimeout(() => {
            retryTimer = null;
            if (!cancelled && builtinEnabledRef.current) {
              void engine.start();
            }
          }, backoffMs);
        }
      },
    });

    sdkEngineRef.current = engine;
    void engine.start();

    // One-time-per-session cold-start silent-audio self-healing watchdog:
    // Occasionally Edge WebView2's Widevine EME audio renderer stalls on the very first cold-boot
    // track (SDK progress advances while audio output & WASAPI spectrum stay dead silent until
    // the next track). Automatically detects >=2.2s of advancing silent playback on an unmuted
    // Built-in session and recovers via soft seek-flush (Attempt 1) or 160ms pause/resume (Attempt 2),
    // then disarms permanently the moment real audio energy (> 0.008) is confirmed!
    let coldAudioVerified = false;
    let silentStartMs = 0;
    let silentStartPosSec = 0;
    let silentTrackKey = "";
    let silentRecoveryAttempts = 0;
    let silentRecovering = false;
    const silentWatchdogId = window.setInterval(() => {
      if (cancelled || coldAudioVerified || silentRecovering) return;
      if (!sdkActiveRef.current || !builtinEnabledRef.current) {
        silentStartMs = 0;
        return;
      }
      const cur = mediaRef.current;
      if (!cur.isPlaying || cur.muted || cur.volume <= 0.05) {
        silentStartMs = 0;
        return;
      }
      if (spectrumRef.current.overallEnergy > 0.008) {
        coldAudioVerified = true;
        window.clearInterval(silentWatchdogId);
        return;
      }
      const now = performance.now();
      const anchor = clockAnchorRef.current;
      const livePosSec =
        anchor.isPlaying && anchor.capturedAtMs > 0
          ? anchor.posSec + Math.max(0, (now - anchor.capturedAtMs) / 1000)
          : cur.positionSec;
      const trackKey = cur.trackUri || cur.trackId || cur.title;
      if (!silentStartMs || trackKey !== silentTrackKey) {
        silentStartMs = now;
        silentStartPosSec = livePosSec;
        silentTrackKey = trackKey;
        return;
      }
      const elapsedMs = now - silentStartMs;
      const posAdvancedSec = livePosSec - silentStartPosSec;
      if (elapsedMs >= 2200 && posAdvancedSec >= 1.2) {
        if (silentRecoveryAttempts >= 2) {
          // Stop retrying after 2 attempts (e.g. user's Windows OS mixer is muted)
          coldAudioVerified = true;
          window.clearInterval(silentWatchdogId);
          return;
        }
        const hardReset = silentRecoveryAttempts >= 1;
        silentRecoveryAttempts += 1;
        silentRecovering = true;
        silentStartMs = 0;
        if (hardReset) {
          // Prevent UI Play/Pause button from flickering during 160ms EME pipeline reset
          playGuardRef.current = {
            targetPlaying: true,
            untilMs: performance.now() + 950,
          };
        }
        void engine.nudgeAudioOutput(hardReset).finally(() => {
          silentRecovering = false;
        });
      }
    }, 350);

    return () => {
      cancelled = true;
      window.clearInterval(silentWatchdogId);
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
        retryTimer = null;
      }
      engine.disconnect();
      if (sdkEngineRef.current === engine) {
        sdkEngineRef.current = null;
      }
      sdkDeviceIdRef.current = null;
      sdkActiveRef.current = false;
      void invokeTauri("spotify_set_builtin_player", {
        enabled: builtinEnabledRef.current,
        deviceId: null,
      }).catch(() => {});
      void invokeTauri("media_set_builtin_playing", { playing: false }).catch(() => {});
    };
  }, [
    isTauri,
    byokStatus.connected,
    byokSessionSeq,
    invokeTauri,
    fetchLyricsForTrack,
    syncSpotifyExtra,
    scheduleQueueAutoRefresh,
    showToast,
  ]);

  // Persist last playback snapshot across restarts ONLY on meaningful state changes
  // (never on 250ms positionSec ticks, eliminating periodic synchronous localStorage hitches!)
  useEffect(() => {
    if (!isTauri) return;
    if (isWaitingPlaceholder(media.title)) return;
    const now = performance.now();
    if (!media.isPlaying || now - lastCacheSavedAtRef.current >= 1500) {
      lastCacheSavedAtRef.current = now;
      saveCachedSession(mediaRef.current, queue, playlists);
    }
  }, [
    isTauri,
    media.title,
    media.artist,
    media.album,
    media.isPlaying,
    media.coverUrl,
    media.hdCoverUrl,
    media.trackId,
    media.volume,
    media.muted,
    queue,
    playlists,
  ]);

  useEffect(() => {
    if (!isTauri) return;
    const flush = () => {
      saveCachedSession(mediaRef.current, queueRef.current, playlistsRef.current);
    };
    window.addEventListener("beforeunload", flush);
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("beforeunload", flush);
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [isTauri]);

  // Lightweight 250ms playhead text clock in Tauri runtime (progress bar itself animates at native 120Hz via GPU rAF)
  useEffect(() => {
    if (!isTauri) return;
    const timer = window.setInterval(() => {
      const anchor = clockAnchorRef.current;
      if (!anchor.isPlaying) return;
      const elapsed = (performance.now() - anchor.capturedAtMs) / 1000;
      const dur = mediaRef.current.durationSec;
      const nextPos = Math.min(dur, Math.max(0, anchor.posSec + elapsed));
      setMedia((prev) =>
        Math.abs(prev.positionSec - nextPos) > 0.12
          ? { ...prev, positionSec: nextPos }
          : prev
      );
    }, 250);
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
      spectrumRef.current = sampler(
        now / 1000,
        track.bpm,
        cur.isPlaying && !cur.muted,
        effectiveVol
      );
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isTauri, refreshQueue]);

  // Seamless end-of-final-track continuation within the SAME playlist (without touching Spotify's User Queue!):
  // If an Option B 75-track batch ever plays all the way to the last second of its final track,
  // seamlessly roll into the next 75 tracks of the same playlist (newest-first or shuffled).
  useEffect(() => {
    if (
      !isTauri ||
      !byokStatus.connected ||
      !media.isPlaying ||
      media.repeatMode === "track" ||
      media.durationSec <= 15
    ) {
      return;
    }
    // Zero-stutter staged reshuffle commit right at the fade-out tail (~0.55s before track end)
    const pendingReshuffled = pendingReshuffledQueueRef.current;
    if (
      pendingReshuffled &&
      pendingReshuffled.length > 0 &&
      media.positionSec >= media.durationSec - 0.55
    ) {
      const stagedKey = `staged|${media.trackUri || media.title}|${Math.floor(media.durationSec)}`;
      if (lastAutoAdvanceKeyRef.current !== stagedKey) {
        lastAutoAdvanceKeyRef.current = stagedKey;
        pendingReshuffledQueueRef.current = null;
        const batchUris = pendingReshuffled
          .map((it) => it.uri || (it.id ? `spotify:track:${it.id}` : ""))
          .filter((u) => Boolean(u) && !u.startsWith("spotify:local:"));
        if (batchUris.length > 0) {
          managedShuffleRef.current = true;
          modeGuardUntilRef.current = performance.now() + 2600;
          setQueue(pendingReshuffled.slice(1));
          void invokeTauri("spotify_play_uris", { uris: batchUris })
            .then(() => scheduleQueueAutoRefresh([550, 1400]))
            .catch(() => {});
        }
      }
      return;
    }
    if (
      queue.length > 0 ||
      queueLoading ||
      media.positionSec < media.durationSec - 1.6
    ) {
      return;
    }
    const key = `${media.trackUri || media.title}|${Math.floor(media.durationSec)}`;
    if (lastAutoAdvanceKeyRef.current === key) return;
    lastAutoAdvanceKeyRef.current = key;
    if (media.shuffle) {
      managedShuffleRef.current = true;
    }

    void invokeTauri<boolean>("spotify_replenish_queue", {
      currentTrackUri: media.trackUri ?? null,
      artistId: media.artistId ?? null,
      shuffle: media.shuffle,
      advanceNow: true,
      direction: "next",
    })
      .then((advanced) => {
        if (advanced) {
          scheduleQueueAutoRefresh([650, 1500]);
        }
      })
      .catch(() => {});
  }, [
    isTauri,
    byokStatus.connected,
    media.isPlaying,
    media.repeatMode,
    media.durationSec,
    media.positionSec,
    media.title,
    media.trackUri,
    media.artistId,
    media.shuffle,
    queue.length,
    queueLoading,
    invokeTauri,
    scheduleQueueAutoRefresh,
  ]);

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
    const cur = mediaRef.current;

    // 0ms direct built-in Web Playback SDK toggle (zero Web API quota, zero Desktop wake!)
    if (isTauri && sdkActiveRef.current && sdkEngineRef.current) {
      const nextPlaying = !cur.isPlaying;
      playGuardRef.current = {
        targetPlaying: nextPlaying,
        untilMs: performance.now() + 800,
      };
      clockAnchorRef.current = {
        posSec: cur.positionSec,
        capturedAtMs: performance.now(),
        isPlaying: nextPlaying,
      };
      void invokeTauri("media_set_builtin_playing", { playing: nextPlaying }).catch(() => {});
      setMedia((prev) => ({ ...prev, isPlaying: nextPlaying }));
      void sdkEngineRef.current
        .togglePlay()
        .then(() => {
          if (nextPlaying && byokRef.current.connected) {
            scheduleQueueAutoRefresh([550, 1500]);
          }
        })
        .catch((e) => {
          playGuardRef.current.untilMs = 0;
          showToast(String(e));
        });
      return;
    }

    const isColdSession = isTauri && !hasLiveSessionRef.current;
    if (isColdSession) {
      if (builtinEnabledRef.current) {
        sdkEngineRef.current?.kickConnectIfDisconnected();
      }
      void sdkEngineRef.current?.activateElement();
      const fallbackUris: string[] = [];
      if (cur.trackUri && !cur.trackUri.startsWith("spotify:local:")) {
        fallbackUris.push(cur.trackUri);
      } else if (cur.trackId) {
        fallbackUris.push(`spotify:track:${cur.trackId}`);
      }
      for (const item of queueRef.current.slice(0, 20)) {
        const u = item.uri || (item.id ? `spotify:track:${item.id}` : "");
        if (u && !u.startsWith("spotify:local:") && !fallbackUris.includes(u)) {
          fallbackUris.push(u);
        }
      }
      const fallbackPositionMs = Math.max(0, Math.round(cur.positionSec * 1000));

      const usingBuiltin = builtinEnabledRef.current;
      const hintTimer = window.setTimeout(() => {
        showToast(usingBuiltin ? t("wakingBuiltinToast") : t("wakingSpotifyToast"));
      }, 420);

      void invokeTauri("media_toggle_play", {
        fallbackContextUri: cur.contextUri ?? null,
        fallbackTrackUri: cur.trackUri ?? (cur.trackId ? `spotify:track:${cur.trackId}` : null),
        fallbackUris: fallbackUris.length > 0 ? fallbackUris : null,
        fallbackPositionMs,
        fallbackShuffle: cur.shuffle,
      })
        .then(() => {
          window.clearTimeout(hintTimer);
          setToast(null);
          if (byokRef.current.connected) {
            scheduleQueueAutoRefresh([600, 1600]);
          }
        })
        .catch((e) => {
          window.clearTimeout(hintTimer);
          showToast(String(e));
        });
      return;
    }

    const nextPlaying = !cur.isPlaying;
    playGuardRef.current = {
      targetPlaying: nextPlaying,
      untilMs: performance.now() + 800,
    };
    clockAnchorRef.current = {
      posSec: cur.positionSec,
      capturedAtMs: performance.now(),
      isPlaying: nextPlaying,
    };
    if (isTauri) {
      const resumeUris: string[] = [];
      if (nextPlaying) {
        void sdkEngineRef.current?.activateElement();
        if (cur.trackUri && !cur.trackUri.startsWith("spotify:local:")) {
          resumeUris.push(cur.trackUri);
        } else if (cur.trackId) {
          resumeUris.push(`spotify:track:${cur.trackId}`);
        }
        for (const item of queueRef.current.slice(0, 20)) {
          const u = item.uri || (item.id ? `spotify:track:${item.id}` : "");
          if (u && !u.startsWith("spotify:local:") && !resumeUris.includes(u)) {
            resumeUris.push(u);
          }
        }
      }
      void invokeTauri("media_toggle_play", {
        fallbackContextUri: nextPlaying ? cur.contextUri ?? null : null,
        fallbackTrackUri: nextPlaying
          ? cur.trackUri ?? (cur.trackId ? `spotify:track:${cur.trackId}` : null)
          : null,
        fallbackUris: resumeUris.length > 0 ? resumeUris : null,
        fallbackPositionMs: nextPlaying ? Math.max(0, Math.round(cur.positionSec * 1000)) : null,
        fallbackShuffle: cur.shuffle,
      })
        .then(() => {
          if (nextPlaying && byokRef.current.connected) {
            scheduleQueueAutoRefresh([550, 1500]);
          }
        })
        .catch((e) => {
          playGuardRef.current.untilMs = 0;
          showToast(String(e));
        });
    }
    setMedia((prev) => ({ ...prev, isPlaying: nextPlaying }));
  }, [isTauri, invokeTauri, showToast, scheduleQueueAutoRefresh]);

  const nextTrack = useCallback(() => {
    if (isTauri) {
      // Zero-stutter staged reshuffle: clicking Next seamlessly launches the freshly shuffled batch!
      const staged = pendingReshuffledQueueRef.current;
      if (staged && staged.length > 0) {
        pendingReshuffledQueueRef.current = null;
        const target = staged[0];
        const batchUris = staged
          .map((it) => it.uri || (it.id ? `spotify:track:${it.id}` : ""))
          .filter((u) => Boolean(u) && !u.startsWith("spotify:local:"));
        if (batchUris.length > 0) {
          void sdkEngineRef.current?.activateElement();
          skipGuardRef.current = {
            oldTitle: mediaRef.current.title,
            targetTitle: target.title,
            untilMs: performance.now() + 1600,
          };
          managedShuffleRef.current = true;
          modeGuardUntilRef.current = performance.now() + 2600;
          setQueue(staged.slice(1));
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
            hdCoverUrl: target.hd_cover_url || undefined,
            positionSec: 0,
            durationSec: Math.max(1, target.duration_sec || prev.durationSec),
            isPlaying: true,
          }));
          void invokeTauri("spotify_play_uris", { uris: batchUris })
            .then(() => scheduleQueueAutoRefresh([550, 1400]))
            .catch((e) => {
              skipGuardRef.current.untilMs = 0;
              showToast(String(e));
              void refreshQueue(true);
            });
          return;
        }
      }

      // 0ms optimistic switch using head of prefetched queue for silky immediate feel
      const nextQueued = queueRef.current[0];
      // Prevent managed 75-track sequential `uris` batches (Liked Songs / newest-first playlists)
      // from wrapping back to track #0 when Repeat=context is active: seamlessly load tracks #76..#150!
      const curMedia = mediaRef.current;
      const inManagedUrisBatch = sdkActiveRef.current
        ? !sdkLiveContextRef.current
        : !curMedia.contextUri || curMedia.contextUri === "spotify:collection:tracks";
      const isManagedSeqWrap =
        byokRef.current.connected &&
        !curMedia.shuffle &&
        curMedia.repeatMode !== "track" &&
        inManagedUrisBatch &&
        (queueRef.current.length <= 1 ||
          (typeof nextQueued?.uri === "string" && seqPlayedUrisRef.current.has(nextQueued.uri)));

      if (isManagedSeqWrap) {
        if (curMedia.trackUri) {
          seqPlayedUrisRef.current.add(curMedia.trackUri);
        }
        void invokeTauri<boolean>("spotify_replenish_queue", {
          currentTrackUri: curMedia.trackUri ?? null,
          artistId: curMedia.artistId ?? null,
          shuffle: false,
          advanceNow: true,
          direction: "next",
        })
          .then((advanced) => {
            if (advanced) {
              scheduleQueueAutoRefresh([550, 1400]);
            } else if (sdkActiveRef.current && sdkEngineRef.current) {
              void sdkEngineRef.current.nextTrack().catch((e) => showToast(String(e)));
            } else {
              void invokeTauri("media_next").catch((e) => showToast(String(e)));
            }
          })
          .catch(() => {
            if (sdkActiveRef.current && sdkEngineRef.current) {
              void sdkEngineRef.current.nextTrack().catch((e) => showToast(String(e)));
            } else {
              void invokeTauri("media_next").catch((e) => showToast(String(e)));
            }
          });
        return;
      }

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
        if (sdkActiveRef.current && sdkEngineRef.current) {
          void sdkEngineRef.current.nextTrack().catch((e) => showToast(String(e)));
        } else {
          void invokeTauri("media_next").catch((e) => showToast(String(e)));
        }
        return;
      }

      // Queue is empty (e.g. reached the final song of a 75-track batch):
      // continue seamlessly within the SAME remembered playlist/album (newest-first or shuffled)!
      if (byokRef.current.connected && mediaRef.current.repeatMode !== "track") {
        if (mediaRef.current.shuffle) {
          managedShuffleRef.current = true;
        }
        void invokeTauri<boolean>("spotify_replenish_queue", {
          currentTrackUri: mediaRef.current.trackUri ?? null,
          artistId: mediaRef.current.artistId ?? null,
          shuffle: mediaRef.current.shuffle,
          advanceNow: true,
          direction: "next",
        })
          .then((advanced) => {
            if (advanced) {
              scheduleQueueAutoRefresh([600, 1400]);
            } else if (sdkActiveRef.current && sdkEngineRef.current) {
              void sdkEngineRef.current.nextTrack().catch((e) => showToast(String(e)));
            } else {
              void invokeTauri("media_next").catch((e) => showToast(String(e)));
            }
          })
          .catch(() => {
            if (sdkActiveRef.current && sdkEngineRef.current) {
              void sdkEngineRef.current.nextTrack().catch((e) => showToast(String(e)));
            } else {
              void invokeTauri("media_next").catch((e) => showToast(String(e)));
            }
          });
        return;
      }

      if (sdkActiveRef.current && sdkEngineRef.current) {
        void sdkEngineRef.current.nextTrack().catch((e) => showToast(String(e)));
      } else {
        void invokeTauri("media_next").catch((e) => showToast(String(e)));
      }
      return;
    }
    selectDemoTrack(trackIndexRef.current + 1);
  }, [isTauri, invokeTauri, selectDemoTrack, showToast, scheduleQueueAutoRefresh]);

  const prevTrack = useCallback(() => {
    if (isTauri) {
      // If stuck on an empty queue and near the start of the track (<= 5s), step back inside the same playlist!
      if (
        byokRef.current.connected &&
        queueRef.current.length === 0 &&
        mediaRef.current.positionSec <= 5 &&
        mediaRef.current.repeatMode !== "track"
      ) {
        if (mediaRef.current.shuffle) {
          managedShuffleRef.current = true;
        }
        void invokeTauri<boolean>("spotify_replenish_queue", {
          currentTrackUri: mediaRef.current.trackUri ?? null,
          artistId: mediaRef.current.artistId ?? null,
          shuffle: mediaRef.current.shuffle,
          advanceNow: true,
          direction: "prev",
        })
          .then((moved) => {
            if (moved) {
              scheduleQueueAutoRefresh([600, 1400]);
            } else if (sdkActiveRef.current && sdkEngineRef.current) {
              void sdkEngineRef.current.previousTrack().catch((e) => showToast(String(e)));
            } else {
              void invokeTauri("media_prev").catch((e) => showToast(String(e)));
            }
          })
          .catch(() => {
            if (sdkActiveRef.current && sdkEngineRef.current) {
              void sdkEngineRef.current.previousTrack().catch((e) => showToast(String(e)));
            } else {
              void invokeTauri("media_prev").catch((e) => showToast(String(e)));
            }
          });
        return;
      }
      if (sdkActiveRef.current && sdkEngineRef.current) {
        void sdkEngineRef.current.previousTrack().catch((e) => showToast(String(e)));
      } else {
        void invokeTauri("media_prev").catch((e) => showToast(String(e)));
      }
      return;
    }
    if (mediaRef.current.positionSec > 5) {
      setMedia((prev) => ({ ...prev, positionSec: 0 }));
    } else {
      selectDemoTrack(trackIndexRef.current - 1);
    }
  }, [isTauri, invokeTauri, selectDemoTrack, showToast, scheduleQueueAutoRefresh]);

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
        if (sdkActiveRef.current && sdkEngineRef.current) {
          void sdkEngineRef.current.seek(clamped).catch((e) => showToast(String(e)));
        } else {
          void invokeTauri("media_seek", { positionSec: clamped }).catch((e) =>
            showToast(String(e))
          );
        }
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

      // Built-in player mode: directly control Cymic's independent playback volume (persisted locally)
      if (
        sdkEngineRef.current &&
        (sdkActiveRef.current ||
          (builtinEnabledRef.current && Boolean(sdkDeviceIdRef.current) && !hasLiveSessionRef.current))
      ) {
        void sdkEngineRef.current.setVolume(clamped);
        return;
      }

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
      if (
        sdkEngineRef.current &&
        (sdkActiveRef.current ||
          (builtinEnabledRef.current && Boolean(sdkDeviceIdRef.current) && !hasLiveSessionRef.current))
      ) {
        void sdkEngineRef.current.setMuted(nextMuted).then((st) => {
          setMedia((prev) => ({ ...prev, volume: st.volume, muted: st.muted }));
        });
        return;
      }
      void invokeTauri<RustVolumeReply>("media_set_mute", { muted: nextMuted }).catch((e) =>
        showToast(String(e))
      );
    }
  }, [isTauri, invokeTauri, showToast]);

  // Post-write verification: confirms Spotify Desktop actually applied the latest Shuffle/Repeat
  // state ~900ms after the PUT completes; if Connect dropped the packet, silently re-sends once.
  const scheduleModeVerify = useCallback(
    (verifyKind: "shuffle" | "repeat") => {
      if (!isTauri || !byokRef.current.connected) return;
      pendingVerifyKindsRef.current.add(verifyKind);
      if (modeVerifyTimerRef.current !== null) {
        window.clearTimeout(modeVerifyTimerRef.current);
      }
      modeVerifyTimerRef.current = window.setTimeout(() => {
        modeVerifyTimerRef.current = null;
        const kinds = new Set(pendingVerifyKindsRef.current);
        pendingVerifyKindsRef.current.clear();
        void syncSpotifyExtra().then((extra) => {
          if (!extra || !extra.track_id) return;
          if (
            kinds.has("repeat") &&
            !repeatInFlightRef.current &&
            pendingRepeatRef.current === null
          ) {
            const desiredRepeat = mediaRef.current.repeatMode;
            if (normalizeRepeat(extra.repeat_mode) !== desiredRepeat) {
              void invokeTauri<RustControlReply>("media_set_repeat", { mode: desiredRepeat }).catch(
                () => {}
              );
            }
          }
          if (
            kinds.has("shuffle") &&
            !shuffleInFlightRef.current &&
            pendingShuffleRef.current === null
          ) {
            const desiredShuffle = mediaRef.current.shuffle;
            // Skip shuffle re-push on managed `uris` batches (no context_uri) where Spotify locks shuffle_state=false
            if (extra.context_uri && extra.shuffle !== desiredShuffle) {
              void invokeTauri<RustControlReply>("media_set_shuffle", {
                active: desiredShuffle,
              }).catch(() => {});
            }
          }
        });
      }, 900);
    },
    [isTauri, invokeTauri, syncSpotifyExtra]
  );

  // Single-flight serialized Shuffle writer (coalesces rapid clicks, prevents out-of-order PUT overwrites)
  const flushShuffleSync = useCallback(async () => {
    if (shuffleInFlightRef.current) return;
    shuffleInFlightRef.current = true;
    let lastApplied = false;
    let lastErrorMsg = "";
    try {
      while (pendingShuffleRef.current !== null) {
        const target = pendingShuffleRef.current;
        pendingShuffleRef.current = null;
        try {
          const res = await invokeTauri<RustControlReply>("media_set_shuffle", { active: target });
          lastApplied = Boolean(res?.applied);
          lastErrorMsg = !lastApplied && res?.message ? res.message : "";
        } catch (e) {
          lastApplied = false;
          lastErrorMsg = String(e || "");
        }
      }
    } finally {
      shuffleInFlightRef.current = false;
    }
    if (!lastApplied && lastErrorMsg.includes("无法连接 Spotify 服务器")) {
      showToast(lastErrorMsg);
    }
    if (byokRef.current.connected) {
      if (lastApplied) {
        // Spotify updates its server-side queue asynchronously after shuffle toggle
        scheduleQueueAutoRefresh([480, 1200]);
      }
      scheduleModeVerify("shuffle");
    }
  }, [invokeTauri, scheduleQueueAutoRefresh, scheduleModeVerify, showToast]);

  // Single-flight serialized Repeat writer (coalesces rapid clicks, prevents out-of-order PUT overwrites)
  const flushRepeatSync = useCallback(async () => {
    if (repeatInFlightRef.current) return;
    repeatInFlightRef.current = true;
    let lastApplied = false;
    let lastErrorMsg = "";
    try {
      while (pendingRepeatRef.current !== null) {
        const target = pendingRepeatRef.current;
        pendingRepeatRef.current = null;
        try {
          const res = await invokeTauri<RustControlReply>("media_set_repeat", { mode: target });
          lastApplied = Boolean(res?.applied);
          lastErrorMsg = !lastApplied && res?.message ? res.message : "";
        } catch (e) {
          lastApplied = false;
          lastErrorMsg = String(e || "");
        }
      }
    } finally {
      repeatInFlightRef.current = false;
    }
    if (!lastApplied && lastErrorMsg.includes("无法连接 Spotify 服务器")) {
      showToast(lastErrorMsg);
    }
    if (byokRef.current.connected) {
      if (lastApplied) {
        // Gentle 850ms spacing avoids colliding with Desktop's repeat-track -> off queue re-sync
        scheduleQueueAutoRefresh([850]);
      }
      scheduleModeVerify("repeat");
    }
  }, [invokeTauri, scheduleQueueAutoRefresh, scheduleModeVerify, showToast]);

  // Persistent Shuffle toggle: remembers user's preference permanently across restarts & playback states
  const toggleShuffle = useCallback(() => {
    const nextShuffle = !mediaRef.current.shuffle;
    if (!nextShuffle) {
      pendingReshuffledQueueRef.current = null;
    }
    modeGuardUntilRef.current = performance.now() + 2600;
    managedShuffleRef.current = nextShuffle;
    savePlaybackModes(nextShuffle, mediaRef.current.repeatMode);
    setMedia((prev) => ({ ...prev, shuffle: nextShuffle }));

    if (!isTauri) return;

    if (modeVerifyTimerRef.current !== null) {
      window.clearTimeout(modeVerifyTimerRef.current);
      modeVerifyTimerRef.current = null;
    }
    pendingShuffleRef.current = nextShuffle;
    if (shuffleCoalesceTimerRef.current !== null) {
      window.clearTimeout(shuffleCoalesceTimerRef.current);
    }
    shuffleCoalesceTimerRef.current = window.setTimeout(() => {
      shuffleCoalesceTimerRef.current = null;
      void flushShuffleSync();
    }, 65);
  }, [isTauri, flushShuffleSync]);

  // One-click Queue Reshuffle with Staged Commit (0ms mid-song stutter across ALL modes):
  // Only active while Shuffle is ON; fetches/generates the new shuffled queue in the background
  // and holds it in a `commit` closure so the 3D corner-pivot die lands BEFORE the new list reveals.
  const reshuffleQueue = useCallback(async (): Promise<ReshuffleRollHandle> => {
    if (reshuffleInFlightRef.current) return { ok: false };
    if (!mediaRef.current.shuffle) {
      showToast(t("enableShuffleFirstToast"));
      return { ok: false };
    }
    if (!isTauri) {
      const nextList = (() => {
        const prev = queueRef.current;
        if (prev.length < 2) return prev;
        const copy = [...prev];
        for (let i = copy.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [copy[i], copy[j]] = [copy[j], copy[i]];
        }
        return copy;
      })();
      return {
        ok: true,
        commit: () => setQueue(nextList),
      };
    }
    if (!byokRef.current.connected) {
      showToast(t("needByokGeneralToast"));
      return { ok: false };
    }

    reshuffleInFlightRef.current = true;
    reshuffleRevealLockedRef.current = true;
    // Cancel any background queue-refresh timers so nothing can update the queue before the die lands!
    for (const id of queueReloadTimersRef.current) {
      window.clearTimeout(id);
    }
    queueReloadTimersRef.current = [];
    seqPlayedUrisRef.current.clear();
    const cur = mediaRef.current;
    const wasShuffled = Boolean(cur.shuffle);
    const prevFingerprint = queueRef.current
      .slice(0, 6)
      .map((item) => item.uri || item.id || item.title)
      .join("|");

    modeGuardUntilRef.current = performance.now() + 3400;
    managedShuffleRef.current = true;

    if (modeVerifyTimerRef.current !== null) {
      window.clearTimeout(modeVerifyTimerRef.current);
      modeVerifyTimerRef.current = null;
    }
    if (shuffleCoalesceTimerRef.current !== null) {
      window.clearTimeout(shuffleCoalesceTimerRef.current);
      shuffleCoalesceTimerRef.current = null;
    }
    pendingShuffleRef.current = null;

    let handoffToCommit = false;
    try {
      const curUri = cur.trackUri ?? (cur.trackId ? `spotify:track:${cur.trackId}` : null);
      const curPosMs = Math.max(0, Math.round(cur.positionSec * 1000));
      const hasLiveContext = sdkActiveRef.current
        ? Boolean(
            sdkLiveContextRef.current &&
              (sdkLiveContextRef.current.startsWith("spotify:playlist:") ||
                sdkLiveContextRef.current.startsWith("spotify:album:"))
          )
        : Boolean(
            cur.contextUri &&
              (cur.contextUri.startsWith("spotify:playlist:") ||
                cur.contextUri.startsWith("spotify:album:"))
          );
      const queueProbeUris = queueRef.current
        .slice(0, 6)
        .map((item) => item.uri || (item.id ? `spotify:track:${item.id}` : ""))
        .filter((u) => Boolean(u) && !u.startsWith("spotify:local:"));
      const reshuffleRes = await invokeTauri<{ staged_queue: QueueTrackItem[] | null }>(
        "spotify_reshuffle_queue",
        {
          currentlyShuffled: wasShuffled,
          currentTrackUri: curUri,
          currentPositionMs: curPosMs,
          contextUri: cur.contextUri ?? null,
          hasLiveContext,
          currentTitle: cur.title || null,
          currentArtist: cur.artist || null,
          queueProbeUris,
        }
      );

      // Zero-stutter full-pool staged queue: NEVER calls PUT /play or set_shuffle(false),
      // and unlocks + updates visible queue STRICTLY inside `commit()` (+140ms after die lands)!
      if (reshuffleRes?.staged_queue && reshuffleRes.staged_queue.length > 0) {
        const freshBatch = reshuffleRes.staged_queue;
        handoffToCommit = true;
        return {
          ok: true,
          commit: () => {
            reshuffleRevealLockedRef.current = false;
            pendingReshuffledQueueRef.current = freshBatch;
            setQueue(freshBatch);
            for (const item of freshBatch) {
              if (item.hd_cover_url) {
                hdCoverCacheRef.current.set(`${item.title}|${item.artist}`, item.hd_cover_url);
              }
            }
            schedulePersistHdCovers(hdCoverCacheRef.current);
          },
        };
      }

      // Fallback for unreadable editorial/radio contexts or `uris`-only sessions (Search / Artist Top):
      // locally Fisher-Yates shuffle the live queue as a zero-stutter staged batch so the 3D die NEVER spins in vain!
      const localPool = queueRef.current.filter(
        (it) => !it.is_local && Boolean(it.uri || it.id)
      );
      if (localPool.length >= 2) {
        const localShuffled = [...localPool];
        for (let i = localShuffled.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          const tmp = localShuffled[i];
          localShuffled[i] = localShuffled[j];
          localShuffled[j] = tmp;
        }
        // Guarantee a visibly different head when >= 2 tracks exist
        if (
          localShuffled.length >= 2 &&
          localShuffled[0].uri === localPool[0].uri
        ) {
          const swapIdx = 1 + Math.floor(Math.random() * (localShuffled.length - 1));
          const tmp = localShuffled[0];
          localShuffled[0] = localShuffled[swapIdx];
          localShuffled[swapIdx] = tmp;
        }
        handoffToCommit = true;
        return {
          ok: true,
          commit: () => {
            reshuffleRevealLockedRef.current = false;
            pendingReshuffledQueueRef.current = localShuffled;
            setQueue(localShuffled);
          },
        };
      }

      // Fallback for unreadable editorial playlists: poll Spotify queue while keeping UI locked until die lands
      pendingReshuffledQueueRef.current = null;
      let stagedQueue: QueueTrackItem[] | null = null;
      const delays = [180, 220, 260, 320];
      for (let attempt = 0; attempt < delays.length; attempt++) {
        await new Promise((r) => window.setTimeout(r, delays[attempt]));
        try {
          const res = await invokeTauri<{
            currently_playing: QueueTrackItem | null;
            queue: QueueTrackItem[];
          }>("spotify_get_queue");
          if (res && Array.isArray(res.queue)) {
            let cleaned = res.queue;
            const liveCur = mediaRef.current;
            if (!isWaitingPlaceholder(liveCur.title)) {
              let stripIdx = 0;
              while (
                stripIdx < cleaned.length &&
                stripIdx < 2 &&
                ((liveCur.trackId && cleaned[stripIdx].id === liveCur.trackId) ||
                  isSameTrackTitle(
                    liveCur.title,
                    liveCur.artist,
                    cleaned[stripIdx].title,
                    cleaned[stripIdx].artist
                  ))
              ) {
                stripIdx += 1;
              }
              if (stripIdx > 0) cleaned = cleaned.slice(stripIdx);
            }
            stagedQueue = cleaned;
            const nextFingerprint = cleaned
              .slice(0, 6)
              .map((item) => item.uri || item.id || item.title)
              .join("|");
            if (cleaned.length > 0 && nextFingerprint !== prevFingerprint) {
              break;
            }
          }
        } catch {
          // retry next poll slot
        }
      }

      handoffToCommit = true;
      return {
        ok: true,
        commit: () => {
          reshuffleRevealLockedRef.current = false;
          if (stagedQueue && stagedQueue.length > 0) {
            setQueue(stagedQueue);
            for (const item of stagedQueue) {
              if (item.hd_cover_url) {
                hdCoverCacheRef.current.set(`${item.title}|${item.artist}`, item.hd_cover_url);
              }
            }
            schedulePersistHdCovers(hdCoverCacheRef.current);
          } else {
            void refreshQueue(true);
          }
        },
      };
    } catch (e) {
      showToast(localizeRuntimeMessage(String(e)));
      return { ok: false };
    } finally {
      reshuffleInFlightRef.current = false;
      if (!handoffToCommit) {
        reshuffleRevealLockedRef.current = false;
      }
    }
  }, [isTauri, invokeTauri, refreshQueue, scheduleModeVerify, showToast]);

  // Persistent Repeat toggle: remembers user's preference permanently across restarts & playback states
  const cycleRepeat = useCallback(() => {
    const order: RepeatMode[] = ["off", "context", "track"];
    const prevMode = mediaRef.current.repeatMode;
    const nextMode = order[(order.indexOf(prevMode) + 1) % order.length];
    modeGuardUntilRef.current = performance.now() + 2600;
    savePlaybackModes(mediaRef.current.shuffle, nextMode);
    setMedia((prev) => ({ ...prev, repeatMode: nextMode }));

    if (!isTauri) return;

    if (modeVerifyTimerRef.current !== null) {
      window.clearTimeout(modeVerifyTimerRef.current);
      modeVerifyTimerRef.current = null;
    }
    pendingRepeatRef.current = nextMode;
    if (repeatCoalesceTimerRef.current !== null) {
      window.clearTimeout(repeatCoalesceTimerRef.current);
    }
    repeatCoalesceTimerRef.current = window.setTimeout(() => {
      repeatCoalesceTimerRef.current = null;
      void flushRepeatSync();
    }, 65);
  }, [isTauri, flushRepeatSync]);

  const toggleLike = useCallback(() => {
    if (!isTauri) {
      setMedia((prev) => ({ ...prev, isLiked: !prev.isLiked }));
      return;
    }
    if (!byokRef.current.connected || !mediaRef.current.trackId) {
      showToast(t("needByokLikeToast"));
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
      void sdkEngineRef.current?.activateElement();

      // Local files cannot be started via Spotify Web API `PUT /play`:
      // - At queue index 0: trigger native SMTC `media_next` (1-hop skip cleanly plays the local track!)
      // - At queue index > 0: preserve read-only status and notify user clearly
      if (target.is_local || (target.uri && target.uri.startsWith("spotify:local:"))) {
        if (index === 0) {
          for (const id of queueReloadTimersRef.current) {
            window.clearTimeout(id);
          }
          queueReloadTimersRef.current = [];
          skipGuardRef.current = {
            oldTitle: mediaRef.current.title,
            targetTitle: target.title,
            untilMs: performance.now() + 1600,
          };
          const remaining = list.slice(1);
          setQueue(remaining);
          if (remaining.length === 0) setQueueLoading(true);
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
          void invokeTauri("media_next")
            .then(() => {
              scheduleQueueAutoRefresh([550, 1400]);
            })
            .catch(() => {
              skipGuardRef.current.untilMs = 0;
              void refreshQueue(true);
            });
          return;
        }
        showToast(t("localUnsupportedToast"));
        return;
      }

      const uris = list
        .slice(index)
        .filter((item) => !item.is_local && !(item.uri && item.uri.startsWith("spotify:local:")))
        .map((item) => item.uri || (item.id ? `spotify:track:${item.id}` : ""))
        .filter(Boolean);

      const targetUri = target.uri || (target.id ? `spotify:track:${target.id}` : null);
      if (!targetUri && !target.title) return;

      // Optimistically pop played & skipped items from queue + preview target immediately
      for (const id of queueReloadTimersRef.current) {
        window.clearTimeout(id);
      }
      queueReloadTimersRef.current = [];
      skipGuardRef.current = {
        oldTitle: mediaRef.current.title,
        targetTitle: target.title,
        untilMs: performance.now() + 1600,
      };
      const remaining = list.slice(index + 1);
      const jumpedKeys = new Set<string>();
      for (const skipped of list.slice(0, index + 1)) {
        const su = skipped.uri || (skipped.id ? `spotify:track:${skipped.id}` : "");
        if (su) jumpedKeys.add(su);
        if (skipped.title?.trim()) jumpedKeys.add(skipped.title.trim().toLowerCase());
      }
      const nextExpected = remaining[0];
      queueJumpGuardRef.current = {
        expectedHeadUri:
          nextExpected?.uri || (nextExpected?.id ? `spotify:track:${nextExpected.id}` : ""),
        expectedHeadTitle: nextExpected?.title?.trim().toLowerCase() || "",
        jumpedKeys,
        untilMs: performance.now() + 2800,
      };
      setQueue(remaining);
      if (remaining.length === 0) setQueueLoading(true);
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

      const wasStagedReshuffle = Boolean(pendingReshuffledQueueRef.current);
      pendingReshuffledQueueRef.current = null;

      // Keep logical Shuffle lit when Option B+ switches to a managed `uris` batch (index >= 1 or staged)
      if ((index >= 1 || wasStagedReshuffle) && mediaRef.current.shuffle) {
        managedShuffleRef.current = true;
        modeGuardUntilRef.current = performance.now() + 3200;
      }

      void invokeTauri("spotify_play_queue_track", {
        queueIndex: wasStagedReshuffle ? null : index,
        contextUri: mediaRef.current.contextUri ?? null,
        targetUri,
        targetTitle: target.title || null,
        fallbackUris: uris,
        shuffle: mediaRef.current.shuffle,
      })
        .then(() => {
          scheduleQueueAutoRefresh([800, 1650, 2600]);
        })
        .catch((e) => {
          queueJumpGuardRef.current = null;
          skipGuardRef.current.untilMs = 0;
          showToast(String(e));
          void refreshQueue(true);
        });
    },
    [isTauri, invokeTauri, selectDemoTrack, showToast, scheduleQueueAutoRefresh, refreshQueue]
  );

  const loadArtistDetail = useCallback(
    (artistIdOverride?: string, artistNameOverride?: string) => {
      const cur = mediaRef.current;
      if (!isTauri) {
        const dt = DEMO_TRACKS[trackIndexRef.current];
        setArtistDetail({
          id: artistIdOverride || "demo-artist",
          uri: `spotify:artist:${artistIdOverride || "demo"}`,
          name: artistNameOverride || dt.artist,
          image_url: dt.coverUrl,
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
              name: dt.album,
              release_date: "2024",
              album_type: "album",
              cover_url: dt.coverUrl,
            },
          ],
        });
        return;
      }

      if (!byokRef.current.connected) {
        showToast(t("needByokArtistToast"));
        return;
      }

      const initialArtistId = artistIdOverride || cur.artistId;
      if (initialArtistId) {
        const fastCached = lruGet(artistCacheRef.current, initialArtistId);
        if (fastCached) {
          artistReqSeqRef.current += 1;
          setArtistDetail(fastCached);
          setArtistLoading(false);
          return;
        }
        if (artistInFlightRef.current === initialArtistId) {
          setArtistLoading(true);
          return;
        }
      }

      const reqSeq = ++artistReqSeqRef.current;
      setArtistDetail(null);
      setArtistLoading(true);

      (async () => {
        let acquiredId: string | null = null;
        let skippedForInFlight = false;
        try {
          let artistId = initialArtistId;
          const primaryFallbackName =
            cur.artists?.[0]?.name || cur.artist.split(",")[0]?.trim() || cur.artist;
          const nameHint = artistNameOverride || primaryFallbackName;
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
            if (artistReqSeqRef.current === reqSeq) {
              showToast(t("missingArtistIdToast"));
            }
            return;
          }
          const cached = lruGet(artistCacheRef.current, artistId);
          if (cached) {
            if (artistReqSeqRef.current === reqSeq) {
              setArtistDetail(cached);
            }
            return;
          }
          if (artistInFlightRef.current === artistId) {
            skippedForInFlight = true;
            return;
          }
          artistInFlightRef.current = artistId;
          acquiredId = artistId;
          const detail = await invokeTauri<ArtistDetail>("spotify_get_artist_detail", {
            artistId,
            artistName: nameHint,
          });
          if (detail) {
            rememberHdTracks(detail.top_tracks);
            lruSet(artistCacheRef.current, artistId, detail, 20);
            if (artistReqSeqRef.current === reqSeq) {
              setArtistDetail(detail);
            }
          }
        } catch (e) {
          if (artistReqSeqRef.current === reqSeq) {
            showToast(String(e));
          }
        } finally {
          if (acquiredId && artistInFlightRef.current === acquiredId) {
            artistInFlightRef.current = null;
          }
          if (!skippedForInFlight && artistReqSeqRef.current === reqSeq) {
            setArtistLoading(false);
          }
        }
      })();
    },
    [isTauri, invokeTauri, showToast]
  );

  // Paginated Artist Releases loader (independent cache & pagination per `artistId:group`, sorted newest first)
  const loadArtistReleases = useCallback(
    (artistId: string, group: ArtistReleaseGroup, append = false) => {
      const cleanId = artistId.trim();
      if (!cleanId) return;
      const cacheKey = `${cleanId}:${group}`;

      const normalizeDateKey = (d: string) => {
        const s = (d || "").trim();
        if (s.length === 4) return `${s}-00-00`;
        if (s.length === 7) return `${s}-00`;
        return s || "0000-00-00";
      };

      const mergeAndSortReleases = (
        existing: ArtistReleaseItem[],
        incoming: ArtistReleaseItem[]
      ): ArtistReleaseItem[] => {
        const byId = new Map<string, ArtistReleaseItem>();
        for (const item of existing) byId.set(item.id, item);
        for (const item of incoming) byId.set(item.id, item);
        return Array.from(byId.values()).sort((a, b) =>
          normalizeDateKey(b.release_date).localeCompare(normalizeDateKey(a.release_date))
        );
      };

      if (!isTauri) {
        const dt = DEMO_TRACKS[trackIndexRef.current];
        const demoItems: ArtistReleaseItem[] = DEMO_TRACKS.map((d, idx) => ({
          id: `demo-${group}-${idx}`,
          uri: `spotify:album:demo-${idx}`,
          name: group === "single" ? `${d.title} (Single)` : d.album,
          release_date: String(2025 - idx),
          album_type: group,
          cover_url: d.coverUrl || dt.coverUrl,
          total_tracks: group === "single" ? 1 : 10,
        }));
        const nextState: ArtistReleasesState = {
          artistId: cleanId,
          group,
          items: demoItems,
          total: demoItems.length,
          nextOffset: demoItems.length,
          hasMore: false,
        };
        artistReleasesCacheRef.current.set(cacheKey, nextState);
        setArtistReleases(nextState);
        setArtistReleasesLoading(false);
        return;
      }

      if (!byokRef.current.connected) {
        showToast(t("needByokArtistToast"));
        return;
      }

      const cached = artistReleasesCacheRef.current.get(cacheKey);
      if (!append && cached) {
        artistReleasesReqSeqRef.current += 1;
        setArtistReleases(cached);
        setArtistReleasesLoading(false);
        return;
      }

      const offset = append && cached ? cached.nextOffset : 0;
      if (append && cached && !cached.hasMore) return;

      const reqSeq = ++artistReleasesReqSeqRef.current;
      if (!append) {
        setArtistReleases({
          artistId: cleanId,
          group,
          items: [],
          total: 0,
          nextOffset: 0,
          hasMore: false,
        });
      }
      setArtistReleasesLoading(true);

      void invokeTauri<ArtistReleasesPage>("spotify_get_artist_releases", {
        artistId: cleanId,
        group,
        offset,
      })
        .then((page) => {
          if (!page) return;
          const prevItems = append && cached ? cached.items : [];
          const merged = mergeAndSortReleases(prevItems, page.items);
          const nextState: ArtistReleasesState = {
            artistId: cleanId,
            group,
            items: merged,
            total: page.total || merged.length,
            nextOffset: page.next_offset,
            hasMore: page.has_more,
          };
          lruSet(artistReleasesCacheRef.current, cacheKey, nextState, 32);
          if (artistReleasesReqSeqRef.current === reqSeq) {
            setArtistReleases(nextState);
          }
        })
        .catch((e) => {
          if (artistReleasesReqSeqRef.current === reqSeq) {
            showToast(localizeRuntimeMessage(String(e)));
          }
        })
        .finally(() => {
          if (artistReleasesReqSeqRef.current === reqSeq) {
            setArtistReleasesLoading(false);
          }
        });
    },
    [isTauri, invokeTauri, showToast]
  );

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
        showToast(t("needByokAlbumToast"));
        return;
      }

      const initialAlbumId = albumIdOverride || cur.albumId;
      if (initialAlbumId) {
        const fastCached = lruGet(albumCacheRef.current, initialAlbumId);
        if (fastCached) {
          albumReqSeqRef.current += 1;
          setAlbumDetail(fastCached);
          setAlbumLoading(false);
          return;
        }
        if (albumInFlightRef.current === initialAlbumId) {
          setAlbumLoading(true);
          return;
        }
      }

      const reqSeq = ++albumReqSeqRef.current;
      setAlbumDetail(null);
      setAlbumLoading(true);

      (async () => {
        let acquiredId: string | null = null;
        let skippedForInFlight = false;
        try {
          let albumId = initialAlbumId;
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
            if (albumReqSeqRef.current === reqSeq) {
              showToast(t("missingAlbumIdToast"));
            }
            return;
          }
          const cached = lruGet(albumCacheRef.current, albumId);
          if (cached) {
            if (albumReqSeqRef.current === reqSeq) {
              setAlbumDetail(cached);
            }
            return;
          }
          if (albumInFlightRef.current === albumId) {
            skippedForInFlight = true;
            return;
          }
          albumInFlightRef.current = albumId;
          acquiredId = albumId;
          const detail = await invokeTauri<AlbumDetail>("spotify_get_album_detail", {
            albumId,
          });
          if (detail) {
            rememberHdTracks(detail.tracks, detail.cover_url);
            lruSet(albumCacheRef.current, albumId, detail, 20);
            if (albumReqSeqRef.current === reqSeq) {
              setAlbumDetail(detail);
            }
          }
        } catch (e) {
          if (albumReqSeqRef.current === reqSeq) {
            showToast(String(e));
          }
        } finally {
          if (acquiredId && albumInFlightRef.current === acquiredId) {
            albumInFlightRef.current = null;
          }
          if (!skippedForInFlight && albumReqSeqRef.current === reqSeq) {
            setAlbumLoading(false);
          }
        }
      })();
    },
    [isTauri, invokeTauri, showToast]
  );

  const playUri = useCallback(
    (uri: string, queueUris?: string[], options?: { preserveQueue?: boolean }) => {
      if (!uri) return;
      if (!isTauri) return;
      const activeQueue =
        pendingReshuffledQueueRef.current && pendingReshuffledQueueRef.current.length > 0
          ? pendingReshuffledQueueRef.current
          : queueRef.current;
      pendingReshuffledQueueRef.current = null;
      if (builtinEnabledRef.current) {
        sdkEngineRef.current?.kickConnectIfDisconnected();
      }
      void sdkEngineRef.current?.activateElement();

      // Build ordered deduplicated URI batch starting with `uri`:
      // - When `preserveQueue` is requested (e.g. clicking a track in Recently Played) or no explicit
      //   list is passed, preserve the live Up Next queue intact behind `uri` (without re-shuffling
      //   already-ordered items) so playing a history track NEVER wipes the user's queue!
      // - Otherwise (Search / Artist Top Tracks / empty queue fallback), queue `queueUris` so Spotify's
      //   Up Next queue stays populated instead of becoming a 1-track session.
      const seen = new Set<string>([uri]);
      const rest: string[] = [];
      const preserveExisting =
        (Boolean(options?.preserveQueue) || !Array.isArray(queueUris) || queueUris.length === 0) &&
        activeQueue.length > 0;

      if (preserveExisting) {
        for (const item of activeQueue) {
          const candidate = item.uri || (item.id ? `spotify:track:${item.id}` : "");
          if (!candidate || candidate.startsWith("spotify:local:") || seen.has(candidate)) {
            continue;
          }
          seen.add(candidate);
          rest.push(candidate);
        }
        // Optimistically keep the visible queue clean if `uri` happened to appear inside it
        if (queueRef.current.some((it) => (it.uri || (it.id ? `spotify:track:${it.id}` : "")) === uri)) {
          setQueue((prev) =>
            prev.filter((it) => (it.uri || (it.id ? `spotify:track:${it.id}` : "")) !== uri)
          );
        }
        if (mediaRef.current.shuffle) {
          managedShuffleRef.current = true;
          modeGuardUntilRef.current = performance.now() + 3200;
        }
      } else {
        if (Array.isArray(queueUris)) {
          for (const candidate of queueUris) {
            if (!candidate || candidate.startsWith("spotify:local:") || seen.has(candidate)) {
              continue;
            }
            seen.add(candidate);
            rest.push(candidate);
          }
        }
        if (rest.length > 1 && mediaRef.current.shuffle) {
          for (let i = rest.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            const tmp = rest[i];
            rest[i] = rest[j];
            rest[j] = tmp;
          }
          managedShuffleRef.current = true;
          modeGuardUntilRef.current = performance.now() + 3200;
        }
      }
      const batch = [uri, ...rest].slice(0, 75);

      void invokeTauri("spotify_play_uris", { uris: batch })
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
      pendingReshuffledQueueRef.current = null;
      if (builtinEnabledRef.current) {
        sdkEngineRef.current?.kickConnectIfDisconnected();
      }
      void sdkEngineRef.current?.activateElement();
      void invokeTauri("spotify_play_context", {
        contextUri: albumUri,
        offsetPosition,
        offsetUri: null,
        shuffle: mediaRef.current.shuffle,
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
        showToast(t("localUnsupportedToast"));
        return;
      }
      if (!isTauri) return;
      seqPlayedUrisRef.current.clear();
      if (builtinEnabledRef.current) {
        sdkEngineRef.current?.kickConnectIfDisconnected();
      }
      void sdkEngineRef.current?.activateElement();
      // 1. If user clicks an upcoming song inside the SAME active playlist/album that is already
      //    in the live (or freshly reshuffled!) Play Queue, jump via `playQueueTrack` BEFORE clearing
      //    `pendingReshuffledQueueRef` so the freshly rolled queue slides up cleanly!
      const sameContext = Boolean(offsetUri && mediaRef.current.contextUri === contextUri);
      if (sameContext && offsetUri) {
        const liveIdx = queueRef.current.findIndex((item) => item.uri === offsetUri);
        if (liveIdx >= 0) {
          playQueueTrack(liveIdx);
          return;
        }
        // 2. If user JUST rolled a brand-new reshuffled queue on this playlist and clicks another
        //    track in this playlist outside the top 75, keep the newly rolled queue right behind it!
        const staged = pendingReshuffledQueueRef.current;
        if (staged && staged.length > 0) {
          pendingReshuffledQueueRef.current = null;
          const restUris = staged
            .map((it) => it.uri || (it.id ? `spotify:track:${it.id}` : ""))
            .filter((u) => Boolean(u) && !u.startsWith("spotify:local:") && u !== offsetUri);
          const batch = [offsetUri, ...restUris].slice(0, 75);
          if (mediaRef.current.shuffle) {
            managedShuffleRef.current = true;
            modeGuardUntilRef.current = performance.now() + 3200;
          }
          void invokeTauri("spotify_play_uris", { uris: batch })
            .then(() => {
              scheduleQueueAutoRefresh([550, 1400]);
            })
            .catch((e) => showToast(String(e)));
          return;
        }
      }
      pendingReshuffledQueueRef.current = null;
      if (mediaRef.current.shuffle) {
        managedShuffleRef.current = true;
        modeGuardUntilRef.current = performance.now() + 3200;
      }
      const isColdIdle =
        !mediaRef.current.title ||
        mediaRef.current.title === "等待播放..." ||
        mediaRef.current.title === "Waiting for playback...";
      if (isColdIdle) {
        const usingBuiltin = builtinEnabledRef.current;
        showToast(usingBuiltin ? t("wakingBuiltinToast") : t("wakingSpotifyPlayToast"));
      }
      void invokeTauri("spotify_play_context", {
        contextUri,
        offsetPosition: offsetPosition ?? null,
        offsetUri: offsetUri ?? null,
        shuffle: mediaRef.current.shuffle,
      })
        .then(() => {
          if (isColdIdle) setToast(null);
          scheduleQueueAutoRefresh([600, 1500]);
        })
        .catch((e) => showToast(String(e)));
    },
    [isTauri, invokeTauri, showToast, scheduleQueueAutoRefresh, playQueueTrack]
  );

  const loadPlaylists = useCallback(
    (silent = false, force = false) => {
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
        showToast(t("needByokPlaylistsToast"));
        return;
      }
      if (playlistsInFlightRef.current) return;
      const now = Date.now();
      // Keep cached playlists for 5 min on routine drawer open/close to protect Dev Mode quota;
      // user can click the manual Refresh button (`force = true`) anytime to sync desktop/web edits.
      if (!force && playlistsRef.current.length > 0 && now - playlistsLastFetchRef.current < 300000) {
        return;
      }
      playlistsInFlightRef.current = true;
      const showSpinner = force || (!silent && playlistsRef.current.length === 0);
      if (showSpinner) setPlaylistsLoading(true);
      void invokeTauri<PlaylistItem[]>("spotify_get_playlists")
        .then((list) => {
          if (list) {
            setPlaylists(list);
            playlistsLastFetchRef.current = Date.now();
          }
        })
        .catch((e) => {
          if (!silent || force) showToast(String(e));
        })
        .finally(() => {
          playlistsInFlightRef.current = false;
          if (showSpinner) setPlaylistsLoading(false);
        });
    },
    [isTauri, invokeTauri, showToast]
  );

  const loadPlaylistDetail = useCallback(
    (
      playlistId: string,
      fallbackMeta?: { name?: string; cover_url?: string },
      force = false
    ) => {
      const seq = ++playlistLoadSeqRef.current;

      if (!isTauri) {
        setPlaylistDetail({
          id: playlistId,
          uri: `spotify:playlist:${playlistId}`,
          name: fallbackMeta?.name || "Late Night Synthwave",
          owner: "Levi",
          cover_url: fallbackMeta?.cover_url || DEMO_TRACKS[0].coverUrl,
          tracks: playlistId.startsWith("37i9d")
            ? []
            : DEMO_TRACKS.map((d) => ({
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
      if (force) {
        playlistCacheRef.current.delete(playlistId);
      }
      const cached = force ? undefined : lruGet(playlistCacheRef.current, playlistId);
      const resolvedName = fallbackMeta?.name || meta?.name || t("playlistFallbackName");
      const resolvedCover = fallbackMeta?.cover_url || meta?.cover_url || "";

      // 1. 0ms instant navigation into detail view — if cached and not forced, skip redundant API
      //    refetch to protect Dev Mode 429 quota (manual Refresh button passes `force = true`).
      if (cached) {
        setPlaylistDetail(cached);
        setPlaylistDetailLoading(false);
        return;
      }

      setPlaylistDetail({
        id: playlistId,
        uri: meta?.uri || `spotify:playlist:${playlistId}`,
        name: resolvedName,
        owner: meta?.owner || "",
        cover_url: resolvedCover,
        tracks: [],
      });
      setPlaylistDetailLoading(true);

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

      // 3. Full concurrent fetch (or official public Embed fetch for 37i9d... playlists) + cache update
      void invokeTauri<PlaylistDetail>("spotify_get_playlist_detail", { playlistId })
        .then((rawDetail) => {
          fullResolved = true;
          if (!rawDetail) return;
          const detail: PlaylistDetail = {
            ...rawDetail,
            name:
              rawDetail.name && rawDetail.name !== "Spotify 歌单"
                ? rawDetail.name
                : resolvedName,
            cover_url: rawDetail.cover_url || resolvedCover,
          };
          rememberHdTracks(detail.tracks);
          lruSet(playlistCacheRef.current, playlistId, detail, 12);
          if (seq === playlistLoadSeqRef.current) {
            setPlaylistDetail(detail);
            setPlaylistDetailLoading(false);
          }

          // 4. Zero-Web-API-quota progressive enrichment for public Embed playlists (`37i9d...`):
          //    Resolves individual track album covers & primary artist_id via Spotify's public Embed CDN
          const needEnrichIds = detail.tracks
            .filter((tr) => tr.id && (!tr.artist_id || tr.cover_url === detail.cover_url))
            .map((tr) => tr.id);
          if (needEnrichIds.length > 0) {
            void (async () => {
              const CHUNK = 24;
              for (let offset = 0; offset < needEnrichIds.length; offset += CHUNK) {
                if (seq !== playlistLoadSeqRef.current) break;
                const batch = needEnrichIds.slice(offset, offset + CHUNK);
                const enriched = await invokeTauri<
                  Array<{ id: string; cover_url: string; artist_id: string }>
                >("spotify_enrich_embed_tracks", { trackIds: batch }).catch(() => null);
                if (!enriched || enriched.length === 0) continue;
                const byId = new Map(enriched.map((x) => [x.id, x]));
                const patchTracks = (tracks: QueueTrackItem[]) =>
                  tracks.map((tr) => {
                    const hit = tr.id ? byId.get(tr.id) : undefined;
                    if (!hit) return tr;
                    return {
                      ...tr,
                      cover_url: hit.cover_url || tr.cover_url,
                      artist_id: hit.artist_id || tr.artist_id,
                    };
                  });
                const cachedPl = playlistCacheRef.current.get(playlistId);
                if (cachedPl) {
                  playlistCacheRef.current.set(playlistId, {
                    ...cachedPl,
                    tracks: patchTracks(cachedPl.tracks),
                  });
                }
                if (seq === playlistLoadSeqRef.current) {
                  setPlaylistDetail((prev) =>
                    prev && prev.id === playlistId
                      ? { ...prev, tracks: patchTracks(prev.tracks) }
                      : prev
                  );
                }
              }
            })();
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

  const followPlaylist = useCallback(
    async (playlistId: string): Promise<boolean> => {
      if (!isTauri) {
        showToast(t("savedToLibraryToast"));
        return true;
      }
      if (!byokRef.current.connected) {
        showToast(t("needByokPlaylistsToast"));
        return false;
      }
      try {
        await invokeTauri("spotify_follow_playlist", { playlistId });
        showToast(t("savedToLibraryToast"));
        window.setTimeout(() => void loadPlaylists(true, true), 500);
        return true;
      } catch (e) {
        showToast(String(e));
        return false;
      }
    },
    [isTauri, invokeTauri, showToast, loadPlaylists]
  );

  const unfollowPlaylist = useCallback(
    async (playlistId: string): Promise<boolean> => {
      if (!playlistId || playlistId === "__liked__") return false;
      if (!isTauri) {
        setPlaylists((prev) => prev.filter((p) => p.id !== playlistId));
        showToast(t("playlistRemovedFromLibraryToast"));
        return true;
      }
      if (!byokRef.current.connected) {
        showToast(t("needByokPlaylistsToast"));
        return false;
      }
      try {
        await invokeTauri("spotify_unfollow_playlist", { playlistId });
        setPlaylists((prev) => prev.filter((p) => p.id !== playlistId));
        setPlaylistDetail((prev) => (prev && prev.id === playlistId ? null : prev));
        playlistCacheRef.current.delete(playlistId);
        showToast(t("playlistRemovedFromLibraryToast"));
        return true;
      } catch (e) {
        showToast(String(e));
        return false;
      }
    },
    [isTauri, invokeTauri, showToast]
  );

  const updatePlaylist = useCallback(
    async (
      playlistId: string,
      name: string,
      description: string,
      isPublic: boolean
    ): Promise<boolean> => {
      const cleanName = name.trim();
      if (!playlistId || playlistId === "__liked__") return false;
      if (!cleanName) {
        showToast(t("enterPlaylistNameToast"));
        return false;
      }
      const cleanDesc = description.trim();
      if (!isTauri) {
        setPlaylists((prev) =>
          prev.map((p) =>
            p.id === playlistId
              ? { ...p, name: cleanName, description: cleanDesc, is_public: isPublic }
              : p
          )
        );
        showToast(t("playlistUpdatedToast"));
        return true;
      }
      if (!byokRef.current.connected) {
        showToast(t("needByokPlaylistsToast"));
        return false;
      }
      try {
        await invokeTauri("spotify_update_playlist", {
          playlistId,
          name: cleanName,
          description: cleanDesc,
          isPublic,
        });
        setPlaylists((prev) =>
          prev.map((p) =>
            p.id === playlistId
              ? { ...p, name: cleanName, description: cleanDesc, is_public: isPublic }
              : p
          )
        );
        setPlaylistDetail((prev) =>
          prev && prev.id === playlistId ? { ...prev, name: cleanName } : prev
        );
        const cached = playlistCacheRef.current.get(playlistId);
        if (cached) {
          playlistCacheRef.current.set(playlistId, { ...cached, name: cleanName });
        }
        showToast(t("playlistUpdatedToast"));
        return true;
      } catch (e) {
        showToast(String(e));
        return false;
      }
    },
    [isTauri, invokeTauri, showToast]
  );

  const loadAlbumByTrackId = useCallback(
    (trackId: string) => {
      if (!trackId) return;
      if (!isTauri) {
        loadAlbumDetail();
        return;
      }
      if (!byokRef.current.connected) {
        showToast(t("needByokAlbumToast"));
        return;
      }
      setAlbumDetail(null);
      setAlbumLoading(true);
      void invokeTauri<string>("spotify_get_track_album_id", { trackId })
        .then((albumId) => {
          if (albumId) {
            loadAlbumDetail(albumId);
          } else {
            setAlbumLoading(false);
            showToast(t("missingAlbumIdToast"));
          }
        })
        .catch((e) => {
          setAlbumLoading(false);
          showToast(String(e));
        });
    },
    [isTauri, invokeTauri, loadAlbumDetail, showToast]
  );

  const loadDevices = useCallback((silent = false) => {
    if (!isTauri) {
      setDevices([
        { id: "pc", name: "Windows Desktop", device_type: "Computer", is_active: true, volume_percent: 78 },
        { id: "phone", name: "iPhone 16 Pro", device_type: "Smartphone", is_active: false, volume_percent: 50 },
      ]);
      return;
    }
    if (!byokRef.current.connected) {
      if (!silent) showToast(t("needByokDevicesToast"));
      return;
    }
    if (!silent) setDevicesLoading(true);
    void invokeTauri<DeviceItem[]>("spotify_get_devices")
      .then((list) => {
        if (!list) return;
        const hold = deviceTransferHoldRef.current;
        if (hold && Date.now() < hold.until) {
          const confirmed = list.some((d) => d.id === hold.deviceId && d.is_active);
          if (confirmed) {
            deviceTransferHoldRef.current = null;
            setDevices(list);
          } else {
            // Preserve optimistic active dot while Spotify Cloud finishes propagating the transfer
            setDevices(list.map((d) => ({ ...d, is_active: d.id === hold.deviceId })));
          }
          return;
        }
        deviceTransferHoldRef.current = null;
        setDevices(list);
      })
      .catch((e) => {
        if (!silent) showToast(String(e));
      })
      .finally(() => {
        if (!silent) setDevicesLoading(false);
      });
  }, [isTauri, invokeTauri, showToast]);

  const transferDevice = useCallback(
    (deviceId: string, deviceName: string) => {
      for (const tid of deviceTransferTimersRef.current) {
        window.clearTimeout(tid);
      }
      deviceTransferTimersRef.current = [];
      deviceTransferHoldRef.current = { deviceId, until: Date.now() + 3000 };
      setDevices((list) => list.map((d) => ({ ...d, is_active: d.id === deviceId })));
      if (!isTauri) {
        showToast(`${t("switchedDevicePrefix")}${deviceName}`);
        return;
      }
      const keepPlaying = mediaRef.current.isPlaying;
      if (deviceId === sdkDeviceIdRef.current) {
        void sdkEngineRef.current?.activateElement();
      }
      void invokeTauri("spotify_transfer_playback", { deviceId, play: keepPlaying })
        .then(() => {
          showToast(`${t("switchedDevicePrefix")}${deviceName}`);
          deviceTransferTimersRef.current.push(
            window.setTimeout(() => void syncSpotifyExtra(), 900),
            window.setTimeout(() => void loadDevices(true), 1500),
            window.setTimeout(() => void syncSpotifyExtra(), 2400),
            window.setTimeout(() => void loadDevices(true), 3300)
          );
        })
        .catch((e) => {
          deviceTransferHoldRef.current = null;
          showToast(String(e));
          void loadDevices(true);
        });
    },
    [isTauri, invokeTauri, showToast, loadDevices, syncSpotifyExtra]
  );

  const addCurrentToPlaylist = useCallback(
    async (
      playlistId: string,
      playlistName: string,
      trackUriOverride?: string
    ): Promise<boolean> => {
      if (!isTauri) {
        showToast(`${t("addedToPlaylistPrefix")}${playlistName}${t("addedToPlaylistSuffix")}`);
        return true;
      }
      if (!byokRef.current.connected) {
        showToast(t("needByokGeneralToast"));
        return false;
      }
      let trackUri = trackUriOverride || mediaRef.current.trackUri;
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
        showToast(t("missingTrackUriToast"));
        return false;
      }
      if (playlistId === "__liked__") {
        const tid = trackUri.startsWith("spotify:track:")
          ? trackUri.slice("spotify:track:".length)
          : trackUri;
        try {
          await invokeTauri<boolean>("spotify_toggle_like", { trackId: tid, like: true });
          playlistCacheRef.current.delete("__liked__");
          if (mediaRef.current.trackId === tid) {
            setMedia((prev) => ({ ...prev, isLiked: true }));
          }
          showToast(
            `${t("addedToPlaylistPrefix")}${t("likedSongs")}${t("addedToPlaylistSuffix")}`
          );
          return true;
        } catch (e) {
          showToast(String(e));
          return false;
        }
      }
      try {
        await invokeTauri("spotify_add_to_playlist", { playlistId, trackUri });
        playlistCacheRef.current.delete(playlistId);
        showToast(`${t("addedToPlaylistPrefix")}${playlistName}${t("addedToPlaylistSuffix")}`);
        return true;
      } catch (e) {
        showToast(String(e));
        return false;
      }
    },
    [isTauri, invokeTauri, showToast]
  );

  const removeFromPlaylist = useCallback(
    async (
      playlistId: string,
      trackUri: string,
      trackTitle?: string,
      trackArtist?: string
    ): Promise<boolean> => {
      if (!playlistId || !trackUri) return false;
      if (!isTauri) {
        setPlaylistDetail((prev) =>
          prev && prev.id === playlistId
            ? { ...prev, tracks: prev.tracks.filter((x) => x.uri !== trackUri) }
            : prev
        );
        showToast(t("removedFromPlaylistToast"));
        return true;
      }
      if (!byokRef.current.connected) {
        showToast(t("needByokGeneralToast"));
        return false;
      }
      try {
        await invokeTauri("spotify_remove_from_playlist", {
          playlistId,
          trackUri,
          trackTitle: trackTitle ?? null,
          trackArtist: trackArtist ?? null,
        });
        playlistCacheRef.current.delete(playlistId);
        setPlaylistDetail((prev) => {
          if (!prev || prev.id !== playlistId) return prev;
          const nextTracks = prev.tracks.filter((x) => x.uri !== trackUri);
          const updated = { ...prev, tracks: nextTracks };
          lruSet(playlistCacheRef.current, playlistId, updated, 12);
          return updated;
        });
        setPlaylists((prev) =>
          prev.map((p) =>
            p.id === playlistId ? { ...p, track_count: Math.max(0, p.track_count - 1) } : p
          )
        );
        if (playlistId === "__liked__") {
          const tid = trackUri.startsWith("spotify:track:")
            ? trackUri.slice("spotify:track:".length)
            : trackUri;
          if (tid) likedCacheRef.current.set(tid, { liked: false, ts: Date.now() });
          if (mediaRef.current.trackId === tid) {
            setMedia((prev) => ({ ...prev, isLiked: false }));
          }
          showToast(t("removedFromPlaylistToast"));
        } else {
          showToast(t("removedFromPlaylistToast"));
        }
        return true;
      } catch (e) {
        showToast(String(e));
        return false;
      }
    },
    [isTauri, invokeTauri, showToast]
  );

  const checkTrackLiked = useCallback(
    async (trackId: string, forceFresh = false): Promise<boolean> => {
      if (!trackId) return false;
      if (!forceFresh && mediaRef.current.trackId === trackId) {
        const curLiked = Boolean(mediaRef.current.isLiked);
        likedCacheRef.current.set(trackId, { liked: curLiked, ts: Date.now() });
        return curLiked;
      }
      if (!forceFresh) {
        const hit = likedCacheRef.current.get(trackId);
        if (hit && Date.now() - hit.ts < 120000) {
          return hit.liked;
        }
      }
      if (!isTauri || !byokRef.current.connected) return false;
      try {
        const res = await invokeTauri<boolean[]>("spotify_check_tracks_liked", {
          trackIds: [trackId],
        });
        const liked = Boolean(res?.[0]);
        likedCacheRef.current.set(trackId, { liked, ts: Date.now() });
        if (mediaRef.current.trackId === trackId) {
          setMedia((prev) => (prev.isLiked === liked ? prev : { ...prev, isLiked: liked }));
        }
        return liked;
      } catch {
        return false;
      }
    },
    [isTauri, invokeTauri]
  );

  const checkTracksSaved = useCallback(
    async (
      tracks: Array<{ id?: string; uri?: string; title?: string; artist?: string }>
    ): Promise<Record<string, boolean>> => {
      const out: Record<string, boolean> = {};
      if (!isTauri || !byokRef.current.connected || tracks.length === 0) return out;
      const probes = tracks.slice(0, 50).map((tr) => ({
        id: tr.id || "",
        uri: tr.uri || (tr.id ? `spotify:track:${tr.id}` : ""),
        title: tr.title || "",
        artist: tr.artist || "",
      }));
      try {
        const flags = await invokeTauri<boolean[]>("spotify_check_tracks_saved", {
          tracks: probes,
        });
        if (Array.isArray(flags)) {
          for (let i = 0; i < probes.length; i++) {
            const key = probes[i].uri || probes[i].id;
            if (key) out[key] = Boolean(flags[i]);
          }
        }
      } catch {
        // ignore
      }
      return out;
    },
    [isTauri, invokeTauri]
  );

  const findTrackPlaylists = useCallback(
    async (
      trackUri?: string,
      trackTitle?: string,
      trackArtist?: string
    ): Promise<string[]> => {
      if (!isTauri || !byokRef.current.connected) return [];
      let uri = (trackUri ?? "").trim();
      // Fast path: reuse already-synced live `media.trackUri` (0ms vs ~450ms `/v1/me/player` RTT!)
      // Only fall back to `syncSpotifyExtra()` if current track URI is genuinely missing.
      if (!uri) {
        uri = (
          mediaRef.current.trackUri ||
          (mediaRef.current.trackId ? `spotify:track:${mediaRef.current.trackId}` : "")
        ).trim();
      }
      if (!uri) {
        const extra = await syncSpotifyExtra();
        uri =
          extra?.track_uri ??
          (extra?.track_id ? `spotify:track:${extra.track_id}` : "");
      }
      const title = (trackTitle ?? (!trackUri ? mediaRef.current.title : "")).trim();
      const artist = (trackArtist ?? (!trackUri ? mediaRef.current.artist : "")).trim();
      if ((!uri || uri.startsWith("spotify:local:")) && (!title || !artist)) return [];
      try {
        const ids = await invokeTauri<string[]>("spotify_find_track_playlists", {
          trackUri: uri.startsWith("spotify:local:") ? "" : uri,
          trackTitle: title || null,
          trackArtist: artist || null,
        });
        return Array.isArray(ids) ? ids : [];
      } catch {
        return [];
      }
    },
    [isTauri, invokeTauri, syncSpotifyExtra]
  );

  const toggleTrackLike = useCallback(
    async (trackId: string, nextLike: boolean): Promise<boolean> => {
      if (!trackId) return false;
      if (!isTauri) {
        if (mediaRef.current.trackId === trackId) {
          setMedia((prev) => ({ ...prev, isLiked: nextLike }));
        }
        showToast(
          nextLike
            ? `${t("addedToPlaylistPrefix")}${t("likedSongs")}${t("addedToPlaylistSuffix")}`
            : t("removedFromPlaylistToast")
        );
        return true;
      }
      if (!byokRef.current.connected) {
        showToast(t("needByokLikeToast"));
        return false;
      }
      try {
        await invokeTauri<boolean>("spotify_toggle_like", { trackId, like: nextLike });
        likedCacheRef.current.set(trackId, { liked: nextLike, ts: Date.now() });
        playlistCacheRef.current.delete("__liked__");
        if (mediaRef.current.trackId === trackId) {
          setMedia((prev) => ({ ...prev, isLiked: nextLike }));
        }
        setPlaylists((prev) =>
          prev.map((p) =>
            p.id === "__liked__"
              ? { ...p, track_count: Math.max(0, p.track_count + (nextLike ? 1 : -1)) }
              : p
          )
        );
        showToast(
          nextLike
            ? `${t("addedToPlaylistPrefix")}${t("likedSongs")}${t("addedToPlaylistSuffix")}`
            : t("removedFromPlaylistToast")
        );
        return true;
      } catch (e) {
        showToast(String(e));
        return false;
      }
    },
    [isTauri, invokeTauri, showToast]
  );

  const loadRecentlyPlayed = useCallback(
    (silent = false) => {
      if (!isTauri) {
        setRecentTracks(
          DEMO_TRACKS.map((d) => ({
            id: d.id,
            uri: `spotify:track:${d.id}`,
            title: d.title,
            artist: d.artist,
            album: d.album,
            cover_url: d.coverUrl,
            duration_sec: d.durationSec,
          }))
        );
        setRecentNeedsReauth(false);
        return;
      }
      if (!byokRef.current.connected) return;
      const showSpinner = !silent && recentTracksRef.current.length === 0;
      if (showSpinner) setRecentLoading(true);
      void invokeTauri<QueueTrackItem[]>("spotify_get_recently_played")
        .then((list) => {
          setRecentNeedsReauth(false);
          if (Array.isArray(list)) {
            rememberHdTracks(list);
            setRecentTracks(list);
          }
        })
        .catch((e) => {
          const msg = String(e);
          if (msg.includes("NEED_REAUTH_RECENT")) {
            setRecentNeedsReauth(true);
          } else if (!silent) {
            showToast(msg);
          }
        })
        .finally(() => {
          if (showSpinner) setRecentLoading(false);
        });
    },
    [isTauri, invokeTauri, showToast]
  );

  const searchCatalog = useCallback(
    async (query: string) => {
      const q = query.trim();
      const seq = ++searchSeqRef.current;
      if (!q) {
        setSearchResults(null);
        setSearchLoading(false);
        return;
      }
      if (!isTauri) {
        const low = q.toLowerCase();
        setSearchResults({
          tracks: DEMO_TRACKS.filter(
            (d) =>
              d.title.toLowerCase().includes(low) ||
              d.artist.toLowerCase().includes(low) ||
              d.album.toLowerCase().includes(low)
          ).map((d) => ({
            id: d.id,
            uri: `spotify:track:${d.id}`,
            title: d.title,
            artist: d.artist,
            album: d.album,
            cover_url: d.coverUrl,
            duration_sec: d.durationSec,
          })),
          artists: [],
          albums: [],
        });
        return;
      }
      if (!byokRef.current.connected) return;
      setSearchLoading(true);
      try {
        const res = await invokeTauri<SearchResultPayload>("spotify_search", { query: q });
        if (seq === searchSeqRef.current && res) {
          setSearchResults(res);
        }
      } catch (e) {
        if (seq === searchSeqRef.current) {
          showToast(String(e));
        }
      } finally {
        if (seq === searchSeqRef.current) {
          setSearchLoading(false);
        }
      }
    },
    [isTauri, invokeTauri, showToast]
  );

  const clearSearch = useCallback(() => {
    searchSeqRef.current += 1;
    setSearchResults(null);
    setSearchLoading(false);
  }, []);

  const createPlaylist = useCallback(
    async (
      name: string,
      description: string,
      isPublic: boolean,
      addCurrentTrack: boolean,
      trackUriOverride?: string
    ): Promise<boolean> => {
      const cleanName = name.trim();
      if (!cleanName) {
        showToast(t("enterPlaylistNameToast"));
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
        showToast(`${t("createdPlaylistPrefix")}${cleanName}」`);
        return true;
      }
      if (!byokRef.current.connected) {
        showToast(t("needByokGeneralToast"));
        return false;
      }

      let initialTrackUri: string | null = null;
      if (addCurrentTrack) {
        initialTrackUri = trackUriOverride || mediaRef.current.trackUri || null;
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
          setPlaylists((prev) => {
            if (prev[0]?.id === "__liked__") {
              return [prev[0], created, ...prev.slice(1)];
            }
            return [created, ...prev];
          });
          showToast(
            initialTrackUri
              ? `${t("createdPlaylistWithTrackPrefix")}${created.name}${t("createdPlaylistWithTrackSuffix")}`
              : `${t("createdPlaylistPrefix")}${created.name}」`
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
        showToast(t("tauriOnlyPkceToast"));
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
          sdkNeedsReauthShownRef.current = false;
          setByokSessionSeq((n) => n + 1);
          showToast(t("byokConnectedToast"));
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
      pendingReshuffledQueueRef.current = null;
      setByokStatus(status);
      byokRef.current = status;
      setQueue([]);
      showToast(t("byokDisconnectedToast"));
    }
  }, [isTauri, invokeTauri, showToast]);

  const syncIslandBounds = useCallback(
    (left: number, top: number, width: number, height: number) => {
      if (!isTauri) return;
      void invokeTauri("set_island_bounds", { left, top, width, height });
    },
    [isTauri, invokeTauri]
  );

  return {
    isTauri,
    media,
    spectrumRef,
    lyrics,
    queue,
    queueLoading,
    history,
    artistDetail,
    artistLoading,
    artistReleases,
    artistReleasesLoading,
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
    trackIndex,
    togglePlay,
    nextTrack,
    prevTrack,
    seekTo,
    setVolume,
    toggleMute,
    toggleShuffle,
    reshuffleQueue,
    cycleRepeat,
    toggleLike,
    checkTrackLiked,
    checkTracksSaved,
    toggleTrackLike,
    findTrackPlaylists,
    refreshLyrics,
    refreshQueue,
    loadRecentlyPlayed,
    searchCatalog,
    clearSearch,
    playQueueTrack,
    loadArtistDetail,
    loadArtistReleases,
    loadAlbumDetail,
    loadAlbumByTrackId,
    loadPlaylists,
    loadPlaylistDetail,
    clearPlaylistDetail,
    followPlaylist,
    unfollowPlaylist,
    updatePlaylist,
    loadDevices,
    transferDevice,
    addCurrentToPlaylist,
    removeFromPlaylist,
    createPlaylist,
    playUri,
    playAlbumTrack,
    playContext,
    connectByok,
    disconnectByok,
    selectDemoTrack,
    syncIslandBounds,
    showToast,
    clearToast,
  };
}
