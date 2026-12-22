import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const host = process.env.TAURI_DEV_HOST;

function readAppVersion(): string {
  for (const rel of ["./src-tauri/tauri.conf.json", "./package.json"]) {
    try {
      const parsed = JSON.parse(readFileSync(new URL(rel, import.meta.url), "utf-8"));
      if (typeof parsed?.version === "string" && parsed.version.trim()) {
        return parsed.version.trim();
      }
    } catch {
      // try next source
    }
  }
  return "1.0.11";
}

export default defineConfig({
  plugins: [react()],
  define: {
    __APP_VERSION__: JSON.stringify(readAppVersion()),
  },
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
          overlay: false,
        }
      : {
          overlay: false,
        },
    watch: {
      ignored: ["**/src-tauri/**"],
    },
  },
});
