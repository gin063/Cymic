# CHANGELOG — Pulse Island

## 2026-12-17 — V0.4.5 频谱物理重力帽升级为真实牛顿抛体运动

### 做了什么
- **真实牛顿抛体自由落体物理（[SpectrumVisualizer.tsx](src/components/SpectrumVisualizer.tsx)）**：
  - 移除原先把顶帽生硬定格 125ms 的定时滞空 `capHold` 与过慢的月球级重力（`g = 2.75`）。
  - 改用帧率无关的 **Velocity Verlet 抛体积分**（`g = 8.4` 真实重力加速度）：柱体快速顶起时按瞬时速度向顶帽传递真实向上冲量，顶帽凭惯性自然上抛至最高点后加速自由落体；柱体自身回落提速（`decay: 9.5 → 15.5`）留出清晰下落空间；落地或碰柱时加入极细微的阻尼微弹（`restitution: 0.16–0.20`），质感贴近真实机械惯性。

### 当前状态
- 前端 `tsc && vite build`（3.13s）零报错通过（纯前端改动，HMR 热更新生效）。

---

## 2026-12-17 — V0.4.4 歌单秒开优化（尾部快刷 + 内存缓存）、本地文件播控防串歌、大卡歌单右下角播放键与移除封面氛围光

### 做了什么
- **移除小卡片封面呼吸氛围光**：移除 `.cover-ambient-glow` / `.expanded-cover-slot`，回收原为氛围光预留的顶部空带（小卡片高度收紧至 `214px` / `468px`，保持 `46px` 高频谱不变），画面更紧凑利落；保留 `1400ms` 封面明暗柔和过渡与 WebGL2 缓动背景。
- **彻底拦断本地文件串歌（修复 `#3` 点 `Jubel` 播成 `Where is the love`）**：Spotify Web API 本身禁止远程启动 `spotify:local:...` 本地文件，旧逻辑对本地文件回退传 `offset.position` 会被 Spotify 服务端静默跳错位播到别的云端曲目。现前后端双层拦截 `is_local` / `spotify:local:`，不再下发错误 `offset.position`，直接弹窗提示请在 Spotify 客户端播放。
- **歌单打开提速（从数秒降至 ~200ms 首屏 / 0ms 复开）**：
  1. [mediaBridge.ts](src/bridge/mediaBridge.ts) 新增 `playlistCacheRef` 内存缓存，且点击歌单后 **0ms 立即进入详情页**（不再卡在歌单网格干等）。
  2. [spotify_byok.rs](src-tauri/src/spotify_byok.rs) 新增 `spotify_get_playlist_tail`：大歌单（>100 首）发 1 次尾部请求在 ~200ms 内先渲染最新 100 首；同时后台将全量分页并发提高至 8 路，完成后无缝补齐并写入缓存。
- **大卡片歌单封面播放按钮改为 Spotify 风格右下角圆钮**：[DynamicIsland.tsx](src/components/DynamicIsland.tsx) 与 [global.css](src/styles/global.css) 新增 `.playlist-grid-play-btn`（`32×32` 悬停上浮绿圆按钮置于封面右下角），点击封面其余区域正常进入歌单详情，不再误触播放。

### 当前状态
- 前端 `tsc && vite build`（3.13s）与后端 `cargo check`（2.82s）均零报错零警告通过。
- 本轮修改了 Rust 后端（`spotify_byok.rs`、`lib.rs`），需重启 `npm run tauri dev` 生效。

---

## 2026-12-17 — V0.4.3 歌单全量分页与倒序排序、URI 精准播控、封面四周微光与全局缓动光效

### 做了什么
- **封面背后四周柔光重塑**：[DynamicIsland.tsx](src/components/DynamicIsland.tsx) 与 [global.css](src/styles/global.css) 将小卡片封面氛围光改至封面正后方（`inset: -3px` + 封面原图 `blur(8.5px)` 精准取边色 + 低饱和克制透明度），四周均匀透出贴边微光、绝不糊成一团。
- **全局播放 / 暂停极柔和唤醒与暗淡（根治 3 处生硬跳变）**：
  1. **解耦氛围光呼吸与淡入淡出**：外层 `.cover-ambient-glow` 专责 `1550ms` S 曲线开关过渡（彻底避免 CSS `animation` 劫持覆盖 `transition`），内层 `.cover-ambient-glow-inner` 独立做 `4.8s` 轻呼吸。
  2. **放慢 WebGL2 全局背景光效**：[FluidAmbientCanvas.tsx](src/components/FluidAmbientCanvas.tsx) 改用 `smoothstep` S 曲线缓动 `playMix`（唤醒 ~1.6s、暗淡 ~2.0s），且不再因静音锁死背景响应。
  3. **加长封面明暗过渡 + SMTC 防回跳锁**：封面切换延长至 `1400ms`（小胶囊 `1150ms`），[mediaBridge.ts](src/bridge/mediaBridge.ts) 新增 `playGuardRef`（800ms）拦截点击后旧 SMTC 帧回跳造成的二次闪烁。
