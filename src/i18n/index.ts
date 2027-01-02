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
    seeAll: "查看全部",
    showMore: "更多",
    showLess: "收起",
    allReleases: "全部发行",
    releaseTabAlbums: "专辑",
    releaseTabSingles: "单曲",
    emptyReleases: "暂无发行",
    loadMore: "加载更多",
    loadingMore: "加载中...",
    switchToList: "切换列表视图",
    switchToGrid: "切换网格视图",
    reshuffleQueue: "重新随机播放队列",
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
    wakingBuiltinToast: "正在连接内置播放器...",
    builtinNeedsReauthToast: "请断开并重新连接 Spotify，以启用免客户端内置播放",
    enableShuffleFirstToast: "请先开启随机播放",
    switchingToBuiltinToast: "正在无缝切换至内置播放...",
    switchedToBuiltinToast: "已切换至内置播放",
    switchingToDesktopToast: "正在无缝切换至 Spotify 客户端...",
    switchedToDesktopToast: "已切换至 Spotify 客户端",
    desktopClosedAutoBuiltinToast: "客户端已关闭，已自动切换至内置播放",
    byokConnectedToast: "已连接 Spotify",
    byokDisconnectedToast: "已断开连接",
    switchedDevicePrefix: "已切至 ",
    addedToPlaylistPrefix: "已加入「",
    addedToPlaylistSuffix: "」",
    createdPlaylistPrefix: "已新建「",
    createdPlaylistWithTrackPrefix: "已新建「",
    createdPlaylistWithTrackSuffix: "」并加入",
    enterPlaylistNameToast: "请输入歌单名称",
    needByokLikeToast: "请先连接 Spotify",
    needByokArtistToast: "请先连接 Spotify",
    needByokAlbumToast: "请先连接 Spotify",
    needByokPlaylistsToast: "请先连接 Spotify",
    needByokDevicesToast: "请先连接 Spotify",
    needByokGeneralToast: "请先连接 Spotify",
    missingArtistIdToast: "无歌手信息",
    missingAlbumIdToast: "无专辑信息",
    missingTrackUriToast: "无曲目信息",
    playlistFallbackName: "歌单",
    tauriOnlyPkceToast: "请在客户端中授权",
    lyricModeBeam: "流光",
    lyricModeWave: "涟漪",
    lyricModeSweep: "扫光",
    trayShowIsland: "显示浮岛",
    trayHideIsland: "隐藏浮岛",
    trayResetPos: "重置位置",
    traySpotifyOnly: "仅 Spotify",
    trayBuiltinPlayer: "内置播放",
    trayLiquidEffect: "液态涟漪",
    trayLanguage: "语言",
    trayLangAuto: "自动",
    trayConnectSpotify: "连接 Spotify",
    trayDisconnectSpotify: "断开 Spotify",
    trayConfirmDisconnect: "再次点击确认断开",
    trayCheckUpdate: "检查更新",
    trayCheckingUpdate: "正在检查...",
    trayUpToDate: "已是最新版本",
    trayUpdateFoundPrefix: "发现 ",
    trayUpdateAction: "更新",
    trayUpdateConfirmPrefix: "更新 ",
    trayUpdateYes: "是",
    trayUpdateNo: "否",
    trayUpdating: "正在更新",
    trayCancelUpdate: "取消更新",
    trayRestartPrompt: "重启 Cymic？",
    trayRestartNow: "重启",
    trayRestartLater: "稍后",
    trayRestartReady: "重启 Cymic 应用更新",
    trayUpdateFailed: "检查失败 · 重试",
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
    seeAll: "See All",
    showMore: "More",
    showLess: "Less",
    allReleases: "All Releases",
    releaseTabAlbums: "Albums",
    releaseTabSingles: "Singles",
    emptyReleases: "No releases",
    loadMore: "Load More",
    loadingMore: "Loading...",
    switchToList: "List view",
    switchToGrid: "Grid view",
    reshuffleQueue: "Reshuffle queue",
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
    wakingBuiltinToast: "Starting built-in player...",
    builtinNeedsReauthToast: "Reconnect Spotify once to enable built-in playback",
    enableShuffleFirstToast: "Turn on Shuffle first",
    switchingToBuiltinToast: "Switching to Built-in Player...",
    switchedToBuiltinToast: "Switched to Built-in Player",
    switchingToDesktopToast: "Switching to Spotify Desktop...",
    switchedToDesktopToast: "Switched to Spotify Desktop",
    desktopClosedAutoBuiltinToast: "Spotify Desktop closed — switched to Built-in Player",
    byokConnectedToast: "Spotify connected",
    byokDisconnectedToast: "Spotify disconnected",
    switchedDevicePrefix: "Switched to ",
    addedToPlaylistPrefix: "Added to \"",
    addedToPlaylistSuffix: "\"",
    createdPlaylistPrefix: "Created \"",
    createdPlaylistWithTrackPrefix: "Created \"",
    createdPlaylistWithTrackSuffix: "\" & added",
    enterPlaylistNameToast: "Enter a playlist name",
    needByokLikeToast: "Connect Spotify first",
    needByokArtistToast: "Connect Spotify first",
    needByokAlbumToast: "Connect Spotify first",
    needByokPlaylistsToast: "Connect Spotify first",
    needByokDevicesToast: "Connect Spotify first",
    needByokGeneralToast: "Connect Spotify first",
    missingArtistIdToast: "Artist ID unavailable",
    missingAlbumIdToast: "Album ID unavailable",
    missingTrackUriToast: "Track URI unavailable",
    playlistFallbackName: "Playlist",
    tauriOnlyPkceToast: "Authorize inside the desktop app",
    lyricModeBeam: "Beam",
    lyricModeWave: "Ripple",
    lyricModeSweep: "Sweep",
    trayShowIsland: "Show Island",
    trayHideIsland: "Hide Island",
    trayResetPos: "Reset Position",
    traySpotifyOnly: "Spotify Only",
    trayBuiltinPlayer: "Built-in Player",
    trayLiquidEffect: "Liquid Ripple",
    trayLanguage: "Language",
    trayLangAuto: "Auto",
    trayConnectSpotify: "Connect Spotify",
    trayDisconnectSpotify: "Disconnect Spotify",
    trayConfirmDisconnect: "Click again to confirm",
    trayCheckUpdate: "Check Updates",
    trayCheckingUpdate: "Checking...",
    trayUpToDate: "Up to Date",
    trayUpdateFoundPrefix: "New ",
    trayUpdateAction: "Update",
    trayUpdateConfirmPrefix: "Update ",
    trayUpdateYes: "Yes",
    trayUpdateNo: "No",
    trayUpdating: "Updating",
    trayCancelUpdate: "Cancel update",
    trayRestartPrompt: "Restart Cymic?",
    trayRestartNow: "Restart",
    trayRestartLater: "Later",
    trayRestartReady: "Restart Cymic to Apply",
    trayUpdateFailed: "Check Failed · Retry",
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

