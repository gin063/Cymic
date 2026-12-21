import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";

declare const __APP_VERSION__: string;
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  Coffee,
  Download,
  Eye,
  Globe,
  Link2,
  Power,
  RefreshCw,
  RotateCcw,
  Unlink,
  X,
} from "lucide-react";
import { t, useLocale, useLocalePref, type LocalePref } from "../i18n";

export interface AppUpdateState {
  phase:
    | "idle"
    | "checking"
    | "up_to_date"
    | "available"
    | "downloading"
    | "verifying"
    | "ready"
    | "error";
  latestVersion?: string;
  percent: number;
  errorMsg?: string;
}

export interface TrayMenuState {
  open: boolean;
  x: number;
  y: number;
  islandVisible: boolean;
  spotifyOnly: boolean;
}

interface TrayMenuCardProps {
  menu: TrayMenuState;
  palette: [string, string, string];
  isPlaying: boolean;
  liquidEnabled: boolean;
  byokConnected: boolean;
  updateState: AppUpdateState;
  onClose: () => void;
  onToggleIsland: () => void;
  onResetPosition: () => void;
  onToggleSpotifyOnly: () => void;
  onToggleLiquid: () => void;
  onSelectLocale: (pref: LocalePref) => void;
  onConnectSpotify: () => void;
  onDisconnectByok: () => void;
  onCheckUpdate: () => void;
  onStartUpdate: () => void;
  onCancelUpdate: () => void;
  onApplyRestart: () => void;
  onOpenSupport: (channel: "kofi" | "afdian") => void;
  onQuit: () => void;
}

const CARD_WIDTH = 224;
const EDGE_PAD = 10;

function hexToHsl(hex: string): [number, number, number] | null {
  const clean = hex.trim().replace(/^#/, "");
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean;
  if (full.length !== 6) return null;
  const n = Number.parseInt(full, 16);
  if (Number.isNaN(n)) return null;
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return [0, 0, l];
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h * 60, s, l];
}

