import { Fragment, useEffect, useId, useMemo, useRef, useState } from "react";
import { Download, X } from "lucide-react";

interface TrayUpdateRippleBarProps {
  /** Target download progress in 0..100 (integer percent for accessibility & label) */
  percent: number;
  /** High-precision progress in 0..1000 permille for silky smooth motion at low speeds */
  progressPermille?: number;
  /** Live smoothed download throughput in bytes/sec */
  speedBps?: number;
  /** Timestamp (performance.now()) of last received progress packet */
  lastProgressAt?: number;
  /** Vivid accent color derived from active album cover palette */
  accentHex: string;
  /** Gated strictly by the System Tray "Liquid Ripple" switch */
  liquidEnabled: boolean;
  /** Localized status label ("正在更新" / "Updating") */
  label: string;
  /** Whether the inline cancel button (×) is visible */
  showCancel: boolean;
  cancelTitle: string;
  onCancel: () => void;
}

interface RefractWave {
  u: number;
  v: number;
  age: number;
  radiusLogical: number;
  maxRadiusLogical: number;
  amp: number;
}

interface GlRippleHandle {
  clear: () => void;
  addDrop: (u: number, vTopDown: number, radiusPx: number, strength: number) => void;
  step: (substeps: number, damping: number) => void;
  render: (
    headU: number,
    accentRgb: [number, number, number],
    frontPhase: number,
    frontAmp: number,
    visSpeed: number,
    rippleEnabled: boolean
  ) => void;
  dispose: () => void;
}

const LOGICAL_W = 208;
const LOGICAL_H = 33;
const FBO_W = 384;
const FBO_H = 128;
const VIS_U0 = 0.12;
const VIS_U1 = 0.88;
const VIS_V0 = 0.32;
const VIS_V1 = 0.68;
const MAX_REFRACT_WAVES = 5;
const DISP_SCALE_1X = 6.8;

const FULLSCREEN_VERT = `#version 300 es
in vec2 a_pos;
out vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const WATER_DROP_FRAG = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_water;
uniform vec2 u_center;
uniform float u_radius;
uniform float u_strength;
uniform float u_fboAspect;

void main() {
  vec4 info = texture(u_water, v_uv);
  vec2 diff = (v_uv - u_center) * vec2(u_fboAspect, 1.0);
  float dist = length(diff);
  float t = max(0.0, 1.0 - dist / u_radius);
  float drop = 0.5 - cos(t * 3.14159265) * 0.5;
  drop = drop * drop;
  info.r += drop * u_strength;
  info.g += drop * u_strength * 0.06;
  outColor = info;
}
`;

const WATER_STEP_FRAG = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_water;
uniform vec2 u_texel;
uniform float u_damping;