/**
 * Translates runtime error / status messages emitted by Rust backend commands into English
 * whenever active locale is `en`, eliminating hardcoded Chinese toasts in English UI mode.
 */
export function localizeRuntimeMessage(
  raw: string,
  locale: ResolvedLocale = currentLocale
): string {
  const msg = (raw || "").trim();
  if (!msg) return msg;

  // Normalize any raw low-level reqwest network error into a clear bilingual hint
  if (
    msg.includes("error sending request for url") &&
    (msg.includes("spotify.com") || msg.includes("accounts.spotify.com"))
  ) {
    return locale === "zh-CN"
      ? "无法连接 Spotify 服务器，请检查网络或代理"
      : "Cannot reach Spotify — check network or proxy";
  }

  if (locale === "zh-CN") return msg;

  // Dynamic patterns with captured parameters
  const audioSess = msg.match(/^未找到\s*(.+?)\s*的活跃音频会话$/);
  if (audioSess) return `No active audio session for ${audioSess[1]}`;

  const rateLimit = msg.match(/Spotify 接口限流，请\s*(\d+)\s*秒后重试/);
  if (rateLimit) return `Spotify rate-limited, retry in ${rateLimit[1]}s`;

  const switchedTo = msg.match(/^已切换至\s+(.+)$/);
  if (switchedTo) return `Switched to ${switchedTo[1]}`;

  const authFail = msg.match(/^Spotify 授权被取消或失败[:：]\s*(.+)$/);
  if (authFail) return `Spotify authorization failed: ${authFail[1]}`;

  const statusSuffix = (m: RegExpMatchArray | null, prefix: string) => {
    if (!m) return null;
    const rawDetail = m[1]?.trim();
    if (!rawDetail) return prefix;
    const detail =
      rawDetail === "设备已上线但尚未就绪，请重试一次"
        ? "Device online but warming up, please retry"
        : rawDetail;
    return `${prefix} (${detail})`;
  };

  const statusMap: Array<[RegExp, string]> = [
    [/^检查更新失败\s*(?:\(([^)]+)\))?/, "Update check failed"],
    [/^下载更新失败\s*(?:\(([^)]+)\))?/, "Update download failed"],
    [/^获取播放设备失败\s*(?:\(([^)]+)\))?/, "Failed to load devices"],
    [/^切换播放设备失败\s*(?:\(([^)]+)\))?/, "Failed to switch device"],
    [/^新建歌单失败\s*(?:\(([^)]+)\))?/, "Failed to create playlist"],
    [/^加入歌单失败\s*(?:\(([^)]+)\))?/, "Failed to add to playlist"],
    [/^移出歌单失败\s*(?:\(([^)]+)\))?/, "Failed to remove from playlist"],
    [/^编辑歌单失败\s*(?:\(([^)]+)\))?/, "Failed to update playlist"],
    [/^收藏歌单失败\s*(?:\(([^)]+)\))?/, "Failed to save playlist"],
    [/^移出曲库失败\s*(?:\(([^)]+)\))?/, "Failed to remove from library"],
    [/^跳过曲目失败\s*(?:\(([^)]+)\))?/, "Failed to skip track"],
    [/^切换曲目失败\s*(?:\(([^)]+)\))?/, "Failed to switch track"],
    [/^恢复播放失败\s*(?:\(([^)]+)\))?/, "Failed to resume playback"],
    [/^播放上下文失败\s*(?:\(([^)]+)\))?/, "Failed to start playback"],
    [/^读取歌手信息失败\s*(?:\(([^)]+)\))?/, "Failed to load artist"],
    [/^读取专辑信息失败\s*(?:\(([^)]+)\))?/, "Failed to load album"],
    [/^读取个人歌单(?:受限|失败)\s*(?:\(([^)]+)\))?/, "Failed to load library"],
    [/^读取歌单(?:受限|失败)\s*(?:\(([^)]+)\))?/, "Failed to load playlist"],
    [/^读取最近播放(?:受限|失败)\s*(?:\(([^)]+)\))?/, "Failed to load recent tracks"],
    [/^读取已点赞(?:受限|失败)\s*(?:\(([^)]+)\))?/, "Failed to load Liked Songs"],
    [/^搜索失败\s*(?:\(([^)]+)\))?/, "Search failed"],
  ];
  for (const [re, label] of statusMap) {
    const out = statusSuffix(msg.match(re), label);
    if (out) return out;
  }

  // Exact / substring rules
  const exactRules: Array<[string, string]> = [
    ["本地曲目请在 Spotify 中播放", "Play local files directly in Spotify"],
    ["Spotify API 不支持远程直跳本地导入曲目", "Play local files directly in Spotify"],
    ["已在后台启动 Spotify", "Started Spotify in background, please try again"],
    ["已后台唤醒 Spotify", "Woke Spotify in background, please retry shortly"],
    ["未在本机找到 Spotify 客户端", "Spotify desktop app not found"],
    ["无法识别歌单链接", "Invalid Spotify playlist URL or URI"],
    ["已点赞中暂无可播曲目", "No playable tracks in Liked Songs"],
    ["请输入歌单名称", "Enter a playlist name"],
    ["缺少歌单写入权限", "Missing playlist write scope — reconnect Spotify"],
    ["缺少歌单读取权限", "Missing playlist read scope — reconnect Spotify"],
    ["缺少歌单编辑权限", "Missing playlist edit scope — reconnect Spotify"],
    ["缺少喜欢曲库读取权限", "Missing Liked Songs scope — reconnect Spotify"],
    ["无法连接 Spotify 服务器，请检查网络或代理", "Cannot reach Spotify — check network or proxy"],
    ["Spotify Token 刷新失败", "Spotify token refresh failed — reconnect Spotify"],
    ["缺少曲目 ID", "Track ID unavailable"],
    ["缺少歌单 ID", "Playlist ID unavailable"],
    ["缺少目标设备 ID", "Device ID unavailable"],
    ["未找到专辑信息", "Album info unavailable"],
    ["无法移除该歌单", "Cannot remove this playlist"],
    ["无法编辑该歌单", "Cannot edit this playlist"],
    ["桌面端屏蔽了系统随机写入", "Connect Spotify Client ID to toggle Shuffle"],
    ["桌面端屏蔽了系统循环写入", "Connect Spotify Client ID to toggle Repeat"],
    ["开发模式不支持应用内自替换更新", "In-app self-update is disabled in dev mode"],
    ["当前安装目录无写入权限", "Install folder is read-only — download from GitHub Releases"],
    ["检查更新超时或网络不可达", "Update check timed out — check network"],
    ["GitHub 接口访问频繁", "GitHub API rate-limited — try again later"],
    ["更新包完整性校验失败", "Update package verification failed"],
    ["更新包大小不匹配", "Update file size mismatch — retry"],
    ["更新包 SHA-256 校验未通过", "Update SHA-256 verification failed"],
    ["替换旧程序失败", "Failed to replace executable — check file lock"],
    ["写入新版本失败", "Failed to apply update — rolled back safely"],
    ["更新已就绪，请手动重新启动 Cymic", "Update ready — please relaunch Cymic manually"],
    ["当前已是最新版本", "Already up to date"],
    ["正在下载更新", "Update already downloading"],
    ["下载中断", "Download interrupted — retry"],
    ["下载更新失败", "Update download failed"],
  ];
  for (const [needle, enText] of exactRules) {
    if (msg.includes(needle)) return enText;
  }

  return msg;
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

