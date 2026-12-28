export type IslandMode = "idle" | "compact" | "expanded";

export type DockEdge =
  | "top"
  | "top-left"
  | "top-right"
  | "bottom"
  | "bottom-left"
  | "bottom-right"
  | "left"
  | "right"
  | "free";

export type ActiveDrawer = "none" | "lyrics" | "queue" | "playlists" | "devices" | "add_playlist";

export type SidePanelMode =
  | "none"
  | "lyrics"
  | "queue"
  | "playlists"
  | "devices"
  | "add_playlist"
  | "artist"
  | "artist_releases"
  | "album";

export type RepeatMode = "off" | "context" | "track";

export type SpectrumStyle = "caps" | "matrix" | "needles";

export type StageBackdrop = "dark-desktop" | "light-desktop" | "code-ide" | "studio";

export interface SpectrumGradientSpec {
  left: string;
  right: string;
  /** Proportional split in [0.22, 0.78] — left color's share across the spectrum bars */
  split: number;
  /** True for 2-color covers (smooth junction at `split`), false for 1-color/B&W (full linear sweep) */
  isDual: boolean;
}

export interface CornerInkStyle {
  /** Exact high-contrast CSS color chosen against the pixel distribution directly beneath this corner */
  color: string;
  /** Opposing micro-halo drop-shadow for crisp separation on busy/textured corners */
  shadow: string;
  /** True when underlying pixels are high-variance clutter (e.g. Parental Advisory sticker / zebra text) */
  shield: boolean;
}

export interface CoverCornerContrast {
  topLeft: CornerInkStyle;
  topRight: CornerInkStyle;
  bottomLeft: CornerInkStyle;
}

export interface TrackArtistRef {
  id: string;
  name: string;
}

export interface MediaState {
  title: string;
  artist: string;
  album: string;
  coverUrl: string;
  hdCoverUrl?: string;
  palette: [string, string, string];
  spectrumGradient?: SpectrumGradientSpec;
  coverCorners?: CoverCornerContrast;
  /** Auto-detected slight edge-bleed scale (>= 1.025) to eliminate baked-in cover letterbox strips */
  coverFitScale?: number;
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
  artists?: TrackArtistRef[];
  albumId?: string;
  albumUri?: string;
  contextUri?: string;
  isLiked?: boolean;
  /** Active Spotify Connect device type (e.g. "Computer", "Smartphone") from /v1/me/player */
  activeDeviceType?: string;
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
  artist_id?: string;
  artists?: TrackArtistRef[];
  album: string;
  album_id?: string;
  cover_url: string;
  hd_cover_url?: string;
  duration_sec: number;
  is_local?: boolean;
  added_at?: string;
  context_uri?: string;
  playlist_position?: number | null;
}

export interface ArtistReleaseItem {
  id: string;
  uri: string;
  name: string;
  release_date: string;
  album_type: string;
  cover_url: string;
  total_tracks?: number;
}

export type ArtistReleaseGroup = "album" | "single";

export interface ArtistReleasesPage {
  items: ArtistReleaseItem[];
  total: number;
  offset: number;
  next_offset: number;
  has_more: boolean;
}

export interface ArtistReleasesState {
  artistId: string;
  group: ArtistReleaseGroup;
  items: ArtistReleaseItem[];
  total: number;
  nextOffset: number;
  hasMore: boolean;
}

export interface ArtistDetail {
  id: string;
  uri: string;
  name: string;
  image_url: string;
  genres: string[];
  monthly_listeners?: string;
  top_tracks: QueueTrackItem[];
  releases: ArtistReleaseItem[];
}

export interface AlbumTrackItem {
  id: string;
  uri: string;
  track_number: number;
  title: string;
  artist: string;
  artists?: TrackArtistRef[];
  duration_sec: number;
}

export interface AlbumDetail {
  id: string;
  uri: string;
  name: string;
  artist: string;
  artist_id?: string;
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
  is_owner?: boolean;
  description?: string;
  is_public?: boolean;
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

export interface SearchArtistItem {
  id: string;
  uri: string;
  name: string;
  image_url: string;
}

export interface SearchResultPayload {
  tracks: QueueTrackItem[];
  artists: SearchArtistItem[];
  albums: ArtistReleaseItem[];
}
