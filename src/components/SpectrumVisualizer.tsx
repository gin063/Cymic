import { useEffect, useRef } from "react";
import type { SpectrumFrame, SpectrumStyle } from "../types/media";

interface MiniSpectrumProps {
  spectrum: SpectrumFrame;
  palette: [string, string, string];
  isPlaying: boolean;
}

/**
 * Compact 5-bar luminous capsule visualizer for the collapsed Dynamic Island pill.
 */
export function MiniSpectrum({ spectrum, palette, isPlaying }: MiniSpectrumProps) {
  const sampleIndices = [2, 6, 12, 18, 25];

  return (
    <div className="mini-spectrum" aria-hidden="true">
      {sampleIndices.map((binIdx, idx) => {
        const raw = spectrum.bins[binIdx] ?? 0;
        const heightPct = isPlaying ? Math.max(20, Math.min(100, raw * 105)) : 20;
        const color = idx < 2 ? palette[0] : idx < 4 ? palette[1] : palette[2];
        return (
          <span
            key={binIdx}
            className="mini-spectrum-bar"
            style={{
              height: `${heightPct}%`,
              background: color,
              boxShadow: isPlaying ? `0 0 8px ${color}99` : "none",
              opacity: isPlaying ? 0.95 : 0.35,
            }}
          />
        );
      })}
    </div>
  );
}

interface ExpandedSpectrumProps {
  spectrum: SpectrumFrame;
  palette: [string, string, string];
  styleMode: SpectrumStyle;
  isPlaying: boolean;
}

interface GravityPhysicsState {
  bars: Float32Array;
  prevBars: Float32Array;
  caps: Float32Array;
  capVel: Float32Array;
  capAlpha: Float32Array;
}

const MAX_COLS = 44;

function createPhysicsState(): GravityPhysicsState {
  const capAlpha = new Float32Array(MAX_COLS);
  capAlpha.fill(0.16);
  return {
    bars: new Float32Array(MAX_COLS),
    prevBars: new Float32Array(MAX_COLS),
    caps: new Float32Array(MAX_COLS),
    capVel: new Float32Array(MAX_COLS),
    capAlpha,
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
  spectrum,
  palette,
  styleMode,
  isPlaying,
}: ExpandedSpectrumProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef({ spectrum, palette, styleMode, isPlaying });
  stateRef.current = { spectrum, palette, styleMode, isPlaying };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const phys = createPhysicsState();
    let rafId = 0;
    let lastTs = performance.now();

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

        // 2. Collision with the rising/supporting column (tight push-up + inertial toss + damped micro-bounce)
        if (y <= bar) {
          y = bar;
          if (barVel > 0.15) {
            // Transfer controlled upward impulse on drum/note hits so cap coasts naturally to a parabolic apex
            const launchVel = Math.min(1.12, barVel * 0.14);
            v = Math.max(v, launchVel);
          } else if (v < -0.55) {
            // Subtle damped micro-bounce when dropping onto a lower bar or floor
            v = -v * 0.2;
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
          if (v < -0.55) {
            v = -v * 0.16;
          } else if (v < 0) {
            v = 0;
          }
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

    const draw = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const { spectrum: sp, palette: pal, styleMode: mode, isPlaying: playing } =
        stateRef.current;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssW = canvas.clientWidth || 378;
      const cssH = canvas.clientHeight || 32;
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
        stepPhysics(dt, sp.bins, count, playing);
        drawVfdMatrix(ctx, cssW, cssH, count, phys, c1, c2, playing);
      } else {
        const count = 40;
        stepPhysics(dt, sp.bins, count, playing);
        drawMirroredNeedles(ctx, cssW, cssH, count, phys, c1, c2, playing);
      }

      ctx.restore();
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, []);

  return <canvas ref={canvasRef} className="expanded-spectrum-canvas" aria-hidden="true" />;
}

