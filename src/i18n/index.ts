import { useEffect, useState } from "react";

export type LocalePref = "auto" | "zh-CN" | "en";
export type ResolvedLocale = "zh-CN" | "en";

const LOCALE_STORAGE_KEY = "pulse_island_locale_v1";

export function loadLocalePref(): LocalePref {
  try {
    const v = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    if (v === "auto" || v === "zh-CN" || v === "en") return v;
  } catch {
    // ignore
  }
  return "auto";
}

export function saveLocalePref(pref: LocalePref): void {
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, pref);
  } catch {
    // ignore
  }
}

export function resolveLocale(pref: LocalePref): ResolvedLocale {
  if (pref === "zh-CN" || pref === "en") return pref;
  const sys =
    (typeof navigator !== "undefined" && (navigator.language || navigator.languages?.[0])) ||
    "zh-CN";
  return sys.toLowerCase().startsWith("zh") ? "zh-CN" : "en";
}

const DICT = {
  "zh-CN": {
    waitingTitle: "等待播放",
    waitingSub: "启动 Spotify 中",
    lyrics: "歌词",
    queue: "队列",
    playlists: "曲库",
    likedSongs: "已点赞",
    devices: "设备",
    addToPlaylist: "加入歌单",
    recentHistory: "最近",
    topTracks: "热门",
    albumsAndSingles: "专辑",
    searchTracksTitle: "歌曲",
    searchArtistsTitle: "歌手",
    searchAlbumsTitle: "专辑",
    localTag: "本地",
    tracksUnit: "首",
    loadingLyrics: "加载歌词...",
    instrumentalNoLyrics: "纯音乐",
    noLyrics: "暂无歌词",
    loading: "加载中...",
    emptyQueue: "暂无队列",
    emptyRecent: "暂无播放记录",
    recentNeedReauth: "请断开重连以查看云端记录",
    loadingTracks: "加载中...",
    emptyPlaylistTracks: "暂无曲目",
    connectInPlaylistsHint: "填入 Spotify Client ID，解锁队列、歌单与设备控制",
    connectInQueueHint: "请先连接 Spotify Client ID",
    loadingPlaylists: "加载中...",
    emptyPlaylists: "暂无歌单",
    emptyWritablePlaylists: "暂无可写歌单",
    scanningDevices: "扫描设备...",
    noDevices: "无在线设备",
    loadingArtist: "正在加载歌手信息...",
    noArtist: "暂无歌手信息",
    loadingAlbum: "正在加载专辑信息...",
    noAlbum: "暂无专辑信息",
    newPlaylistName: "歌单名称",
    newPlaylistDesc: "简介（可选）",
    searchPlaylistPlaceholder: "搜索歌名、歌手、专辑...",
    searchCatalogPlaceholder: "搜索歌曲、歌手、专辑...",
    playlistLinkPlaceholder: "粘贴 Spotify 歌单链接或 URI...",
    playlistShortcutsTitle: "快捷入口",
    playlistShortcutTag: "快捷播放",
    playlistShortcutAddedToast: "已添加快捷歌单",
    playlistShortcutInvalidToast: "无法识别歌单链接",
    playlistShortcutRemovedToast: "已移除快捷入口",
    editorialTracksHint: "该推荐歌单受官方接口限制无法读取曲目，点击右上角播放可在队列查看",
    confirmDisconnectMsg: "断开 Spotify 连接？",
    confirmRemoveShortcutMsg: "移除快捷歌单？",
    confirmRemoveLibraryPlaylistMsg: "移出该歌单？",
    confirmRemoveTrackMsg: "移出该歌曲？",
    confirmCancel: "取消",
    confirmOk: "确认",
    scaleResetToast: "已重置为 100%",
    searchingCatalog: "搜索中...",
    noMatchingTracks: "无匹配结果",
    menuAddToPlaylist: "加入歌单",
    menuRemoveFromPlaylist: "移出歌单",
    menuSaveToLibrary: "添加到曲库",
    menuRemoveShortcut: "移出曲库",
    menuEditPlaylist: "编辑歌单",
    menuRemoveFromLibrary: "移出曲库",
    menuViewArtist: "查看歌手",
    menuViewAlbum: "查看专辑",
    refreshDevices: "刷新设备",
    refreshPlaylists: "刷新曲库",
    savedToLibraryToast: "已添加到曲库",
    playlistUpdatedToast: "歌单已更新",
    playlistRemovedFromLibraryToast: "已移出曲库",
    backLabel: "返回",
    removedFromPlaylistToast: "已移出",
    localUnsupportedToast: "本地曲目请在 Spotify 中播放",
    wakingSpotifyToast: "正在唤醒 Spotify...",
    wakingSpotifyPlayToast: "正在唤醒 Spotify...",
    byokConnectedToast: "已连接 Spotify",
    byokDisconnectedToast: "已断开连接",
    switchedDevicePrefix: "已切至 ",
    addedToPlaylistPrefix: "已加入「",
    addedToPlaylistSuffix: "」",
    createdPlaylistPrefix: "已新建「",
    createdPlaylistWithTrackPrefix: "已新建「",
    createdPlaylistWithTrackSuffix: "」并加入",
    enterPlaylistNameToast: "请输入歌单名称",
    needByokLikeToast: "请先在歌单页连接 Spotify",
    needByokArtistToast: "请先连接 Spotify",
    needByokAlbumToast: "请先连接 Spotify",
    needByokPlaylistsToast: "请先连接 Spotify",
    needByokDevicesToast: "请先连接 Spotify",
    needByokGeneralToast: "请先连接 Spotify",
    missingArtistIdToast: "无歌手信息",
    missingAlbumIdToast: "无专辑信息",
    missingTrackUriToast: "无曲目信息",
    tauriOnlyPkceToast: "请在客户端中授权",
    trayShowIsland: "显示浮岛",
    trayHideIsland: "隐藏浮岛",
    trayResetPos: "重置位置",
    traySpotifyOnly: "仅 Spotify",
    trayLiquidEffect: "液态涟漪",
    trayLanguage: "语言",
    trayLangAuto: "自动",
    trayConnectSpotify: "连接 Spotify",
    trayDisconnectSpotify: "断开 Spotify",
    trayConfirmDisconnect: "再次点击确认断开",
    trayBuyCoffee: "请作者喝杯咖啡",
    traySupportKofi: "Ko-fi",
    traySupportKofiHint: "PayPal",
    traySupportAfdian: "爱发电",
    traySupportAfdianHint: "微信 / 支付宝",
    trayQuit: "退出",
  },
  en: {
    waitingTitle: "Waiting...",
    waitingSub: "Starting Spotify",
    lyrics: "Lyrics",
    queue: "Queue",
    playlists: "Library",
    likedSongs: "Liked",
    devices: "Devices",
    addToPlaylist: "Add to Playlist",
    recentHistory: "Recent",
    topTracks: "Top Tracks",
    albumsAndSingles: "Albums",
    searchTracksTitle: "Tracks",
    searchArtistsTitle: "Artists",
    searchAlbumsTitle: "Albums",
    localTag: "Local",
    tracksUnit: "tracks",
    loadingLyrics: "Loading lyrics...",
    instrumentalNoLyrics: "Instrumental",
    noLyrics: "No lyrics",
    loading: "Loading...",
    emptyQueue: "Empty queue",
    emptyRecent: "No recent tracks",
    recentNeedReauth: "Reconnect Spotify to view cloud history",
    loadingTracks: "Loading...",
    emptyPlaylistTracks: "No playable tracks",
    connectInPlaylistsHint:
      "Enter Spotify Client ID (PKCE) to unlock Queue, Playlists & Devices.",
    connectInQueueHint: "Connect Spotify Client ID first",
    loadingPlaylists: "Loading...",
    emptyPlaylists: "No playlists",
    emptyWritablePlaylists: "No writable playlists",
    scanningDevices: "Scanning...",
    noDevices: "No active devices",
    loadingArtist: "Loading artist...",
    noArtist: "Artist unavailable",
    loadingAlbum: "Loading album...",
    noAlbum: "Album unavailable",
    newPlaylistName: "Playlist name",
    newPlaylistDesc: "Description (optional)",
    searchPlaylistPlaceholder: "Search tracks, artists, albums...",
    searchCatalogPlaceholder: "Search tracks, artists, albums...",
    playlistLinkPlaceholder: "Paste Spotify playlist URL or URI...",
    playlistShortcutsTitle: "Shortcuts",
    playlistShortcutTag: "Quick Play",
    playlistShortcutAddedToast: "Shortcut added",
    playlistShortcutInvalidToast: "Invalid playlist link",
    playlistShortcutRemovedToast: "Shortcut removed",
    editorialTracksHint: "Personalized tracklist restricted by API. Click Play above and view in Queue.",
    confirmDisconnectMsg: "Disconnect Spotify?",
    confirmRemoveShortcutMsg: "Remove shortcut?",
    confirmRemoveLibraryPlaylistMsg: "Remove from Library?",
    confirmRemoveTrackMsg: "Remove from playlist?",
    confirmCancel: "Cancel",
    confirmOk: "Confirm",
    scaleResetToast: "Reset to 100%",
    searchingCatalog: "Searching...",
    noMatchingTracks: "No matches",
    menuAddToPlaylist: "Add to Playlist",
    menuRemoveFromPlaylist: "Remove from Playlist",
    menuSaveToLibrary: "Save to Library",
    menuRemoveShortcut: "Remove Shortcut",
    menuEditPlaylist: "Edit Playlist",
    menuRemoveFromLibrary: "Remove from Library",
    menuViewArtist: "View Artist",
    menuViewAlbum: "View Album",
    refreshDevices: "Refresh Devices",
    refreshPlaylists: "Refresh Library",
    savedToLibraryToast: "Saved to Library",
    playlistUpdatedToast: "Playlist updated",
    playlistRemovedFromLibraryToast: "Removed from Library",
    backLabel: "Back",
    removedFromPlaylistToast: "Removed",
    localUnsupportedToast: "Play local files directly in Spotify",
    wakingSpotifyToast: "Waking Spotify...",
    wakingSpotifyPlayToast: "Waking Spotify...",
    byokConnectedToast: "Spotify connected",
    byokDisconnectedToast: "Spotify disconnected",
    switchedDevicePrefix: "Switched to ",
    addedToPlaylistPrefix: "Added to \"",
    addedToPlaylistSuffix: "\"",
    createdPlaylistPrefix: "Created \"",
    createdPlaylistWithTrackPrefix: "Created \"",
    createdPlaylistWithTrackSuffix: "\" & added",
    enterPlaylistNameToast: "Enter a playlist name",
    needByokLikeToast: "Connect Spotify in Playlists first",
    needByokArtistToast: "Connect Spotify first",
    needByokAlbumToast: "Connect Spotify first",
    needByokPlaylistsToast: "Connect Spotify first",
    needByokDevicesToast: "Connect Spotify first",
    needByokGeneralToast: "Connect Spotify first",
    missingArtistIdToast: "Artist ID unavailable",
    missingAlbumIdToast: "Album ID unavailable",
    missingTrackUriToast: "Track URI unavailable",
    tauriOnlyPkceToast: "Authorize inside the desktop app",
    trayShowIsland: "Show Island",
    trayHideIsland: "Hide Island",
    trayResetPos: "Reset Position",
    traySpotifyOnly: "Spotify Only",
    trayLiquidEffect: "Liquid Ripple",
    trayLanguage: "Language",
    trayLangAuto: "Auto",
    trayConnectSpotify: "Connect Spotify",
    trayDisconnectSpotify: "Disconnect Spotify",
    trayConfirmDisconnect: "Click again to confirm",
    trayBuyCoffee: "Buy Me a Coffee",
    traySupportKofi: "Ko-fi",
    traySupportKofiHint: "PayPal",
    traySupportAfdian: "Afdian",
    traySupportAfdianHint: "WeChat / Alipay",
    trayQuit: "Quit",
  },
} as const;

