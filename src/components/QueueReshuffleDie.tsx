import { useEffect, useRef, useState } from "react";

export type DieFace = 1 | 2 | 3 | 4 | 5 | 6;

export interface ReshuffleRollHandle {
  ok: boolean;
  commit?: () => void;
}

const DIE_PIPS: Record<DieFace, Array<[number, number]>> = {
  1: [[12, 12]],
  2: [
    [8.4, 8.4],
    [15.6, 15.6],
  ],
  3: [
    [8.2, 8.2],
    [12, 12],
    [15.8, 15.8],
  ],
  4: [
    [8.4, 8.4],
    [15.6, 8.4],
    [8.4, 15.6],
    [15.6, 15.6],
  ],
  5: [
    [8.2, 8.2],
    [15.8, 8.2],
    [12, 12],
    [8.2, 15.8],
    [15.8, 15.8],
  ],
  6: [
    [8.4, 7.8],
    [15.6, 7.8],
    [8.4, 12],
    [15.6, 12],
    [8.4, 16.2],
    [15.6, 16.2],
  ],
};

// Exact ratio between the 2D SVG outer visible stroke box (2.2..21.8 = 19.6) and its 24x24 viewBox
const CUBE_RATIO = 19.6 / 24;
// Exact isometric bottom-corner balance elevation: atan(1 / sqrt(2))
const CORNER_TILT_X = 35.2644;
const CORNER_TILT_Z = 45.0;
const OMEGA_INITIAL = 1680; // 2.0x default (deg/s, right-to-left clockwise finger flick)
const MIN_COAST_MS = 280;
const MAX_WAIT_TIMEOUT_MS = 2400;
const REVEAL_DELAY_MS = 140;
// Exact resting luminance of `.flat-icon-btn` (matches the adjacent Close `×` button)
const REST_ALPHA = 0.62;

type FacePos = "front" | "back" | "right" | "left" | "top" | "bottom";
const FACE_POS_ORDER: FacePos[] = ["front", "back", "right", "left", "top", "bottom"];

function smoothstep(x: number): number {
  const c = Math.max(0, Math.min(1, x));
  return c * c * (3 - 2 * c);
}

function pickNextDieFace(current: DieFace): DieFace {
  const pool = ([1, 2, 3, 4, 5, 6] as DieFace[]).filter((f) => f !== current);
  return pool[Math.floor(Math.random() * pool.length)];
}

/**
 * Maps all 6 faces (1..6) onto the cube for right-to-left clockwise spin (`rotateY(-theta)`):
 * theta=0 -> front (startFace), theta=90 -> right, theta=180 -> back, theta=270 -> left.
 */
function buildClockwiseFaceMap(
  startFace: DieFace,
  targetFace: DieFace
): { map: Record<FacePos, DieFace>; targetAngleMod: number } {
  const others = ([1, 2, 3, 4, 5, 6] as DieFace[]).filter(
    (f) => f !== startFace && f !== targetFace
  );
  for (let i = others.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [others[i], others[j]] = [others[j], others[i]];
  }
  const slot = 1 + Math.floor(Math.random() * 3); // 1=90(right), 2=180(back), 3=270(left)
  const ring: DieFace[] = [startFace, 1, 1, 1];
  ring[slot] = targetFace;
  let k = 0;
  for (let i = 1; i < 4; i++) {
    if (i !== slot) ring[i] = others[k++];
  }
  return {
    map: {
      front: ring[0],
      right: ring[1],
      back: ring[2],
      left: ring[3],
      top: others[k++],
      bottom: others[k++],
    },
    targetAngleMod: slot * 90,
  };
}

/** Crisp 2D vector die icon rendered in the idle resting state (0% animation/3D overhead) */
export function QueueReshuffleDieIcon({
  face,
  size = 14,
}: {
  face: DieFace;
  size?: number;
}) {
  const r = face === 1 ? 1.65 : face === 6 ? 1.15 : 1.28;
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.95"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3.2" y="3.2" width="17.6" height="17.6" rx="4.2" />
      {DIE_PIPS[face].map(([cx, cy], idx) => (
        <circle key={idx} cx={cx} cy={cy} r={r} fill="currentColor" stroke="none" />
      ))}
    </svg>
  );
}

interface QueueReshuffleDieButtonProps {
  face: DieFace;
  size?: number;
  title: string;
  shuffleEnabled?: boolean;
  onBlockedWhenShuffleOff?: () => void;
  onFaceChange: (nextFace: DieFace) => void;
  onReshuffle: () => Promise<ReshuffleRollHandle>;
  onQueueRevealed?: () => void;
}