void main() {
  vec4 info = texture(u_water, v_uv);
  vec2 dx = vec2(u_texel.x, 0.0);
  vec2 dy = vec2(0.0, u_texel.y);

  float hL  = texture(u_water, v_uv - dx).r;
  float hR  = texture(u_water, v_uv + dx).r;
  float hD  = texture(u_water, v_uv - dy).r;
  float hU  = texture(u_water, v_uv + dy).r;
  float hLD = texture(u_water, v_uv - dx - dy).r;
  float hRD = texture(u_water, v_uv + dx - dy).r;
  float hLU = texture(u_water, v_uv - dx + dy).r;
  float hRU = texture(u_water, v_uv + dx + dy).r;

  float avg = (hL + hR + hD + hU) * 0.2 + (hLD + hRD + hLU + hRU) * 0.05;

  // 4-side open PML sponge outside visible rect [0.12..0.88] x [0.32..0.68] -> zero edge backwash
  float axL = max(0.0, (0.12 - v_uv.x) / 0.12);
  float axR = max(0.0, (v_uv.x - 0.88) / 0.12);
  float ayD = max(0.0, (0.32 - v_uv.y) / 0.32);
  float ayU = max(0.0, (v_uv.y - 0.68) / 0.32);
  float absorb = max(max(axL, axR), max(ayD, ayU));
  float damp = absorb > 0.0 ? mix(u_damping, 0.78, absorb * absorb) : u_damping;

  info.g += (avg - info.r) * 1.92;
  info.g *= damp;
  info.r += info.g;
  info.r *= absorb > 0.0 ? (1.0 - absorb * absorb * 0.14) : 0.9994;
  info.r = clamp(info.r, -2.0, 2.0);
  info.g = clamp(info.g, -2.0, 2.0);

  info.b = (hR - hL) * 0.5;
  info.a = (hU - hD) * 0.5;
  outColor = info;
}
`;

const WATER_RENDER_FRAG = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_water;
uniform vec3 u_accent;
uniform float u_headU;
uniform float u_frontPhase;
uniform float u_frontAmp;
uniform float u_visSpeed;
uniform float u_rippleEnabled;

const float BAR_ASPECT = 208.0 / 33.0;

vec2 barUvToFbo(vec2 uv) {
  return vec2(mix(0.12, 0.88, uv.x), mix(0.32, 0.68, uv.y));
}

float evalFrontU(float v) {
  float y = (1.0 - v) * 33.0;
  float p = u_frontPhase;
  float wave =
    sin(y * 0.19 - p * 1.65) * 0.52 +
    sin(y * 0.34 + p * 1.12 + 1.4) * 0.30 +
    cos(y * 0.11 - p * 0.68 + 2.7) * 0.34;
  float localH = 0.0;
  if (u_rippleEnabled > 0.5) {
    vec2 fboSample = barUvToFbo(vec2(clamp(u_headU, 0.01, 0.99), v));
    localH = texture(u_water, fboSample).r;
  }
  float xPx = clamp(u_headU * 208.0 + wave * u_frontAmp + localH * 0.45, 1.5, 207.5);
  return xPx / 208.0;
}

vec3 evalObsidianSubstrate(vec2 uv, float frontU, vec3 c1) {
  float rel = clamp(uv.x / max(0.02, frontU), 0.0, 1.0);
  float silkW = sin(uv.x * 7.5 + u_frontPhase * 0.25) * 0.08;
  float bandA = exp(-pow((uv.y - 0.38 + silkW) * 2.4, 2.0));
  float bandB = exp(-pow((uv.y - 0.68 - silkW * 0.7) * 2.9, 2.0));
  float topSheen = exp(-pow((1.0 - uv.y) * 7.5, 2.0)) * 0.048;

  vec3 obsidian = vec3(0.045, 0.047, 0.062);
  vec3 softC = mix(vec3(dot(c1, vec3(0.299, 0.587, 0.114))), c1, 0.82);
  vec3 tint = softC * (0.15 + rel * 0.22 + bandA * 0.16 + bandB * 0.10);

  float tip = smoothstep(0.64, 1.0, rel);
  vec3 hotC = mix(c1, vec3(1.0, 0.99, 0.97), 0.52);
  tint += hotC * (tip * tip) * (0.24 + u_visSpeed * 0.08);

  return obsidian + tint + vec3(topSheen);
}

void main() {
  vec2 uv = v_uv;
  float frontU = evalFrontU(uv.y);
  float distPast = uv.x - frontU;

  // Uniformly vivid leading-head glow across idle, slow, steady, and fast speeds
  float glowReach = 0.052 + u_visSpeed * 0.012;
  vec3 hotTint = mix(u_accent, vec3(1.0, 0.99, 0.97), 0.58);
  float glowStrength = 0.38 + u_visSpeed * 0.10;

  if (distPast > 0.008) {
    float g = exp(-distPast / glowReach);
    float glowAlpha = g * g * glowStrength;
    if (glowAlpha < 0.003) discard;
    outColor = vec4(hotTint, glowAlpha);
    return;
  }

  float feather = 0.014;
  float bodyAlpha = smoothstep(0.008, -feather, distPast);

  vec3 col;
  float waveMask = 0.0;

  if (u_rippleEnabled > 0.5) {
    vec2 fboUv = barUvToFbo(uv);
    vec4 w = texture(u_water, fboUv);
    float h = w.r;
    vec2 slope = vec2(w.b, w.a);
    float slopeMag = length(slope);

    waveMask = smoothstep(0.0014, 0.016, slopeMag);

    vec2 refractShift = vec2(slope.x / BAR_ASPECT, slope.y) * 0.72;
    vec2 refUv = clamp(uv + refractShift, vec2(0.002), vec2(0.998));
    vec3 baseCol = evalObsidianSubstrate(refUv, frontU, u_accent);
    float rCh = evalObsidianSubstrate(clamp(uv + refractShift * 1.14, vec2(0.002), vec2(0.998)), frontU, u_accent).r;
    float bCh = evalObsidianSubstrate(clamp(uv + refractShift * 0.86, vec2(0.002), vec2(0.998)), frontU, u_accent).b;
    col = mix(baseCol, vec3(rCh, baseCol.g, bCh), waveMask * 0.88);

    vec3 N = normalize(vec3(-slope.x * 25.0, -slope.y * 25.0, 1.0));
    vec3 V = vec3(0.0, 0.0, 1.0);

    vec3 L1 = normalize(vec3(-0.56, 0.62, 0.55));
    vec3 H1 = normalize(L1 + V);
    float baseSpec1 = pow(max(dot(vec3(0.0, 0.0, 1.0), H1), 0.0), 38.0);
    float spec1 = max(0.0, pow(max(dot(N, H1), 0.0), 38.0) - baseSpec1) * waveMask;

    vec3 L2 = normalize(vec3(0.62, -0.52, 0.58));
    vec3 H2 = normalize(L2 + V);
    float baseSpec2 = pow(max(dot(vec3(0.0, 0.0, 1.0), H2), 0.0), 28.0);
    float spec2 = max(0.0, pow(max(dot(N, H2), 0.0), 28.0) - baseSpec2) * waveMask;

    float fresnelRim = pow(1.0 - max(dot(N, V), 0.0), 1.50) * waveMask;

    col *= 1.0 + clamp(h * 0.64, -0.26, 0.54) * waveMask;
    vec3 tintRim = mix(vec3(0.90, 0.96, 1.0), clamp(u_accent * 1.35 + vec3(0.28), 0.0, 1.0), 0.42);
    col += vec3(0.96, 0.99, 1.0) * (spec1 * 0.96 + fresnelRim * 0.50) + tintRim * (spec2 * 0.56);
  } else {
    col = evalObsidianSubstrate(uv, frontU, u_accent);
  }

  float innerDist = -distPast;
  float tipRim = exp(-pow((innerDist - 0.0022) / 0.0072, 2.0));
  float tipHalo = exp(-max(0.0, innerDist) / 0.038);
  col += hotTint * tipHalo * (0.30 + u_visSpeed * 0.08);
  col += vec3(0.99, 0.996, 1.0) * tipRim * (0.72 + u_visSpeed * 0.14);

  float edgeGlow = exp(-max(0.0, distPast) / glowReach);
  float glowOnlyAlpha = edgeGlow * edgeGlow * glowStrength;

  float fillAlpha = mix(0.84, 0.96, clamp(waveMask * 0.75 + tipRim * 0.62, 0.0, 1.0));
  float bodyContribution = bodyAlpha * fillAlpha;
  float finalAlpha = max(bodyContribution, glowOnlyAlpha);
  vec3 finalCol = mix(hotTint, col, smoothstep(0.0, 0.45, bodyAlpha));

  outColor = vec4(clamp(finalCol, 0.0, 1.0), clamp(finalAlpha, 0.0, 1.0));
}
`;