/**
 * 1. Peak-Hold Gravity Caps — tight 1.0px seam on push-up, crisp separation on free-fall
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
  const usableH = h - capH - tightSeam - 1.5;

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

    // Column body
    const barH = Math.max(1.8, barNorm * usableH);
    const barY = bottomY - barH;
    const barGrad = ctx.createLinearGradient(0, barY, 0, bottomY);
    barGrad.addColorStop(0, rgba(colRgb, isPlaying ? 0.88 : 0.24));
    barGrad.addColorStop(1, rgba(colRgb, isPlaying ? 0.24 : 0.1));

    ctx.fillStyle = barGrad;
    ctx.beginPath();
    ctx.roundRect(x, barY, colW, barH, [1.5, 1.5, 0.8, 0.8]);
    ctx.fill();

    // Tight-contact Gravity Peak Cap with continuous smooth fade/bloom alpha
    const capLevelPx = Math.max(barH, capNorm * usableH);
    const capY = Math.max(0.5, bottomY - capLevelPx - tightSeam - capH);
    const capAlpha = Math.max(0.12, Math.min(0.98, phys.capAlpha[i]));

    ctx.fillStyle = `rgba(255, 255, 255, ${capAlpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.roundRect(x, capY, colW, capH, 1);
    ctx.fill();
  }
}

/**
 * 2. Hi-Fi Segmented VFD Matrix + Quantized Gravity Cap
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
  const rows = 9;
  const colGap = 4.5;
  const rowGap = 1.9;
  const colW = (w - colGap * (count - 1)) / count;
  const cellH = (h - rowGap * (rows - 1) - 1) / rows;

  for (let i = 0; i < count; i++) {
    const t = i / Math.max(1, count - 1);
    const colRgb: [number, number, number] = [
      Math.round(c1[0] + (c2[0] - c1[0]) * t),
      Math.round(c1[1] + (c2[1] - c1[1]) * t),
      Math.round(c1[2] + (c2[2] - c1[2]) * t),
    ];

    const x = i * (colW + colGap);
    const litRows = Math.round(phys.bars[i] * rows);
    const capRow = phys.caps[i] > 0.03 ? Math.min(rows - 1, Math.floor(phys.caps[i] * rows)) : -1;

    for (let r = 0; r < rows; r++) {
      const y = h - 0.5 - (r + 1) * cellH - r * rowGap;
      if (r === capRow && capRow >= litRows) {
        ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
      } else if (r < litRows) {
        const levelRatio = (r + 1) / rows;
        ctx.fillStyle = rgba(colRgb, isPlaying ? 0.35 + levelRatio * 0.55 : 0.22);
      } else {
        ctx.fillStyle = "rgba(255, 255, 255, 0.045)";
      }

      ctx.beginPath();
      ctx.roundRect(x, y, colW, cellH, 1);
      ctx.fill();
    }
  }
}

/**
 * 3. Mirrored Center Needles (Apple-minimal symmetric micro-bars)
 */
function drawMirroredNeedles(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  count: number,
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

  for (let i = 0; i < count; i++) {
    const distNorm = Math.abs(i - (count - 1) / 2) / ((count - 1) / 2);
    // Spread across full bass-to-treble spectrum with smooth interpolation so outer needles stay lively
    const srcPos = distNorm * (count - 1) * 0.92;
    const idx0 = Math.floor(srcPos);
    const idx1 = Math.min(count - 1, idx0 + 1);
    const frac = srcPos - idx0;
    const val = phys.bars[idx0] * (1 - frac) + phys.bars[idx1] * frac;
    const envelope = 0.42 + 0.58 * Math.pow(Math.sin(((i + 0.5) / count) * Math.PI), 0.26);
    const halfH = Math.max(1.4, val * envelope * maxHalf);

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

    ctx.fillStyle = rgba(whiteMix, isPlaying ? 0.34 + val * 0.62 : 0.16);
    ctx.beginPath();
    ctx.roundRect(x, midY - halfH, needleW, halfH * 2, needleW / 2);
    ctx.fill();
  }
}
