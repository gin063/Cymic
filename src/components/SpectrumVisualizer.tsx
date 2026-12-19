import { useEffect, useRef } from "react";
import type { MutableRefObject } from "react";
import type { SpectrumFrame, SpectrumGradientSpec, SpectrumStyle } from "../types/media";

interface MiniSpectrumProps {
  spectrumRef: MutableRefObject<SpectrumFrame>;
  palette: [string, string, string];
  spectrumGradient?: SpectrumGradientSpec;
  isPlaying: boolean;
  bars?: 5 | 7;
}

/**
 * Contiguous frequency bands spanning ALL 32 logarithmic FFT bins (55Hz–11.5kHz).
 */
const MINI_BANDS_5: ReadonlyArray<{ start: number; end: number; gain: number }> = [
  { start: 0, end: 4, gain: 0.96 },
  { start: 5, end: 10, gain: 1.04 },
  { start: 11, end: 16, gain: 1.14 },
  { start: 17, end: 23, gain: 1.26 },
  { start: 24, end: 31, gain: 1.42 },
];

const MINI_BANDS_7: ReadonlyArray<{ start: number; end: number; gain: number }> = [
  { start: 0, end: 3, gain: 0.94 },
  { start: 4, end: 7, gain: 1.0 },
  { start: 8, end: 11, gain: 1.07 },
  { start: 12, end: 16, gain: 1.14 },
  { start: 17, end: 21, gain: 1.23 },
  { start: 22, end: 26, gain: 1.33 },
  { start: 27, end: 31, gain: 1.45 },
];

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean;
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return [180, 180, 210];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/**
 * Proportional 2-endpoint linear RGB gradient:
 * - For 2-color covers (`isDual`): spectrum-ordered `left -> right`, distributed across the 7 bars
 *   by each color's cover area share (`split`) with a smooth C1 S-curve junction centered at `split`.
 * - For 1-color / B&W covers (`!isDual`): full-width end-to-end linear RGB sweep.
 */
function sampleMiniSpectrumColor(
  palette: [string, string, string],
  spectrumGradient: SpectrumGradientSpec | undefined,
  t: number
): [number, number, number] {
  const clamped = Math.max(0, Math.min(1, t));
  const leftHex = spectrumGradient?.left ?? palette[0];
  const rightHex = spectrumGradient?.right ?? palette[2];
  const c0 = parseHexRgb(leftHex);
  const c2 = parseHexRgb(rightHex);

  let k = clamped;
  if (spectrumGradient?.isDual) {
    const split = Math.max(0.22, Math.min(0.78, spectrumGradient.split));
    // Smooth ~3-bar transition zone centered right at the area-proportion split
    const halfBand = 0.24;
    const edge0 = Math.max(0, split - halfBand);
    const edge1 = Math.min(1, split + halfBand);
    const u = Math.max(0, Math.min(1, (clamped - edge0) / Math.max(0.001, edge1 - edge0)));
    k = u * u * (3 - 2 * u);
  }

  return [
    Math.round(c0[0] + (c2[0] - c0[0]) * k),
    Math.round(c0[1] + (c2[1] - c0[1]) * k),
    Math.round(c0[2] + (c2[2] - c0[2]) * k),
  ];
}

