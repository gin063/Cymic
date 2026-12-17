import { useEffect, useRef } from "react";

interface FluidAmbientCanvasProps {
  palette: [string, string, string];
  energy: number;
  intensity: number; // 0..1
  isPlaying: boolean;
}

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
 * Restrained studio-grade obsidian shader:
 * - Calms overly loud album colors into refined, low-saturation atmospheric hues
 * - Keeps upper/center region deeply legible for crisp Apple-style typography
 * - Adds a subtle silk atmospheric glow anchored near cover art + faint bottom edge reflection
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

vec3 calmColor(vec3 c) {
  float luma = dot(c, vec3(0.299, 0.587, 0.114));
  // Desaturate slightly & cap brightness so obsidian material always stays refined
  vec3 soft = mix(vec3(luma), c, 0.64);
  return clamp(soft * 0.82, 0.0, 0.72);
}

void main() {
  vec2 uv = v_uv;
  vec2 p = uv * 2.0 - 1.0;
  float t = u_time * 0.24;

  vec3 c1 = calmColor(u_c1);
  vec3 c2 = calmColor(u_c2);
  vec3 c3 = calmColor(u_c3);

  // Subtle silk wave contour along the lower half (very restrained, architectural)
  float waveA = sin(p.x * 1.65 + t) * 0.14 + cos(p.x * 0.85 - t * 0.7) * 0.08;
  float waveB = cos(p.x * 1.35 - t * 0.9) * 0.12;

  float silkBandA = exp(-pow((p.y + 0.58 + waveA) * 2.35, 2.0));
  float silkBandB = exp(-pow((p.y + 0.72 + waveB) * 3.1, 2.0));

  // Soft ambient spill originating from the album cover region (top-left)
  vec2 coverAnchor = vec2(-0.56 + 0.06 * sin(t * 0.7), 0.36 + 0.05 * cos(t * 0.6));
  float coverSpill = exp(-dot(p - coverAnchor, p - coverAnchor) * 1.65);

  // Deep anodized obsidian base
  vec3 obsidian = vec3(0.032, 0.033, 0.042);

  float breath = 0.82 + 0.26 * u_energy;
  vec3 ambient =
    c1 * coverSpill * 0.44 +
    mix(c1, c2, uv.x) * silkBandA * 0.26 +
    mix(c2, c3, 1.0 - uv.x) * silkBandB * 0.18;

  // Faint bottom internal edge refraction (keeps edges feeling like dark machined glass)
  float bottomRim = exp(-pow(uv.y * 10.5, 2.0)) * 0.12;
  vec3 rimTint = mix(c1, c2, uv.x) * bottomRim;

  // Subtle top studio specular sheen
  float topSheen = exp(-pow((1.0 - uv.y) * 9.0, 2.0)) * 0.055;

  vec3 col = obsidian + (ambient + rimTint) * u_intensity * breath + vec3(topSheen);
  outColor = vec4(col, 1.0);
}
`;

export function FluidAmbientCanvas({
  palette,
  energy,
  intensity,
  isPlaying,
}: FluidAmbientCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const targetRef = useRef({
    c1: hexToVec3(palette[0]),
    c2: hexToVec3(palette[1]),
    c3: hexToVec3(palette[2]),
    energy,
    intensity,
    isPlaying,
  });

  targetRef.current = {
    c1: hexToVec3(palette[0]),
    c2: hexToVec3(palette[1]),
    c3: hexToVec3(palette[2]),
    energy,
    intensity,
    isPlaying,
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext("webgl2", {
      alpha: false,
      antialias: false,
      powerPreference: "low-power",
      premultipliedAlpha: false,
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

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );

    const curC1 = [...targetRef.current.c1];
    const curC2 = [...targetRef.current.c2];
    const curC3 = [...targetRef.current.c3];
    let curEnergy = 0;
    let playMix = targetRef.current.isPlaying ? 1 : 0;
    let curIntensity = targetRef.current.intensity * (0.44 + 0.56 * playMix);
    let simTime = 0;
    let lastTs = performance.now();
    let rafId = 0;

    const render = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;

      const t = targetRef.current;
      const colorLerp = 1 - Math.exp(-dt * 2.2);
      for (let i = 0; i < 3; i++) {
        curC1[i] += (t.c1[i] - curC1[i]) * colorLerp;
        curC2[i] += (t.c2[i] - curC2[i]) * colorLerp;
        curC3[i] += (t.c3[i] - curC3[i]) * colorLerp;
      }

      // Ultra-smooth S-curve wake & dim (~1.6s wake, ~2.0s dim) so Play/Pause never snaps
      const targetMix = t.isPlaying ? 1 : 0;
      const mixRate = targetMix > playMix ? 1.15 : 0.92;
      playMix += (targetMix - playMix) * (1 - Math.exp(-dt * mixRate));
      const smoothPlay = playMix * playMix * (3 - 2 * playMix);

      const targetEnergy = t.isPlaying ? t.energy : 0.0;
      const energyRate = t.isPlaying ? 4.0 : 1.3;
      curEnergy += (targetEnergy - curEnergy) * (1 - Math.exp(-dt * energyRate));

      const targetInt = t.intensity * (0.44 + 0.56 * smoothPlay);
      curIntensity += (targetInt - curIntensity) * (1 - Math.exp(-dt * 2.4));

      simTime += dt * (0.18 + smoothPlay * (0.72 + curEnergy * 0.45));

      if (canvas.width !== 220 || canvas.height !== 140) {
        canvas.width = 220;
        canvas.height = 140;
      }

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

      gl.drawArrays(gl.TRIANGLES, 0, 6);
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(rafId);
      gl.deleteBuffer(buf);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fluid-ambient-canvas"
      style={{
        background: `radial-gradient(circle at 22% 28%, ${palette[0]}26, transparent 58%), #08080b`,
      }}
    />
  );
}