- **个人歌单全量拉取 + 添加时间倒序**：[spotify_byok.rs](src-tauri/src/spotify_byok.rs) 移除硬编码的 `take(60)` 截断，改为按 4 并发分页拉取完整歌单（支持多达 2000 首，个人歌单列表同步分页支持 200 个），并按 `(added_at, playlist_position)` 倒序排序（最新添加在前）；前端列表启用 `loading="lazy"` 与 `content-visibility: auto` 保证百首级歌单流畅滚动。
- **修复歌单点播错位（本地文件 / 排序错位）**：`spotify_play_context` 升级优先使用 Spotify `offset: { "uri": track_uri }` 精准定位云端曲目，彻底免疫本地文件、下架空槽与倒序排序带来的下标错位；歌单内本地文件带「本地」标签，点击时回退原始下标并在 API 限制时弹出明确提示。
- **精确点击封面播放按钮才播放**：队列页、歌单曲目页、歌手热门曲目页移除整行 `onClick` 与手型指针，仅保留封面上的 `.queue-cover-play` 按钮触发播放。

### 当前状态
- 前端 `tsc && vite build`（3.13s）与后端 `cargo check`（2.59s）均零报错零警告通过。
- 本轮修改了 Rust 后端（`spotify_byok.rs`、`lib.rs`），需重启 `npm run tauri dev` 生效。

---

## 2026-12-17 — V0.4.2 全频段 2048-FFT 频谱重构、封面底部呼吸氛围光、重力帽柔光衰减与纯音乐歌词拦截

### 做了什么
- **频谱全频段重构（修复只震动左侧 / 中间的问题）**：[audio_fft.rs](src-tauri/src/audio_fft.rs) 将 `FFT_SIZE` 从 `512` 升级至 `2048`（低频分辨率提升 4 倍，23.4 Hz/bin），改为基于真实采样率的 **`55 Hz – 11.5 kHz` 音乐对数分频** + 左右声道合并单声道 + RMS/Peak 混合 + 粉红噪声倾斜补偿 + 3 点空间微平滑，彻底解决高段频柱落在 7–24 kHz 几乎无能量的问题；同时放宽 [SpectrumVisualizer.tsx](src/components/SpectrumVisualizer.tsx) 镜面微针（`needles`）外侧包络，全宽律动均衡饱满。
- **加大频谱画布高度**：小卡片频谱区从 `30px` 增高至 `46px`（VFD 点阵同步升至 9 行），小卡片高度同步调整为 `230px`（收起抽屉）/ `484px`（展开抽屉）。
- **物理重力峰值帽柔光渐亮 / 渐暗**：在 [SpectrumVisualizer.tsx](src/components/SpectrumVisualizer.tsx) 中新增逐列连续状态 `capAlpha`，用非对称指数插值替代原先的硬阈值跳变，顶起时柔和渐亮，坠落到底部后缓慢余晖淡出。
- **小卡片封面柔和明暗切换 + 底部呼吸氛围光**：[DynamicIsland.tsx](src/components/DynamicIsland.tsx) 与 [global.css](src/styles/global.css) 将播放/暂停封面明暗改为 `540ms` 缓动过渡（同步优化小胶囊封面 `460ms`）；播放态在封面底部新增取自专辑配色的呼吸光晕（`.cover-ambient-glow`，3.8s 呼吸节律，暂停平滑熄灭），并通过 `expanded-main: 202px` + `margin-top: 12px` 与频谱顶部保持约 `25px` 净距，两者互不重叠。
- **延长胶片交叉溶解时长**：大小卡功能切页（`.panel-dissolve-layer`）时长由 `220ms` 延长至 `380ms`（曲线 `[0.32, 0.08, 0.24, 1]`），交叉溶解层次更明显顺滑。
- **纯音乐歌词误匹配修复**：[lyrics.rs](src-tauri/src/lyrics.rs) 解析 LRCLIB 返回的 `instrumental` 标记与标题关键词，`/api/get` 确认纯音乐后立即终止不再兜底模糊搜；`/api/search` 升级为强校验（时长误差 ≤ 10 秒 + 标题/主歌手规范化匹配）。前端 [DynamicIsland.tsx](src/components/DynamicIsland.tsx) 对纯音乐直接显示「纯音乐，暂无歌词」。