function rgbCss(rgb: [number, number, number], alpha = 1): string {
  return alpha >= 1
    ? `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`
    : `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
}

/**
 * Compact 5-bar / 7-bar flat luminous capsule visualizer for the collapsed Dynamic Island pill.
 * - Aggregates ALL 32 logarithmic musical bins (55Hz–11.5kHz) into 5 or 7 balanced bands
 * - Pure flat 2D continuous horizontal color gradient (zero 3D gloss, zero horizontal seam)
 * - Drives native 60/120/144fps GPU `scaleY` transforms (zero CSS layout reflow; 0fps when paused)
 */
export function MiniSpectrum({
  spectrumRef,
  palette,
  spectrumGradient,
  isPlaying,
  bars = 5,
}: MiniSpectrumProps) {
  const bands = bars === 7 ? MINI_BANDS_7 : MINI_BANDS_5;
  const barsRef = useRef<Array<HTMLSpanElement | null>>([]);
  const smoothRef = useRef<Float32Array>(new Float32Array(7));
  const propsRef = useRef({ spectrumRef, palette, spectrumGradient, isPlaying, bands });
  propsRef.current = { spectrumRef, palette, spectrumGradient, isPlaying, bands };

  useEffect(() => {
    const activeBands = propsRef.current.bands;

    const applyPalette = (playing: boolean) => {
      const pal = propsRef.current.palette;
      const specGrad = propsRef.current.spectrumGradient;
      for (let idx = 0; idx < activeBands.length; idx++) {
        const el = barsRef.current[idx];
        if (!el) continue;
        // Spectrum-ordered proportional 2-color gradient with smooth junction (flat 2D)
        const tCenter = idx / (activeBands.length - 1);
        const rgb = sampleMiniSpectrumColor(pal, specGrad, tCenter);
        el.style.background = rgbCss(rgb);
        el.style.boxShadow = playing ? `0 0 7px ${rgbCss(rgb, 0.48)}` : "none";
        el.style.opacity = playing ? "0.95" : "0.35";
      }
    };

    const paintResting = () => {
      applyPalette(false);
      for (let idx = 0; idx < activeBands.length; idx++) {
        const el = barsRef.current[idx];
        if (el) el.style.transform = "scaleY(0.18)";
      }
    };

    if (!isPlaying) {
      smoothRef.current.fill(0);
      paintResting();
      return;
    }

    applyPalette(true);
    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const bins = propsRef.current.spectrumRef.current.bins;
      const curBands = propsRef.current.bands;
      const smooth = smoothRef.current;
      const riseAlpha = 1 - Math.exp(-dt * 28);
      const fallAlpha = 1 - Math.exp(-dt * 11.5);

      for (let idx = 0; idx < curBands.length; idx++) {
        const el = barsRef.current[idx];
        if (!el) continue;

        const band = curBands[idx];
        let sum = 0;
        let peak = 0;
        let count = 0;
        for (let b = band.start; b <= band.end; b++) {
          const v = bins[b] ?? 0;
          sum += v;
          if (v > peak) peak = v;
          count++;
        }
        const avg = count > 0 ? sum / count : 0;
        const energy = Math.min(1, (avg * 0.48 + peak * 0.52) * band.gain);

        const alpha = energy > smooth[idx] ? riseAlpha : fallAlpha;
        smooth[idx] += (energy - smooth[idx]) * alpha;
        const scaleY = Math.max(0.18, Math.min(1, 0.18 + smooth[idx] * 0.86));

        el.style.transform = `scaleY(${scaleY.toFixed(4)})`;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [
    isPlaying,
    bars,
    palette[0],
    palette[1],
    palette[2],
    spectrumGradient?.left,
    spectrumGradient?.right,
    spectrumGradient?.split,
    spectrumGradient?.isDual,
  ]);

  return (
    <div className={`mini-spectrum ${bars === 7 ? "is-7" : ""}`} aria-hidden="true">
      {bands.map((_, idx) => (
        <span
          key={idx}
          ref={(el) => {
            barsRef.current[idx] = el;
          }}
          className="mini-spectrum-bar"
          style={{ transform: "scaleY(0.18)", opacity: 0.35 }}
        />
      ))}
    </div>
  );
}

interface ExpandedSpectrumProps {
  spectrumRef: MutableRefObject<SpectrumFrame>;
  palette: [string, string, string];
  styleMode: SpectrumStyle;
  isPlaying: boolean;
}

interface GravityPhysicsState {
  bars: Float32Array;
  prevBars: Float32Array;
  caps: Float32Array;
  capVel: Float32Array;
  capBounced: Uint8Array;
  capAlpha: Float32Array;
  vfdLitRows: Uint8Array;
  vfdLastDir: Int8Array;
  vfdDebounce: Float32Array;
  needleH: Float32Array;
}

const MAX_COLS = 44;
const VFD_ROWS = 12;

function createPhysicsState(): GravityPhysicsState {
  const capAlpha = new Float32Array(MAX_COLS);
  capAlpha.fill(0.16);
  return {
    bars: new Float32Array(MAX_COLS),
    prevBars: new Float32Array(MAX_COLS),
    caps: new Float32Array(MAX_COLS),
    capVel: new Float32Array(MAX_COLS),
    capBounced: new Uint8Array(MAX_COLS),
    capAlpha,
    vfdLitRows: new Uint8Array(MAX_COLS),
    vfdLastDir: new Int8Array(MAX_COLS),
    vfdDebounce: new Float32Array(MAX_COLS),
    needleH: new Float32Array(MAX_COLS),
  };
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean;
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return [168, 162, 198];
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const luma = 0.299 * r + 0.587 * g + 0.114 * b;
  return [
    Math.round(luma + (r - luma) * 0.72),
    Math.round(luma + (g - luma) * 0.72),
    Math.round(luma + (b - luma) * 0.72),
  ];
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
  return [h / 6, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s <= 0.001) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue2rgb = (t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  return [
    Math.round(hue2rgb(h + 1 / 3) * 255),
    Math.round(hue2rgb(h) * 255),
    Math.round(hue2rgb(h - 1 / 3) * 255),
  ];
}

function rgba(rgb: [number, number, number], a: number): string {
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${a})`;
}

