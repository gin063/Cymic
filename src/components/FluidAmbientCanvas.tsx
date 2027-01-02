import { useEffect, useRef } from "react";
import type { MutableRefObject } from "react";
import type { SpectrumFrame } from "../types/media";
import { ShallowWaterEngine, type WaterDropImpulse } from "./FluidPhysicsEngine";

export type { WaterDropImpulse };

interface FluidAmbientCanvasProps {
  palette: [string, string, string];
  spectrumRef: MutableRefObject<SpectrumFrame>;
  intensity: number; // 0..1
  isPlaying: boolean;
  /** Explicit surface mode decoupled from play/pause intensity so Cards NEVER leak Pill lighting when paused or buffering */
  surfaceMode?: "pill" | "card";
  waterEnabled?: boolean;
  dropQueueRef?: MutableRefObject<WaterDropImpulse[]>;
  dropSignal?: number;
}

const AMBIENT_PHASE_LUT: readonly number[] = [
  1.00068, 1.00049, 0.99993, 0.99914, 0.99874, 1.00078, 1.00079, 0.99989,
  0.99908, 0.99853, 1.00026, 1.00013, 0.99990, 0.99930, 0.99929, 1.00008,
  1.00064, 0.99879, 0.99966, 0.99851, 1.00042, 1.00021, 0.99954, 0.99898,
  0.99894, 1.00089, 1.00017, 0.99942, 0.99843, 1.00065, 1.00047, 0.99975,
];

function hexToVec3(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const num = parseInt(
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean,
    16
  );
  if (Number.isNaN(num)) return [0.38, 0.42, 0.56];
  return [
    ((num >> 16) & 255) / 255,
    ((num >> 8) & 255) / 255,
    (num & 255) / 255,
  ];
}

function smoothstepJs(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Calibrate target palette colors BEFORE RGB interpolation (NOT on RGB midpoints inside the shader!):
 * - Two vivid opposite-hue covers (e.g. Red -> Cyan) pass through a low-chroma RGB midpoint; running
 *   chroma gating in the shader caused that midpoint to dip to pure black on every track switch!
 * - Pre-calibrating targets here guarantees direct, seamless color-to-color glides with ZERO black dip,
 *   while low-chroma B&W palettes (#eef1f6 / #9ca4b3 / #4a5160) still stay pure jet-black obsidian!
 */
function hexToJewelTarget(palette: [string, string, string]): {
  c1: [number, number, number];
  c2: [number, number, number];
  c3: [number, number, number];
  isMono: number;
} {
  const raw1 = hexToVec3(palette[0]);
  const raw2 = hexToVec3(palette[1]);
  const raw3 = hexToVec3(palette[2]);

  const chromaOf = (c: [number, number, number]) =>
    Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]);

  const prep = (c: [number, number, number]): [number, number, number] => {
    const ch = chromaOf(c);
    const factor = smoothstepJs(0.095, 0.22, ch);
    const luma = c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
    const jr = Math.max(0, Math.min(1, luma + (c[0] - luma) * 1.04));
    const jg = Math.max(0, Math.min(1, luma + (c[1] - luma) * 1.04));
    const jb = Math.max(0, Math.min(1, luma + (c[2] - luma) * 1.04));
    return [
      0.045 + (jr - 0.045) * factor,
      0.048 + (jg - 0.048) * factor,
      0.056 + (jb - 0.056) * factor,
    ];
  };

  const maxCh = Math.max(chromaOf(raw1), chromaOf(raw2));
  return {
    c1: prep(raw1),
    c2: prep(raw2),
    c3: prep(raw3),
    isMono: 1 - smoothstepJs(0.095, 0.2, maxCh),
  };
}