let cachedNormalMapUrl: string | null = null;

function getBakedCapillaryNormalMap(): string {
  if (cachedNormalMapUrl) return cachedNormalMapUrl;
  const SIZE = 256;
  const c = document.createElement("canvas");
  c.width = SIZE;
  c.height = SIZE;
  const ctx = c.getContext("2d");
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
      if (r > 0.18 && r < 0.97) {
        const u = (r - 0.18) / (0.97 - 0.18);
        const env = Math.sin(u * Math.PI) * (0.28 + 0.72 * Math.pow(u, 1.25));
        const phase = (1 - u) * Math.PI * 3.8;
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
  cachedNormalMapUrl = c.toDataURL("image/png");
  return cachedNormalMapUrl;
}

function hexToRgb01(hex: string): [number, number, number] {
  const clean = hex.trim().replace(/^#/, "");
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean;
  if (full.length !== 6) return [0.85, 0.87, 0.91];
  const n = Number.parseInt(full, 16);
  if (Number.isNaN(n)) return [0.85, 0.87, 0.91];
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function createGlRipple(canvas: HTMLCanvasElement): GlRippleHandle | null {
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    antialias: false,
    premultipliedAlpha: false,
    powerPreference: "high-performance",
  });
  if (!gl) return null;
  const extF = gl.getExtension("EXT_color_buffer_float");
  const extHF = gl.getExtension("EXT_color_buffer_half_float");
  if (!extF && !extHF) return null;

  const compileProg = (fragSrc: string): WebGLProgram | null => {
    const mk = (type: number, src: string) => {
      const s = gl.createShader(type);
      if (!s) return null;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        gl.deleteShader(s);
        return null;
      }
      return s;
    };
    const vs = mk(gl.VERTEX_SHADER, FULLSCREEN_VERT);
    const fs = mk(gl.FRAGMENT_SHADER, fragSrc);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      return null;
    }
    const p = gl.createProgram();
    if (!p) return null;
    gl.attachShader(p, vs);
    gl.attachShader(p, fs);
    gl.linkProgram(p);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      gl.deleteProgram(p);
      return null;
    }
    return p;
  };

  const mkFbo = () => {
    const tex = gl.createTexture();
    const fbo = gl.createFramebuffer();
    if (!tex || !fbo) return null;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, FBO_W, FBO_H, 0, gl.RGBA, gl.HALF_FLOAT, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.viewport(0, 0, FBO_W, FBO_H);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!ok) {
      gl.deleteFramebuffer(fbo);
      gl.deleteTexture(tex);
      return null;
    }
    return { tex, fbo };
  };

  const dropProg = compileProg(WATER_DROP_FRAG);
  const stepProg = compileProg(WATER_STEP_FRAG);
  const renderProg = compileProg(WATER_RENDER_FRAG);
  const fboA = mkFbo();
  const fboB = mkFbo();
  const quadBuf = gl.createBuffer();

  if (!dropProg || !stepProg || !renderProg || !fboA || !fboB || !quadBuf) {
    if (dropProg) gl.deleteProgram(dropProg);
    if (stepProg) gl.deleteProgram(stepProg);
    if (renderProg) gl.deleteProgram(renderProg);
    if (fboA) {
      gl.deleteFramebuffer(fboA.fbo);
      gl.deleteTexture(fboA.tex);
    }
    if (fboB) {
      gl.deleteFramebuffer(fboB.fbo);
      gl.deleteTexture(fboB.tex);
    }
    if (quadBuf) gl.deleteBuffer(quadBuf);
    return null;
  }

  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
    gl.STATIC_DRAW
  );

  // Cache uniform locations once at init for zero per-frame lookups
  const uDropWater = gl.getUniformLocation(dropProg, "u_water");
  const uDropCenter = gl.getUniformLocation(dropProg, "u_center");
  const uDropRadius = gl.getUniformLocation(dropProg, "u_radius");
  const uDropStrength = gl.getUniformLocation(dropProg, "u_strength");
  const uDropAspect = gl.getUniformLocation(dropProg, "u_fboAspect");

  const uStepWater = gl.getUniformLocation(stepProg, "u_water");
  const uStepTexel = gl.getUniformLocation(stepProg, "u_texel");
  const uStepDamping = gl.getUniformLocation(stepProg, "u_damping");

  const uRenWater = gl.getUniformLocation(renderProg, "u_water");
  const uRenAccent = gl.getUniformLocation(renderProg, "u_accent");
  const uRenHeadU = gl.getUniformLocation(renderProg, "u_headU");
  const uRenFrontPhase = gl.getUniformLocation(renderProg, "u_frontPhase");
  const uRenFrontAmp = gl.getUniformLocation(renderProg, "u_frontAmp");
  const uRenVisSpeed = gl.getUniformLocation(renderProg, "u_visSpeed");
  const uRenRippleEnabled = gl.getUniformLocation(renderProg, "u_rippleEnabled");

  let read = fboA;
  let write = fboB;
  const swap = () => {
    const tmp = read;
    read = write;
    write = tmp;
  };

  const drawQuad = (prog: WebGLProgram) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    const loc = gl.getAttribLocation(prog, "a_pos");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  };

  return {
    clear() {
      for (const f of [read, write]) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, f.fbo);
        gl.viewport(0, 0, FBO_W, FBO_H);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    },
    addDrop(u, vTopDown, radiusPx, strength) {
      const fu = VIS_U0 + u * (VIS_U1 - VIS_U0);
      const fv = VIS_V0 + (1 - vTopDown) * (VIS_V1 - VIS_V0);
      const rNorm = Math.max(0.035, Math.min(0.14, radiusPx / 91.67));
      gl.useProgram(dropProg);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, read.tex);
      gl.uniform1i(uDropWater, 0);
      gl.uniform2f(uDropCenter, fu, fv);
      gl.uniform1f(uDropRadius, rNorm);
      gl.uniform1f(uDropStrength, strength);
      gl.uniform1f(uDropAspect, FBO_W / FBO_H);
      gl.bindFramebuffer(gl.FRAMEBUFFER, write.fbo);
      gl.viewport(0, 0, FBO_W, FBO_H);
      drawQuad(dropProg);
      swap();
    },
    step(substeps, damping) {
      gl.useProgram(stepProg);
      gl.uniform2f(uStepTexel, 1 / FBO_W, 1 / FBO_H);
      gl.uniform1f(uStepDamping, damping);
      for (let i = 0; i < substeps; i++) {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, read.tex);
        gl.uniform1i(uStepWater, 0);
        gl.bindFramebuffer(gl.FRAMEBUFFER, write.fbo);
        gl.viewport(0, 0, FBO_W, FBO_H);
        drawQuad(stepProg);
        swap();
      }
    },
    render(headU, accentRgb, frontPhase, frontAmp, visSpeed, rippleEnabled) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(renderProg);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, read.tex);
      gl.uniform1i(uRenWater, 0);
      gl.uniform3f(uRenAccent, accentRgb[0], accentRgb[1], accentRgb[2]);
      gl.uniform1f(uRenHeadU, headU);
      gl.uniform1f(uRenFrontPhase, frontPhase);
      gl.uniform1f(uRenFrontAmp, frontAmp);
      gl.uniform1f(uRenVisSpeed, visSpeed);
      gl.uniform1f(uRenRippleEnabled, rippleEnabled ? 1.0 : 0.0);
      drawQuad(renderProg);
    },
    dispose() {
      gl.deleteFramebuffer(fboA.fbo);
      gl.deleteTexture(fboA.tex);
      gl.deleteFramebuffer(fboB.fbo);
      gl.deleteTexture(fboB.tex);
      gl.deleteProgram(dropProg);
      gl.deleteProgram(stepProg);
      gl.deleteProgram(renderProg);
      gl.deleteBuffer(quadBuf);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}