export function QueueReshuffleDieButton({
  face,
  size = 14,
  title,
  shuffleEnabled = true,
  onBlockedWhenShuffleOff,
  onFaceChange,
  onReshuffle,
  onQueueRevealed,
}: QueueReshuffleDieButtonProps) {
  const [rolling, setRolling] = useState(false);
  const [landedHold, setLandedHold] = useState(false);
  const [faceMap, setFaceMap] = useState<Record<FacePos, DieFace> | null>(null);
  const sceneRef = useRef<HTMLSpanElement | null>(null);
  const cubeRef = useRef<HTMLSpanElement | null>(null);
  const rollingRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const revealTimerRef = useRef<number | null>(null);
  const pendingCommitRef = useRef<(() => void) | null>(null);
  const disposedRef = useRef(false);

  useEffect(() => {
    disposedRef.current = false;
    return () => {
      disposedRef.current = true;
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (revealTimerRef.current !== null) {
        window.clearTimeout(revealTimerRef.current);
        revealTimerRef.current = null;
      }
      // Always release staged reveal lock if the Queue panel closes mid-spin
      if (pendingCommitRef.current) {
        const fn = pendingCommitRef.current;
        pendingCommitRef.current = null;
        fn();
      }
    };
  }, []);

  const handleClick = () => {
    if (rollingRef.current) return;
    if (!shuffleEnabled) {
      onBlockedWhenShuffleOff?.();
      return;
    }
    rollingRef.current = true;
    setLandedHold(false);

    const startFace = face;
    const targetFace = pickNextDieFace(startFace);
    const setup = buildClockwiseFaceMap(startFace, targetFace);
    const cubePx = size * CUBE_RATIO;

    // Always converge to the true unhovered `.flat-icon-btn` resting luminance (`0.62`),
    // never `:hover`'s `1.0` captured under the pointer on click!
    const restAlpha = REST_ALPHA;

    setFaceMap(setup.map);
    setRolling(true);

    let dataArrived = false;
    let timedOut = false;

    void onReshuffle()
      .then((res) => {
        if (disposedRef.current) {
          res?.commit?.();
          return;
        }
        dataArrived = true;
        pendingCommitRef.current = res?.commit ?? null;
        if (timedOut && pendingCommitRef.current) {
          const fn = pendingCommitRef.current;
          pendingCommitRef.current = null;
          fn();
          onQueueRevealed?.();
        }
      })
      .catch(() => {
        dataArrived = true;
      });

    const minCoastOmega = Math.max(260, OMEGA_INITIAL * 0.24);
    const coastFriction = (OMEGA_INITIAL - minCoastOmega) / 2.2;

    const t0 = performance.now();
    let lastTs = t0;
    let theta = 0;
    let omega = OMEGA_INITIAL;
    let brakeStartedAt: number | null = null;
    let brakeStartTheta = 0;
    let brakeDeltaTheta = 0;
    let brakeDurationSec = 0;
    let brakeStartOmega = 0;

    const applyState = (
      angleDeg: number,
      standRatio: number,
      liftPx: number,
      speedRatio: number
    ) => {
      const cube = cubeRef.current;
      if (cube) {
        const tx = CORNER_TILT_X * standRatio;
        const tz = CORNER_TILT_Z * standRatio;
        // Right-to-left clockwise spin (`rotateY(-angleDeg)`) around bottom-corner pivot
        cube.style.transform = `translateY(${(-liftPx).toFixed(2)}px) translateZ(${(-cubePx / 2).toFixed(
          3
        )}px) rotateY(${(-angleDeg).toFixed(2)}deg) rotateX(${(-tx).toFixed(2)}deg) rotateZ(${tz.toFixed(
          2
        )}deg)`;
      }
      const scene = sceneRef.current;
      if (scene) {
        // Luminous white wireframe stroke at peak velocity, dimming linearly with ω -> 0 into exact resting alpha
        const s = Math.max(0, Math.min(1, speedRatio));
        const liveAlpha = restAlpha + (1 - restAlpha) * s;
        const glowAlpha = 0.44 * s;
        scene.style.color = `rgba(255, 255, 255, ${liveAlpha.toFixed(3)})`;
        scene.style.filter =
          glowAlpha > 0.015
            ? `drop-shadow(0 0 ${(2.8 * s).toFixed(2)}px rgba(255, 255, 255, ${glowAlpha.toFixed(3)}))`
            : "none";
      }
    };

    const step = (now: number) => {
      if (disposedRef.current) return;
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      const elapsedMs = now - t0;

      if (brakeStartedAt === null) {
        const readyToBrake = dataArrived && elapsedMs >= MIN_COAST_MS;
        const hitTimeout = elapsedMs >= MAX_WAIT_TIMEOUT_MS;
        if (readyToBrake || hitTimeout) {
          if (hitTimeout && !dataArrived) timedOut = true;
          brakeStartedAt = elapsedMs;
          brakeStartTheta = theta;
          brakeStartOmega = omega;

          const desiredBrakeSec = 0.4;
          const desiredDelta = 0.5 * brakeStartOmega * desiredBrakeSec;
          const minDelta = Math.max(90, desiredDelta * 0.72);
          const base = theta + minDelta;
          const curMod = ((base % 360) + 360) % 360;
          let rem = setup.targetAngleMod - curMod;
          if (rem < 0) rem += 360;
          const targetTheta = base + rem;

          brakeDeltaTheta = targetTheta - brakeStartTheta;
          // Exact Newtonian linear deceleration: ω(u) = ω_start * (1 - u) -> T = 2 * Δθ / ω_start
          brakeDurationSec = (2 * brakeDeltaTheta) / Math.max(60, brakeStartOmega);
        }
      }

      if (brakeStartedAt === null) {
        omega = Math.max(minCoastOmega, omega - coastFriction * dt);
        theta += omega * dt;
        const rise = smoothstep(elapsedMs / 85);
        const speedRatio = (omega / OMEGA_INITIAL) * rise;
        applyState(theta, rise, 1.15 * rise, speedRatio);
        rafRef.current = window.requestAnimationFrame(step);
        return;
      }

      const brakeElapsedSec = (elapsedMs - brakeStartedAt) / 1000;
      const u = Math.min(1, brakeElapsedSec / Math.max(0.05, brakeDurationSec));
      const oneMinusU = 1 - u;
      omega = brakeStartOmega * oneMinusU;
      theta = brakeStartTheta + brakeDeltaTheta * (1 - oneMinusU * oneMinusU);

      // Gyroscopic late-stage tip-down: stay solidly upright while fast, fall dead flat in final 68%
      let standRatio: number;
      if (u <= 0.32) {
        standRatio = 1 - 0.03 * (u / 0.32);
      } else {
        const v = (u - 0.32) / 0.68;
        standRatio = 0.97 * (1 - smoothstep(v));
      }

      const speedRatio = omega / OMEGA_INITIAL;
      applyState(theta, standRatio, 1.15 * standRatio, speedRatio);

      if (u < 1) {
        rafRef.current = window.requestAnimationFrame(step);
        return;
      }

      // ω = 0, standRatio = 0, liveAlpha = restAlpha -> seamless invisible handoff back to 2D SVG
      // Keep resting luminance (`0.62`, matching Close `×`) until pointer leaves & re-enters
      rafRef.current = null;
      onFaceChange(targetFace);
      setLandedHold(true);
      setRolling(false);
      setFaceMap(null);

      if (pendingCommitRef.current) {
        revealTimerRef.current = window.setTimeout(() => {
          revealTimerRef.current = null;
          if (disposedRef.current) return;
          const commitFn = pendingCommitRef.current;
          pendingCommitRef.current = null;
          commitFn?.();
          onQueueRevealed?.();
          rollingRef.current = false;
        }, REVEAL_DELAY_MS);
      } else {
        rollingRef.current = false;
      }
    };

    rafRef.current = window.requestAnimationFrame(step);
  };

  const cubePx = size * CUBE_RATIO;

  return (
    <button
      type="button"
      className={`flat-icon-btn queue-die-btn ${landedHold ? "is-just-landed" : ""}`}
      onClick={handleClick}
      onPointerLeave={() => {
        if (landedHold) setLandedHold(false);
      }}
      disabled={rolling}
      title={title}
      aria-label={title}
    >
      {rolling && faceMap ? (
        <span
          ref={sceneRef}
          className="queue-die3d-scene"
          style={
            {
              "--die-icon": `${size}px`,
              "--die-cube": `${cubePx.toFixed(3)}px`,
            } as React.CSSProperties
          }
        >
          <span
            ref={cubeRef}
            className="queue-die3d-cube"
            style={{ transform: `translateZ(${(-cubePx / 2).toFixed(3)}px)` }}
          >
            {FACE_POS_ORDER.map((pos) => {
              const f = faceMap[pos];
              const r = f === 1 ? 1.65 : f === 6 ? 1.15 : 1.28;
              return (
                <div key={pos} className={`queue-die3d-face pos-${pos}`}>
                  <svg viewBox="2.2 2.2 19.6 19.6" fill="none" aria-hidden="true">
                    {DIE_PIPS[f].map(([cx, cy], i) => (
                      <circle key={i} cx={cx} cy={cy} r={r} fill="currentColor" stroke="none" />
                    ))}
                  </svg>
                </div>
              );
            })}
          </span>
        </span>
      ) : (
        <span className="queue-die-glyph">
          <QueueReshuffleDieIcon face={face} size={size} />
        </span>
      )}
    </button>
  );
}