function hslToHex(h: number, s: number, l: number): string {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hp < 1) [r1, g1, b1] = [c, x, 0];
  else if (hp < 2) [r1, g1, b1] = [x, c, 0];
  else if (hp < 3) [r1, g1, b1] = [0, c, x];
  else if (hp < 4) [r1, g1, b1] = [0, x, c];
  else if (hp < 5) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];
  const m = l - c / 2;
  const toHex = (v: number) =>
    Math.round(Math.max(0, Math.min(1, v + m)) * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${toHex(r1)}${toHex(g1)}${toHex(b1)}`;
}

/** Boosts saturation & luminance from the active cover palette so the support CTA reads clearly on #0c0c10. */
function buildVividSupportAccent(palette: [string, string, string]): string {
  const parsed = palette
    .map((c) => hexToHsl(c))
    .filter((v): v is [number, number, number] => v !== null);
  if (parsed.length === 0) return "#d8dde8";

  // Prefer primary palette[0] when chromatic; otherwise pick the most vivid cover accent
  let best = parsed[0];
  if (best[1] < 0.14) {
    for (const cand of parsed) {
      if (cand[1] > best[1]) best = cand;
    }
  }
  const [h, s, l] = best;
  if (s < 0.08) {
    // Pure B&W artwork: crisp luminous silver-white tint
    return "#d8dde8";
  }
  const vividS = Math.min(0.94, Math.max(0.7, s * 1.42 + 0.16));
  const vividL = Math.min(0.66, Math.max(0.54, l * 0.52 + 0.34));
  return hslToHex(h, vividS, vividL);
}

function LiquidRippleIcon({ size = 13.5 }: { size?: number }) {
  // Pure circular concentric ripple: solid center dot + 2 evenly spaced dashed rings
  // Exact invariant radial gap = 3.275 units between center dot -> inner ring -> outer ring
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="1.8" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="5.9" strokeDasharray="3.0 3.18" />
      <circle cx="12" cy="12" r="10.825" strokeDasharray="3.3 3.5" strokeOpacity="0.72" />
    </svg>
  );
}

function SpotifyOutlineIcon({ size = 13.5 }: { size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.0"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9.5" />
      <path d="M7.6 9.9c2.9-.85 6.4-.65 9.1.75" />
      <path d="M8.5 13.1c2.35-.65 5.15-.48 7.35.68" />
      <path d="M9.4 16.1c1.85-.46 4.0-.32 5.75.56" />
    </svg>
  );
}

export function TrayMenuCard({
  menu,
  palette,
  isPlaying,
  liquidEnabled,
  byokConnected,
  updateState,
  onClose,
  onToggleIsland,
  onResetPosition,
  onToggleSpotifyOnly,
  onToggleLiquid,
  onSelectLocale,
  onConnectSpotify,
  onDisconnectByok,
  onCheckUpdate,
  onStartUpdate,
  onCancelUpdate,
  onApplyRestart,
  onOpenSupport,
  onQuit,
}: TrayMenuCardProps) {
  const locale = useLocale();
  const localePref = useLocalePref();
  const openedAtRef = useRef(0);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [supportExpanded, setSupportExpanded] = useState(false);
  const [confirmUpdate, setConfirmUpdate] = useState(false);
  const [restartDeferred, setRestartDeferred] = useState(false);
  const confirmTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!menu.open) {
      setConfirmDisconnect(false);
      setSupportExpanded(false);
      setConfirmUpdate(false);
      if (confirmTimerRef.current !== null) {
        window.clearTimeout(confirmTimerRef.current);
        confirmTimerRef.current = null;
      }
      return;
    }
    openedAtRef.current = performance.now();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const onBlur = () => {
      // Ignore spurious Windows taskbar focus handoff right after tray right-click
      if (performance.now() - openedAtRef.current < 260) return;
      onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("blur", onBlur);
      if (confirmTimerRef.current !== null) {
        window.clearTimeout(confirmTimerRef.current);
        confirmTimerRef.current = null;
      }
    };
  }, [menu.open, onClose]);

  useEffect(() => {
    if (updateState.phase !== "available") {
      setConfirmUpdate(false);
    }
    if (updateState.phase === "ready") {
      setRestartDeferred(false);
    }
  }, [updateState.phase]);

  const vw = typeof window !== "undefined" ? window.innerWidth : 1920;
  const vh = typeof window !== "undefined" ? window.innerHeight : 1080;

  // Anchor smoothly above/near the system tray icon; bottom-anchor when near taskbar so expanding
  // the dual support channel drawer grows upward smoothly with zero vertical jump or clipping
  const nearBottom = menu.y > vh * 0.55 || menu.y <= 0;
  const anchorX = menu.x > 0 ? menu.x - CARD_WIDTH + 22 : vw - CARD_WIDTH - EDGE_PAD;
  const left = Math.max(EDGE_PAD, Math.min(vw - CARD_WIDTH - EDGE_PAD, anchorX));
  const anchorBottomY = menu.y > 0 ? Math.min(vh - EDGE_PAD, menu.y) : vh - EDGE_PAD;
  const bottom = Math.max(EDGE_PAD, vh - anchorBottomY);
  const top = Math.max(EDGE_PAD, Math.min(vh - 430 - EDGE_PAD, menu.y + 8));

  const accent = palette[0] || "#c4c9d6";
  const supportAccent = buildVividSupportAccent(palette);

  return (
    <AnimatePresence>
      {menu.open && (
        <div
          className="tray-menu-backdrop"
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) {
              onClose();
            }
          }}
          onContextMenu={(e) => {
            e.preventDefault();
            if (e.target === e.currentTarget) {
              onClose();
            }
          }}
        >
          <motion.div
            className="tray-menu-card"
            role="menu"
            style={
              {
                left,
                top: nearBottom ? undefined : top,
                bottom: nearBottom ? bottom : undefined,
                width: CARD_WIDTH,
                transformOrigin: nearBottom ? "bottom right" : "top right",
                "--tray-accent": accent,
                "--tray-support-accent": supportAccent,
              } as React.CSSProperties
            }
            initial={{ opacity: 0, scale: 0.93, y: nearBottom ? 10 : -10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: nearBottom ? 6 : -6 }}
            transition={{
              type: "spring",
              stiffness: 430,
              damping: 32,
              mass: 0.72,
            }}
            onPointerDown={(e) => e.stopPropagation()}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              const btn = (e.target as HTMLElement | null)?.closest("button");
              if (btn && !btn.disabled) {
                btn.click();
              }
            }}
          >
            <div className="tray-menu-glow" aria-hidden="true" />
            <div className="tray-menu-grain" aria-hidden="true" />

            <div className="tray-menu-inner">
              <div className="tray-menu-header">
                <div className="tray-brand-row" aria-label="CYMIC">
                  <svg
                    viewBox="8.1 7.6 42.3 48.8"
                    fill="none"
                    className="tray-brand-mark"
                    aria-hidden="true"
                  >
                    <path
                      d="M47 18C43 13 37.5 11 31 11C19.5 11 11.5 20 11.5 32C11.5 44 19.5 53 31 53C37.5 53 43 51 47 46"
                      stroke="currentColor"
                      strokeWidth="6.4"
                      strokeLinecap="round"
                    />
                    <path
                      d="M40 25.5A10 10 0 1 0 40 38.5"
                      stroke="currentColor"
                      strokeOpacity="0.46"
                      strokeWidth="5.4"
                      strokeLinecap="round"
                    />
                    <circle
                      cx="33"
                      cy="32"
                      r="4.5"
                      fill={isPlaying ? accent : "currentColor"}
                    />
                  </svg>
                  <span className="tray-brand-name">YMIC</span>
                </div>
                <span className="tray-version-tag">v{__APP_VERSION__}</span>
              </div>

              <div className="tray-menu-divider" />

              <button
                type="button"
                className="tray-menu-item"
                role="menuitem"
                onClick={() => {
                  onToggleIsland();
                }}
              >
                <span className="tray-item-left">
                  <Eye size={13.5} strokeWidth={2.1} />
                  <span>{t("trayShowIsland", locale)}</span>
                </span>
                <span className={`tray-pill-switch ${menu.islandVisible ? "is-on" : ""}`}>
                  <span className="tray-pill-knob" />
                </span>
              </button>

              <button
                type="button"
                className="tray-menu-item"
                role="menuitem"
                onClick={() => {
                  onResetPosition();
                  onClose();
                }}
              >
                <span className="tray-item-left">
                  <RotateCcw size={13.5} strokeWidth={2.1} />
                  <span>{t("trayResetPos", locale)}</span>
                </span>
              </button>

              <button
                type="button"
                className="tray-menu-item"
                role="menuitemcheckbox"
                aria-checked={menu.spotifyOnly}
                onClick={onToggleSpotifyOnly}
              >
                <span className="tray-item-left">
                  <SpotifyOutlineIcon size={13.5} />
                  <span>{t("traySpotifyOnly", locale)}</span>
                </span>
                <span className={`tray-pill-switch ${menu.spotifyOnly ? "is-on" : ""}`}>
                  <span className="tray-pill-knob" />
                </span>
              </button>

              <button
                type="button"
                className="tray-menu-item"
                role="menuitemcheckbox"
                aria-checked={liquidEnabled}
                onClick={onToggleLiquid}
              >
                <span className="tray-item-left">
                  <LiquidRippleIcon size={13.5} />
                  <span>{t("trayLiquidEffect", locale)}</span>
                </span>
                <span className={`tray-pill-switch ${liquidEnabled ? "is-on" : ""}`}>
                  <span className="tray-pill-knob" />
                </span>
              </button>

              <div className="tray-lang-row">
                <span className="tray-item-left tray-lang-label">
                  <Globe size={13.5} strokeWidth={2.1} />
                  <span>{t("trayLanguage", locale)}</span>
                </span>
                <div className="tray-lang-seg" role="group">
                  {(
                    [
                      { id: "auto", label: t("trayLangAuto", locale) },
                      { id: "zh-CN", label: "中" },
                      { id: "en", label: "EN" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={`tray-lang-btn ${localePref === opt.id ? "is-active" : ""}`}
                      onClick={() => onSelectLocale(opt.id)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {byokConnected ? (
                <button
                  type="button"
                  className={`tray-menu-item tray-disconnect-item ${confirmDisconnect ? "tray-item-danger-armed" : ""}`}
                  role="menuitem"
                  onClick={() => {
                    if (!confirmDisconnect) {
                      setConfirmDisconnect(true);
                      if (confirmTimerRef.current !== null) {
                        window.clearTimeout(confirmTimerRef.current);
                      }
                      confirmTimerRef.current = window.setTimeout(() => {
                        setConfirmDisconnect(false);
                        confirmTimerRef.current = null;
                      }, 3500);
                      return;
                    }
                    setConfirmDisconnect(false);
                    onDisconnectByok();
                    onClose();
                  }}
                >
                  <span className="tray-item-left">
                    <Unlink size={13.5} strokeWidth={2.05} />
                    <span className="tray-cross-dissolve">
                      <span className={`tray-cross-layer ${confirmDisconnect ? "is-out" : "is-in"}`}>
                        {t("trayDisconnectSpotify", locale)}
                      </span>
                      <span className={`tray-cross-layer ${confirmDisconnect ? "is-in" : "is-out"}`}>
                        {t("trayConfirmDisconnect", locale)}
                      </span>
                    </span>
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  className="tray-menu-item"
                  role="menuitem"
                  onClick={() => {
                    onConnectSpotify();
                    onClose();
                  }}
                >
                  <span className="tray-item-left">
                    <Link2 size={13.5} strokeWidth={2.05} />
                    <span>{t("trayConnectSpotify", locale)}</span>
                  </span>
                </button>
              )}

              {updateState.phase === "downloading" || updateState.phase === "verifying" ? (
                <div
                  className="tray-update-progress-row"
                  role="progressbar"
                  aria-valuenow={updateState.percent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className="tray-update-fill"
                    style={{ width: `${Math.max(2, Math.min(100, updateState.percent))}%` }}
                    aria-hidden="true"
                  />
                  <span className="tray-update-progress-content">
                    <span className="tray-item-left">
                      <Download size={13.5} strokeWidth={2.05} />
                      <span>{t("trayUpdating", locale)}</span>
                    </span>
                    <span className="tray-update-progress-right">
                      <span className="tray-update-pct">{updateState.percent}%</span>
                      {updateState.phase === "downloading" && (
                        <button
                          type="button"
                          className="tray-update-cancel-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            onCancelUpdate();
                          }}
                          title={t("trayCancelUpdate", locale)}
                          aria-label={t("trayCancelUpdate", locale)}
                        >
                          <X size={11.5} strokeWidth={2.2} />
                        </button>
                      )}
                    </span>
                  </span>
                </div>
              ) : updateState.phase === "ready" && !restartDeferred ? (
                <div className="tray-update-inline-row is-ready" role="menuitem">
                  <span className="tray-update-inline-label">
                    {t("trayRestartPrompt", locale)}
                  </span>
                  <span className="tray-update-inline-actions">
                    <button
                      type="button"
                      className="tray-inline-btn is-primary"
                      onClick={onApplyRestart}
                    >
                      {t("trayRestartNow", locale)}
                    </button>
                    <button
                      type="button"
                      className="tray-inline-btn"
                      onClick={() => setRestartDeferred(true)}
                    >
                      {t("trayRestartLater", locale)}
                    </button>
                  </span>
                </div>
              ) : updateState.phase === "ready" && restartDeferred ? (
                <button
                  type="button"
                  className="tray-menu-item tray-update-available"
                  role="menuitem"
                  onClick={() => setRestartDeferred(false)}
                >
                  <span className="tray-item-left">
                    <RotateCcw size={13.5} strokeWidth={2.05} />
                    <span>{t("trayRestartReady", locale)}</span>
                  </span>
                  <span className="tray-update-dot" aria-hidden="true" />
                </button>
              ) : updateState.phase === "available" && confirmUpdate ? (
                <div className="tray-update-inline-row" role="menuitem">
                  <span className="tray-update-inline-label">
                    {`${t("trayUpdateConfirmPrefix", locale)}v${updateState.latestVersion ?? ""}${locale === "zh-CN" ? "？" : "?"}`}
                  </span>
                  <span className="tray-update-inline-actions">
                    <button
                      type="button"
                      className="tray-inline-btn is-primary"
                      onClick={() => {
                        setConfirmUpdate(false);
                        onStartUpdate();
                      }}
                    >
                      {t("trayUpdateYes", locale)}
                    </button>
                    <button
                      type="button"
                      className="tray-inline-btn"
                      onClick={() => setConfirmUpdate(false)}
                    >
                      {t("trayUpdateNo", locale)}
                    </button>
                  </span>
                </div>
              ) : updateState.phase === "available" ? (
                <button
                  type="button"
                  className="tray-menu-item tray-update-available"
                  role="menuitem"
                  onClick={() => setConfirmUpdate(true)}
                >
                  <span className="tray-item-left">
                    <Download size={13.5} strokeWidth={2.05} />
                    <span>
                      {`${t("trayUpdateFoundPrefix", locale)}v${updateState.latestVersion ?? ""}`}
                    </span>
                  </span>
                  <span className="tray-update-badge">{t("trayUpdateAction", locale)}</span>
                </button>
              ) : (
                <button
                  type="button"
                  className={`tray-menu-item ${updateState.phase === "error" ? "tray-update-error" : ""}`}
                  role="menuitem"
                  disabled={updateState.phase === "checking"}
                  onClick={onCheckUpdate}
                >
                  <span className="tray-item-left">
                    {updateState.phase === "up_to_date" ? (
                      <Check size={13.5} strokeWidth={2.15} />
                    ) : (
                      <RefreshCw
                        size={13.5}
                        strokeWidth={2.05}
                        className={updateState.phase === "checking" ? "tray-spin" : undefined}
                      />
                    )}
                    <span>
                      {updateState.phase === "checking"
                        ? t("trayCheckingUpdate", locale)
                        : updateState.phase === "up_to_date"
                          ? t("trayUpToDate", locale)
                          : updateState.phase === "error"
                            ? t("trayUpdateFailed", locale)
                            : t("trayCheckUpdate", locale)}
                    </span>
                  </span>
                </button>
              )}

              <button
                type="button"
                className={`tray-menu-item tray-support-item ${supportExpanded ? "is-open" : ""}`}
                role="menuitem"
                aria-expanded={supportExpanded}
                onClick={() => setSupportExpanded((v) => !v)}
              >
                <span className="tray-item-left">
                  <Coffee size={13.5} strokeWidth={2.05} />
                  <span>{t("trayBuyCoffee", locale)}</span>
                </span>
                <ChevronDown
                  size={12}
                  strokeWidth={2.1}
                  className={`tray-support-chevron ${supportExpanded ? "is-open" : ""}`}
                  aria-hidden="true"
                />
              </button>

              <div className={`tray-support-drawer ${supportExpanded ? "is-open" : ""}`}>
                <div className="tray-support-drawer-inner">
                  <button
                    type="button"
                    className="tray-menu-item tray-support-subitem"
                    role="menuitem"
                    tabIndex={supportExpanded ? 0 : -1}
                    onClick={() => {
                      onOpenSupport("kofi");
                      onClose();
                    }}
                  >
                    <span className="tray-support-sub-name">{t("traySupportKofi", locale)}</span>
                    <span className="tray-support-sub-right">
                      <span className="tray-support-sub-hint">{t("traySupportKofiHint", locale)}</span>
                      <ArrowUpRight size={11} strokeWidth={2} className="tray-support-ext" aria-hidden="true" />
                    </span>
                  </button>
                  <button
                    type="button"
                    className="tray-menu-item tray-support-subitem"
                    role="menuitem"
                    tabIndex={supportExpanded ? 0 : -1}
                    onClick={() => {
                      onOpenSupport("afdian");
                      onClose();
                    }}
                  >
                    <span className="tray-support-sub-name">{t("traySupportAfdian", locale)}</span>
                    <span className="tray-support-sub-right">
                      <span className="tray-support-sub-hint">{t("traySupportAfdianHint", locale)}</span>
                      <ArrowUpRight size={11} strokeWidth={2} className="tray-support-ext" aria-hidden="true" />
                    </span>
                  </button>
                </div>
              </div>

              <div className="tray-menu-divider" />

              <button
                type="button"
                className="tray-menu-item tray-item-quit"
                role="menuitem"
                onClick={onQuit}
              >
                <span className="tray-item-left">
                  <Power size={13.5} strokeWidth={2.1} />
                  <span>{t("trayQuit", locale)}</span>
                </span>
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
