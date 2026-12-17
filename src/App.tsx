import { useEffect, useState } from "react";
import { useMediaBridge } from "./bridge/mediaBridge";
import { DynamicIsland } from "./components/DynamicIsland";
import { PreviewStage } from "./components/PreviewStage";
import type { IslandMode, SpectrumStyle, StageBackdrop } from "./types/media";

const SPECTRUM_ORDER: SpectrumStyle[] = ["caps", "matrix", "needles"];

export function App() {
  const bridge = useMediaBridge();
  const [backdrop, setBackdrop] = useState<StageBackdrop>("dark-desktop");
  const [forcedMode, setForcedMode] = useState<IslandMode | null>(null);
  const [spectrumStyle, setSpectrumStyle] = useState<SpectrumStyle>("caps");

  useEffect(() => {
    document.documentElement.classList.toggle("tauri-runtime", bridge.isTauri);
  }, [bridge.isTauri]);

  const cycleSpectrumStyle = () => {
    setSpectrumStyle((cur) => {
      const idx = SPECTRUM_ORDER.indexOf(cur);
      return SPECTRUM_ORDER[(idx + 1) % SPECTRUM_ORDER.length];
    });
  };

  const islandNode = (
    <DynamicIsland
      media={bridge.media}
      spectrum={bridge.spectrum}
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
      byokStatus={bridge.byokStatus}
      byokConnecting={bridge.byokConnecting}
      toast={bridge.toast}
      forcedMode={forcedMode}
      spectrumStyle={spectrumStyle}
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
      onRefreshLyrics={bridge.refreshLyrics}
      onRefreshQueue={bridge.refreshQueue}
      onPlayQueueTrack={bridge.playQueueTrack}
      onLoadArtistDetail={bridge.loadArtistDetail}
      onLoadAlbumDetail={bridge.loadAlbumDetail}
      onLoadPlaylists={bridge.loadPlaylists}
      onLoadPlaylistDetail={bridge.loadPlaylistDetail}
      onClearPlaylistDetail={bridge.clearPlaylistDetail}
      onLoadDevices={bridge.loadDevices}
      onTransferDevice={bridge.transferDevice}
      onAddCurrentToPlaylist={bridge.addCurrentToPlaylist}
      onCreatePlaylist={bridge.createPlaylist}
      onPlayUri={bridge.playUri}
      onPlayAlbumTrack={bridge.playAlbumTrack}
      onPlayContext={bridge.playContext}
      onConnectByok={bridge.connectByok}
      onDisconnectByok={bridge.disconnectByok}
      onClearToast={bridge.clearToast}
      onBoundsChange={bridge.syncIslandBounds}
    />
  );

  if (bridge.isTauri) {
    return <div className="tauri-overlay-root">{islandNode}</div>;
  }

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
    </PreviewStage>
  );
}

export default App;