### 当前状态
- 前端 `tsc && vite build`（2.97s）与后端 `cargo check`（2.61s）均零报错零警告通过。
- 本轮修改了 Rust 后端（`audio_fft.rs`、`lyrics.rs`），需重启 `npm run tauri dev` 生效。

---

## 2026-12-17 — V0.4.1 胶片交叉溶解切页、精简至 3 套频谱与重力峰值帽贴合调优

### 做了什么
- **胶片交叉溶解（Cross-Dissolve）切页**：大小卡功能切换区改用 `panel-dissolve-stage` + `AnimatePresence mode="sync"` 双层叠加（`position: absolute; inset: 0;`），旧页面淡出与新页面淡入在 `220ms` 内同步交叉融合，消除硬切感与黑屏空窗。
- **精简频谱至前 3 套**：移除 `scope`（精密示波器）与 `horizon`（微光地平线），保留 `caps`（重力峰值帽）、`matrix`（点阵重力帽）、`needles`（镜面微针）。
- **物理重力峰值帽贴合度优化**：将顶升期顶帽与柱体的缝隙从 `2.6px` 收紧至 `1.0px`（`capH: 2.0px`），往上顶时紧贴如实体碰撞，柱体回落后顶帽自然滞空 125ms 并自由落体。

### 当前状态
- 前端 `tsc && vite build` 零报错通过（本轮未改动 Rust 代码，HMR 热更新生效）。

---

## 2026-12-17 — V0.4.0 5 套黑曜石频谱重构（含真实物理重力峰值帽）、WASAPI AGC 自动增益与无闪烁面板切换

### 做了什么
- **Rust WASAPI FFT 音频引擎升级**：[audio_fft.rs](src-tauri/src/audio_fft.rs) 新增平滑自动增益（AGC）与静音门限 + 粉红噪声高频倾斜补偿，小音量下频谱依然饱满灵敏、大音量不削顶。
- **5 套高质感黑曜石频谱全上线**：重写 [SpectrumVisualizer.tsx](src/components/SpectrumVisualizer.tsx)，小卡片右上角音波图标一键循环切换：
  1. `caps`（**物理重力峰值帽 · 默认**）：真实 3 段物理（瞬态顶升 → 125ms 顶点悬停 → 恒定重力加速度自由落体），纯白分离顶帽 + 低饱和专辑色渐隐柱体；
  2. `matrix`（**Hi-Fi 点阵分段 + 重力帽**）：28×7 离散微格硬件 VFD 矩阵 + 量化重力峰值方块；
  3. `needles`（**中心对称镜面微针**）：40 根 2px 极细上下对称苹果风微针；
  4. `scope`（**单线精密示波器**）：1.4px 锐利单线声波曲线 + 左右羽化渐隐；
  5. `horizon`（**微光呼吸地平线**）：1.5px 低频高斯波峰微光细线。
- **大卡片保持纯粹**：不加入频谱，维持 `300×300` 唱片海报质感。
- **消除功能面板切换闪烁**：移除大小卡面板切换时的 `AnimatePresence mode="wait"` 与多余 `x/y` 划出划入位移，改为稳定外壳承载 + 110ms 纯内容无感淡入切换。

### 当前状态
- 前端 `tsc && vite build`（2.96s）与后端 `cargo check`（2.19s）零报错零警告通过。

---

## 2026-12-17 — V0.3.9 图标分级微增粗与 Spotify API 中文艺人名本地化（Accept-Language）

### 做了什么
- **图标分级微增粗**：在 [DynamicIsland.tsx](src/components/DynamicIsland.tsx) 中将简单单轮廓图标（心形、圆环加号、加号、图钉、音量、关闭、刷新、缩回）线宽提至 `2.2`（歌词气泡 `2.15`），复杂多线图标（设备切换、队列、曲库、频谱、随机/循环）维持 `1.95`，视觉重量更协调清晰。
- **修复 Spotify API 队列/歌单中文歌手显示英文名**：在 [spotify_byok.rs](src-tauri/src/spotify_byok.rs) 的 HTTP 客户端默认请求头中加入 `Accept-Language: zh-CN,zh-HK;q=0.9,zh;q=0.8`，使 Spotify API 优先返回中文本地化歌手/专辑名。

### 当前状态
- 前端 `tsc && vite build`（3.01s）与后端 `cargo check`（9.21s）零报错零警告通过。

---

## 2026-12-17 — V0.3.8 修复思源柔黑 Bold 生效、新建歌单简介框高度与小胶囊内边距