const VERT_SRC = `#version 300 es
in vec2 a_pos;
out vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

/**
 * Pure anodized obsidian shader with Direction B real-time 2D Shallow-Water physics:
 * - Zero ambient cement-grey wash: calm water adds 0.0000 diffuse grey (strict wave-slope mask)
 * - Pure transparent water body: bends underlying obsidian silk via Snell's-law refraction
 *   with crisp, delicate transparent Fresnel specular glints ONLY along active wave crests!
 */
const FRAG_SRC = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 outColor;

uniform float u_time;
uniform float u_energy;
uniform float u_intensity;
uniform float u_cardMode;
uniform float u_isMono;
uniform vec3 u_c1;
uniform vec3 u_c2;
uniform vec3 u_c3;
uniform int u_waterActive;
uniform float u_aspect;
uniform vec2 u_physSize;
uniform vec2 u_cssSize;
uniform sampler2D u_waterTex;

// Interleaved Gradient Noise (IGN) triangular dithering eliminates 8-bit dark color banding completely
float ign(vec2 px) {
  return fract(52.9829189 * fract(dot(px, vec2(0.06711056, 0.00583715))));
}

float triDither(vec2 px) {
  return (ign(px) + ign(px + vec2(5.588238, 1.371249))) - 1.0;
}

// Hybrid Obsidian Surface Shader:
// - Compact / Mini Pills (u_intensity <= 0.45): restores v1.0.13's sculpted 3D cylindrical glass
//   depth (overhead topSheen specular bevel, localized cover spill, subtle silk bounce, colored
//   bottomRim over a deep jet-black obsidian core) so pills look tactile rather than flat solid bars!
// - Expanded Big / Small Cards (u_intensity >= 0.62): physical-CSS-pixel-anchored Tier A (Restrained
//   Jewel) spatially uniform obsidian (uv * u_cssSize) so drawer open/close never moves any light
//   source and the bottom playback deck never washes grey. Smoothly cross-blends during Pill <-> Card morphs!
vec3 evalObsidianBase(vec2 uv, vec3 c1, vec3 c2, vec3 c3, float t, float isMono) {
  float cardMode = clamp(u_cardMode, 0.0, 1.0);

  // 1. Sculpted 3D Glass Capsule shading (Compact Pill / Vertical Mini Pill / Idle)
  vec3 pillCol = vec3(0.0);
  if (cardMode < 0.999) {
    vec2 p = uv * 2.0 - 1.0;
    float waveA = sin(p.x * 1.65 + t) * 0.14 + cos(p.x * 0.85 - t * 0.7) * 0.08;
    float waveB = cos(p.x * 1.35 - t * 0.9) * 0.12;
    float silkBandA = exp(-pow((p.y + 0.58 + waveA) * 2.35, 2.0));
    float silkBandB = exp(-pow((p.y + 0.72 + waveB) * 3.1, 2.0));

    vec2 coverAnchor = vec2(-0.56 + 0.06 * sin(t * 0.7), 0.36 + 0.05 * cos(t * 0.6));
    float coverSpill = exp(-dot(p - coverAnchor, p - coverAnchor) * 1.65);

    vec3 pillObsidian = vec3(0.024, 0.026, 0.034);
    float pillBreath = 0.84 + 0.28 * u_energy;
    vec3 ambient =
      c1 * coverSpill * 0.64 +
      mix(c1, c2, uv.x) * silkBandA * 0.36 +
      mix(c2, c3, 1.0 - uv.x) * silkBandB * 0.24;
    float bottomRim = exp(-pow(uv.y * 9.5, 2.0)) * 0.21;
    vec3 rimTint = mix(c1, c2, uv.x) * bottomRim;
    float topSheen = exp(-pow((1.0 - uv.y) * 8.2, 2.0)) * 0.095;
    float monoAtten = mix(1.0, 0.62, isMono);

    pillCol = pillObsidian + (ambient + rimTint) * u_intensity * pillBreath * monoAtten + vec3(topSheen);
  }

  // 2. Spatially uniform, drawer-invariant Tier A (Restrained Jewel) obsidian for Big / Small Cards
  vec3 cardCol = vec3(0.0);
  if (cardMode > 0.001) {
    vec2 cssPx = uv * max(u_cssSize, vec2(1.0));
    vec2 w = cssPx / 560.0;

    float diagMix = 0.5 + 0.5 * sin(w.x * 1.15 - w.y * 0.85 + t * 0.45);
    float crossMix = 0.5 + 0.5 * cos(w.x * 0.72 + w.y * 1.05 - t * 0.35);

    vec3 obsidian = vec3(0.024, 0.025, 0.031);
    vec3 tint = mix(mix(c1, c2, diagMix * 0.62), c3, crossMix * 0.22);

    float breath = 0.93 + 0.11 * u_energy;
    float intensityNorm = clamp(u_intensity / 0.72, 0.0, 1.0);
    float effWeight = mix(0.30, 0.15, isMono) * intensityNorm * breath;
    cardCol = obsidian + tint * effWeight;

    // Hard perceptual-luminance ceiling (0.115): protects white & secondary grey text readability
    // on bright yellow / lime / cyan covers while letting red / blue / violet shine at deep jewel richness
    float outLuma = dot(cardCol, vec3(0.2126, 0.7152, 0.0722));
    if (outLuma > 0.115) {
      cardCol *= (0.115 / outLuma);
    }
  }

  return mix(pillCol, cardCol, cardMode);
}

void main() {
  vec2 uv = v_uv;
  float t = u_time * 0.24;

  float isMono = clamp(u_isMono, 0.0, 1.0);
  vec3 c1 = u_c1;
  vec3 c2 = u_c2;
  vec3 c3 = u_c3;

  vec3 col;

  if (u_waterActive == 1) {
    vec4 w = texture(u_waterTex, uv);
    float h = w.r;
    vec2 slope = vec2(w.b, w.a);
    float slopeMag = length(slope);

    // Strict wave activity mask -> 0.0000 grey added anywhere the water is calm!
    float waveMask = smoothstep(0.0016, 0.020, slopeMag);

    // Aspect-balanced Snell's-law refraction of the underlying album obsidian silk
    vec2 refractShift = vec2(slope.x / max(0.35, u_aspect), slope.y) * 0.88;
    vec2 refUv = clamp(uv + refractShift, 0.002, 0.998);
    // Subtle crystalline chromatic dispersion along strong refraction crests
    float rCh = evalObsidianBase(clamp(uv + refractShift * 1.12, 0.002, 0.998), c1, c2, c3, t, isMono).r;
    vec3 baseCol = evalObsidianBase(refUv, c1, c2, c3, t, isMono);
    float bCh = evalObsidianBase(clamp(uv + refractShift * 0.88, 0.002, 0.998), c1, c2, c3, t, isMono).b;
    col = mix(baseCol, vec3(rCh, baseCol.g, bCh), waveMask * 0.85);

    // Magnified clear-water normal (15-35 deg liquid tilt on real wave crests, zero tint on flat water)
    vec3 N = normalize(vec3(-slope.x * 25.0, -slope.y * 25.0, 1.0));
    vec3 V = vec3(0.0, 0.0, 1.0);

    // Dual grazing studio reflections so every circular ring catches crystalline light on dark obsidian
    vec3 L1 = normalize(vec3(-0.56, 0.62, 0.55));
    vec3 H1 = normalize(L1 + V);
    float baseSpec1 = pow(max(dot(vec3(0.0, 0.0, 1.0), H1), 0.0), 36.0);
    float spec1 = max(0.0, pow(max(dot(N, H1), 0.0), 36.0) - baseSpec1) * waveMask;

    vec3 L2 = normalize(vec3(0.62, -0.52, 0.58));
    vec3 H2 = normalize(L2 + V);
    float baseSpec2 = pow(max(dot(vec3(0.0, 0.0, 1.0), H2), 0.0), 28.0);
    float spec2 = max(0.0, pow(max(dot(N, H2), 0.0), 28.0) - baseSpec2) * waveMask;

    // Luminous transparent glass Fresnel rim around the full ring perimeter
    float fresnelRim = pow(1.0 - max(dot(N, V), 0.0), 1.45) * waveMask;

    // Refractive caustic lift on crests & liquid optical depth in troughs
    col *= 1.0 + clamp(h * 0.62, -0.26, 0.52) * waveMask;
    vec3 tintRim = mix(vec3(0.88, 0.94, 1.0), clamp(c1 * 1.35 + vec3(0.28), 0.0, 1.0), 0.42);
    col += vec3(0.95, 0.98, 1.0) * (spec1 * 0.86 + fresnelRim * 0.46) + tintRim * (spec2 * 0.52);
  } else {
    col = evalObsidianBase(uv, c1, c2, c3, t, isMono);
  }

  // Monochrome sub-LSB TPDF dithering aligned to physical screen pixels:
  // matches Small Card's silky grain-free obsidian texture with zero colored speckles & zero 8-bit banding
  vec2 pxCoord = floor(v_uv * max(u_physSize, vec2(1.0)));
  float d = triDither(pxCoord) * (0.90 / 255.0);
  col = clamp(col + vec3(d), 0.0, 1.0);

  outColor = vec4(col, 1.0);
}
`;

