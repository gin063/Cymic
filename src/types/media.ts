export type IslandMode = "idle" | "compact" | "expanded";

export type ActiveDrawer = "none" | "lyrics" | "queue" | "playlists" | "devices" | "add_playlist";

export type SidePanelMode =
  | "none"
  | "lyrics"
  | "queue"
  | "playlists"
  | "devices"
  | "add_playlist"
  | "artist"
  | "album";

export type RepeatMode = "off" | "context" | "track";

export type SpectrumStyle = "caps" | "matrix" | "needles";

export type StageBackdrop = "dark-desktop" | "light-desktop" | "code-ide" | "studio";

export interface MediaState {
  title: string;
  artist: string;
  album: string;
  coverUrl: string;
  hdCoverUrl?: string;
  palette: [string, string, string];
  isPlaying: boolean;
  positionSec: number;
  durationSec: number;
  volume: number; // 0..1
  muted: boolean;
  shuffle: boolean;
  repeatMode: RepeatMode;
  sourceApp: string;
  trackId?: string;
  trackUri?: string;
  artistId?: string;
  albumId?: string;
  albumUri?: string;
  isLiked?: boolean;
}

export interface SpectrumFrame {
  /** 32 normalized frequency bins in [0, 1] */
  bins: number[];
  /** Smoothed low-frequency beat energy in [0, 1] */
  bassEnergy: number;
  /** Overall RMS energy in [0, 1] */
  overallEnergy: number;
}

export interface LyricLine {
  time_sec: number;
  text: string;
}

export interface LyricsState {
  loading: boolean;
  synced: boolean;
  instrumental?: boolean;
  lines: LyricLine[];
  source: string;
  trackKey: string;
}

export interface QueueTrackItem {
  id: string;
  uri?: string;
  title: string;
  artist: string;
  album: string;
  cover_url: string;
  duration_sec: number;
  is_local?: boolean;
  added_at?: string;
  playlist_position?: number | null;
}

export interface ArtistReleaseItem {
  id: string;
  uri: string;
  name: string;
  release_date: string;
  album_type: string;
  cover_url: string;
}

export interface ArtistDetail {
  id: string;
  uri: string;
  name: string;
  image_url: string;
  genres: string[];
  top_tracks: QueueTrackItem[];
  releases: ArtistReleaseItem[];
}

export interface AlbumTrackItem {
  id: string;
  uri: string;
  track_number: number;
  title: string;
  artist: string;
  duration_sec: number;
}

export interface AlbumDetail {
  id: string;
  uri: string;
  name: string;
  artist: string;
  release_date: string;
  total_tracks: number;
  cover_url: string;
  tracks: AlbumTrackItem[];
}

export interface PlaylistItem {
  id: string;
  uri: string;
  name: string;
  owner: string;
  track_count: number;
  cover_url: string;
}

export interface PlaylistDetail {
  id: string;
  uri: string;
  name: string;
  owner: string;
  cover_url: string;
  tracks: QueueTrackItem[];
}

export interface DeviceItem {
  id: string;
  name: string;
  device_type: string;
  is_active: boolean;
  volume_percent: number | null;
}

export interface ByokStatus {
  connected: boolean;
  client_id: string;
  redirect_uri: string;
}