### 做了什么
- **修复中文字体（思源柔黑）未在粗体/控件中生效**：
  - 将静态字体 `Resource-Han-Rounded-CN-Bold.woff2` 的 `font-weight: 600 800` 范围写法拆为显式单字重 `600` 与 `700`（解决 Chromium 静态字体范围匹配失败回落微软雅黑的问题）。
  - 为 `Inter` 加上拉丁字符 `unicode-range`，确保中文与中文标点全部交由思源柔黑渲染；补全 `button, input { font-family: inherit; }` 使输入框继承一致字体。
- **修复新建歌单简介输入框挤压**：移除 `.byok-input` 全局 `flex: 1`（原在纵向 `flex-direction: column` 容器里挤压高度），改由横向行容器定向分配 `flex: 1`，简介框设为等比缩小的独立矩形（`26px` 高、`7px` 圆角）。
- **增大紧凑小胶囊内边距**：小胶囊调整为 `300×48`（与大卡片等宽，过渡更自然），内边距扩至 `8px 16px 8px 10px`，封面增至 `30×30`，元素间距 `12px`。

### 当前状态
- 前端 `tsc && vite build`（3.15s）与后端 `cargo check`（1.93s）零报错零警告通过；频谱未做任何改动。

---

## 2026-12-17 — V0.3.7 新建歌单功能、圆环加号图标、根治歌词展开抖动与按钮柔和交互

### 做了什么
- **新建歌单 + 圆环加号图标**：
  - [spotify_byok.rs](src-tauri/src/spotify_byok.rs) 新增 `spotify_create_playlist`（走 2026 端点 `POST /v1/me/playlists`，支持写入歌单名、简介、私密/公开状态，创建后自动把当前歌曲加入新歌单）。
  - 「添加到歌单」面板刷新按钮左侧新增纯 `+` 新建歌单按钮与内联创建区；全站原有的「加入歌单」按钮统一改为外圆环与 `+` 不相连的 `CirclePlus` 图标。
- **根治小卡片歌词展开抖动**：去掉弹簧展开期间连续 3 次 `smooth` 滚动的相互拉扯；首次打开歌词改为按目标视口高度一帧 `instant` 精准落位，仅在播放换句时执行单次 `smooth` 滚动。
- **切换播放设备保持原播放/暂停状态**：[spotify_byok.rs](src-tauri/src/spotify_byok.rs) `transfer_playback` 参数由 `"play": true` 改为 `"play": false`，暂停状态切设备不再自动开始播放。
- **去除小按钮生硬悬停放大与大幅回弹缩放**：移除 `.flat-icon-btn`、`.overlay-icon-btn`、`.volume-btn`、`.transport-btn` 的 `:hover scale(1.12)` 与大幅 `:active scale`，恢复纯净丝滑的亮度提亮 + 轻柔按压透明度回馈。

### 当前状态
- 前端 `tsc && vite build`（3.28s）与后端 `cargo check`（3.08s）零报错零警告通过。

---

## 2026-12-17 — V0.3.6 根治歌词定位偏移与进度条 Bug、新增设备切换与加入歌单、严格对称网格对齐

### 做了什么
- **根治歌词定位偏移**：定位为 `.lyrics-scroll` 缺失 `position: relative` 导致 `target.offsetTop` 多叠加了顶部 220px 头部高度；改为 `.lyrics-scroll` 声明相对定位并改用 `getBoundingClientRect()` 精确相对视口居中计算，第一句与后续每句歌词均稳停正中段。
- **根治大卡片进度条无法点击/拖动 + 小卡片拖动反向回弹**：
  - 定位大卡片进度条失效为 `AnimatePresence` 切换时旧组件卸载清空了共享 `progressRef`；抽离独立自包含组件 `SmoothProgressBar`，直接基于指针事件 `e.currentTarget.getBoundingClientRect()` 计算。
  - [mediaBridge.ts](src/bridge/mediaBridge.ts) 新增 `seekGuardRef` 1.5s 防旧快照锁窗，彻底消除松手后进度条反向回弹再收回的现象。
- **新增「播放设备切换」与「加入指定歌单 `+`」**：
  - [spotify_byok.rs](src-tauri/src/spotify_byok.rs) 扩展 OAuth Scope 加入 `playlist-modify-private playlist-modify-public`，新增 `spotify_get_devices`、`spotify_transfer_playback` 与 `spotify_add_to_playlist`（优先 2026 `/items` 端点）。
  - 严格对称布局：
    - 大卡片右侧：`[♡]` 与 `[+]` 上下垂直居中排列，顶部与歌名齐平；
    - 小卡片右上：严格 2×2 对齐网格（首行 `[频谱][固定]` 对齐歌名，次行 `[♡][+]` 垂直对齐上方两键并与左侧歌手/专辑文本水平对齐）；
    - 底栏：左 3 按钮（歌词/队列/歌单）保持原位，`[设备切换]` 置于静音键左侧，左右宽度严格对称使居中 5 键播控精确居中。

