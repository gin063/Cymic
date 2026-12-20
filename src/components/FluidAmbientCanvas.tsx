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
uniform vec3 u_c1;
uniform vec3 u_c2;
uniform vec3 u_c3;
uniform int u_waterActive;
uniform float u_aspect;
uniform vec2 u_physSize;
uniform sampler2D u_waterTex;

vec3 calmColor(vec3 c) {
  float luma = dot(c, vec3(0.299, 0.587, 0.114));
  vec3 soft = mix(vec3(luma), c, 0.78);
  return clamp(soft * 0.88, 0.0, 0.78);
}

// Interleaved Gradient Noise (IGN) triangular dithering eliminates 8-bit dark color banding completely
float ign(vec2 px) {
  return fract(52.9829189 * fract(dot(px, vec2(0.06711056, 0.00583715))));
}

float triDither(vec2 px) {
  return (ign(px) + ign(px + vec2(5.588238, 1.371249))) - 1.0;
}

vec3 evalObsidianBase(vec2 uv, vec3 c1, vec3 c2, vec3 c3, float t) {
  vec2 p = uv * 2.0 - 1.0;

  float waveA = sin(p.x * 1.65 + t) * 0.14 + cos(p.x * 0.85 - t * 0.7) * 0.08;
  float waveB = cos(p.x * 1.35 - t * 0.9) * 0.12;

  float silkBandA = exp(-pow((p.y + 0.58 + waveA) * 2.35, 2.0));
  float silkBandB = exp(-pow((p.y + 0.72 + waveB) * 3.1, 2.0));

  vec2 coverAnchor = vec2(-0.56 + 0.06 * sin(t * 0.7), 0.36 + 0.05 * cos(t * 0.6));
  float coverSpill = exp(-dot(p - coverAnchor, p - coverAnchor) * 1.65);

  vec3 obsidian = vec3(0.028, 0.029, 0.038);

  float breath = 0.82 + 0.26 * u_energy;
  vec3 ambient =
    c1 * coverSpill * 0.44 +
    mix(c1, c2, uv.x) * silkBandA * 0.26 +
    mix(c2, c3, 1.0 - uv.x) * silkBandB * 0.18;

  float bottomRim = exp(-pow(uv.y * 10.5, 2.0)) * 0.12;
  vec3 rimTint = mix(c1, c2, uv.x) * bottomRim;
  float topSheen = exp(-pow((1.0 - uv.y) * 9.0, 2.0)) * 0.055;

  return obsidian + (ambient + rimTint) * u_intensity * breath + vec3(topSheen);
}

void main() {
  vec2 uv = v_uv;
  float t = u_time * 0.24;

  vec3 c1 = calmColor(u_c1);
  vec3 c2 = calmColor(u_c2);
  vec3 c3 = calmColor(u_c3);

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
    float rCh = evalObsidianBase(clamp(uv + refractShift * 1.12, 0.002, 0.998), c1, c2, c3, t).r;
    vec3 baseCol = evalObsidianBase(refUv, c1, c2, c3, t);
    float bCh = evalObsidianBase(clamp(uv + refractShift * 0.88, 0.002, 0.998), c1, c2, c3, t).b;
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
    col = evalObsidianBase(uv, c1, c2, c3, t);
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
  waterEnabled = false,
  dropQueueRef,
  dropSignal = 0,
}: FluidAmbientCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wakeRef = useRef<(() => void) | null>(null);
  const clearWaterRef = useRef<(() => void) | null>(null);
  const targetRef = useRef({
    c1: hexToVec3(palette[0]),
    c2: hexToVec3(palette[1]),
    c3: hexToVec3(palette[2]),
    spectrumRef,
    intensity,
    isPlaying,
    waterEnabled,
    dropQueueRef,
  });

  targetRef.current = {
    c1: hexToVec3(palette[0]),
    c2: hexToVec3(palette[1]),
    c3: hexToVec3(palette[2]),
    spectrumRef,
    intensity,
    isPlaying,
    waterEnabled,
    dropQueueRef,
  };

  useEffect(() => {
    wakeRef.current?.();
  }, [palette[0], palette[1], palette[2], intensity, isPlaying, waterEnabled, dropSignal]);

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
    const uC1 = gl.getUniformLocation(program, "u_c1");
    const uC2 = gl.getUniformLocation(program, "u_c2");
    const uC3 = gl.getUniformLocation(program, "u_c3");
    const uWaterActive = gl.getUniformLocation(program, "u_waterActive");
    const uAspect = gl.getUniformLocation(program, "u_aspect");
    const uPhysSize = gl.getUniformLocation(program, "u_physSize");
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
    let curEnergy = 0;
    let playMix = targetRef.current.isPlaying ? 1 : 0;
    let curIntensity = targetRef.current.intensity * (0.44 + 0.56 * playMix);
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

      const colorLerp = 1 - Math.exp(-dt * 2.2);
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

      const targetMix = t.isPlaying ? 1 : 0;
      const mixRate = targetMix > playMix ? 1.15 : 0.92;
      playMix += (targetMix - playMix) * (1 - Math.exp(-dt * mixRate));
      const smoothPlay = playMix * playMix * (3 - 2 * playMix);

      const targetEnergy = t.isPlaying ? t.spectrumRef.current.bassEnergy : 0.0;
      const energyRate = t.isPlaying ? 4.0 : 1.3;
      curEnergy += (targetEnergy - curEnergy) * (1 - Math.exp(-dt * energyRate));

      const targetInt = t.intensity * (0.44 + 0.56 * smoothPlay);
      curIntensity += (targetInt - curIntensity) * (1 - Math.exp(-dt * 2.4));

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
      gl.uniform3f(uC1, curC1[0], curC1[1], curC1[2]);
      gl.uniform3f(uC2, curC2[0], curC2[1], curC2[2]);
      gl.uniform3f(uC3, curC3[0], curC3[1], curC3[2]);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      gl.uniform1f(uAspect, aspect);
      gl.uniform2f(uPhysSize, Math.max(1, viewW * dpr), Math.max(1, viewH * dpr));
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
        Math.abs(curIntensity - targetInt) < 0.003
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
