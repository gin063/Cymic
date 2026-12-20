import { useCallback, useEffect, useState } from "react";
import { useMediaBridge } from "./bridge/mediaBridge";
import { DynamicIsland } from "./components/DynamicIsland";
import { PreviewStage } from "./components/PreviewStage";
import { TrayMenuCard, type TrayMenuState } from "./components/TrayMenuCard";
import type { LocalePref } from "./i18n";
import type { IslandMode, SpectrumStyle, StageBackdrop } from "./types/media";

const SPECTRUM_ORDER: SpectrumStyle[] = ["caps", "matrix", "needles"];
const LIQUID_STORAGE_KEY = "cymic_liquid_effect_v2";

function loadLiquidEnabled(): boolean {
  try {
    const v = window.localStorage.getItem(LIQUID_STORAGE_KEY);
    if (v === "1" || v === "true") return true;
  } catch {
    // ignore
  }
  return false;
}

const CLOSED_TRAY_MENU: TrayMenuState = {
  open: false,
  x: 0,
  y: 0,
  islandVisible: true,
  spotifyOnly: true,
};

export function App() {
  const bridge = useMediaBridge();
  const [backdrop, setBackdrop] = useState<StageBackdrop>("dark-desktop");
  const [forcedMode, setForcedMode] = useState<IslandMode | null>(null);
  const [spectrumStyle, setSpectrumStyle] = useState<SpectrumStyle>("caps");
  const [islandVisible, setIslandVisible] = useState<boolean>(true);
  const [liquidEnabled, setLiquidEnabled] = useState<boolean>(loadLiquidEnabled);
  const [trayMenu, setTrayMenu] = useState<TrayMenuState>(CLOSED_TRAY_MENU);
  const [connectSpotifyTick, setConnectSpotifyTick] = useState(0);

  useEffect(() => {
    document.documentElement.classList.toggle("tauri-runtime", bridge.isTauri);
  }, [bridge.isTauri]);

  // Listen for custom obsidian system-tray events from Rust
  useEffect(() => {
    if (!bridge.isTauri) return;
    let disposed = false;
    let unlistenMenu: (() => void) | null = null;
    let unlistenVis: (() => void) | null = null;

    void import("@tauri-apps/api/event").then(async ({ listen }) => {
      if (disposed) return;
      unlistenMenu = await listen<{
        open: boolean;
        x: number;
        y: number;
        island_visible: boolean;
        spotify_only: boolean;
      }>("app://tray-menu", (ev) => {
        setIslandVisible(ev.payload.island_visible);
        setTrayMenu({
          open: ev.payload.open,
          x: ev.payload.x,
          y: ev.payload.y,
          islandVisible: ev.payload.island_visible,
          spotifyOnly: ev.payload.spotify_only,
        });
        if (ev.payload.open) {
          void import("@tauri-apps/api/core").then(({ invoke }) =>
            invoke("tray_menu_set_open", { open: true }).catch(() => {})
          );
        }
      });
      unlistenVis = await listen<boolean>("app://set-island-vis", (ev) => {
        setIslandVisible(Boolean(ev.payload));
        setTrayMenu((cur) => ({ ...cur, islandVisible: Boolean(ev.payload) }));
      });
    });

    return () => {
      disposed = true;
      unlistenMenu?.();
      unlistenVis?.();
    };
  }, [bridge.isTauri]);

  // Permanently block native Chromium HTML5 image/link drag-out, browser context menu,
  // Tab focus roaming, and sticky button focus rings across non-input UI
  // (preserves typing, Enter/Esc, and right-click copy/paste inside <input> & <textarea>)
  useEffect(() => {
    const isTextInput = (el: EventTarget | null): boolean => {
      if (!(el instanceof HTMLElement)) return false;
      return (
        el.tagName === "INPUT" ||
        el.tagName === "TEXTAREA" ||
        el.isContentEditable
      );
    };
    const preventNativeDrag = (e: DragEvent) => {
      e.preventDefault();
    };
    const preventNativeContextMenu = (e: MouseEvent) => {
      if (isTextInput(e.target)) return;
      e.preventDefault();
    };
    const suppressNonInputFocus = (e: FocusEvent) => {
      if (isTextInput(e.target)) return;
      if (e.target instanceof HTMLElement) {
        e.target.blur();
      }
    };
    const blockTabNavigation = (e: KeyboardEvent) => {
      if (e.key === "Tab") {
        e.preventDefault();
      }
    };
    window.addEventListener("dragstart", preventNativeDrag, true);
    window.addEventListener("contextmenu", preventNativeContextMenu, true);
    window.addEventListener("focusin", suppressNonInputFocus, true);
    window.addEventListener("keydown", blockTabNavigation, true);
    return () => {
      window.removeEventListener("dragstart", preventNativeDrag, true);
      window.removeEventListener("contextmenu", preventNativeContextMenu, true);
      window.removeEventListener("focusin", suppressNonInputFocus, true);
      window.removeEventListener("keydown", blockTabNavigation, true);
    };
  }, []);

  const closeTrayMenu = useCallback(() => {
    setTrayMenu((cur) => (cur.open ? { ...cur, open: false } : cur));
    if (bridge.isTauri) {
      void import("@tauri-apps/api/core").then(({ invoke }) =>
        invoke("tray_menu_set_open", { open: false }).catch(() => {})
      );
    }
  }, [bridge.isTauri]);

  const handleTrayToggleIsland = useCallback(() => {
    if (!bridge.isTauri) return;
    void import("@tauri-apps/api/core").then(({ invoke }) =>
      invoke<boolean>("tray_action_toggle_island")
        .then((vis) => {
          setIslandVisible(vis);
          setTrayMenu((cur) => ({ ...cur, islandVisible: vis }));
        })
        .catch(() => {})
    );
  }, [bridge.isTauri]);

  const handleTrayResetPos = useCallback(() => {
    if (!bridge.isTauri) return;
    void import("@tauri-apps/api/core").then(({ invoke }) =>
      invoke("tray_action_reset_position").catch(() => {})
    );
  }, [bridge.isTauri]);

  const handleTrayToggleSpotifyOnly = useCallback(() => {
    if (!bridge.isTauri) return;
    void import("@tauri-apps/api/core").then(({ invoke }) =>
      invoke<boolean>("tray_action_toggle_spotify_only")
        .then((next) => {
          setTrayMenu((cur) => ({ ...cur, spotifyOnly: next }));
        })
        .catch(() => {})
    );
  }, [bridge.isTauri]);

  const handleTrayToggleLiquid = useCallback(() => {
    setLiquidEnabled((cur) => {
      const next = !cur;
      try {
        window.localStorage.setItem(LIQUID_STORAGE_KEY, next ? "1" : "0");
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const handleTraySelectLocale = useCallback(
    (pref: LocalePref) => {
      if (!bridge.isTauri) return;
      void import("@tauri-apps/api/core").then(({ invoke }) =>
        invoke("tray_action_set_locale", { pref }).catch(() => {})
      );
    },
    [bridge.isTauri]
  );

  const handleTrayOpenSupport = useCallback(
    (channel: "kofi" | "afdian") => {
      if (bridge.isTauri) {
        void import("@tauri-apps/api/core").then(({ invoke }) =>
          invoke("tray_action_open_support", { channel }).catch(() => {})
        );
        return;
      }
      const url =
        channel === "afdian"
          ? "https://afdian.com/a/gin063"
          : "https://ko-fi.com/gin063";
      window.open(url, "_blank", "noopener,noreferrer");
    },
    [bridge.isTauri]
  );

  const handleTrayQuit = useCallback(() => {
    if (!bridge.isTauri) return;
    void import("@tauri-apps/api/core").then(({ invoke }) =>
      invoke("tray_action_quit").catch(() => {})
    );
  }, [bridge.isTauri]);

  const handleTrayConnectSpotify = useCallback(() => {
    if (bridge.isTauri && !islandVisible) {
      void import("@tauri-apps/api/core").then(({ invoke }) =>
        invoke<boolean>("tray_action_toggle_island")
          .then((vis) => {
            setIslandVisible(vis);
            setTrayMenu((cur) => ({ ...cur, islandVisible: vis }));
          })
          .catch(() => {})
      );
    }
    setConnectSpotifyTick((n) => n + 1);
  }, [bridge.isTauri, islandVisible]);

  const cycleSpectrumStyle = () => {
    setSpectrumStyle((cur) => {
      const idx = SPECTRUM_ORDER.indexOf(cur);
      return SPECTRUM_ORDER[(idx + 1) % SPECTRUM_ORDER.length];
    });
  };

  const islandNode = (
    <DynamicIsland
      isTauri={bridge.isTauri}
      visible={bridge.isTauri ? islandVisible : true}
      media={bridge.media}
      spectrumRef={bridge.spectrumRef}
      lyrics={bridge.lyrics}
      queue={bridge.queue}
      queueLoading={bridge.queueLoading}
      history={bridge.history}
      artistDetail={bridge.artistDetail}
      artistLoading={bridge.artistLoading}
      albumDetail={bridge.albumDetail}
      albumLoading={bridge.albumLoading}
      playlists={bridge.playlists}
      playlistsLoading={bridge.playlistsLoading}
      playlistDetail={bridge.playlistDetail}
      playlistDetailLoading={bridge.playlistDetailLoading}
      devices={bridge.devices}
      devicesLoading={bridge.devicesLoading}
      recentTracks={bridge.recentTracks}
      recentLoading={bridge.recentLoading}
      recentNeedsReauth={bridge.recentNeedsReauth}
      searchResults={bridge.searchResults}
      searchLoading={bridge.searchLoading}
      byokStatus={bridge.byokStatus}
      byokConnecting={bridge.byokConnecting}
      toast={bridge.toast}
      forcedMode={forcedMode}
      spectrumStyle={spectrumStyle}
      liquidEnabled={liquidEnabled}
      connectSpotifyTick={connectSpotifyTick}
      onCycleSpectrumStyle={cycleSpectrumStyle}
      onTogglePlay={bridge.togglePlay}
      onNext={bridge.nextTrack}
      onPrev={bridge.prevTrack}
      onSeek={bridge.seekTo}
      onVolumeChange={bridge.setVolume}
      onToggleMute={bridge.toggleMute}
      onToggleShuffle={bridge.toggleShuffle}
      onCycleRepeat={bridge.cycleRepeat}
      onToggleLike={bridge.toggleLike}
      onCheckTrackLiked={bridge.checkTrackLiked}
      onCheckTracksSaved={bridge.checkTracksSaved}
      onToggleTrackLike={bridge.toggleTrackLike}
      onFindTrackPlaylists={bridge.findTrackPlaylists}
      onRefreshLyrics={bridge.refreshLyrics}
      onRefreshQueue={bridge.refreshQueue}
      onLoadRecentlyPlayed={bridge.loadRecentlyPlayed}
      onSearchCatalog={bridge.searchCatalog}
      onClearSearch={bridge.clearSearch}
      onPlayQueueTrack={bridge.playQueueTrack}
      onLoadArtistDetail={bridge.loadArtistDetail}
      onLoadAlbumDetail={bridge.loadAlbumDetail}
      onLoadAlbumByTrackId={bridge.loadAlbumByTrackId}
      onLoadPlaylists={bridge.loadPlaylists}
      onLoadPlaylistDetail={bridge.loadPlaylistDetail}
      onClearPlaylistDetail={bridge.clearPlaylistDetail}
      onFollowPlaylist={bridge.followPlaylist}
      onUnfollowPlaylist={bridge.unfollowPlaylist}
      onUpdatePlaylist={bridge.updatePlaylist}
      onLoadDevices={bridge.loadDevices}
      onTransferDevice={bridge.transferDevice}
      onAddCurrentToPlaylist={bridge.addCurrentToPlaylist}
      onRemoveFromPlaylist={bridge.removeFromPlaylist}
      onCreatePlaylist={bridge.createPlaylist}
      onPlayUri={bridge.playUri}
      onPlayAlbumTrack={bridge.playAlbumTrack}
      onPlayContext={bridge.playContext}
      onConnectByok={bridge.connectByok}
      onShowToast={bridge.showToast}
      onClearToast={bridge.clearToast}
      onBoundsChange={bridge.syncIslandBounds}
    />
  );

  if (bridge.isTauri) {
    return (
      <div className="tauri-overlay-root">
        {islandNode}
        <TrayMenuCard
          menu={trayMenu}
          palette={bridge.media.palette}
          isPlaying={bridge.media.isPlaying}
          liquidEnabled={liquidEnabled}
          byokConnected={bridge.byokStatus.connected}
          onClose={closeTrayMenu}
          onToggleIsland={handleTrayToggleIsland}
          onResetPosition={handleTrayResetPos}
          onToggleSpotifyOnly={handleTrayToggleSpotifyOnly}
          onToggleLiquid={handleTrayToggleLiquid}
          onSelectLocale={handleTraySelectLocale}
          onConnectSpotify={handleTrayConnectSpotify}
          onDisconnectByok={bridge.disconnectByok}
          onOpenSupport={handleTrayOpenSupport}
          onQuit={handleTrayQuit}
        />
      </div>
    );
  }

  const previewTrayOpen =
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("tray") === "1";

  return (
    <PreviewStage
      backdrop={backdrop}
      onBackdropChange={setBackdrop}
      forcedMode={forcedMode}
      onForcedModeChange={setForcedMode}
      spectrumStyle={spectrumStyle}
      onSpectrumStyleChange={setSpectrumStyle}
      trackIndex={bridge.trackIndex}
      onSelectTrack={bridge.selectDemoTrack}
    >
      {islandNode}
      {previewTrayOpen && (
        <TrayMenuCard
          menu={{
            open: true,
            x: 420,
            y: 520,
            islandVisible: true,
            spotifyOnly: true,
          }}
          palette={bridge.media.palette}
          isPlaying={bridge.media.isPlaying}
          liquidEnabled={true}
          byokConnected={true}
          onClose={() => {}}
          onToggleIsland={() => {}}
          onResetPosition={() => {}}
          onToggleSpotifyOnly={() => {}}
          onToggleLiquid={() => {}}
          onSelectLocale={() => {}}
          onConnectSpotify={() => {}}
          onDisconnectByok={() => {}}
          onOpenSupport={handleTrayOpenSupport}
          onQuit={() => {}}
        />
      )}
    </PreviewStage>
  );
}

export default App;