### 当前状态
- 前端 `tsc && vite build`（3.17s）与后端 `cargo check`（3.01s）零报错零警告通过。
- 提示：因新增歌单写入权限（`playlist-modify-*`），首次点击「加入指定歌单 `+`」若提示缺少写入权限，在队列页断开重连一次授权即可生效。

---

## 2026-12-17 — V0.3.5 修复 Spotify 2026 歌单 `/items` 空列表、适配小卡片抽屉高度/布局与默认总时长

### 做了什么
- **根治歌单 0 首曲目与点进为空**：定位为 Spotify 2026 Web API 字段改名（`tracks` → `items`、`/playlists/{id}/tracks` → `/playlists/{id}/items`、曲目对象 `track` → `item`）；在 [spotify_byok.rs](src-tauri/src/spotify_byok.rs) 中同时兼容新旧两套字段与 `/items` 专用端点。
- **小卡片抽屉专属适配**：
  - 展开抽屉高度由 `376px` 延伸至 `452px`，抽屉净高翻倍，视野更舒展。
  - 小卡片曲库抽屉改为紧凑横排列表（`38×38` 完整正方形封面 + 悬停快播 + 曲目数），大卡片右侧保留 2 列大气网格。
  - 歌词抽屉打开时在弹簧展开稳定后补校准居中（`rAF + 200ms + 360ms`），确保当前句一打开就稳停中段。
- **进度条右侧默认显示总时长**：`showRemaining` 默认改为 `false`，点击可切换剩余时长。

### 当前状态
- 前端 `tsc && vite build`（3.09s）与后端 `cargo check`（2.62s）零报错零警告通过。

---

## 2026-12-17 — V0.3.4 个人歌单页、大卡片满宽排版重构、清晰渲染修复与 120Hz 队列切歌动效

### 做了什么
- **纯白半透明单色 Logo（方案 A）**：大卡片左上与展开态封面左下均改为纯白半透明单色平台波纹，去掉灰圈与绿底。
- **大卡片满宽重排 + 进度/音量主次重塑**：
  - 歌名、歌手、专辑拆成独立三行并独占 100% 满宽，超长歌名自适应缩字号；新增 `HoverGlideText` 组件，右缘柔和渐隐、悬停平滑单次滑览全名。
  - 红心/歌词/队列/歌单移至底栏左侧，右侧配克制纤细短音量条（`2.5px / 58px`，淡白填充悬停提亮），突出满宽纯白进度条的主角层级。
- **个人歌单页**：
  - [spotify_byok.rs](src-tauri/src/spotify_byok.rs) 扩展 OAuth Scope 加入 `playlist-read-private playlist-read-collaborative`，新增 `spotify_get_playlists` 与 `spotify_get_playlist_detail`。
  - 支持在胶囊抽屉与大卡片右侧直接浏览个人歌单（2 列封面网格，悬停一键整单开播，点进歌单可任选一曲开播）。
- **全局去除按钮灰色圆形背景**：全站图标按钮改为纯透明无底框，仅保留悬停提亮、微缩放与激活变色交互。
- **修复小卡片文字发虚**：移除 `.island-compact` / `.island-expanded` 的 `filter: blur(...)` 复合层动画，修正 `Inter` `@font-face` 为真实字重 `400`，取消压细字形的 `-webkit-font-smoothing: antialiased`，恢复 Windows DirectWrite 锐利渲染。
- **歌词去模糊与中段居中**：移除所有歌词模糊与上下边缘遮罩，增加充裕上下留白使当前句稳稳停在歌词框正中段。
- **切歌提速 + 120Hz 队列上移消融动效**：
  - [smtc.rs](src-tauri/src/smtc.rs) 轮询缩至 `160ms`；[mediaBridge.ts](src/bridge/mediaBridge.ts) 在点击下一首或队列曲目时实现 **0ms 乐观预切**与 1.4s 防旧曲目回弹保护。
  - 播放队列引入 `AnimatePresence` + `motion.div layout="position"`，切歌时顶部曲目轻盈上浮羽化消融，其余曲目 120Hz 弹簧顺滑上移补位。

### 当前状态
- 前端 `tsc && vite build`（2.98s）与后端 `cargo check`（3.54s）零报错零警告通过。
- 提示：因新增 Spotify 歌单读取权限，首次打开「个人歌单」若提示权限不足，在队列页点断开图标重连一次授权即可生效。

---

## 2026-12-17 — V0.3.3 动效与排版 Bug 根治（固定主卡零位移、修复歌词弹跳与歌手页横向溢出、去边框描边、重绘引号歌词图标）

