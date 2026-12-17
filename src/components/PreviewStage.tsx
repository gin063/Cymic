import type { ReactNode } from "react";
import type { IslandMode, SpectrumStyle, StageBackdrop } from "../types/media";
import { DEMO_TRACKS } from "../bridge/mockTracks";

interface PreviewStageProps {
  backdrop: StageBackdrop;
  onBackdropChange: (b: StageBackdrop) => void;
  forcedMode: IslandMode | null;
  onForcedModeChange: (m: IslandMode | null) => void;
  spectrumStyle: SpectrumStyle;
  onSpectrumStyleChange: (s: SpectrumStyle) => void;
  trackIndex: number;
  onSelectTrack: (idx: number) => void;
  children: ReactNode;
}

const BACKDROPS: Array<{ id: StageBackdrop; label: string }> = [
  { id: "dark-desktop", label: "暗色壁纸" },
  { id: "light-desktop", label: "浅色壁纸" },
  { id: "code-ide", label: "代码窗口" },
  { id: "studio", label: "纯黑审视" },
];

const MODES: Array<{ id: IslandMode | null; label: string }> = [
  { id: null, label: "自动悬停" },
  { id: "idle", label: "贴顶隐身" },
  { id: "compact", label: "胶囊态" },
  { id: "expanded", label: "展开态" },
];

const SPECTRUMS: Array<{ id: SpectrumStyle; label: string }> = [
  { id: "caps", label: "重力峰值帽" },
  { id: "matrix", label: "点阵重力帽" },
  { id: "needles", label: "镜面微针" },
];

/**
 * Browser-only desktop simulator stage so we can tune obsidian material, rim lighting,
 * shadows, and 120Hz spring physics over both dark and bright backgrounds before Tauri runs.
 */
export function PreviewStage({
  backdrop,
  onBackdropChange,
  forcedMode,
  onForcedModeChange,
  spectrumStyle,
  onSpectrumStyleChange,
  trackIndex,
  onSelectTrack,
  children,
}: PreviewStageProps) {
  return (
    <div className={`preview-stage backdrop-${backdrop}`}>
      {backdrop === "code-ide" && (
        <div className="mock-ide-chrome" aria-hidden="true">
          <div className="mock-ide-topbar">
            <span>pulse-island — DynamicIsland.tsx</span>
            <span>Windows 11 · Tauri v2 Preview</span>
          </div>
          <div className="mock-ide-code">
            <div>{"// WebGL2 Fluid Ambient Glow + Windows SMTC + WASAPI Loopback"}</div>
            <div>{"const SPRING = { stiffness: 410, damping: 33, mass: 0.85 };"}</div>
            <div>{"export function PulseIsland() { return <ObsidianPill />; }"}</div>
          </div>
        </div>
      )}

      {/* Top-center anchored Dynamic Island */}
      <div className="island-anchor">{children}</div>

      {/* Discreet bottom workbench dock (hidden automatically inside Tauri runtime) */}
      <div className="preview-dock">
        <div className="dock-group">
          <span className="dock-label">曲目</span>
          {DEMO_TRACKS.map((t, idx) => (
            <button
              key={t.id}
              type="button"
              className={`dock-pill ${trackIndex === idx ? "is-active" : ""}`}
              onClick={() => onSelectTrack(idx)}
            >
              {t.title.split(" (")[0]}
            </button>
          ))}
        </div>

        <div className="dock-divider" />

        <div className="dock-group">
          <span className="dock-label">形态</span>
          {MODES.map((m) => (
            <button
              key={String(m.id)}
              type="button"
              className={`dock-pill ${forcedMode === m.id ? "is-active" : ""}`}
              onClick={() => onForcedModeChange(m.id)}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="dock-divider" />

        <div className="dock-group">
          <span className="dock-label">频谱</span>
          {SPECTRUMS.map((s) => (
            <button
              key={s.id}
              type="button"
              className={`dock-pill ${spectrumStyle === s.id ? "is-active" : ""}`}
              onClick={() => onSpectrumStyleChange(s.id)}
            >
              {s.label}
            </button>
          ))}
        </div>

        <div className="dock-divider" />

        <div className="dock-group">
          <span className="dock-label">桌面背景</span>
          {BACKDROPS.map((b) => (
            <button
              key={b.id}
              type="button"
              className={`dock-pill ${backdrop === b.id ? "is-active" : ""}`}
              onClick={() => onBackdropChange(b.id)}
            >
              {b.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
