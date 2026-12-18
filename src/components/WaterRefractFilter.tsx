import { Fragment, useEffect, useMemo, useRef } from "react";
import type { MutableRefObject } from "react";

export interface RefractWaveImpulse {
  x: number; // local CSS px relative to .island-shell left
  y: number; // local CSS px relative to .island-shell top
}

interface ActiveWave {
  x: number;
  y: number;
  startMs: number;
  maxRadius: number;
}

interface WaterRefractFilterProps {
  enabled: boolean;
  width: number;
  height: number;
  bleed?: number;
  waveQueueRef: MutableRefObject<RefractWaveImpulse[]>;
  waveSignal: number;
  targetRef: MutableRefObject<HTMLDivElement | null>;
}

const MAX_WAVES = 5;
const FILTER_ID = "island-water-refract";
// Exact physical lockstep with 180Hz WebGL2 ShallowWaterEngine (~220 px/s on 412x214 Small Card)
const WAVE_SPEED_PX_PER_SEC = 220;

let cachedNormalMapUrl: string | null = null;

/**
 * Bake ONE static 256x256 capillary water-wave normal map at startup (zero per-frame PNG decode!).
 * - Neutral (128, 128) everywhere outside the wave packet so resting pixels shift 0.00px
 * - 3.5 concentric liquid crests leading outward with smooth radial envelope
 */