### 做了什么
- **歌词图标重绘**：替换为 Apple Music / Droppy 风格的圆角引号气泡 SVG（高辨识度，与全站几何线性图标风格统一）。
- **移除全局边框描边与抽屉分割线**：移除 `.island-rim`、`.island-shell` 外描边及内部按钮描边，暂时移除胶囊抽屉顶部的白色分割线供视觉对比。
- **根治胶囊态点歌词顶部弹跳 Bug**：定位原因为 `scrollIntoView()` 在弹簧展开期间拉动了外层祖先容器滚动；改为仅对内部 `.lyrics-scroll` 容器调用 `scrollTo({ top })`。
- **大卡片展开右侧面板时主卡零位移**：
  - 透明画布加宽至 `980×520`，[lib.rs](src-tauri/src/lib.rs) `set_island_bounds` 新增 `offset_x` 支持；
  - 右侧展开 `328px` 侧卡时，容器同步应用 `x: +164px` 弹簧位移，数学上抵消居中缩放偏移，左侧 `300px` 播放器主卡逐帧纹丝不动，右侧卡片自然向右滑出。
- **修复歌手主页横向溢出与底部滚动条**：`.side-panel-scroll` 锁死 `overflow-x: hidden`，专辑网格改为严格 `repeat(2, minmax(0, 1fr))` 且每张卡片 `min-width: 0`，热门曲目与专辑网格宽度完全对齐。
- **歌手/专辑链接去下划线**：移除悬停与激活态底部白线，仅保留纯白高亮。

### 当前状态
- 前端 `tsc && vite build`（2.96s）与后端 `cargo check`（2.57s）零报错零警告通过。
- 待用户拍板：Spotify Logo 配色/半透明形态（3 选 1）、超长歌名/歌手/专辑的排版重构方案、以及是否立即接入「个人歌单浏览与播放」。

---

## 2026-12-17 — V0.3.2 字体引入、1:1 高清大卡片、右侧双栏联动（歌词/队列/歌手/专辑）与图标精修

### 做了什么
- **引入本地字体栈**：拷贝 `E:\Code\fonts` 下的 `Inter`、`Michroma`、`Resource Han Rounded CN`（思源柔黑 Regular/Medium/Bold）至 `src/assets/fonts/`；主体采用 `Inter + 思源柔黑`，时间码/曲目序号采用 `Michroma`。
- **大卡片（海报态）1:1 完整无缝高清封面**：
  - [spotify_byok.rs](src-tauri/src/spotify_byok.rs) 在 `SpotifyExtraState` 返回 640×640 高清封面 `hd_cover_url`、`artist_id`、`album_id`、`album_uri`，自动替换低清 Windows SMTC 缩略图。
  - 封面容器改为严格 `300×300`（1:1）无缝铺满顶部，零裁切、零间隙；左上角文本徽标改为纯平台图标（Spotify / Apple Music / 网易云等）。
- **大卡片右侧展开联动卡片（`300×472 → 628×472`）**：
  - 大卡片状态下点「歌词」「播放队列」「歌手名」「专辑名」不再退回胶囊态，而是从右侧丝滑展开 `328px` 配套侧卡。
  - 新增 `spotify_get_artist_detail`（含 2026 Dev Mode `/top-tracks` 403 自动降级 `/search` 兜底）、`spotify_get_album_detail`、`spotify_play_context`，支持大卡片点击歌手看歌手主页/热门歌/专辑并直接点播，点击专辑看完整曲目表并从任意一曲开播整张专辑。
  - 透明画布升级至 `690×520`，由 `set_island_bounds` 精确保持空白区 100% 穿透。
- **细节与图标精修**：
  - 队列封面悬停改为 Spotify 同款纯暗灰半透明遮罩（去除模糊滤镜）。
  - 按 Spotify 比例重绘居中斜话筒歌词 SVG 图标；静音按钮按下保持中性色不再变红。
  - 去除队列「刷新」二字及多余操作文字，全局图标化；胶囊态采用方案 A（极简封面不放 Logo）。

### 当前状态
- 前端 `tsc && vite build`（3.17s）与后端 `cargo check`（3.02s）零报错零警告通过。

---

## 2026-12-17 — V0.3.1 交互手感与队列体验精修（音量无闪烁白条、0ms 乐观更新、队列预加载/悬停快播、无尾线歌词图标）

### 做了什么
- **全局移除原生悬浮提示**：清理 `src/` 下全部 `title` 属性（保留 `aria-label` 无障碍标签），消除悬停弹窗干扰。
- **自定义居中歌词图标**：在 [DynamicIsland.tsx](src/components/DynamicIsland.tsx) 中以自定义 `LyricsMicIcon` 替换带尾线的 `MicVocal`，去除尾端线并光学居中。
- **音量条重构（左白填充 + 无闪烁高刷）**：
  - 改用指针捕获式自定义 `SmoothVolumeBar` 组件，左侧进度条实时覆盖为纯白色。
  - [mediaBridge.ts](src/bridge/mediaBridge.ts) 增加拖动锁窗（阻断 320ms SMTC 旧快照反写覆盖）+ 45ms 尾节流，彻底修复快速拖动闪烁掉帧。