/**
 * High-DPI 60-120fps visualizer supporting 3 refined obsidian-grade forms:
 * 1. caps    — Peak-Hold Gravity Caps (tight contact on rise, apex hold + gravity free-fall)
 * 2. matrix  — Hi-Fi Segmented VFD Matrix + Quantized Gravity Caps
 * 3. needles — Mirrored Center Needles (Apple-minimal symmetric micro-bars)
 */
export function ExpandedSpectrum({
  spectrumRef,
  palette,
  styleMode,
  isPlaying,
}: ExpandedSpectrumProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wakeRef = useRef<(() => void) | null>(null);
  const stateRef = useRef({ spectrumRef, palette, styleMode, isPlaying });
  stateRef.current = { spectrumRef, palette, styleMode, isPlaying };

  useEffect(() => {
    wakeRef.current?.();
  }, [isPlaying, styleMode, palette[0], palette[1]]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const phys = createPhysicsState();
    let rafId = 0;
    let running = false;
    let lastTs = performance.now();

    // Cache CSS canvas dimensions via ResizeObserver -> ZERO forced layout reads inside 120fps rAF!
    let cachedCssW = canvas.clientWidth || 378;
    let cachedCssH = canvas.clientHeight || 46;
    const ro =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver((entries) => {
            const rect = entries[0]?.contentRect;
            if (rect && rect.width > 0 && rect.height > 0) {
              cachedCssW = rect.width;
              cachedCssH = rect.height;
            }
          })
        : null;
    ro?.observe(canvas);

    const stepPhysics = (dt: number, bins: number[], count: number, playing: boolean) => {
      const binLen = bins.length;
      // Snappy bar attack + brisk decay so bars pull away cleanly, giving caps true free-fall airspace
      const attack = 1 - Math.exp(-dt * 38);
      const decay = 1 - Math.exp(-dt * 15.5);
      // True Newtonian projectile physics (y in [0..1] upward, v in units/sec, Velocity Verlet)
      const gravity = 8.4;

      for (let i = 0; i < count; i++) {
        let target = 0;
        if (playing && binLen > 0) {
          const pos = (i / Math.max(1, count - 1)) * (binLen - 1);
          const idx0 = Math.floor(pos);
          const idx1 = Math.min(binLen - 1, idx0 + 1);
          const frac = pos - idx0;
          target = bins[idx0] * (1 - frac) + bins[idx1] * frac;
        }

        const prevBar = phys.bars[i];
        phys.prevBars[i] = prevBar;
        const nextBar = prevBar + (target - prevBar) * (target > prevBar ? attack : decay);
        const bar = nextBar < 0.002 ? 0 : nextBar;
        phys.bars[i] = bar;

        // Instantaneous upward bar velocity for genuine momentum transfer on transient hits
        const barVel = (bar - prevBar) / Math.max(0.004, dt);

        // 1. Free-flight Velocity Verlet integration under constant terrestrial gravity
        let y = phys.caps[i];
        let v = phys.capVel[i];
        y = y + v * dt - 0.5 * gravity * dt * dt;
        v = v - gravity * dt;

        // 2. Collision with the rising/supporting column or floor
        //    (tight push-up + inertial toss preserved; single damped micro-bounce on drop)
        if (y <= bar) {
          y = bar;
          if (barVel > 0.15) {
            // Transfer controlled upward impulse on drum/note hits so cap coasts naturally to a parabolic apex
            const launchVel = Math.min(1.12, barVel * 0.14);
            v = Math.max(v, launchVel);
            phys.capBounced[i] = 0;
          } else if (!phys.capBounced[i] && v < -1.15) {
            // Single realistic damped physical micro-bounce (~3-4px on strong drops, zero chatter)
            const restitution = bar <= 0.004 ? 0.31 : 0.34;
            v = Math.min(1.32, -v * restitution);
            phys.capBounced[i] = 1;
          } else {
            v = 0;
          }
        }

        // 3. Soft ceiling & floor bounds
        if (y >= 1.0) {
          y = 1.0;
          if (v > 0) v = 0;
        }
        if (y <= 0.0) {
          y = 0.0;
          if (v < 0) v = 0;
        }

        phys.caps[i] = y;
        phys.capVel[i] = v;

        // Smooth phosphor-like brightness envelope for gravity caps (gradual bloom up, slow fade down)
        const targetAlpha = playing
          ? 0.14 + 0.84 * Math.pow(Math.min(1, y * 1.45), 0.72)
          : 0.14 + 0.52 * Math.pow(Math.min(1, y * 1.45), 0.85);
        const alphaRate =
          targetAlpha > phys.capAlpha[i]
            ? 1 - Math.exp(-dt * 5.8)
            : 1 - Math.exp(-dt * 1.85);
        phys.capAlpha[i] += (targetAlpha - phys.capAlpha[i]) * alphaRate;
      }
    };

    const stepVfdPhysics = (dt: number, bins: number[], count: number, playing: boolean) => {
      const binLen = bins.length;
      // Snappy modern electronic response: fast rise + brisk crisp fall
      const barAttack = 1 - Math.exp(-dt * 95);
      const barDecay = 1 - Math.exp(-dt * 38);
      // Hardware-style Schmitt Trigger hysteresis (0.44-row deadband) + 55ms 1-cell reversal guard
      // -> 100% solid full-brightness cells (top cell NEVER darker) + zero boundary jitter flicker
      const turnOnFrac = 0.62;
      const turnOffFrac = 0.18;
      const reversalLockSec = 0.055;

      for (let i = 0; i < count; i++) {
        let target = 0;
        if (playing && binLen > 0) {
          const pos = (i / Math.max(1, count - 1)) * (binLen - 1);
          const idx0 = Math.floor(pos);
          const idx1 = Math.min(binLen - 1, idx0 + 1);
          const frac = pos - idx0;
          target = bins[idx0] * (1 - frac) + bins[idx1] * frac;
        }

        const prevBar = phys.bars[i];
        const nextBar = prevBar + (target - prevBar) * (target > prevBar ? barAttack : barDecay);
        const bar = nextBar < 0.002 ? 0 : nextBar;
        phys.bars[i] = bar;

        if (phys.vfdDebounce[i] > 0) {
          phys.vfdDebounce[i] = Math.max(0, phys.vfdDebounce[i] - dt);
        }

        const barRows = bar * VFD_ROWS;
        const cur = phys.vfdLitRows[i];
        let next = cur;

        while (next < VFD_ROWS && barRows >= next + turnOnFrac) {
          next++;
        }
        while (next > 0 && barRows <= next - 1 + turnOffFrac) {
          next--;
        }

        if (next !== cur) {
          const delta = next - cur;
          const dir = delta > 0 ? 1 : -1;
          const isMicroReversal =
            Math.abs(delta) === 1 &&
            dir === -phys.vfdLastDir[i] &&
            phys.vfdDebounce[i] > 0;
          if (!isMicroReversal) {
            phys.vfdLitRows[i] = next;
            phys.vfdLastDir[i] = dir;
            phys.vfdDebounce[i] = reversalLockSec;
          }
        }
      }
    };

    const draw = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const { spectrumRef: spRef, palette: pal, styleMode: mode, isPlaying: playing } =
        stateRef.current;
      const sp = spRef.current;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssW = cachedCssW;
      const cssH = cachedCssH;
      const targetW = Math.round(cssW * dpr);
      const targetH = Math.round(cssH * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const c1 = hexToRgb(pal[0]);
      const c2 = hexToRgb(pal[1]);

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, cssW, cssH);

      if (mode === "caps") {
        const count = 32;
        stepPhysics(dt, sp.bins, count, playing);
        drawGravityCaps(ctx, cssW, cssH, count, phys, c1, c2, playing);
      } else if (mode === "matrix") {
        const count = 28;
        stepVfdPhysics(dt, sp.bins, count, playing);
        drawVfdMatrix(
          ctx,
          cssW,
          cssH,
          count,
          phys,
          parseHexRgb(pal[0]),
          parseHexRgb(pal[1]),
          playing
        );
      } else {
        const count = 40;
        drawMirroredNeedles(ctx, cssW, cssH, count, dt, sp.bins, phys, c1, c2, playing);
      }

      ctx.restore();

      // Auto-sleep to 0fps when paused and all gravity caps, phosphor alphas & needles have settled
      if (!playing) {
        let settled = true;
        for (let i = 0; i < 40; i++) {
          if (
            phys.bars[i] > 0.002 ||
            phys.caps[i] > 0.002 ||
            Math.abs(phys.capAlpha[i] - 0.14) > 0.015 ||
            phys.needleH[i] > 0.05
          ) {
            settled = false;
            break;
          }
        }
        if (settled && mode === "matrix") {
          for (let i = 0; i < 28; i++) {
            if (phys.vfdLitRows[i] > 0) {
              settled = false;
              break;
            }
          }
        }
        if (settled) {
          running = false;
          rafId = 0;
          return;
        }
      }

      rafId = requestAnimationFrame(draw);
    };

    const startLoop = () => {
      if (running) return;
      running = true;
      lastTs = performance.now();
      rafId = requestAnimationFrame(draw);
    };

    wakeRef.current = startLoop;
    startLoop();
    return () => {
      wakeRef.current = null;
      running = false;
      cancelAnimationFrame(rafId);
      ro?.disconnect();
    };
  }, []);

  return <canvas ref={canvasRef} className="expanded-spectrum-canvas" aria-hidden="true" />;
}

