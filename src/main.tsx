import { Component, StrictMode, type ErrorInfo, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles/global.css";

const CRASH_RELOAD_KEY = "cymic_last_crash_reload_ms";

function emergencyReleaseOverlay(): void {
  const isTauri =
    typeof window !== "undefined" &&
    ("__TAURI_INTERNALS__" in window || "__TAURI__" in window);
  if (!isTauri) return;
  void import("@tauri-apps/api/core").then(({ invoke }) => {
    invoke("tray_menu_set_open", { open: false }).catch(() => {});
    invoke("set_island_dragging", { dragging: false }).catch(() => {});
    invoke("set_click_through", { ignore: true }).catch(() => {});
  });
}

class AppErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("[Cymic] Uncaught UI error, releasing overlay & recovering:", error, info);
    emergencyReleaseOverlay();
    try {
      const now = Date.now();
      const last = Number(window.sessionStorage.getItem(CRASH_RELOAD_KEY) || "0");
      if (now - last > 4000) {
        window.sessionStorage.setItem(CRASH_RELOAD_KEY, String(now));
        window.setTimeout(() => window.location.reload(), 120);
      }
    } catch {
      window.setTimeout(() => window.location.reload(), 120);
    }
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return null;
    }
    return this.props.children;
  }
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </StrictMode>
);