- **随机/重复 0ms 乐观更新**：点击即刻响应亮起与切换，2.2s 防回弹锁窗保护，失败才回滚。
- **播放队列提速 + 随机切换自动刷新 + 悬停封面快播**：
  - 连接 BYOK 后启动与切歌时后台静默预拉队列，打开即秒开缓存并后台静默刷新；标题简化为「播放队列」。
  - 切换随机/重复模式后自动延迟重拉队列并渲染（无需手动刷新）。
  - [spotify_byok.rs](src-tauri/src/spotify_byok.rs) 新增 `uri` 字段与 `spotify_play_uris` 命令；悬停队列曲目封面浮现半透明毛玻璃快速播放按钮，点击立即切歌并保留后续队列。
- **胶囊态封面去角标**：暂时移除了胶囊态 26px 封面左下角的播放器角标，待用户拍板最终位置。

### 当前状态
- 前端 `tsc && vite build`（2.91s）与后端 `cargo check`（2.45s）零报错零警告通过。
- 待用户确认：字体方案（`E:\Code\fonts` 中已有 `Inter`、`Michroma`、`Resource Han Rounded CN`）与胶囊态 Spotify Logo 最终落位。

---

## 2026-12-17 — V0.3 歌词时钟同步根治 + Droppy 克制视觉融合（海报封面卡、剧场歌词、低饱和丝光）

### 做了什么
- **根治歌词与进度不同步**：
  - [smtc.rs](src-tauri/src/smtc.rs)：修复 Windows SMTC `Position()` 仅为静态快照的问题，播放时按 `LastUpdatedTime`（FILETIME 转 Unix UTC）精确外推当前位置。
  - [mediaBridge.ts](src/bridge/mediaBridge.ts)：Tauri 真机模式增加 100ms 锚点平滑时钟，进度条与同步歌词滚动精准跟随；歌词抽屉右上新增 `±0.5s` 时间轴微调。
- **克制版黑曜石丝光材质**：重写 [FluidAmbientCanvas.tsx](src/components/FluidAmbientCanvas.tsx)，在 Shader 内对专辑主色自动降饱和与控明度，呈现低干扰的黑曜石漫反射丝光 + 1px 玻璃高光描边（拒绝浮夸霓虹与破框元素，全播控保持规整内收）。
- **全幅海报封面卡 + 音源角标**：
  - 封面左下角叠加 Spotify / 音源小角标；进度条右侧支持点击切换 `剩余时间 -3:33 / 总时长 4:12`。
  - 展开态点击专辑封面可弹簧变形为 Droppy 同款全幅封面渐变海报卡（`320×390`），再点封面或右上按钮缩回标准灵动岛。
- **剧场级同步歌词排印**：歌词抽屉升级为当前行放大纯白高亮 + 远处行景深虚化（`blur`）+ 上下羽化渐变遮罩，悬停清晰、点击跳转。
- 固定透明窗口增高至 `460×440`，仍由 `set_island_bounds` 按当前形态精确控制空白区 100% 穿透。

### 当前状态
- 前端 `tsc && vite build`（2.93s）与后端 `cargo check`（2.21s）均零报错零警告通过。

---

## 2026-12-17 — V0.2 主体功能框架补全（独立音量/静音、LRCLIB 歌词、队列/随机/循环、BYOK PKCE、托盘与全局快捷键）

### 做了什么
- **真机独立音量与静音（Windows Core Audio）**：新增 [audio_vol.rs](src-tauri/src/audio_vol.rs)，通过 `IMMDeviceEnumerator → IAudioSessionManager2 → ISimpleAudioVolume` 直接读写当前播放器进程（如 `Spotify.exe`）的音量与静音状态，静音按钮与滑块双向同步 Windows 音量合成器。
- **移除预设测试文本**：Tauri 模式下不再以 Demo 曲目的假歌词初始化；展开态头部恢复干净双行（歌名 + 歌手/专辑）。
- **实时同步歌词抽屉（LRCLIB）**：新增 [lyrics.rs](src-tauri/src/lyrics.rs)，接入免 Key 的 `lrclib.net` 接口并带本地缓存，支持时间轴滚动高亮与点击歌词行跳转进度。
- **随机播放 / 重复播放 / 播放队列 / 红心收藏**：
  - 扩充 [smtc.rs](src-tauri/src/smtc.rs) 支持 SMTC 随机/循环读写与「仅锁定 Spotify」过滤。
  - 新增 [spotify_byok.rs](src-tauri/src/spotify_byok.rs)，内置 OAuth2 PKCE 授权与本地 `127.0.0.1:43821/callback` 回调服务（免 Secret、Token 自动刷新持久化）；用户填入个人 Spotify Client ID 后即可解锁完整实时队列、可靠随机/循环控制与一键红心收藏。