/**
 * 1. Peak-Hold Gravity Caps — crisp machined columns + top specular rim + height-coupled cap micro-glow
 */
function drawGravityCaps(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  count: number,
  phys: GravityPhysicsState,
  c1: [number, number, number],
  c2: [number, number, number],
  isPlaying: boolean
) {
  const gap = 4;
  const colW = (w - gap * (count - 1)) / count;
  const bottomY = h - 1;
  const capH = 2.2;
  const tightSeam = 1.0; // crisp 1px seam when column is pushing the cap upward
  const usableH = h - capH - tightSeam - 2.5;

  for (let i = 0; i < count; i++) {
    const t = i / Math.max(1, count - 1);
    const colRgb: [number, number, number] = [
      Math.round(c1[0] + (c2[0] - c1[0]) * t),
      Math.round(c1[1] + (c2[1] - c1[1]) * t),
      Math.round(c1[2] + (c2[2] - c1[2]) * t),
    ];

    const x = i * (colW + gap);
    const barNorm = phys.bars[i];
    const capNorm = phys.caps[i];

    // Column body (clean sharp edges, no muddy bar blur)
    const barH = Math.max(1.8, barNorm * usableH);
    const barY = bottomY - barH;
    const barGrad = ctx.createLinearGradient(0, barY, 0, bottomY);
    barGrad.addColorStop(0, rgba(colRgb, isPlaying ? 0.9 : 0.24));
    barGrad.addColorStop(1, rgba(colRgb, isPlaying ? 0.22 : 0.1));

    ctx.fillStyle = barGrad;
    ctx.beginPath();
    ctx.roundRect(x, barY, colW, barH, [1.5, 1.5, 0.8, 0.8]);
    ctx.fill();

    // Subtle 1px top-lip specular rim on active columns for 3D depth
    if (isPlaying && barNorm > 0.05) {
      ctx.fillStyle = `rgba(255, 255, 255, ${(0.26 * Math.min(1, barNorm * 1.4)).toFixed(3)})`;
      ctx.beginPath();
      ctx.roundRect(x + 0.4, barY, Math.max(1, colW - 0.8), 1.0, 0.5);
      ctx.fill();
    }

    // Tight-contact Gravity Peak Cap with selective additive micro-glow (zero shadowBlur overhead)
    const capLevelPx = Math.max(barH, capNorm * usableH);
    const capY = Math.max(1.5, bottomY - capLevelPx - tightSeam - capH);
    const capAlpha = Math.max(0.12, Math.min(0.98, phys.capAlpha[i]));
    const glowStrength = Math.max(0, (capAlpha - 0.22) / 0.76);

    if (glowStrength > 0.02) {
      const cx = x + colW * 0.5;
      const cy = capY + capH * 0.5;
      const r = Math.max(5.5, colW * 1.15);
      const glowGrad = ctx.createRadialGradient(cx, cy, 0.4, cx, cy, r);
      glowGrad.addColorStop(0, `rgba(255, 255, 255, ${(0.28 * glowStrength).toFixed(3)})`);
      glowGrad.addColorStop(0.45, rgba(colRgb, 0.18 * glowStrength));
      glowGrad.addColorStop(1, rgba(colRgb, 0));

      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = glowGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.fillStyle = `rgba(255, 255, 255, ${capAlpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.roundRect(x, capY, colW, capH, 1);
    ctx.fill();
  }
}

/**
 * 2. Pure Segmented VFD Matrix — true same-hue HSL dark-to-light gradient (row 9 brightest)
 *    with 100% solid full-brightness cells + Schmitt Trigger anti-flicker hysteresis
 */
function drawVfdMatrix(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  count: number,
  phys: GravityPhysicsState,
  c1: [number, number, number],
  c2: [number, number, number],
  isPlaying: boolean
) {
  const rows = VFD_ROWS;
  const colGap = 4.5;
  const rowGap = 1.3;
  const colW = (w - colGap * (count - 1)) / count;
  const cellH = (h - rowGap * (rows - 1) - 1) / rows;

  const [h1, s1] = rgbToHsl(c1[0], c1[1], c1[2]);
  const [h2, s2] = rgbToHsl(c2[0], c2[1], c2[2]);
  // Shortest circular hue arc prevents complementary pairs (e.g. blue + yellow) from collapsing to gray
  let dh = h2 - h1;
  if (dh > 0.5) dh -= 1;
  if (dh < -0.5) dh += 1;

  for (let i = 0; i < count; i++) {
    const t = i / Math.max(1, count - 1);
    const interpSat = s1 + (s2 - s1) * t;
    let hue: number;
    if (s1 > 0.1 && s2 <= 0.06) {
      hue = h1;
    } else if (s2 > 0.1 && s1 <= 0.06) {
      hue = h2;
    } else {
      hue = (h1 + dh * t + 1) % 1;
    }
    // Smooth continuous chroma boost (eliminates abrupt gray cliff on mixed covers)
    const vividFactor = Math.min(1, Math.max(0, (interpSat - 0.04) / 0.14));
    const boostedSat = Math.min(0.92, Math.max(0.48, interpSat * 1.12));
    const baseSat = interpSat * (1 - vividFactor) + boostedSat * vividFactor;

    const x = i * (colW + colGap);
    const litRows = phys.vfdLitRows[i];

    for (let r = 0; r < rows; r++) {
      const y = h - 0.5 - (r + 1) * cellH - r * rowGap;

      if (r >= litRows) {
        ctx.fillStyle = "rgba(255, 255, 255, 0.045)";
      } else {
        // Every lit cell renders at 100% full solid opacity -> top lit cell is STRICTLY brightest
        const yFrac = r / Math.max(1, rows - 1);
        const light = 0.34 + yFrac * 0.44;
        const sat = baseSat * (0.94 + yFrac * 0.12);
        const [rr, gg, bb] = hslToRgb(hue, Math.min(0.95, sat), light);
        const alpha = isPlaying ? 0.78 + yFrac * 0.20 : 0.26;
        ctx.fillStyle = `rgba(${rr}, ${gg}, ${bb}, ${alpha.toFixed(3)})`;
      }

      ctx.beginPath();
      ctx.roundRect(x, y, colW, cellH, 1);
      ctx.fill();
    }
  }
}

/**
 * 3. Mirrored Center Needles — luminous glass filaments with strictly constant-velocity linear return
 *    (all 40 needles descend at the exact same px/sec so short needles settle first & tall needles glide home last)
 */
function drawMirroredNeedles(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  count: number,
  dt: number,
  bins: number[],
  phys: GravityPhysicsState,
  c1: [number, number, number],
  c2: [number, number, number],
  isPlaying: boolean
) {
  const gap = 5.2;
  const needleW = Math.max(2, (w - gap * (count - 1)) / count);
  const actualGap = (w - needleW * count) / Math.max(1, count - 1);
  const midY = h * 0.5;
  const maxHalf = h * 0.45;
  const binLen = bins.length;
  const riseAlpha = 1 - Math.exp(-dt * 34);
  // Strictly uniform descent speed across ALL needles (px/sec) -> natural staggered return!
  const constFallPx = maxHalf * 1.05 * dt;

  for (let i = 0; i < count; i++) {
    const distNorm = Math.abs(i - (count - 1) / 2) / ((count - 1) / 2);
    let rawVal = 0;
    if (isPlaying && binLen > 0) {
      // Spread across full bass-to-treble spectrum with smooth interpolation so outer needles stay lively
      const srcPos = distNorm * (binLen - 1) * 0.92;
      const idx0 = Math.floor(srcPos);
      const idx1 = Math.min(binLen - 1, idx0 + 1);
      const frac = srcPos - idx0;
      rawVal = bins[idx0] * (1 - frac) + bins[idx1] * frac;
    }
    const envelope = 0.42 + 0.58 * Math.pow(Math.sin(((i + 0.5) / count) * Math.PI), 0.26);
    const targetH = rawVal * envelope * maxHalf;

    const prevH = phys.needleH[i];
    const nextH =
      targetH > prevH
        ? prevH + (targetH - prevH) * riseAlpha
        : Math.max(targetH, prevH - constFallPx);
    phys.needleH[i] = nextH < 0.04 ? 0 : nextH;

    const halfH = Math.max(1.4, phys.needleH[i]);
    const val = Math.min(1, phys.needleH[i] / Math.max(1, maxHalf));

    const x = i * (needleW + actualGap);
    const t = i / Math.max(1, count - 1);
    const mixRgb: [number, number, number] = [
      Math.round(c1[0] + (c2[0] - c1[0]) * t),
      Math.round(c1[1] + (c2[1] - c1[1]) * t),
      Math.round(c1[2] + (c2[2] - c1[2]) * t),
    ];

    const whiteMix: [number, number, number] = [
      Math.round(mixRgb[0] * 0.45 + 255 * 0.55),
      Math.round(mixRgb[1] * 0.45 + 255 * 0.55),
      Math.round(mixRgb[2] * 0.45 + 255 * 0.55),
    ];

    // Solid, weighted physical micro-needle (uniform opaque fill — zero translucent hollow-tube look)
    // Plus a single ultra-subtle outer sheen only on strong peaks so it keeps crisp metallic solidity
    if (isPlaying && val > 0.24) {
      const sheenAlpha = Math.min(1, (val - 0.24) / 0.72);
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = rgba(mixRgb, 0.085 * sheenAlpha);
      ctx.beginPath();
      ctx.roundRect(
        x - 1.2,
        midY - halfH - 0.8,
        needleW + 2.4,
        halfH * 2 + 1.6,
        (needleW + 2.4) / 2
      );
      ctx.fill();
      ctx.restore();
    }

    ctx.fillStyle = rgba(whiteMix, isPlaying ? 0.46 + val * 0.52 : 0.18);
    ctx.beginPath();
    ctx.roundRect(x, midY - halfH, needleW, halfH * 2, needleW / 2);
    ctx.fill();
  }
}