export type I18nKey = keyof (typeof DICT)["zh-CN"];

// Module-level store so both React components & non-React callbacks read the exact active locale
let currentPref: LocalePref = loadLocalePref();
let currentLocale: ResolvedLocale = resolveLocale(currentPref);
const listeners = new Set<() => void>();

export function getResolvedLocale(): ResolvedLocale {
  return currentLocale;
}

export function getLocalePref(): LocalePref {
  return currentPref;
}

export function useLocalePref(): LocalePref {
  const [pref, setPref] = useState<LocalePref>(currentPref);
  useEffect(() => {
    const sync = () => setPref(currentPref);
    listeners.add(sync);
    return () => {
      listeners.delete(sync);
    };
  }, []);
  return pref;
}

export function t(key: I18nKey, locale: ResolvedLocale = currentLocale): string {
  return DICT[locale][key];
}

export function formatTrackCount(count: number, locale: ResolvedLocale = currentLocale): string {
  return locale === "zh-CN" ? `${count} 首` : `${count} ${count === 1 ? "track" : "tracks"}`;
}

export function formatDeviceType(
  deviceType: string,
  locale: ResolvedLocale = currentLocale
): string {
  const raw = (deviceType || "").trim();
  const key = raw.toLowerCase();
  if (locale === "zh-CN") {
    switch (key) {
      case "computer":
        return "电脑";
      case "smartphone":
        return "手机";
      case "speaker":
        return "音箱";
      case "tablet":
        return "平板";
      case "tv":
        return "电视";
      case "avr":
      case "stb":
        return "音响设备";
      case "gameconsole":
      case "game_console":
        return "游戏主机";
      case "castvideo":
      case "castaudio":
      case "cast_video":
      case "cast_audio":
        return "投屏设备";
      case "automobile":
        return "车载设备";
      default:
        return raw || "设备";
    }
  }
  switch (key) {
    case "gameconsole":
    case "game_console":
      return "Game Console";
    case "castvideo":
    case "cast_video":
      return "Cast Video";
    case "castaudio":
    case "cast_audio":
      return "Cast Audio";
    case "avr":
      return "AV Receiver";
    case "stb":
      return "Set-Top Box";
    default:
      return raw || "Device";
  }
}

export function setAppLocalePref(pref: LocalePref): ResolvedLocale {
  currentPref = pref;
  saveLocalePref(pref);
  currentLocale = resolveLocale(pref);
  listeners.forEach((fn) => fn());
  return currentLocale;
}

export function useLocale(): ResolvedLocale {
  const [loc, setLoc] = useState<ResolvedLocale>(currentLocale);

  useEffect(() => {
    const sync = () => setLoc(currentLocale);
    listeners.add(sync);
    const onLangChange = () => {
      if (currentPref === "auto") {
        currentLocale = resolveLocale("auto");
        listeners.forEach((fn) => fn());
      }
    };
    window.addEventListener("languagechange", onLangChange);
    return () => {
      listeners.delete(sync);
      window.removeEventListener("languagechange", onLangChange);
    };
  }, []);

  return loc;
}