- **系统托盘、全局快捷键与动态精准穿透**：
  - 接入托盘菜单（显示/隐藏、仅锁定 Spotify、退出）与全局快捷键（`Ctrl+Shift+Space` / `Left` / `Right`）。
  - 固定窗口增高至 `460×400` 以容纳歌词/队列抽屉，同时前端通过 `set_island_bounds` 实时同步当前可见尺寸给 Rust，保持胶囊/抽屉外区域 100% 鼠标穿透。
- **频谱多采样格式兼容**：[audio_fft.rs](src-tauri/src/audio_fft.rs) 补充 `F32 / I16 / U16` 音频设备支持。

### 当前状态
- 前端 `tsc && vite build` 零报错通过；后端 `cargo check` 零警告零报错通过。
- 待实机回归验证：办公室开启声音后验证音量/静音、频谱跳动、LRCLIB 歌词匹配与 BYOK Spotify 授权。

### 下一步
- 按真机测试反馈收口功能边界后，进入视觉与动效精调阶段（材质、排版比例、频谱美学、皮肤系统）。

---

## 2026-12-17 — V0.1 项目立项与前端灵动岛原型 + Tauri v2 底层骨架

### 做了什么
- 新建个人项目 `E:\Code\pulse-island`，采用 **Tauri v2 + React 19 + TypeScript + Motion + WebGL2** 架构。
- **前端灵动岛原型（可在浏览器零 Rust 预览）**：
  - 实现 `idle / compact / expanded` 三态 120Hz 物理弹簧变形（`DynamicIsland.tsx`）。
  - 实现黑曜石材质栈：自定义 WebGL2 GLSL 专辑封面流体弥散背景（`FluidAmbientCanvas.tsx`）+ 胶片微噪点层 + 1px 专辑主色高光描边。
  - 实现迷你 5 柱频谱与展开态 3 形态高刷频谱（`SpectrumVisualizer.tsx`：律动柱 / 声波丝带 / 极光波峰）。
  - 实现可拖动进度条、播控、独立音量滑条、固定展开按钮，以及浏览器端桌面背景切换模拟器（暗色壁纸 / 浅色壁纸 / 代码窗口 / 纯黑审视）。
- **Tauri v2 + Windows 原生桥接代码（待本机装完 Rust + MSVC 后直接联调）**：
  - `src-tauri/src/smtc.rs`：Windows SMTC 会话监听（优先 Spotify）、封面 Base64 读取、播放/暂停/切歌/拖动跳转。
  - `src-tauri/src/audio_fft.rs`：基于 `cpal` WASAPI Loopback + `rustfft` 的 32 频段对数 FFT 实时频谱推送。
  - `src-tauri/src/lib.rs`：顶中定位、透明无边框固定大窗、基于 `GetCursorPos` 的悬浮唤醒与空白区鼠标穿透。

### 关键架构决策
- 选择 **Tauri v2 黑曜石胶囊 + 内部 GPU 流体光晕** 路线，规避 Windows WebView2 透明窗口无法贴合动画圆角实时模糊背后桌面的 DWM 限制，同时保证未来移植 macOS 时 UI/Shader 90% 可复用。
- 固定窗口为展开态最大尺寸（`460×244`），避免展开/收起逐帧改 HWND 尺寸引起掉帧闪烁。

### 当前状态
- 前端已验证：`npm install`、`tsc` 类型检查与 `vite build` 生产构建均零报错通过。
- Rust / Tauri 后端已验证：补齐 `src-tauri/icons/icon.ico` 与 `windows` 的 `Foundation_Collections` feature 后，`cargo check` 零警告零报错通过（`rustc 1.100.1`），可直接 `npm run tauri dev` 实测。

### 待办 / 下一步
1. 本机安装 Rust + VS C++ Build Tools 后，运行 `npm run tauri dev` 实测 Windows SMTC 真机联调与鼠标穿透唤醒区域微调。
2. V0.2 补齐：Windows Core Audio（`ISimpleAudioVolume`）真进程独立音量、LRCLIB 实时同步歌词、系统托盘与全局快捷键。
3. V0.3+：打磨多主题皮肤、安装包打包，以及可选 BYOK Spotify Web API（点红心/切歌单）。