export interface MonthlyListenersParts {
  prefix: string;
  num: string;
  suffix: string;
}

export function formatMonthlyListenersParts(
  raw: string | undefined | null,
  locale: ResolvedLocale = currentLocale
): MonthlyListenersParts | null {
  const s = (raw || "").trim();
  if (!s) return null;
  if (locale !== "zh-CN") {
    return { prefix: "", num: s, suffix: " monthly listeners" };
  }
  const upper = s.toUpperCase().replace(/,/g, "");
  const num = Number.parseFloat(upper);
  if (!Number.isFinite(num) || num <= 0) return null;
  const fmt = (v: number) =>
    v >= 100 ? Math.round(v).toString() : Number(v.toFixed(1)).toString();
  if (upper.endsWith("B")) {
    return { prefix: "每月 ", num: fmt(num * 10), suffix: " 亿名听众" };
  }
  if (upper.endsWith("M")) {
    const wan = num * 100;
    return wan >= 10000
      ? { prefix: "每月 ", num: fmt(wan / 10000), suffix: " 亿名听众" }
      : { prefix: "每月 ", num: fmt(wan), suffix: " 万名听众" };
  }
  if (upper.endsWith("K")) {
    const rawCount = num * 1000;
    return rawCount >= 10000
      ? { prefix: "每月 ", num: fmt(rawCount / 10000), suffix: " 万名听众" }
      : { prefix: "每月 ", num: Math.round(rawCount).toLocaleString("en-US"), suffix: " 名听众" };
  }
  if (num >= 10000) {
    return { prefix: "每月 ", num: fmt(num / 10000), suffix: " 万名听众" };
  }
  return { prefix: "每月 ", num: Math.round(num).toLocaleString("en-US"), suffix: " 名听众" };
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