function getBakedNormalMap(): string {
  if (cachedNormalMapUrl) return cachedNormalMapUrl;
  const SIZE = 256;
  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  const img = ctx.createImageData(SIZE, SIZE);
  const data = img.data;
  const half = (SIZE - 1) * 0.5;

  for (let y = 0; y < SIZE; y++) {
    const ny = (y - half) / half;
    for (let x = 0; x < SIZE; x++) {
      const nx = (x - half) / half;
      const r = Math.hypot(nx, ny);
      let gx = 0;
      let gy = 0;

      // Smooth ring packet located in r in [0.16, 0.96], strongest near leading edge r ~ 0.80
      if (r > 0.14 && r < 0.97) {
        const u = (r - 0.14) / (0.97 - 0.14); // 0 (inner tail) -> 1 (outer leading edge)
        // Smooth rise & fall window (C1 zero at both ends -> zero hard edge)
        const env = Math.sin(u * Math.PI) * (0.32 + 0.68 * Math.pow(u, 1.35));
        // 3.5 smooth capillary crests trailing behind the leading wavefront
        const phase = (1 - u) * Math.PI * 6.5;
        const slope = Math.cos(phase) * env;
        const invR = 1 / Math.max(0.0001, r);
        gx = nx * invR * slope;
        gy = ny * invR * slope;
      }

      const idx = (y * SIZE + x) * 4;
      data[idx] = Math.max(0, Math.min(255, Math.round(128 + gx * 124)));
      data[idx + 1] = Math.max(0, Math.min(255, Math.round(128 + gy * 124)));
      data[idx + 2] = 128;
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  cachedNormalMapUrl = canvas.toDataURL("image/png");
  return cachedNormalMapUrl;
}

/**
 * Zero-flicker 120fps SVG <feDisplacementMap> foreground refraction synced with WebGL2 ShallowWaterEngine:
 * - Optically bends album cover, track title, artist, spectrum bars, progress bar, and buttons
 *   as real-speed circular water waves sweep across the card and exit past all 4 edges!
 * - Clears CSS `filter` automatically to `""` once calm -> 0% idle GPU overhead & crisp text.
 */
export function WaterRefractFilter({
  enabled,
  width,
  height,
  bleed = 14,
  waveQueueRef,
  waveSignal,
  targetRef,
}: WaterRefractFilterProps) {
  // Lazy-bake the 256x256 normal map ONLY once Small Card refraction is actually enabled
  // so cold-start Compact Pill pays 0ms PNG-baking overhead!
  const everEnabledRef = useRef(enabled);
  if (enabled) everEnabledRef.current = true;
  const normalMapUrl = useMemo(
    () => (everEnabledRef.current ? getBakedNormalMap() : ""),
    [everEnabledRef.current]
  );
  const feImgRefs = useRef<Array<SVGFEImageElement | null>>([]);
  const feMatRefs = useRef<Array<SVGFEColorMatrixElement | null>>([]);
  const activeWavesRef = useRef<ActiveWave[]>([]);
  const rafRef = useRef<number>(0);
  const filterOnRef = useRef<boolean>(false);
  const sizeRef = useRef({ width, height, bleed, enabled });
  sizeRef.current = { width, height, bleed, enabled };

  const setFilterApplied = (on: boolean) => {
    const el = targetRef.current;
    if (!el) return;
    if (on && !filterOnRef.current) {
      el.style.filter = `url(#${FILTER_ID})`;
      filterOnRef.current = true;
    } else if (!on && filterOnRef.current) {
      el.style.filter = "";
      filterOnRef.current = false;
    }
  };

  const resetSlot = (i: number) => {
    const imgEl = feImgRefs.current[i];
    const matEl = feMatRefs.current[i];
    if (imgEl) {
      imgEl.setAttribute("x", "-8");
      imgEl.setAttribute("y", "-8");
      imgEl.setAttribute("width", "1");
      imgEl.setAttribute("height", "1");
    }
    if (matEl) {
      // Zero displacement -> constant neutral 0.5 in R & G
      matEl.setAttribute(
        "values",
        "0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 0 1"
      );
    }
  };

  useEffect(() => {
    if (!enabled) {
      activeWavesRef.current = [];
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
      for (let i = 0; i < MAX_WAVES; i++) resetSlot(i);
      setFilterApplied(false);
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    const queue = waveQueueRef.current;
    if (queue.length === 0) return;

    const now = performance.now();
    const { width: w, height: h } = sizeRef.current;

    while (queue.length > 0) {
      const imp = queue.shift();
      if (!imp) break;
      const maxCorner = Math.max(
        Math.hypot(imp.x, imp.y),
        Math.hypot(w - imp.x, imp.y),
        Math.hypot(imp.x, h - imp.y),
        Math.hypot(w - imp.x, h - imp.y)
      );
      activeWavesRef.current.push({
        x: imp.x,
        y: imp.y,
        startMs: now,
        // Continue expanding smoothly past the farthest corner so even trailing rings exit cleanly
        maxRadius: maxCorner + 115,
      });
      if (activeWavesRef.current.length > MAX_WAVES) {
        activeWavesRef.current.shift();
      }
    }

    if (rafRef.current) return;

    const tick = (ts: number) => {
      const { enabled: isOn, bleed: b, width: curW, height: curH } = sizeRef.current;
      if (!isOn) {
        activeWavesRef.current = [];
        for (let i = 0; i < MAX_WAVES; i++) resetSlot(i);
        setFilterApplied(false);
        rafRef.current = 0;
        return;
      }

      const waves = activeWavesRef.current;
      const alive: ActiveWave[] = [];

      for (let i = 0; i < MAX_WAVES; i++) {
        const wv = waves[i];
        if (!wv) {
          resetSlot(i);
          continue;
        }

        const curMaxCorner = Math.max(
          Math.hypot(wv.x, wv.y),
          Math.hypot(curW - wv.x, wv.y),
          Math.hypot(wv.x, curH - wv.y),
          Math.hypot(curW - wv.x, curH - wv.y)
        );
        const effectiveMaxR = Math.max(wv.maxRadius, curMaxCorner + 115);

        const elapsedSec = Math.max(0, (ts - wv.startMs) / 1000);
        const outerR = 24 + elapsedSec * WAVE_SPEED_PX_PER_SEC;
        const progress = outerR / Math.max(1, effectiveMaxR);

        if (progress >= 1) {
          resetSlot(i);
          continue;
        }

        alive.push(wv);

        // Smooth attack (first 80ms) + gentle water decay all the way past card edges
        const attack = Math.min(1, elapsedSec / 0.08);
        const decay = Math.pow(1 - progress, 0.72);
        const amp = Math.max(0, Math.min(1, attack * decay * 0.92));

        const imgEl = feImgRefs.current[i];
        const matEl = feMatRefs.current[i];
        if (imgEl) {
          const cx = wv.x + b;
          const cy = wv.y + b;
          imgEl.setAttribute("x", (cx - outerR).toFixed(1));
          imgEl.setAttribute("y", (cy - outerR).toFixed(1));
          imgEl.setAttribute("width", (outerR * 2).toFixed(1));
          imgEl.setAttribute("height", (outerR * 2).toFixed(1));
        }
        if (matEl) {
          const a = amp.toFixed(4);
          const off = (0.5 * (1 - amp)).toFixed(4);
          matEl.setAttribute(
            "values",
            `${a} 0 0 0 ${off}  0 ${a} 0 0 ${off}  0 0 0 0 0.5  0 0 0 0 1`
          );
        }
      }

      activeWavesRef.current = alive;
      if (alive.length > 0) {
        setFilterApplied(true);
        rafRef.current = requestAnimationFrame(tick);
      } else {
        setFilterApplied(false);
        rafRef.current = 0;
      }
    };

    rafRef.current = requestAnimationFrame(tick);
  }, [enabled, waveSignal, waveQueueRef]);

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      setFilterApplied(false);
    };
  }, []);

  if (!normalMapUrl) return null;

  const fw = width + bleed * 2;
  const fh = height + bleed * 2;

  return (
    <svg
      className="water-refract-svg-defs"
      aria-hidden="true"
      width="0"
      height="0"
      style={{ position: "absolute", width: 0, height: 0, pointerEvents: "none" }}
    >
      <defs>
        <filter
          id={FILTER_ID}
          filterUnits="userSpaceOnUse"
          primitiveUnits="userSpaceOnUse"
          x="0"
          y="0"
          width={fw}
          height={fh}
          colorInterpolationFilters="sRGB"
        >
          {/* Neutral mid-grey base (0.5, 0.5) so areas outside any wave have exact 0px displacement */}
          <feFlood floodColor="rgb(128,128,128)" floodOpacity="1" result="neutralBase" />

          {Array.from({ length: MAX_WAVES }, (_, i) => {
            const imgRes = `wr_img_${i}`;
            const bgRes = `wr_bg_${i}`;
            const scaledRes = `wr_sc_${i}`;
            const prevAcc = i === 0 ? "neutralBase" : `wr_acc_${i - 1}`;
            const nextAcc = `wr_acc_${i}`;
            return (
              <Fragment key={i}>
                <feImage
                  ref={(el) => {
                    feImgRefs.current[i] = el;
                  }}
                  href={normalMapUrl}
                  preserveAspectRatio="none"
                  x="-8"
                  y="-8"
                  width="1"
                  height="1"
                  result={imgRes}
                />
                <feComposite in={imgRes} in2="neutralBase" operator="over" result={bgRes} />
                <feColorMatrix
                  ref={(el) => {
                    feMatRefs.current[i] = el;
                  }}
                  in={bgRes}
                  type="matrix"
                  values="0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 0 1"
                  result={scaledRes}
                />
                <feComposite
                  in={prevAcc}
                  in2={scaledRes}
                  operator="arithmetic"
                  k1="0"
                  k2="1"
                  k3="1"
                  k4="-0.5"
                  result={nextAcc}
                />
              </Fragment>
            );
          })}

          <feDisplacementMap
            in="SourceGraphic"
            in2={`wr_acc_${MAX_WAVES - 1}`}
            scale="13.5"
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
      </defs>
    </svg>
  );
}