export function FluidAmbientCanvas({
  palette,
  spectrumRef,
  intensity,
  isPlaying,
  surfaceMode,
  waterEnabled = false,
  dropQueueRef,
  dropSignal = 0,
}: FluidAmbientCanvasProps) {
  const resolvedCardMode = surfaceMode ? (surfaceMode === "card" ? 1 : 0) : intensity >= 0.55 ? 1 : 0;
  const jewelTarget = hexToJewelTarget(palette);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wakeRef = useRef<(() => void) | null>(null);
  const clearWaterRef = useRef<(() => void) | null>(null);
  const targetRef = useRef({
    c1: jewelTarget.c1,
    c2: jewelTarget.c2,
    c3: jewelTarget.c3,
    isMono: jewelTarget.isMono,
    spectrumRef,
    intensity,
    cardMode: resolvedCardMode,
    isPlaying,
    waterEnabled,
    dropQueueRef,
  });

  targetRef.current = {
    c1: jewelTarget.c1,
    c2: jewelTarget.c2,
    c3: jewelTarget.c3,
    isMono: jewelTarget.isMono,
    spectrumRef,
    intensity,
    cardMode: resolvedCardMode,
    isPlaying,
    waterEnabled,
    dropQueueRef,
  };

  useEffect(() => {
    wakeRef.current?.();
  }, [palette[0], palette[1], palette[2], intensity, resolvedCardMode, isPlaying, waterEnabled, dropSignal]);

  useEffect(() => {
    if (!waterEnabled) {
      clearWaterRef.current?.();
      wakeRef.current?.();
    }
  }, [waterEnabled]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext("webgl2", {
      alpha: false,
      antialias: false,
      powerPreference: "high-performance",
      premultipliedAlpha: false,
      preserveDrawingBuffer: true,
    });
    if (!gl) return;

    const compile = (type: number, source: string) => {
      const shader = gl.createShader(type);
      if (!shader) return null;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        gl.deleteShader(shader);
        return null;
      }
      return shader;
    };

    const vs = compile(gl.VERTEX_SHADER, VERT_SRC);
    const fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) return;

    const program = gl.createProgram();
    if (!program) return;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      return;
    }

    const posLoc = gl.getAttribLocation(program, "a_pos");
    const uTime = gl.getUniformLocation(program, "u_time");
    const uEnergy = gl.getUniformLocation(program, "u_energy");
    const uIntensity = gl.getUniformLocation(program, "u_intensity");
    const uCardMode = gl.getUniformLocation(program, "u_cardMode");
    const uIsMono = gl.getUniformLocation(program, "u_isMono");
    const uC1 = gl.getUniformLocation(program, "u_c1");
    const uC2 = gl.getUniformLocation(program, "u_c2");
    const uC3 = gl.getUniformLocation(program, "u_c3");
    const uWaterActive = gl.getUniformLocation(program, "u_waterActive");
    const uAspect = gl.getUniformLocation(program, "u_aspect");
    const uPhysSize = gl.getUniformLocation(program, "u_physSize");
    const uCssSize = gl.getUniformLocation(program, "u_cssSize");
    const uWaterTex = gl.getUniformLocation(program, "u_waterTex");

    const buf = gl.createBuffer();
    if (!buf) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );

    // Lazy-init GPU ShallowWaterEngine only on first Small Card expand -> 0ms water FBO compile on cold-start Pill!
    let water: ShallowWaterEngine | null = null;
    let waterInitTried = false;
    clearWaterRef.current = () => water?.clear();

    // Fixed high-res backing buffer (never reallocated at runtime -> 0 flash during drawer open/close morphs!)
    canvas.width = 1280;
    canvas.height = 1024;

    // Cache CSS dimensions via ResizeObserver so the 60fps render loop NEVER forces synchronous layout reads
    let cachedViewW = canvas.clientWidth || 412;
    let cachedViewH = canvas.clientHeight || 214;
    const ro =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver((entries) => {
            const rect = entries[0]?.contentRect;
            if (rect && rect.width > 0 && rect.height > 0) {
              cachedViewW = rect.width;
              cachedViewH = rect.height;
              wakeRef.current?.();
            }
          })
        : null;
    ro?.observe(canvas);

    const curC1 = [...targetRef.current.c1];
    const curC2 = [...targetRef.current.c2];
    const curC3 = [...targetRef.current.c3];
    let curIsMono = targetRef.current.isMono;
    let curEnergy = 0;
    let playMix = targetRef.current.isPlaying ? 1 : 0;
    let curIntensity = targetRef.current.intensity * (0.44 + 0.56 * playMix);
    let curCardMode = targetRef.current.cardMode;
    let simTime = AMBIENT_PHASE_LUT.reduce((acc, v) => acc + (v - 1), 0) * 0.01;
    let lastTs = performance.now();
    let lastDrawMs = 0;
    let rafId = 0;
    let running = false;

    const render = (now: number) => {
      if (now - lastDrawMs < 15) {
        rafId = requestAnimationFrame(render);
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      lastDrawMs = now;

      const t = targetRef.current;
      const viewW = cachedViewW;
      const viewH = cachedViewH;
      const aspect = viewW / Math.max(1, viewH);

      let waterBusy = false;
      if (t.waterEnabled) {
        if (!waterInitTried) {
          waterInitTried = true;
          water = ShallowWaterEngine.create(gl, buf);
        }
        if (water) {
          const queue = t.dropQueueRef?.current;
          if (queue && queue.length > 0) {
            while (queue.length > 0) {
              const drop = queue.shift();
              if (drop) water.addDrop(drop, viewW, viewH, now);
            }
          }
          if (water.isActive(now)) {
            water.step(dt, viewW, viewH, now);
            waterBusy = true;
          }
        }
      } else if (t.dropQueueRef?.current && t.dropQueueRef.current.length > 0) {
        t.dropQueueRef.current.length = 0;
      }

      const colorLerp = 1 - Math.exp(-dt * 4.5);
      let colorDiff = 0;
      for (let i = 0; i < 3; i++) {
        curC1[i] += (t.c1[i] - curC1[i]) * colorLerp;
        curC2[i] += (t.c2[i] - curC2[i]) * colorLerp;
        curC3[i] += (t.c3[i] - curC3[i]) * colorLerp;
        colorDiff +=
          Math.abs(t.c1[i] - curC1[i]) +
          Math.abs(t.c2[i] - curC2[i]) +
          Math.abs(t.c3[i] - curC3[i]);
      }
      curIsMono += (t.isMono - curIsMono) * colorLerp;
      colorDiff += Math.abs(t.isMono - curIsMono);

      const targetMix = t.isPlaying ? 1 : 0;
      const mixRate = targetMix > playMix ? 1.15 : 0.92;
      playMix += (targetMix - playMix) * (1 - Math.exp(-dt * mixRate));
      const smoothPlay = playMix * playMix * (3 - 2 * playMix);

      const targetEnergy = t.isPlaying ? t.spectrumRef.current.bassEnergy : 0.0;
      const energyRate = t.isPlaying ? 4.0 : 1.3;
      curEnergy += (targetEnergy - curEnergy) * (1 - Math.exp(-dt * energyRate));

      const targetInt = t.intensity * (0.44 + 0.56 * smoothPlay);
      curIntensity += (targetInt - curIntensity) * (1 - Math.exp(-dt * 2.4));
      // Unhurried, silky linear ambient-light fade: Pill -> Card slowly dims out linearly to exact 0
      // over 1.45s so the glow gently breathes away after expanding; Card -> Pill softly reignites
      // linearly over 1.25s; strictly independent of play/pause!
      if (curCardMode < t.cardMode) {
        curCardMode = Math.min(t.cardMode, curCardMode + dt / 1.45);
      } else if (curCardMode > t.cardMode) {
        curCardMode = Math.max(t.cardMode, curCardMode - dt / 1.25);
      }

      simTime +=
        dt * (t.isPlaying ? 0.18 + smoothPlay * (0.72 + curEnergy * 0.45) : 0.12 * smoothPlay);

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.enableVertexAttribArray(posLoc);
      gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

      gl.uniform1f(uTime, simTime);
      gl.uniform1f(uEnergy, curEnergy);
      gl.uniform1f(uIntensity, curIntensity);
      gl.uniform1f(uCardMode, curCardMode);
      gl.uniform1f(uIsMono, curIsMono);
      gl.uniform3f(uC1, curC1[0], curC1[1], curC1[2]);
      gl.uniform3f(uC2, curC2[0], curC2[1], curC2[2]);
      gl.uniform3f(uC3, curC3[0], curC3[1], curC3[2]);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      gl.uniform1f(uAspect, aspect);
      gl.uniform2f(uPhysSize, Math.max(1, viewW * dpr), Math.max(1, viewH * dpr));
      gl.uniform2f(uCssSize, Math.max(1, viewW), Math.max(1, viewH));
      gl.uniform1i(uWaterActive, water && t.waterEnabled && waterBusy ? 1 : 0);

      if (water) {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, water.getTexture());
        gl.uniform1i(uWaterTex, 0);
      }

      gl.drawArrays(gl.TRIANGLES, 0, 6);

      if (
        !t.isPlaying &&
        !waterBusy &&
        playMix < 0.004 &&
        curEnergy < 0.003 &&
        colorDiff < 0.006 &&
        Math.abs(curIntensity - targetInt) < 0.003 &&
        Math.abs(curCardMode - t.cardMode) < 0.002
      ) {
        running = false;
        rafId = 0;
        return;
      }

      rafId = requestAnimationFrame(render);
    };

    const startLoop = () => {
      if (running) return;
      running = true;
      lastTs = performance.now();
      lastDrawMs = 0;
      rafId = requestAnimationFrame(render);
    };

    wakeRef.current = startLoop;
    startLoop();

    return () => {
      wakeRef.current = null;
      clearWaterRef.current = null;
      running = false;
      cancelAnimationFrame(rafId);
      ro?.disconnect();
      water?.dispose();
      gl.deleteBuffer(buf);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, []);

  return <canvas ref={canvasRef} aria-hidden="true" className="fluid-ambient-canvas" />;
}