export function TrayUpdateRippleBar({
  percent,
  progressPermille,
  speedBps = 0,
  lastProgressAt = 0,
  accentHex,
  liquidEnabled,
  label,
  showCancel,
  cancelTitle,
  onCancel,
}: TrayUpdateRippleBarProps) {
  const rawId = useId();
  const filterId = useMemo(() => `tray-upd-refract-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`, [rawId]);
  const [glFailed, setGlFailed] = useState(false);

  const rowRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const refractLayerRef = useRef<HTMLSpanElement | null>(null);
  const filterRef = useRef<SVGFilterElement | null>(null);
  const waterMaskRef = useRef<SVGFEFloodElement | null>(null);
  const feImgRefs = useRef<Array<SVGFEImageElement | null>>([]);
  const feMatRefs = useRef<Array<SVGFEColorMatrixElement | null>>([]);

  // Bake static capillary normal map lazily ONLY when Tray "Liquid Ripple" is enabled
  const everLiquidRef = useRef(liquidEnabled);
  if (liquidEnabled) everLiquidRef.current = true;
  const normalMapUrl = useMemo(
    () => (everLiquidRef.current ? getBakedCapillaryNormalMap() : ""),
    [everLiquidRef.current]
  );

  const livePropsRef = useRef({
    targetProgress: Math.max(0.015, Math.min(1, (progressPermille ?? percent * 10) / 1000)),
    speedBps,
    lastProgressAt,
    accentRgb: hexToRgb01(accentHex),
    liquidEnabled,
  });

  livePropsRef.current = {
    targetProgress: Math.max(0.015, Math.min(1, (progressPermille ?? percent * 10) / 1000)),
    speedBps,
    lastProgressAt,
    accentRgb: hexToRgb01(accentHex),
    liquidEnabled,
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(LOGICAL_W * dpr * 2);
    canvas.height = Math.round(LOGICAL_H * dpr * 2);

    const glHandle = createGlRipple(canvas);
    if (!glHandle) {
      setGlFailed(true);
      return;
    }

    const refractWaves: RefractWave[] = [];
    let filterApplied = false;
    let prevLiquid = livePropsRef.current.liquidEnabled;
    let curProgress = livePropsRef.current.targetProgress;
    let smoothSpeed = 0.25;
    let frontPhase = 0;
    let frontAmp = 1.45;
    let waveHz = 135;
    let pdeAccum = 0;
    let dropCooldown = 0.25;
    let idleCooldown = 0.9;
    let idleCursorU = 0.03;
    let wasIdle = false;
    let lastV = 0.5;
    let lastTs = performance.now();
    let rafId = 0;

    const clearFilter = () => {
      const el = refractLayerRef.current;
      if (el && filterApplied) {
        el.style.filter = "";
        filterApplied = false;
      }
    };

    const pushDrop = (u: number, v: number, radiusPx: number, strength: number) => {
      glHandle.addDrop(u, v, radiusPx, strength);
      refractWaves.push({
        u,
        v,
        age: 0,
        radiusLogical: 3.5,
        maxRadiusLogical: 112,
        amp: Math.min(1.0, Math.abs(strength) * 1.15),
      });
      if (refractWaves.length > MAX_REFRACT_WAVES) {
        refractWaves.shift();
      }
    };

    if (prevLiquid && curProgress > 0.03) {
      pushDrop(Math.max(0.03, curProgress * 0.65), 0.5, 6.2, -0.72);
    }

    const syncRefractFilter = (headU: number, enabled: boolean) => {
      const targetEl = refractLayerRef.current;
      const rowEl = rowRef.current;
      const filterEl = filterRef.current;
      const maskEl = waterMaskRef.current;
      if (!targetEl || !rowEl || !filterEl || !maskEl || !enabled || refractWaves.length === 0) {
        clearFilter();
        return;
      }

      const rowRect = rowEl.getBoundingClientRect();
      const layerRect = targetEl.getBoundingClientRect();
      const rowW = Math.max(1, rowRect.width);
      const rowH = Math.max(1, rowRect.height);
      const offsetX = rowRect.left - layerRect.left;
      const offsetY = rowRect.top - layerRect.top;
      const scaleX = rowW / LOGICAL_W;
      const scaleY = rowH / LOGICAL_H;
      const bleed = Math.round(12 * scaleY);

      filterEl.setAttribute("x", String(offsetX - bleed));
      filterEl.setAttribute("y", String(offsetY - bleed));
      filterEl.setAttribute("width", String(rowW + bleed * 2));
      filterEl.setAttribute("height", String(rowH + bleed * 2));

      const headPx = Math.max(1, headU * rowW + 2 * scaleX);
      maskEl.setAttribute("x", String(offsetX - bleed));
      maskEl.setAttribute("y", String(offsetY - bleed));
      maskEl.setAttribute("width", String(headPx + bleed));
      maskEl.setAttribute("height", String(rowH + bleed * 2));

      for (let i = 0; i < MAX_REFRACT_WAVES; i++) {
        const imgEl = feImgRefs.current[i];
        const matEl = feMatRefs.current[i];
        if (!imgEl || !matEl) continue;
        const w = refractWaves[i];
        if (!w) {
          imgEl.setAttribute("x", "-20");
          imgEl.setAttribute("y", "-20");
          imgEl.setAttribute("width", "1");
          imgEl.setAttribute("height", "1");
          matEl.setAttribute("values", "0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 0 1");
          continue;
        }
        const cx = offsetX + w.u * rowW;
        const cy = offsetY + w.v * rowH;
        const rPx = Math.max(2, w.radiusLogical * scaleY);
        const prog = w.radiusLogical / w.maxRadiusLogical;
        const fadeIn = Math.min(1, w.age * 10);
        const fadeOut = Math.pow(Math.max(0, 1 - prog), 1.35);
        const gain = Math.max(0, Math.min(1, fadeIn * fadeOut * w.amp));
        const off = (0.5 * (1 - gain)).toFixed(4);
        const gStr = gain.toFixed(4);

        imgEl.setAttribute("x", (cx - rPx).toFixed(1));
        imgEl.setAttribute("y", (cy - rPx).toFixed(1));
        imgEl.setAttribute("width", (rPx * 2).toFixed(1));
        imgEl.setAttribute("height", (rPx * 2).toFixed(1));
        matEl.setAttribute(
          "values",
          `${gStr} 0 0 0 ${off}  0 ${gStr} 0 0 ${off}  0 0 0 0 0.5  0 0 0 0 1`
        );
      }

      if (!filterApplied) {
        targetEl.style.filter = `url(#${filterId})`;
        filterApplied = true;
      }
    };

    const tick = (now: number) => {
      const dt = Math.min(0.045, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const p = livePropsRef.current;

      // Reset water & refraction cleanly whenever Tray "Liquid Ripple" switch is toggled off/on
      if (p.liquidEnabled !== prevLiquid) {
        prevLiquid = p.liquidEnabled;
        glHandle.clear();
        refractWaves.length = 0;
        clearFilter();
        pdeAccum = 0;
        if (p.liquidEnabled && curProgress > 0.03) {
          pushDrop(Math.max(0.03, curProgress * 0.65), 0.5, 6.2, -0.72);
        }
      }

      // Smoothly interpolate displayed water head toward real downloaded progress
      const progLerp = 1 - Math.exp(-dt * 8.5);
      curProgress += (p.targetProgress - curProgress) * progLerp;
      const headU = Math.max(0.015, Math.min(0.995, curProgress));

      // If no fresh byte packet arrived for >1.35s, treat throughput as 0 MB/s (alive idle wait)
      const stalled = p.lastProgressAt > 0 && now - p.lastProgressAt > 1350;
      const effectiveMbps = stalled ? 0 : p.speedBps / (1024 * 1024);
      const rawSpeedNorm = Math.min(1.3, effectiveMbps / 14.0);
      smoothSpeed += (rawSpeedNorm - smoothSpeed) * (1 - Math.exp(-dt * 3.2));

      const lengthCalm = smoothstep(0.02, 0.16, headU);

      // Phase-integrated organic liquid front contour (C1-continuous -> zero speed-change twitching)
      const frontSpeedRate = 0.38 + smoothSpeed * 1.12;
      frontPhase += dt * frontSpeedRate;
      const targetAmp = (1.15 + smoothSpeed * 1.65) * (0.45 + 0.55 * lengthCalm);
      frontAmp += (targetAmp - frontAmp) * (1 - Math.exp(-dt * 3.4));

      if (p.liquidEnabled) {
        const isAdvancing = headU > 0.022 && effectiveMbps >= 0.08;
        if (isAdvancing) {
          wasIdle = false;
          dropCooldown -= dt;
          if (dropCooldown <= 0) {
            const speedDropRate = 0.4 + Math.pow(smoothSpeed, 1.05) * 1.92;
            const lengthRateScale = 0.38 + 0.62 * lengthCalm;
            const effectiveRate = speedDropRate * lengthRateScale;
            dropCooldown = (1 / Math.max(0.15, effectiveRate)) * (0.92 + Math.random() * 0.16);

            let nextV = 0.26 + Math.random() * 0.48;
            if (Math.abs(nextV - lastV) < 0.22) {
              nextV = lastV > 0.5 ? 0.26 + Math.random() * 0.18 : 0.56 + Math.random() * 0.18;
            }
            lastV = nextV;

            const maxTrail = Math.min(0.1, headU * 0.34);
            const u = Math.max(0.02, headU - (0.018 + Math.random() * maxTrail));
            const radiusPx = 5.6 + Math.random() * 1.4;
            const strength = -(0.58 + smoothSpeed * 0.34) * (0.58 + 0.42 * lengthCalm);
            pushDrop(u, nextV, radiusPx, strength);
          }
        } else if (headU * LOGICAL_W > 12) {
          // Alive Idle Wait (0 MB/s): slow, steady left -> right reminder droplet (~2.6s cadence)
          if (!wasIdle) {
            wasIdle = true;
            idleCursorU = 0.03 + Math.random() * 0.025;
            idleCooldown = 1.0;
          }
          idleCooldown -= dt;
          if (idleCooldown <= 0) {
            idleCooldown = 2.6;
            const maxDropU = Math.max(0.04, headU - 0.035);
            if (idleCursorU > maxDropU) {
              idleCursorU = 0.025 + Math.random() * 0.03;
            }
            let nextV = 0.28 + Math.random() * 0.44;
            if (Math.abs(nextV - lastV) < 0.18) {
              nextV = lastV > 0.5 ? 0.28 + Math.random() * 0.14 : 0.58 + Math.random() * 0.14;
            }
            lastV = nextV;

            const dropU = Math.min(maxDropU, Math.max(0.02, idleCursorU));
            pushDrop(dropU, nextV, 6.2, -0.62);

            const stepPx = 22 + Math.random() * 28;
            idleCursorU += stepPx / LOGICAL_W;
            if (idleCursorU > maxDropU) {
              idleCursorU = 0.025 + Math.random() * 0.03;
            }
          }
        }

        const targetWaveHz = 92 + smoothstep(0.0, 0.9, smoothSpeed) * 93;
        waveHz += (targetWaveHz - waveHz) * (1 - Math.exp(-dt * 2.8));

        const stepDt = 1 / Math.max(8, waveHz);
        pdeAccum = Math.min(0.045, pdeAccum + dt);
        let substeps = 0;
        while (pdeAccum >= stepDt && substeps < 6) {
          pdeAccum -= stepDt;
          substeps++;
        }
        if (substeps > 0) {
          glHandle.step(substeps, 0.9942);
        }

        const wavePxPerSec = 0.542 * waveHz;
        for (let i = refractWaves.length - 1; i >= 0; i--) {
          const w = refractWaves[i];
          w.age += dt;
          w.radiusLogical += wavePxPerSec * dt;
          if (w.radiusLogical >= w.maxRadiusLogical) {
            refractWaves.splice(i, 1);
          }
        }
      }

      glHandle.render(
        headU,
        p.accentRgb,
        frontPhase,
        frontAmp,
        smoothSpeed,
        p.liquidEnabled
      );
      syncRefractFilter(headU, p.liquidEnabled);

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      clearFilter();
      glHandle.dispose();
    };
  }, [filterId]);

  return (
    <div
      ref={rowRef}
      className="tray-update-progress-row"
      role="progressbar"
      aria-valuenow={percent}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      {glFailed ? (
        <div
          className="tray-update-fill"
          style={{ width: `${Math.max(2, Math.min(100, percent))}%` }}
          aria-hidden="true"
        />
      ) : (
        <canvas ref={canvasRef} className="tray-update-canvas" aria-hidden="true" />
      )}

      {normalMapUrl && (
        <svg
          width={0}
          height={0}
          style={{ position: "absolute", pointerEvents: "none", overflow: "hidden" }}
          aria-hidden="true"
        >
          <defs>
            <filter
              ref={filterRef}
              id={filterId}
              filterUnits="userSpaceOnUse"
              colorInterpolationFilters="sRGB"
            >
              <feFlood floodColor="rgb(128, 128, 128)" result="neutral" />
              <feFlood
                ref={waterMaskRef}
                x={0}
                y={0}
                width={1}
                height={1}
                floodColor="#ffffff"
                result="waterMask"
              />
              {Array.from({ length: MAX_REFRACT_WAVES }, (_, i) => {
                const prev = i === 0 ? "neutral" : `acc_${i - 1}`;
                return (
                  <Fragment key={i}>
                    <feImage
                      ref={(el) => {
                        feImgRefs.current[i] = el;
                      }}
                      href={normalMapUrl}
                      preserveAspectRatio="none"
                      x={-20}
                      y={-20}
                      width={1}
                      height={1}
                      result={`raw_${i}`}
                    />
                    <feComposite in={`raw_${i}`} in2="neutral" operator="over" result={`pad_${i}`} />
                    <feColorMatrix
                      ref={(el) => {
                        feMatRefs.current[i] = el;
                      }}
                      in={`pad_${i}`}
                      type="matrix"
                      values="0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 0 1"
                      result={`att_${i}`}
                    />
                    <feComposite
                      in={prev}
                      in2={`att_${i}`}
                      operator="arithmetic"
                      k1={0}
                      k2={1}
                      k3={1}
                      k4={-0.5}
                      result={`acc_${i}`}
                    />
                  </Fragment>
                );
              })}
              <feComposite
                in={`acc_${MAX_REFRACT_WAVES - 1}`}
                in2="waterMask"
                operator="in"
                result="clippedWaves"
              />
              <feComposite in="clippedWaves" in2="neutral" operator="over" result="finalMap" />
              <feDisplacementMap
                in="SourceGraphic"
                in2="finalMap"
                scale={DISP_SCALE_1X}
                xChannelSelector="R"
                yChannelSelector="G"
              />
            </filter>
          </defs>
        </svg>
      )}

      <span className="tray-update-progress-content">
        <span ref={refractLayerRef} className="tray-update-refract-layer">
          <span className="tray-item-left">
            <Download size={13.5} strokeWidth={2.05} />
            <span>{label}</span>
          </span>
          <span className="tray-update-pct">{percent}%</span>
        </span>
        {showCancel && (
          <button
            type="button"
            className="tray-update-cancel-btn"
            onClick={(e) => {
              e.stopPropagation();
              onCancel();
            }}
            title={cancelTitle}
            aria-label={cancelTitle}
          >
            <X size={11.5} strokeWidth={2.2} />
          </button>
        )}
      </span>
    </div>
  );
}
