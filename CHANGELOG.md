# CHANGELOG — Cymic

## 2026-12-21 — v1.0.4-dev.1 英文版 README / 用户手册双语切换 + 修复卸载程序直点进安装页与安装器四角白边

### 做了什么
- **内部版本锚点 `v1.0.4-dev.1`（[installer/src/main.rs](installer/src/main.rs) + [installer/Cargo.toml](installer/Cargo.toml) + [installer/ui/index.html](installer/ui/index.html) + [README.md](README.md) + [README_EN.md](README_EN.md) + [docs/USER_GUIDE.md](docs/USER_GUIDE.md) + [docs/USER_GUIDE_EN.md](docs/USER_GUIDE_EN.md)）**：
  - **修复直接双击 `uninstall.exe` 打开安装界面**：`installer/src/main.rs` 除识别系统控制面板传入的 `--uninstall` 参数外，同时检测当前可执行文件名包含 `uninstall` 即自动进入卸载模式（窗口标题同步为 `Uninstall Cymic`）。
  - **彻底根除安装器四角裁切白边**：启用 Win32 `CreateRoundRectRgn` + `SetWindowRgn` 按当前显示器 DPI 精确裁切 24px 圆角轮廓，配合 `DWMWA_BORDER_COLOR = DWMWA_COLOR_NONE` 消除 Win11 默认矩形描边光晕，并将 WebView2/页面底色统一为 `#08080c`（零启动白闪、零四角白三角），且在 `ScaleFactorChanged / Resized / Ready` 事件同步重裁。
  - **GitHub 主页与用户手册双语化**：新增完整地道英文版 [README_EN.md](README_EN.md) 与 [docs/USER_GUIDE_EN.md](docs/USER_GUIDE_EN.md)（内嵌全部高清渲染图），并在中英两版顶部加入醒目的一键双语切换导航。

### 验证
- `installer` `cargo build --release` 通过（0 警告）。

---

## 2026-12-21 — v1.0.3 正式发版（应用内自动更新 + 全站多语言彻底补齐）

### 做了什么
- **全库版本号同步至 `1.0.3`**（`package.json`、`vite.config.ts`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml`、`src-tauri/src/lyrics.rs`、`installer/Cargo.toml`、`installer/build.rs`、`installer/ui/index.html`、`README.md`、`docs/USER_GUIDE.md`、`docs/DESIGN_SYSTEM.md`；托盘菜单自动显示 `v1.0.3`）。
- **核心特性（整合 `v1.0.3-dev.1`）**：
  - **应用内自动更新（托盘单行 5 态 + Windows 原子热替换）**：启动后静默检查 `GitHub Releases/latest`（不弹桌面 Toast 打扰），支持托盘内手动检查、同位确认、单进度条流式下载与 PE/SHA-256 完整性校验（0% → 100%，关闭托盘后台不中断），100% 后明确提示「重启 Cymic？」并原地 ~2ms 原子热替换，完整保留原安装路径与快捷方式（同时兼容便携版）；
  - **全站多语言遗漏清零**：新增 `localizeRuntimeMessage` 全面本地化全部 Rust 运行态提示（含未播放态静音键 Toast、Spotify 接口限流、歌单/设备/更新提示等），补齐前端 6 处未走 `t(...)` 的残留中文与英文报错 Toast 红字判定；
  - 同步刷新 `docs/showcase/04-tray-installer.png`（展示 `v1.0.3` 托盘含「检查更新」与安装器）并更新手册与设计规范。

---

## 2026-12-21 — v1.0.3-dev.1 应用内自动更新（托盘单行 5 态 + 原子热替换）& 全站多语言遗漏修复

### 做了什么
- **内部版本锚点 `v1.0.3-dev.1`（[updater.rs](src-tauri/src/updater.rs) + [lib.rs](src-tauri/src/lib.rs) + [App.tsx](src/App.tsx) + [TrayMenuCard.tsx](src/components/TrayMenuCard.tsx) + [global.css](src/styles/global.css) + [i18n/index.ts](src/i18n/index.ts) + [mediaBridge.ts](src/bridge/mediaBridge.ts) + [DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - **应用内更新引擎（`updater.rs`）**：
    - 对比 `CARGO_PKG_VERSION` 与 `GitHub Releases/latest`，启动 3.5 秒后静默检查一次（不弹桌面 Toast 打扰，仅在托盘内高亮提示），同时支持托盘手动实时检查；
    - 流式下载对应 Release 的单文件主程序（0% → 92%），校验文件大小、Windows PE `MZ` 头与 SHA-256 摘要（92% → 100%），全程后台执行不因关闭托盘中断；
    - 100% 就绪后在托盘原位明确询问「**重启 Cymic？** / **Restart Cymic?**」，确认后通过 Windows 原子重命名热替换（`cymic.exe` → `.old`，`.new` → `cymic.exe`，耗时 ~2ms、零黑框、保留原安装路径并同步更新已安装版注册表 `DisplayVersion`），下次启动静默清理 `.old`；开发态（`debug_assertions`）自动保护防覆盖本地 dev 进程。
  - **全站多语言遗漏修复**：
    - 在 `src/i18n/index.ts` 新增 `localizeRuntimeMessage` 统一将全部 Rust 后端运行态错误/提示（含未播放态点击静音键返回的 `未找到 Spotify 的活跃音频会话`、Spotify 接口限流、设备/歌单操作错误、更新提示等）按当前语言准确本地化，同步修复 `mediaBridge.ts` 中 6 处未走 `t(...)` 的残留中文提示及英文报错 Toast 的玫瑰红高亮判定。

### 验证
- `npm run build` 通过（0 TypeScript / Vite 错误）。
- `cargo test --lib` 通过（含 `updater::tests::test_semver_comparison` 与 `test_sibling_suffix` 共 5 项单测全过）。

---

## 2026-12-21 — v1.0.2 正式发版（全量版本号同步 `1.0.2`，整合 `v1.0.2-dev.1 ~ dev.5` + 文档与高清渲染画廊升级）

### 做了什么
- **全库版本号同步至 `1.0.2`**（`package.json`、`vite.config.ts`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml`、`src-tauri/src/lyrics.rs`、`installer/Cargo.toml`、`installer/build.rs`、`installer/ui/index.html`、`README.md`、`docs/USER_GUIDE.md`、`docs/DESIGN_SYSTEM.md`；托盘菜单自动显示 `v1.0.2`）。
- **核心改进汇总（覆盖 `v1.0.2-dev.1 ~ dev.5`）**：
  - **随机 / 重复 Connect 回传可靠性加固**：前端新增 `65ms` 合并防抖 + 单飞串行队列 + `900ms` 写后静默核验与 `850ms` 队列错峰刷新，Rust 侧优先直连活跃会话裸端点（遇 `404/5xx` 自动刷新并附带 `device_id` 重试、异常落盘日志），彻底消除连点并发乱序与 `track → off` 队列抢刷；
  - **托盘「请作者喝杯咖啡 / Buy Me a Coffee」双渠道自选**：基于当前封面主色高饱和提亮微光（黑白封面给高对比银白微光），底部锚定原地平滑展开 `Ko-fi（PayPal）` 与 `爱发电（微信 / 支付宝）` 双渠道；顺手修复「断开 Spotify」左对齐偏移；
  - **GitHub 主页与用户手册全面升级**：新增 6 张 2× Retina 无版权风险真实前端高清展示图（`docs/showcase/01~06.png`），全面审计更新 `README.md`、`docs/USER_GUIDE.md`（修正过时交互说明与配图）与 `docs/DESIGN_SYSTEM.md`（沉淀全部最新视觉与交互规范）。

---

## 2026-12-21 — v1.0.2-dev.5 托盘双渠道赞赏展开（Ko-fi + 爱发电）& GitHub README 4 张高清渲染图画廊

### 做了什么
- **内部版本锚点 `v1.0.2-dev.5`（[TrayMenuCard.tsx](src/components/TrayMenuCard.tsx) + [global.css](src/styles/global.css) + [App.tsx](src/App.tsx) + [i18n/index.ts](src/i18n/index.ts) + [lib.rs](src-tauri/src/lib.rs) + [mediaBridge.ts](src/bridge/mediaBridge.ts) + [README.md](README.md) + `docs/showcase/*.png`）**：
  - **托盘双渠道自选（方案 A）**：点击「请作者喝杯咖啡 / Buy Me a Coffee」后原地平滑向上展开 2 项独立支付渠道——**`Ko-fi`（PayPal）** 指向 `https://ko-fi.com/gin063`、**`爱发电 / Afdian`（微信 / 支付宝）** 指向 `https://afdian.com/a/gin063`；托盘靠底态改为底部锚定，展开时向下零裁切、零位置跳动。
  - **GitHub 主页高清渲染画廊**：基于真实编译版前端 WebGL2 与定制安装器页面在 2× Retina 下实拍合成 4 张无版权风险高清展示图（`docs/showcase/01-hero.png` 四态总览、`02-spectrums.png` 三套频谱、`03-lyrics-queue.png` 歌词与队列抽屉、`04-tray-installer.png` 定制托盘与安装器），写入 `README.md` 并补充「支持作者」双渠道入口。

### 验证
- `npm run build`、`cargo test --lib` 与 4 张渲染图逐张视觉复检均通过。

---

## 2026-12-21 — v1.0.2-dev.4 增强托盘「请作者喝杯咖啡」封面主色饱和/亮度 & 修复「断开 Spotify」左对齐偏移

### 做了什么
- **内部版本锚点 `v1.0.2-dev.4`（[TrayMenuCard.tsx](src/components/TrayMenuCard.tsx) + [global.css](src/styles/global.css)）**：
  - 新增 `buildVividSupportAccent(palette)`：基于当前封面色板提取高饱和主色并提亮（饱和度提升至 `0.70~0.94`、明度定在 `0.54~0.66`，纯黑白封面自动给高对比银白微光 `#d8dde8`），并将 `.tray-support-item` 默认渐变强度提升至 `32% → 15% → 7%`（悬浮 `46%`），咖啡图标同步染上封面提亮色，确保暗色封面下依然清晰醒目。
  - 顺手修复截图中 `.tray-cross-dissolve` 缺省居中导致的「断开 Spotify」文案右偏约 14px 问题（补充 `justify-items: start; text-align: left;`），所有托盘行文案恢复像素级左对齐。

### 验证
- `npm run build` 通过（0 TypeScript / Vite 错误）。

---

## 2026-12-21 — v1.0.2-dev.3 托盘菜单新增「请作者喝杯咖啡 / Buy Me a Coffee」入口

### 做了什么
- **内部版本锚点 `v1.0.2-dev.3`（[TrayMenuCard.tsx](src/components/TrayMenuCard.tsx) + [global.css](src/styles/global.css) + [App.tsx](src/App.tsx) + [i18n/index.ts](src/i18n/index.ts) + [lib.rs](src-tauri/src/lib.rs) + [audio_fft.rs](src-tauri/src/audio_fft.rs) + [FluidAmbientCanvas.tsx](src/components/FluidAmbientCanvas.tsx)）**：
  - 托盘右键菜单在 `退出` 分隔线上方新增 **`请作者喝杯咖啡` / `Buy Me a Coffee`** 选项，采用与兄弟项一致的 33px 黑曜石行高、单色极简咖啡杯线稿图标、跟随当前封面主色 `--tray-accent` 的淡雅氛围微光渐变，以及悬浮轻显的外链右上箭头；支持左/右键直接触发，通过 Rust `tray_action_open_support` 安全唤起默认浏览器访问 `https://ko-fi.com/gin063`（托盘菜单计算高度同步扩至 `358px` 防裁切）。
  - 同步补充 32 频段微调表与背景流体初始相位校准表。

### 验证
- `npm run build` 与 `cargo test --lib` 均通过。

---

## 2026-12-20 — v1.0.2-dev.2 修复强制传 `device_id` 导致的 ~40s Connect 回传延迟

### 做了什么
- **内部版本锚点 `v1.0.2-dev.2`（[spotify_byok.rs](src-tauri/src/spotify_byok.rs) + [mediaBridge.ts](src/bridge/mediaBridge.ts)）**：
  - 根因定位：Spotify Desktop 对显式携带 `&device_id=` 的 `/me/player/repeat` 与 `/me/player/shuffle` 请求存在已知 Connect 同步特性——HTTP 立即返回 `204`，但桌面端界面要等到下一轮约 30–40 秒的 Connect 心跳周期才刷新。
  - 修复：`send_player_mode_put` 改为**默认优先直连活跃会话裸端点**（与 `put_play_with_auto_wake` 一致，毫秒级送达），**仅在遇到 `404/502/503/504` 时才降级带上 `device_id` 重试**；前端合并防抖从 `140ms` 收紧到 `65ms`，同时保留单飞串行队列、`850ms` 队列刷新错峰与 `900ms` 写后静默核验。

---

## 2026-12-20 — v1.0.2-dev.1 加固随机/重复模式回传 Spotify Desktop 可靠性 & 定向 `device_id` 缓解 `track → off` 音频闪断

### 做了什么
- **内部版本锚点 `v1.0.2-dev.1`（[spotify_byok.rs](src-tauri/src/spotify_byok.rs) + [mediaBridge.ts](src/bridge/mediaBridge.ts)）**：
  - **Rust 侧显式绑定活跃 `device_id` + 失败自动重试与落盘日志**：新增 `active_device_id` 内存缓存（在 `get_extra_state` / `get_devices` / `transfer_playback` 时零额外请求自动刷新）；`set_shuffle` 与 `set_repeat` 统一走 `send_player_mode_put`，显式附带 `&device_id={id}` 定向送达目标设备（减少 Connect 全设备广播重同步干扰），遇 `401` 自动刷新 token、遇 `404/502/503/504` 自动重查活跃设备重试 1 次，真实失败状态码与错误信息写入 `cymic_error.log`。
  - **前端 140ms 合并防抖 + 单飞串行队列 + 900ms 写后闭环核验**：`toggleShuffle` / `cycleRepeat` 保持 0ms 乐观 UI 切换，底层通过 140ms 合并防抖与单飞串行队列（`flushShuffleSync` / `flushRepeatSync`）彻底消除快速连点并发乱序覆盖；写入后 900ms 静默核对一次云端 `repeat_mode` / `shuffle`，若 Connect 丢包未生效则自动静默补发 1 次；并将重复切换后的队列刷新间隔放宽至 `850ms`，避开桌面端退出单曲循环时的缓冲重建窗口。

### 验证
- `npm run build` 通过（0 TypeScript / Vite 错误）。
- `cargo test --lib` 通过（3 passed, 0 failed）。

---

## 2026-12-20 — v1.0.1 正式发版（全量版本号同步 `1.0.1`，整合 `v1.0.1-dev.1 ~ dev.5`）

### 做了什么
- **全库版本号同步至 `1.0.1`**（`package.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml`、`src-tauri/src/lyrics.rs`、`vite.config.ts`、`installer/Cargo.toml`、`installer/build.rs`、`installer/ui/index.html`、`README.md`、`docs/DESIGN_SYSTEM.md`、`docs/USER_GUIDE.md`；托盘菜单通过 `__APP_VERSION__` 自动同步显示 `v1.0.1`）。
- **核心改进汇总（覆盖 `v1.0.1-dev.1 ~ dev.5`）**：
  - 大卡片封面采用「绿框对称 + 底边柔和镜像延展 + Gamma 感知蒙版」，无缝融进黑曜石并彻底消除 1px 边缘线与白字冲灰；大卡侧栏改为无缝一体黑曜石背景、支持未吸附态主卡原地不动自适应向左/向右展开；
  - 根治底部吸附小卡抽屉重排掉帧（锁固定 468px 布局），并改为播放控件原地不动、抽屉优先向下延展；
  - 切歌封面防云端旧图回跳（`SpotifyExtraState` 曲目校验）、队列预载 640px 高清图 0ms 直出、高清新封面自动重取色，修复黑金/双色棱镜取色与纯白封面误裁边；
  - LRCLIB 并发多源时间轴共识歌词引擎 + 3 套全居中歌词动效（流光 / 涟漪 / 竖向扫光 `sweep`）+ 双键就地累加交叉溶解时间轴微调；
  - 移除系统全局劫持热键，切换为窗口级 Spotify 同款全套快捷键；设备无缝续播与防回弹加固；顺序播放自动在队列补回本地曲目、修复本地曲播放时缺失下一首的 Bug；随机/重复状态永久持久化；启动即保留并暖拉播放队列；托盘菜单原生右键交互；歌单全字段多词重音折叠检索。

---

## 2026-12-20 — v1.0.1-dev.5 顺序播放模式自动在队列中补回本地曲目

### 做了什么
- **内部版本锚点 `v1.0.1-dev.5`（[mediaBridge.ts](src/bridge/mediaBridge.ts) + [DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 新增 `interleavePlaylistLocalTracks`：仅在顺序播放（`!shuffle`）且命中歌单上下文时，自动比对云端队列相邻曲目（含当前曲 → 队首）在歌单中的精确索引，若中间夹着纯本地曲目（自动兼容正序与倒序），将其带「本地」标签精准插回 Cymic 播放队列（优先复用已有歌单缓存，未缓存时每个歌单每会话最多后台静默拉取 1 次）。
  - 队列本地曲目交互保护：排在队列非第 1 位时隐藏悬浮播放键并维持不可主动直点（点击后面的云端曲目不受影响）；当本地曲目滚动至队列第 1 位时显示播放键，点击直走原生 `media_next` 单跳播放。

---

## 2026-12-20 — v1.0.1-dev.4 修复播放本地歌曲时队列缺失下一首的隐藏 Bug

### 做了什么
- **内部版本锚点 `v1.0.1-dev.4`（[spotify_byok.rs](src-tauri/src/spotify_byok.rs) + [lib.rs](src-tauri/src/lib.rs) + [mediaBridge.ts](src/bridge/mediaBridge.ts)）**：
  - 根因确认：当 Spotify Desktop 播放本地导入曲目（`spotify:local:`）时，Spotify 云端 `/v1/me/player/queue` 无法识别本地曲目，会将**真正的下一首云端歌曲**顶进 `currently_playing` 字段占位，并从 `queue[]` 中移除该曲目（导致截图中 `Fairy Tale` 在 Cymic 队列凭空消失）。
  - 修复：Rust 侧新增 `QueueResponse { currently_playing, queue }` 一并返回；前端 `refreshQueue` 在确认 `currently_playing` 既非当前本地曲、也非切歌 `1.8s` 云端同步延迟窗口内的上一首旧曲、且当前曲不在队首时，自动将其无损补回队列第 1 位；同时 `play_queue_track_preserving_context` 点击队首第 1 首时兼容识别 `currently_playing`，走 `skip_next_once` 完整保留歌单上下文。

---

## 2026-12-20 — v1.0.1-dev.3 移除系统全局劫持热键 + 新增窗口级 Spotify 同款全套快捷键

### 做了什么
- **内部版本锚点 `v1.0.1-dev.3`（[lib.rs](src-tauri/src/lib.rs) + [DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md)）**：
  - 移除 `lib.rs` 中通过 `RegisterHotKey` 注册的 3 个系统级全局快捷键（`Ctrl+Shift+Space / ← / →`），彻底消除对其他软件按词选字、输入法及全屏游戏的按键劫持。
  - 在 `DynamicIsland.tsx` 新增仅在 Cymic 窗口激活且非输入框打字态时生效的 Spotify 同款全套快捷键：`Space`（播放/暂停）、`Ctrl + ← / →`（上/下一首）、`Ctrl + ↑ / ↓`（音量 ±5%，支持长按连调）、`Ctrl + Shift + ↓`（静音/取消静音）、`Ctrl + S`（Shuffle 随机）、`Ctrl + R`（Repeat 重复模式）；页面刷新保留 `F5`；同步更新 [DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md) §5.4。

---

## 2026-12-20 — v1.0.1-dev.2 大卡未吸附原地左右展开抽屉 + 根治底吸附小卡抽屉掉帧重排

### 做了什么
- **内部版本锚点 `v1.0.1-dev.2`（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - **大卡片未吸附态主卡原地不动、抽屉自适应向右或向左展开**：新增 `resolvePosterUnfoldLeft` 并把 `computeRestRect` / `computeMagneticSnap` 中写死的 `150` 升级为随缩放联动计算的 `posterBaseW`——右侧空间够时主卡纹丝不动、抽屉向右展开；右侧不够且左侧空间够时主卡纹丝不动、抽屉自动切为向左展开（`lockRightEdge` 同步锁死未吸附左展时的右边缘，杜绝主卡位移）；两侧都不够时仅挪动最小缺口。
  - **确认并根治底吸附小卡抽屉展开掉帧**：原 `.island-expanded` 使用动态 `height: 100%` + `.island-drawer { flex: 1 }`，在底部吸附同时向上平移 `yMV` 时，每一帧都触发全量 Flexbox 重排与 `SmoothScrollArea` `ResizeObserver` 抖动（且缩放非 100% 时 `bottom: 0` 会先裁掉顶部控件）。现与大卡定宽 `328px` 侧栏保持同一架构，将 `.island-expanded.has-drawer` 锁为固定 `height: 468px; top: 0; bottom: auto;`，展开/收起全程零重排，由外壳纯裁剪平滑揭开。

---

## 2026-12-20 — v1.0.1-dev.1 歌词样式3代号同步 + 队列预载高清直出消偏移 + 渐变底边去灰 + 高清封面重取色

### 做了什么
- **内部版本锚点 `v1.0.1-dev.1`（[spotify_byok.rs](src-tauri/src/spotify_byok.rs) + [media.ts](src/types/media.ts) + [mediaBridge.ts](src/bridge/mediaBridge.ts) + [DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - **歌词样式 3 代号统一**：内部类型与 CSS 类名由 `"focus"` / `.lyric-scheme-focus` 同步更新为 `"sweep"` / `.lyric-scheme-sweep`（`localStorage` 向后兼容自动迁移旧 `"focus"` / `"calm"` 存档）。
  - **消除高清封面加载后右下→左上轻微像素偏移**：① `QueueTrackItem` 附带 `hd_cover_url`（`images[0]` 640×640，零额外请求），并在队列刷新时静默预载接下来 2 首高清图，切歌 `0ms` 直出高清绕过偏心 SMTC 缩略图；② 未命中预载时，同曲 SMTC → 预解码高清图改为 `180ms` 单蒙版轻柔对焦过渡（零阴影双闪、零跳变）。
  - **优化底边带白字封面（如《Shots EP》）渐变区发灰**：`.poster-hero-bleed` 起始位下移至 `top: 282px`、模糊收紧至 `14px`，并叠加 `brightness(0.72) contrast(1.12) saturate(1.22)` 防止大号白色封面字把底边冲灰。
  - **高清新封面自动重取色**：`syncSpotifyExtra` 与队列直出拿到最新 640×640 高清封面后自动后台重跑 `extractPaletteFromImage`，当 Spotify 更新专辑封面时背景与频谱自动平滑同步到新封面色板。
- **根治切歌「新→旧→新」封面回跳 + 落地大卡片「绿框对称 + 镜像羽化延展 + Gamma 感知蒙版」（[spotify_byok.rs](src-tauri/src/spotify_byok.rs) + [mediaBridge.ts](src/bridge/mediaBridge.ts) + [DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - **修复切歌夹杂一帧旧封面**：`SpotifyExtraState` 新增 `track_title` / `track_artist` 回传，`syncSpotifyExtra` 通过 `isSameTrackTitle` 校验云端返回是否属于当前曲目——拦截 Spotify 云端延迟 `300–800ms` 期间返回的上一首旧 `hd_cover_url`，彻底杜绝「新图 → 旧图 → 新图」闪跳与高清缓存污染；同步将 `DynamicIsland` 的 `settledCover` 切换升级为 `useLayoutEffect` 并在 `[350, 850, 1500, 2600]ms` 校对高清图。
  - **落地大卡片绿框对称 Photoshop 蒙版**：外层 `.poster-hero-mask` 延展至 `366px`（顶部 `0..222px` 即 `74%` 封面完全原图保留），下半段 `274..360px` 叠接垂直镜像 + `blur(18px)` 的封面底边柔和延展层 `.poster-hero-bleed`，由外层统一 Gamma 感知蒙版以歌名上方 `y=292px`（`alpha=0.26`）为对称中轴平滑渐隐至 `y=356px`（`alpha=0`，进度条正上方），并配 `clip-path: inset(0 0 6px 0)` 杜绝底边 1px 漏线；`.poster-deck` 调为 `margin-top: -4px` 使歌名零遮挡。
- **根除切歌封面阴影二次闪烁与残影迟滞（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - 根因：① 遮罩原先挂在单张 `.poster-hero-img` 上，双层溶解时两张半透明遮罩叠加（`0.5 + 0.5×0.5 = 0.75`），溶解结束移除底图瞬间跌回 `0.50` 造成第 1 次阴影闪跳；② 紧接着同曲 SMTC → 高清图再次触发 540ms 溶解造成第 2 次阴影闪跳与明显重影残影。
  - 修复：将遮罩迁至外层单通道 `.poster-hero-mask`（内层加 `clip-path: inset(0 0 4px 0)` 防底边 1px 漏线），双图交叉溶解全程透明度恒定、零阴影闪跳；同曲 SMTC → 高清图改为离屏 `img.decode()` 后原子静默直换（仅切不同曲目时触发溶解），并将切歌溶解收紧至与文字同步的 `260ms` 利落过渡。
- **搜索全字段多词检索升级 + 消除切歌封面模糊转清晰抖动（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [mediaBridge.ts](src/bridge/mediaBridge.ts) + [global.css](src/styles/global.css) + [i18n/index.ts](src/i18n/index.ts)）**：
  - **扩大搜索匹配算法**：歌单内搜索升级为跨字段多词、重音折叠（`NFKD` 去变音符，如 `Motley` 命中 `Mötley`）、去标点/无空格兼容的歌名 / 歌手名 / 专辑名联合检索，并按命中权重排序；同步更新歌单搜索框占位符为「搜索歌名、歌手、专辑...」，离线/Demo 搜索补齐专辑名检索；
  - **消除封面模糊→清晰抖动与硬跳**：① 修复 `mediaBridge.ts` 边缘裁切对纯白/纯黑底封面（如《Lucky》）误判为信箱边并拉大到 `1.24x` 导致缩放跳动和遮罩被截断的 Bug（引入内部亮度对比与贯通保护）；② 将悬停放大拆至外层 `.poster-hero-zoom`，内层 `<img>` 取消 `transform` 补间彻底杜绝切歌抖动；③ 切歌与同曲模糊 SMTC → 640px 高清封面升级均走离屏 `img.decode()` 预解码 + `540ms` 丝滑交叉溶解，并缓存近期 160 首高清封面实现二次播放 `0ms` 直出高清。
- **大卡片回退 v1.0.0 经典渐变 + 无缝一体抽屉材质统一 + 小卡抽屉原地向下展开（[FluidAmbientCanvas.tsx](src/components/FluidAmbientCanvas.tsx) + [DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - **大卡片封面渐变回退 v1.0.0 稳定基线**：恢复 `.poster-hero-img` 12 段 C1 余弦平滑遮罩（`40% → 100%`）与 `.poster-deck` `margin-top: -18px`（保留新版改进后的双色棱镜/黑金取色与单侧白边检测），待实测后按需微调渐变起始高度；
  - **消除大卡背景颗粒感并统一小卡材质算法**：保留固定 `1280×1024` 无损高分 WebGL 缓冲（杜绝放大模糊与开合闪烁），将抖动改为单通道无彩色子像素 `0.90/255` 物理像素对齐三角抖动，并将大卡背景光强统一为与小卡一致的 `0.72`；
  - **大卡右侧抽屉无缝一体展开**：移除 `.poster-side-panel` 的 `rgba(6, 6, 10, 0.22)` 暗罩与叠加颗粒层（`background: transparent`），左右共享同一块连续完整的黑曜石流体背景，与小卡抽屉保持完全一致的浑然一体感；
  - **小卡片抽屉原地向下延展**：更新 `computeRestRect` / `computeMagneticSnap`（传入 `smallDrawerBaseH`）并取消 `.is-anchor-vcenter` 居中偏移覆盖——展开抽屉时播放控件原地锁定、抽屉纯向下展开，仅在屏幕下方剩余空间不足时按缺口等距上移，收起时平滑归位。
- **单侧白边裁切加固（[mediaBridge.ts](src/bridge/mediaBridge.ts)）**：补齐单侧纯白扫描边检测（`MAX_WHITE_SINGLE=3`），消除四周扫描白边。
- **设备切换二次回弹隐患加固（[mediaBridge.ts](src/bridge/mediaBridge.ts) + [spotify_byok.rs](src-tauri/src/spotify_byok.rs)）**：
  - 排查发现原 `600ms` 后立即调用 `loadDevices()` 存在竞态：Spotify 云端切换常需 `1–2.5s` 同步，提前轮询会把刚切过去的白点打回旧设备并触发列表闪烁；
  - 现为设备切换加入 `3000ms` 乐观态保护窗 + 静默延迟校对（`1500ms / 3300ms`，不闪烁 loading），并在 Rust `transfer_playback` 对 `502/503/504` 休眠唤醒瞬时错误增加 1 次 `450ms` 自动重试。
- **设备无缝续播 + 设备图标/白点状态指示（[spotify_byok.rs](src-tauri/src/spotify_byok.rs) + [lib.rs](src-tauri/src/lib.rs) + [mediaBridge.ts](src/bridge/mediaBridge.ts) + [DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - 修复 `transfer_playback` 硬编码 `"play": false` 导致桌面 ↔ 手机切换必然暂停的 Bug：透传 `play` 并在本地 SMTC 不可见远端播放态时向 Spotify 云端核实 `is_playing`，实现双向无缝续播；
  - 启动静默预拉设备列表，活跃设备生效时在切换设备按钮下方显示同款白色微点，切至手机时按钮自动切换为手机简标（`Smartphone`），桌面设备保持 `MonitorSpeaker`。
- **根治大卡 1px 遮罩回绕红线 + 压缩封面底部羽化区保留完整封面信息（[global.css](src/styles/global.css)）**：
  - 根因：CSS `mask-repeat` 默认值为 `repeat`，在 DPI/缩放小数像素下 Chromium 将遮罩底部最后 1px 回绕至 `0%`（`alpha=1`），在歌名正上方打出 1px 原图红线；现显式锁死 `mask-repeat: no-repeat; mask-size: 100% 98%;` 彻底根除；
  - 将渐变起始位从 `38%` 大幅下压至 `76% → 98%` 紧致底边羽化（保留封面 `0%~76%` 100% 原始清晰细节），同时将 `.poster-deck` `margin-top` 收回 `-6px` 避免歌名压线。
- **修复大卡封面底边 1px 像素线/杂点 + 歌词样式 3 改为自上而下实时进度扫光（[global.css](src/styles/global.css)）**：
  - `.poster-hero-mask` 的 12 段渐变在 `94%` 提前归零（保留 `18px` 纯透明安全缓冲带）并加 `isolation: isolate; transform: translateZ(0);`，彻底消除切歌溶解或鼠标悬停缩放时 Chromium GPU 遮罩边缘采样漏出的 1px 像素线与杂点；
  - 歌词样式 3（扫光）改为 `180deg` 自上而下实时进度扫光（`background-size: 100% 235%`），多行折行长歌词按自然阅读顺序先扫第一行再扫第二行，不再两行同时横扫。
- **全三套歌词统一居中排版 + 样式 3 升级为「扫光 / Sweep」横向实时进度扫亮（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - 样式 1（流光 · 竖向聚光灯同步上滑）、样式 2（涟漪 · 逐行错峰波浪）、样式 3（扫光 · 实时随播放进度从左到右横向白光扫亮）全部默认居中对称排版，全部保留完整可滚动列表、零残影、零模糊色块，三者视觉差异鲜明。
- **彻底修复大卡封面底部渐变断层 + 补齐 `<12%` 分支黑底双色棱镜取色（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css) + [mediaBridge.ts](src/bridge/mediaBridge.ts)）**：
  - 在 `.poster-hero` 内新增常驻未缩放容器 `.poster-hero-mask` 承载 12 段平滑 `mask-image`（修复之前静止态无 `.cover-dissolve-box` 导致遮罩失效的 Bug），任意封面缩放倍率下底边均在 `y=300px` 精确无缝归零；
  - 同步在 `<12%` 低彩度分支 `Pass 1` 补齐多峰值棱镜检测与面积优先权重（《Discovery》实测 `chrom=11~12.5%` 命中此分支），卡片底色锚定面积更大的冷峻蓝银黑曜石，频谱自动呈现左暖琥珀 → 右电光蓝紫双色棱镜渐变。
- **歌词时间轴微调按钮重构：双键就地累加 + 380ms 无闪烁交叉溶解（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - 移除冗余的中间 `.offset-val` 第三按钮，固定保留 `-0.5` / `+0.5` 两键（`min-width: 34px` + `tabular-nums`，彻底消除左右跳动）；
  - 重复点击同侧按钮在原按钮上以 `.toFixed(1)` 就地累加（`-0.5 → -1.0 → -1.5` 或 `+0.5 → +1.0 → +1.5`）并高亮激活态，点击对侧按钮反向抵消 `±0.5`；数字切换与激活态变亮统一采用 `380ms` S 曲线 `AnimatePresence mode="sync"` 同格重叠交叉溶解，零闪烁。
- **歌词引擎升级：LRCLIB 并发多源时间轴共识校准（[lyrics.rs](src-tauri/src/lyrics.rs)）**：
  - 根因：LRCLIB `/api/get` 只返回单条精确专辑名记录，对于《Dragostea din tei》（O-Zone, `DiscO-Zone`, `3:34`）命中了一条用户误传的漂移版本（`id=1018328`，整体抢拍 `3.7–4.7s`），而同曲其余 4 条 `214s` 记录及网易云时间轴完全一致（误差 `±0.15s`）。
  - 修复：`query_lrclib` 改为并发同时拉取 `/api/get` 与 `/api/search`（0 额外延迟），经拉丁重音归一化锚点比对后，以「跨记录时间轴共识（中位差 `<= 1.2s`）+ 时长贴合 + 专辑相似度 + 行粒度 + 尾行越界/截断惩罚」综合打分选优；同步将磁盘缓存键升至 `v2|` 自动淘汰旧漂移缓存，并补齐单测 `test_consensus_rejects_drifted_exact_get`。
- **托盘菜单原生右键交互支持（[TrayMenuCard.tsx](src/components/TrayMenuCard.tsx)）**：
  - 在 `.tray-menu-card` 增加 `onContextMenu` 委托：右键点击菜单内任意选项（显示浮岛、重置位置、仅 Spotify、液态涟漪、语言切换、连接/断开 Spotify 二次确认、退出）均与左键一致立即生效；右键点击菜单空白处不误关，右键点击菜单外遮罩正常收起。
- **修复启动后默认不显示播放队列、点击播放才拉起的问题（[mediaBridge.ts](src/bridge/mediaBridge.ts)）**：
  - 根因：① 启动时 Windows SMTC 先上报暂停态曲目把 `hasLiveSessionRef` 置为 `true`，随后冷启动期间 Spotify 云端 `/v1/me/player/queue` 尚未激活返回 `[]`，触发 `refreshQueue` 误将本地缓存队列清空并回写 `localStorage`；② 启动仅在 `~50ms` 时拉取过一次队列（早于 Spotify 延迟 650ms 唤醒完成），未做短周期自动重拉。
  - 修复：暂停/休眠态收到空队列时不再清空既有缓存队列（`saveCachedSession` 亦保护不回写空数组）；仅在活跃播放中真正播到队尾时清空；启动连上 BYOK 后自动在 `0ms / 1.6s / 4.2s` 静默探测云端队列（命中即止），同时在 `togglePlay` 恢复播放时触发队列自动刷新，补齐 `isWaitingPlaceholder` 多语言占位符判断。
- **消除胶囊态封面灰边与小卡片封面底部空隙（[global.css](src/styles/global.css)）**：
  - 移除 `.compact-cover-wrap::after` 与 `.compact-side-cover-wrap::after` 残留的 `1px` 白色内描边阴影（在黑底封面上会显出明显灰圈，且与无描边视觉体系冲突）；
  - 为 `.cover-dissolve-box` 补齐 `display: block; border-radius: inherit;`，消除 `<span>` 行内基线在 `<button>` 容器底部的空隙，同时为封面容器统一暗底 `#0a0a0e`；
  - 将大卡片的 `scale(var(--cover-fit-scale))` 满出血修边同步覆盖到 `.compact-cover` / `.expanded-cover`（保底 `1.06x`）以及列表/网格缩略图 `.queue-cover`（`1.04x`）/ `.release-cover`（`1.03x`），彻底裁除所有封面在任意缩放与 DPI 下的 1–3px 边缘扫描白线与亚像素缝隙。
- **随机播放与重复播放状态永久持久化、绝不自动重置（[mediaBridge.ts](src/bridge/mediaBridge.ts)）**：
  - 根因：① 启动首帧 Windows SMTC 早于 `byok_status` 到达，且 Spotify 桌面端在 SMTC 中恒上报 `shuffle=false` / `repeat=off`，导致新进程一启动立刻覆盖按钮状态；② `managedShuffleRef` 仅存内存、重启清零，遇到 `uris` 批播或 Spotify 204 空闲态时会被远端默认值冲掉。
  - 修复：新增独立 `localStorage` 持久化键 `cymic_playback_modes_v1`，每次切换即时落盘并在启动时优先恢复；SMTC 帧、`syncSpotifyExtra` 以及远端空闲/批播拒绝回包均不再覆盖或回滚用户设定；新进程首次检测到活跃播放时自动向 Spotify 静默对齐用户的随机/重复设定，专辑点播同步透传 `shuffle`。
- **修复黑金封面（如《The Heist》）误判为黑白灰的问题（[mediaBridge.ts](src/bridge/mediaBridge.ts)）**：
  - 根因：黑底金属金细字经 64×64 采样与黑底抗锯齿混合后，饱和度落在 `0.28–0.33`、亮度偏低（`~0.14`），被原先单一高饱和门槛（`s >= 0.34` 且 `meanSat >= 0.40`）全部过滤，误落入纯黑白兜底。
  - 修复：在低彩度占比分支（`<12%`）新增 **Pass 2 黑底单色相金属点缀识别**——当近黑像素 `>= 50%`、中饱和点缀（`s >= 0.22`）面积 `>= 1.2%` 且单色相聚拢纯度 `>= 52%`（《The Heist》实测纯度 `87.2%`）时精准命中，并对暗底抗锯齿压缩的金属色度做克制还原（`#bcad58` → `#8e823e` → `#524c29` 拉丝古金色系）；纯黑白照片与胶片噪点因色相分散且饱和度 `< 0.22` 仍保持纯黑白。

### 当前状态
- `npm run build` 0 报错通过，待用户本地复测效果。

---

## 2026-12-20 — v1.0.0 正式版里程碑发布

### 做了什么
- **全仓库版本升级至 `v1.0.0`**：同步 `package.json`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml`、`installer/Cargo.toml`、`installer/build.rs`、`installer/ui/index.html`、`vite.config.ts`、`src-tauri/src/lyrics.rs`、`README.md`、`docs/USER_GUIDE.md`、`docs/DESIGN_SYSTEM.md`；托盘右键菜单与安装向导左下角同步展示 `v1.0.0`，Windows 应用列表 `DisplayVersion` 同步写入 `1.0.0`。
- 整合 V0.7.43（搜索清空回退交叉溶解、歌手/专辑加载态竞态修复与文案优化）与 V0.7.44（全屏透明窗 900ms 托盘 ACK 看门狗 + 拖拽物理左键自愈 + React `AppErrorBoundary` 自愈 + 播放区歌手/专辑智能切换）。

### 当前状态
- `npm run build` 与 `cargo test --lib` 全部通过，发布 `v1.0.0`。

---

## 2026-12-20 — V0.7.44 全屏透明窗防死锁双层看门狗 + React 崩溃自愈 + 播放区歌手/专辑智能切换

### 做了什么
- **根治全屏透明覆盖窗「浮岛消失 + 锁死桌面鼠标」隐患（[lib.rs](src-tauri/src/lib.rs) + [App.tsx](src/App.tsx) + [main.tsx](src/main.tsx)）**：
  - **Rust 侧 900ms 托盘 ACK 看门狗**：新增 `tray_menu_acked` + `tray_opened_ms`，前端收到 `app://tray-menu (open: true)` 立刻回发 ACK；若 WebView2 白屏/崩溃超过 900ms 未应答，20ms 轮询线程自动复位 `tray_menu_open = false` 并强制恢复鼠标穿透；右键二次点击托盘关闭时同步立即恢复穿透。
  - **Rust 侧拖拽死人开关**：轮询检测物理鼠标左键 `GetAsyncKeyState(VK_LBUTTON)`，若 `dragging == true` 但物理左键已松开超过 400ms，自动清除卡死拖拽态并恢复穿透。
  - **前端 `AppErrorBoundary` 自愈护栏**：任何 React 渲染异常（含开发态 HMR 增删 Hook 错位）第一时间调用 Tauri 释放鼠标穿透、关闭托盘/拖拽状态，并在 4 秒防循环冷却下自动重载恢复浮岛。
- **播放界面歌手名 / 专辑名智能判定（[DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 点击播放区歌手名/专辑名时，仅当右侧当前展示的**正好是正在播放歌曲的歌手/专辑**才收起侧栏；若右侧为其他歌手/专辑或空态，直接交叉溶解切换至当前歌曲的歌手/专辑并清空旧返回栈；`.is-active` 亮白高亮同步对齐。

### 当前状态
- `npm run build`（0 报错）与 `cargo test --lib`（2 passed / 0 failed）全部通过；已终止卡死的旧 debug `cymic.exe` 进程。

---

## 2026-12-20 — V0.7.43 搜索清空回退交叉溶解 + 修复歌手/专辑加载态误显「暂无信息」

### 做了什么
- **搜索结果 ↔ 曲库/歌单双态交叉溶解（[DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 为曲库搜索（`lib-search <-> lib-home`）与歌单内搜索（`pl-search-results <-> pl-track-list`）的列表视图补齐 `.panel-dissolve-stage` + `AnimatePresence mode="sync"`（`380ms` 全局 S 曲线交叉溶解）；按 `×` 或 `Esc` 清空搜索词回到原曲库/歌单时不再瞬间硬切，搜索输入过程中同 key 零闪烁。
- **根治歌手/专辑加载时误显「暂无信息」的竞态 Bug + 文案优化（[mediaBridge.ts](src/bridge/mediaBridge.ts) + [DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [src/i18n/index.ts](src/i18n/index.ts)）**：
  - 根因：`openPosterSide` 在 `setSidePanel` updater 内部调用加载器，叠加 `mediaBridge.ts` 中重复请求提前 `return` 仍落入 `finally` 将 `artistLoading/albumLoading` 误清为 `false`，导致网络拉取期间界面提前显示「暂无歌手/专辑信息」。
  - 修复：将副作用移出 `setSidePanel` updater；缓存未命中时同步置空旧详情并立即置 `loading = true`，新增请求序号 `artistReqSeqRef` / `albumReqSeqRef` 与 `skippedForInFlight` 保护；加载中文案优化为「正在加载歌手信息... / 正在加载专辑信息...」（EN: `Loading artist...` / `Loading album...`），仅真实拉取失败或无数据时才显示「暂无歌手/专辑信息」。

### 当前状态
- `npm run build` 0 报错通过；第 3 项（播放界面歌手/专辑按钮智能切换 vs 收起）已输出评估待用户确认。

---

## 2026-12-20 — V0.7.42 禁用非输入控件焦点环与 Tab 键盘焦点漫游

### 做了什么
- **根治按系统音量键亮起按钮白圈与空格误触（[App.tsx](src/App.tsx) + [global.css](src/styles/global.css)）**：
  - 在 `App.tsx` 桌面级护栏中新增 `focusin` 捕获自动失焦（放行 `<input>` / `<textarea>` / `contentEditable`）及 `keydown` 全局拦截 `Tab` 键焦点漫游；
  - 在 `global.css` 全局移除 `button` / `[role="button"]` / `[tabindex]` 的原生 `:focus` / `:focus-visible` 轮廓环，并清理残留的 `.spectrum-style-btn:focus-visible`、`.row-more-btn:focus-visible` 规则；
  - 所有搜索框、外链框、新建/编辑歌单框、Client ID 输入框的打字、`Enter`、`Esc` 与弹窗 `Esc` 关闭完整保留。
- **补入设计规范（[docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md) §5.4）**：明文沉淀「原生无焦点环规范」。

### 当前状态
- `npm run build` 0 报错通过。

---

## 2026-12-19 — V0.7.41 队列/最近与小卡曲库精准整行对齐 + 开发态防锁屏护栏

### 做了什么
- **小卡片曲库 4 整行防底边裁切（[global.css](src/styles/global.css)）**：
  - 仅针对 `.playlist-list-compact` 调整 `gap: 4px → 6px`、行内 `padding: 4px 6px → 5px 6px`，4 整行总高精准落在 `210px`，将第 5 个歌单封面彻底压出可视区外，不改字号且不影响其他列表页。
- **小卡片 & 大卡片队列 / 最近精准整行对齐（[global.css](src/styles/global.css)）**：
  - 小卡片队列 / 最近（`.island-drawer .queue-list-inner`）：`gap: 3px`、行内 `padding: 3px 6px`，5 整行总高 `212px` 完整落入 `214px` 画布，第 6 行从 `215px` 起隐出画布；
  - 大卡片队列 / 最近（`.poster-side-panel .queue-list-inner`）：`gap: 5px`、行内 `padding: 5px 6px`，9 整行总高 `436px` 完整铺满 `436–438px` 画布，第 10 行从 `441px` 起隐出画布；
  - 大卡片曲库双列网格保持现状（保留自然可滚动提示，避免行间断层）。
- **Vite 开发态禁用全屏报错遮罩（[vite.config.ts](vite.config.ts)）**：
  - 新增 `server.hmr.overlay: false`，避免热更新瞬态语法报错时全屏透明覆盖窗卡死桌面交互。

### 当前状态
- `npm run build` 0 报错通过，待用户实测视觉对齐效果。

---

## 2026-12-19 — V0.7.40 角标斜切命中区防挡音量条 + 歌单详情 memo 隔离(P0) + 全站零重排表单(P1) + 死代码清理

### 做了什么
- **缩放角标斜切命中区优化（[global.css](src/styles/global.css)）**：
  - 给 `.island-resize-handle` 加入 `clip-path: polygon(100% 10%, 100% 100%, 10% 100%)` 并贴角至 `right/bottom: 2px`，同时将大小卡音量区 `padding-right` 增至 `6px`——保留完整视觉三微点，彻底消除左上盲区对音量条右端的悬浮遮挡。
- **P0 性能优化：抽离 `PlaylistDetailTrackList` `memo()` 组件（[DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 将 500–653 首歌单详情行与 `filteredPlaylistTracks` 隔离出主渲染树，250ms 播放时间更新不再每秒 4 次全量 Diff 歌单曲目。
- **P1 性能优化：全站表单全面升级为零重排 GPU 动效（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - 编辑歌单与新建歌单均迁入 `.gpu-search-stage`（`translate3d(0, 88px, 0)` + `opacity`），全站彻底消灭 `height: 0 <-> auto` 重排动画并移除 `INLINE_COLLAPSE_TRANSITION` 与 `.inline-dissolve-collapse`。
- **冗余代码清理（[global.css](src/styles/global.css) + [src/i18n/index.ts](src/i18n/index.ts) + [DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 移除已废弃的 `.row-saved-indicator`、`.shortcut-row-del` 样式，以及已移除喜欢/取消喜欢体系的 6 组中英文僵尸 i18n 键。

### 当前状态
- `npm run build` 0 报错通过。

---

## 2026-12-19 — V0.7.39 全形态双缓冲切歌交叉溶解 + 缩放角标两段式对称入出场状态机

### 做了什么
- **全形态（大卡片 / 小卡片 / 胶囊态）封面与曲目信息双缓冲无缝交叉溶解（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - 仅在 `trackDissolveKey (title|artist|album)` 真正变化时触发，同曲内 SMTC 缩略图升级 Spotify 高清封面时静默直换不二次闪烁；
  - 固定双缓冲槽（`prev` + `cur` 零 DOM 堆叠）：封面底层保持 `opacity: 1`、顶层 `0 -> 1`（`380ms` S 曲线）避免透明混合暗坑；歌名/歌手/专辑文本双向交叉溶解 `260ms`，切歌时保留完整点击交互与悬停左滑，0 影响频谱帧率。
- **右下角缩放角标严格两段式对称入出场状态机（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - 入场两段：移入画布缓慢浮现淡角标（`0 -> 0.36`，`380ms`），移上角标缓慢变亮（`0.36 -> 0.96`，`340ms`）；
  - 出场分场景：移离角标但仍在画布内时柔和退回淡角标（`0.96 -> 0.36`，`380ms`）并驻留；直接从角标滑出画布外先退回淡角标（`380ms` + `420ms` 驻留）再缓慢消失（`0.36 -> 0`，`680ms`）；途中移回实时打断衔接。

### 当前状态
- `npm run build` 0 报错通过。

---

## 2026-12-19 — V0.7.38 零重排 GPU 搜索框动效 + 托盘交叉溶解修复 + 角标缓淡出 + 缩放放宽至 75%~125%

### 做了什么
- **曲库与歌单内页搜索/外链框升级为零重排 120fps GPU 动效（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - 根因：旧版 `height: 0 <-> 28px` 动画每帧触发下方 500+ 首歌单行全量重排导致卡顿；
  - 新方案 `.gpu-search-stage`：搜索条以纯 GPU `opacity + translate3d` 浮现，下方滚动列表以纯 GPU `translate3d(0, 34px, 0)` 平滑下移，全程 **0 次 Layout 重排**，无论 10 首还是 653 首歌单均满帧线性丝滑。
- **修复托盘断开连接交叉溶解与警示红生效问题（[global.css](src/styles/global.css)）**：
  - 提高 `.tray-menu-item.tray-disconnect-item.tray-item-danger-armed`（含 `:hover` / `:active` / `svg`）选择器权重，避免被通用 `:hover` 覆盖；统一改用 `380ms cubic-bezier(0.32, 0.08, 0.24, 1)` S 曲线（与面板交叉溶解一致），文字、图标与警示红底同步平滑交叉溶解。
- **右下角缩放角标延长淡出停留时间（[global.css](src/styles/global.css)）**：
  - 移出卡片改为 `450ms` 驻留 + `720ms` 缓淡出（总计约 `1.17s` 反应窗口），移入卡片保持 `240ms` 零延迟即时唤醒。
- **缩放比放宽至 `75% ~ 125%`（[DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 更新 `MIN_UI_SCALE = 0.75`、`MAX_UI_SCALE = 1.25`，并补齐基于实时屏幕可用宽高的 `maxFitScale` 安全夹紧，防止小屏溢出。

### 当前状态
- `npm run build` 0 报错通过；第 1 项「主播放界面封面与歌名/歌手/专辑交叉溶解」评估已回报待确认。

---

## 2026-12-19 — V0.7.37 修复图钉形态切换重锁 + 大小卡等比图标体系 + 托盘交叉溶解 + 曲库暗色按钮微调

### 做了什么
- **修复图钉解锁后切形态自动重锁 Bug（[DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - `connectSpotifyTick` 的 `useEffect` 原先依赖了 `posterMode`，导致托盘点过一次连接后，后续每次大小卡切换都重跑 `setPinned(true)`；现改用 `posterModeRef` + `lastConnectTickRef` 仅响应新点击，图钉状态在大小卡间 100% 共享同步。
- **大小卡片分档等比设定图标尺寸（[DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 小卡片内部统一：抽屉顶栏 `12.5px`、顶部辅助钮 `13.5px`、主加歌钮 `14.5px`、底栏工具组 `13.5px`；
  - 大卡片在小卡基础上等比放大 ~`1.11×`：侧栏顶栏 `14px`、顶部辅助钮 `15px`、主加歌钮 `16px`、底栏工具组 `15px`。
- **托盘断开连接改为真交叉溶解（Cross-Dissolve，[TrayMenuCard.tsx](src/components/TrayMenuCard.tsx) + [global.css](src/styles/global.css)）**：
  - 双层重叠 `inline-grid` 同步反向淡入淡出，彻底消除 `mode="wait"` 的空白闪烁期，与警示红变色同曲线（入 `260ms` / 退 `380ms`）。
- **大卡曲库歌单封面 `...` 菜单钮回退暗色半透明并微调对比度（[global.css](src/styles/global.css)）**：
  - 回退 `22×22px` 深烟灰半透明圆（`rgba(28, 28, 36, 0.78)` + 亮白三点 `0.94` + 柔和暗影），与右下角白色播放钮拉开层次同时在暗色封面上清晰可见。

### 当前状态
- `npm run build` 0 报错通过；缩放范围评估（`85%~120%` vs `75%~125%`）与全站淡入淡出清单已回报。

---

## 2026-12-19 — V0.7.36 全站按钮图标像素对齐审计 + 歌单顶栏去播放重排 + 暗色封面高对比菜单钮 + 托盘断开淡入淡出

### 做了什么
- **右下角缩放角标恢复大尺寸并等比随 UI 缩放（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - 恢复 `32×32px` 热区 + `24×24px` 三微点弧，保留 `transform: scale(var(--ui-scale))` 随整体等比缩放及滚动条/音量区/底行防碰撞留白。
- **简化「查看专辑」SVG 简标（[DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 移除斜向反光弧，改为极简双同心圆唱片（外圈 `r=9.2` + 内孔 `r=2.9`）。
- **托盘断开连接文本与警示红变色接入设计规范淡入淡出（[TrayMenuCard.tsx](src/components/TrayMenuCard.tsx) + [global.css](src/styles/global.css)）**：
  - 文本切换与红/白变色均采用 `260ms cubic-bezier(0.22, 1, 0.36, 1)` 入场与 `420ms cubic-bezier(0.4, 0, 0.2, 1)` 回退。
- **歌单内页移除顶部播放按钮并重排（[DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 右侧操作组统一为 `搜索 — 刷新 — 关闭`（普通歌单与外链歌单一致）。
- **全站图标像素级对齐与尺寸归一化（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [TrayMenuCard.tsx](src/components/TrayMenuCard.tsx) + [global.css](src/styles/global.css)）**：
  - 全局按钮内 SVG 强制 `display: block; flex-shrink: 0`、`padding: 0; line-height: 0` 消除行内基线偏移；
  - 面板顶栏全统一 `13px / 2.05`；大小卡底栏左右工具组全统一 `14px / 1.95`；小大卡顶部辅助钮统一 `14px`、主加歌钮统一 `15px`；`...` 菜单统一 `13px`；托盘菜单统一 `13.5px`。
- **优化大卡曲库暗色封面 `...` 菜单钮可见度（[global.css](src/styles/global.css)）**：
  - `.shortcut-remove-btn` 升级为 `24×24px` 柔白实圆（`rgba(255,255,255,0.92)` + `#09090b` 图标 + `0 4px 12px rgba(0,0,0,0.54)` 阴影），与右下角白色播放钮统一，在暗色与纯白封面上均清晰醒目。

### 当前状态
- `npm run build` 0 报错通过。

---

## 2026-12-19 — V0.7.35 缩放角标防碰撞 + 毫秒级收录判定 + 外链歌单零配额独立封面/菜单 + 托盘连接入口

### 做了什么
- **右下角缩放角标全比例防碰撞（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - 修复角标挂在 `.island-content` 外未跟随 `--ui-scale` 缩放导致 85% 比例偏大撞击音量条/滚动条/时长的根因；
  - 收缩并贴角重排为 `20×20px` 热区 + `16×16px` 三微点弧，绑定 `transform: scale(var(--ui-scale))`，同时给 `.smooth-scroll-rail`（`bottom: 20px`）、`.queue-scroll`/`.side-panel-scroll`（`padding-bottom: 16px`）及大小卡音量区留足安全边距。
- **彻底解决歌曲收录状态延迟与灰色遮罩闪烁（[spotify_byok.rs](src-tauri/src/spotify_byok.rs) + [mediaBridge.ts](src/bridge/mediaBridge.ts) + [DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 主卡点击 `+` 时直接复用已同步的 `media.trackUri`（不再每次阻塞 450ms 请求 `/v1/me/player`）；
  - `checkTrackLiked` 新增 2 分钟内存缓存（同步写入喜欢/取消喜欢变动），`playlist_snapshots` 温缓存由 45s 提至 5 分钟；
  - 取消立即灰罩，仅在冷同步超过 90ms 时才轻示同步态，常规温命中 `< 5ms` 零闪烁直接显示真实勾号。
- **外链官方歌单零配额恢复独立专辑封面 + 完整 `...` 菜单（[spotify_byok.rs](src-tauri/src/spotify_byok.rs) + [lib.rs](src-tauri/src/lib.rs) + [mediaBridge.ts](src/bridge/mediaBridge.ts) + [DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 新增 `spotify_enrich_embed_tracks` 并发走公开 Embed CDN（`open.spotify.com/embed/track/{id}`，0 Spotify Web API 配额）渐进回填每首歌真实封面与 `artist_id`；
  - 新增 `spotify_get_track_album_id` 供点击「查看专辑」时按需单曲解析。
- **曲库按钮互换 + 歌单超长标题左滑 + 专辑简标重绘 + 托盘未连接入口**：
  - 曲库顶栏右侧搜索与外链互换为 `搜索 — 外链 — 关闭`；歌单详情标题升级为 `ListGlideText`；
  - 重绘 13px 清晰黑胶唱片 `AlbumDiscIcon` 替换模糊 `Disc3`；
  - 托盘未连接态新增「连接 Spotify」直达项（[TrayMenuCard.tsx](src/components/TrayMenuCard.tsx) + [App.tsx](src/App.tsx)）。

### 当前状态
- `cargo test --lib` 与 `npm run build` 均 0 报错 0 警告通过；第 2 项中歌单内页刷新/播放按钮排布待用户拍板。

---

## 2026-12-19 — V0.7.34 全局纯三点菜单 + 曲库最近播放排序 + 封面自动去黑边 + 歌手限流防护 + 托盘警示红确认

### 做了什么
- **全站曲目行隐藏外部 `+` / `✓`，统一纯悬浮 `...` 菜单（方案 A，[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [mediaBridge.ts](src/bridge/mediaBridge.ts) + [global.css](src/styles/global.css)）**：
  - 队列、最近播放、曲库搜索、歌手主页、专辑详情、歌单详情全部统一为行尾悬浮 `...`（主播放器右上角 `+` 按钮保留）；
  - 停止切页/滚动时批量调 `onCheckTracksSaved` 轮询，改为点击某首歌 `...` 时按需单曲判定，大幅降低 Spotify Dev Mode 配额消耗；
  - 非歌单页 `...` 未收录显示 `查看歌手 / 查看专辑 / 加入歌单`，已收录追加 `移出歌单`（点进勾选页自动将已收录歌单置顶，点 `+` 添加、点 `✓` 移出）；
  - 歌单详情页 `...` 统一提供 `查看歌手 / 查看专辑 / 加入歌单 / 移出歌单`；
  - 移除独立「喜欢 / 取消喜欢」文案，「已点赞」详情与提示统一归入歌单交互；
  - 勾选页仅列本人可写歌单 +「已点赞」，并在状态同步完成前锁定防误触（`is-syncing`）。
- **曲库与「加入/移出歌单」按最近播放歌单排序（含「已点赞」，[spotify_byok.rs](src-tauri/src/spotify_byok.rs) + [DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 0 额外接口消耗：合并 `/recently-played` 返回的 `context.uri + played_at`、实时 `media.contextUri` 与本地点击播放时间持久化到 `cymic_playlist_recent_ts_v1`。
- **修复大卡封面边缘暗隙（[mediaBridge.ts](src/bridge/mediaBridge.ts) + [DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - 在 64×64 封面解码阶段自动检测 SMTC / 老版扫描封面自带的对称黑/白边条，动态计算 `--cover-fit-scale`（基准 `1.025`，检测到边条自动放大至最高 `1.24`），静态与悬浮均 100% 满框无隙。
- **歌手/专辑接口限流加固（[spotify_byok.rs](src-tauri/src/spotify_byok.rs) + [mediaBridge.ts](src/bridge/mediaBridge.ts)）**：
  - `get_artist_detail` 接入 `catalog` 分桶冷却与 `get_with_retry`，避免冷却期间仍并发 3 请求；前端为 `loadArtistDetail` / `loadAlbumDetail` 补齐在途去重锁 `artistInFlightRef` / `albumInFlightRef`。
- **托盘「再次点击确认断开」改为警示红（[TrayMenuCard.tsx](src/components/TrayMenuCard.tsx) + [global.css](src/styles/global.css)）**。

### 当前状态
- `cargo test --lib` 与 `npm run build` 均 0 报错 0 警告通过；第 3 项 Client ID 入口评估已回报待确认。

---

## 2026-12-19 — V0.7.33 曲库歌单菜单 + 托盘断开连接（方案 5B）+ 队列/最近播放线性平滑动效

### 做了什么
- **队列与最近播放升级为全距离线性 GPU FLIP 滑移（[DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 新增通用 `useLinearFlipList` Hook，按行 `data-flip-key` 记录 `offsetTop`，并在 `requestAnimationFrame` 释放反转位移，修复 Blink 同帧合并导致手动跳歌瞬间上移的问题，同时支持任意跨度跳歌与最近播放顶部新插入滑落。
- **曲库顶栏精简 + 断开 Spotify 迁入托盘菜单（方案 5B，[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [TrayMenuCard.tsx](src/components/TrayMenuCard.tsx) + [App.tsx](src/App.tsx)）**：
  - 曲库顶栏改为左「曲库 + 刷新」、右「外链 / 搜索 / 关闭」；
  - 托盘右键菜单在已连接 Spotify 时显示「断开 Spotify」，采用 3.5 秒二次点击防误触确认。
- **曲库歌单接入统一 `...` 菜单（[spotify_byok.rs](src-tauri/src/spotify_byok.rs) + [lib.rs](src-tauri/src/lib.rs) + [mediaBridge.ts](src/bridge/mediaBridge.ts) + [DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 后端新增 `spotify_update_playlist`（`PUT /v1/playlists/{id}`）、`spotify_unfollow_playlist`（`DELETE /v1/playlists/{id}/followers`）与 `cached_user_id` 判定 `is_owner`；
  - 大小卡片除「已点赞」外均显示悬浮 `...`：自有歌单提供「编辑歌单」（复用内联 `.create-pl-form`，无 `autoFocus`）+「移出曲库」；收藏歌单提供「移出曲库」（走底部二次确认）。

### 当前状态
- `cargo test --lib` 与 `npm run build` 均 0 报错 0 警告通过；第 2、3、4、5、6 项待用户确认设计方案后实施。

---

## 2026-12-19 — V0.7.32 歌单更名为「曲库」+ 底部 Toast/确认卡统一为 `...` 菜单黑曜石材质

### 做了什么
- **页面更名（[src/i18n/index.ts](src/i18n/index.ts)）**：
  - 将 `playlists` 统一更名为「曲库」（英文 `Library`），`refreshPlaylists` 更名为「刷新曲库」（`Refresh Library`）。
- **底部 Toast 与二次确认卡统一为 `.track-menu-card` 视觉材质（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - 废除柔白底黑字样式，1:1 复刻 `...` 弹出菜单的 `#0c0c10` 纯色黑曜石底座 + 专辑色/玫瑰红径向柔光层（`.track-menu-glow`）+ 微颗粒纹理层（`.track-menu-grain`）+ 深落影；
  - 保留无描边、无毛玻璃、无前导图标、`260ms / 420ms` 渐入渐出与大卡侧栏展开时居中右侧卡片的定位规则。
- 同步更新 [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md) 与 [GEMINI.md](GEMINI.md)。

### 当前状态
- `npm run build` 0 报错通过；第 1、2、3、5 项待用户拍板评估方案后实施。

---

## 2026-12-19 — V0.7.31 分桶 429 限流隔离 + 歌单手动刷新兜底 + 修复自有歌单排序/封面污染 + 外链 `...` 菜单

### 做了什么
- **彻底解决 429 互相连累与配额黑洞（[spotify_byok.rs](src-tauri/src/spotify_byok.rs) + [mediaBridge.ts](src/bridge/mediaBridge.ts)）**：
  - 实证排查 `cymic_error.log` 发现 `GET /v1/tracks?ids=...` 被 Spotify Dev Mode 罚入 5 小时+（`18,885s`）限流桶，且单全局 `rate_limit_until` 导致一个桶限流把「已点赞」等正常接口一并锁死；
  - 彻底移除 `embed_enrich_tracks` 的批量 `/v1/tracks` 调用（外链官方歌单 0 Web API 消耗）；
  - 将限流熔断升级为**分桶冷却 `HashMap<bucket, Instant>`**（`playlists` / `liked` / `catalog` / `player` 完全隔离互不连累）；
  - 歌单列表与详情常规切页优先命中缓存（5 分钟 TTL + 缓存命中 0 网络请求），大幅降低 Dev Mode 额度消耗。
- **修复 V0.7.30 引入的自有歌单倒序变正序 + 封面全变歌单封面 Bug（[spotify_byok.rs](src-tauri/src/spotify_byok.rs)）**：
  - 移除自有歌单遇到 429 时降级去拉公开嵌入页的逻辑，自有歌单始终只走 Spotify Web API 保持 `added_at DESC`（最新添加在前）与每首歌独立专辑封面。
- **新增歌单列表与歌单详情「手动刷新」按钮（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [mediaBridge.ts](src/bridge/mediaBridge.ts)）**：
  - 歌单列表顶栏（`断开 → 刷新 → 外链 → 搜索 → 关闭`）与歌单详情顶栏（`刷新 → 搜索 → 播放 → 关闭`）均新增 `<RefreshCw />` 手动强刷按钮，用于在 Spotify 桌面/网页端增删歌单或曲目后一键同步。
- **外链歌单移除按钮升级为统一 `...` 菜单 + 支持收藏路人公开歌单（[spotify_byok.rs](src-tauri/src/spotify_byok.rs) + [lib.rs](src-tauri/src/lib.rs) + [DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 新增 `spotify_follow_playlist`（`PUT /v1/playlists/{id}/followers`）；
  - 大小卡片外链歌单均换用 `<MoreHorizontal />` 按钮并复用 `.track-menu-card` 视觉/材质/弹簧动效：Spotify 官方歌单仅显示「移出曲库」，路人公开歌单显示「添加到曲库」+「移出曲库」（移出仍走底部二次确认）。
- 同步更新 [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md) 与 [GEMINI.md](GEMINI.md)，并记录待办：**将底部 Toast 替换为 `...` 菜单同款配色与材质**。

### 当前状态
- `cargo test --lib` 与 `npm run build` 均 0 报错 0 警告通过。

---

## 2026-12-19 — V0.7.30 根治 Spotify 429 持续限流 + 放大 3 微点缩放角标 + 外部歌单行对齐

### 做了什么
- **根治查看自有歌单偶发持续 `429 Too Many Requests`（[spotify_byok.rs](src-tauri/src/spotify_byok.rs) + [mediaBridge.ts](src/bridge/mediaBridge.ts)）**：
  - 根因定位（来自 `cymic_error.log`）：`loadPlaylists` 存在并发重发，且 `get_with_retry` 把 Spotify 真实 `Retry-After` 强行截断成 `3s` 后立即重撞，同时后台批量补图/检查收藏继续请求 `api.spotify.com`，导致 30s 限流窗口被反复重置延长；
  - 后端新增全局共享限流熔断器 `rate_limit_until`：遇到 `429` 时记录并遵守 Spotify 真实 `Retry-After`（仅 `≤ 3s` 短限流自动退避重试 1 次，长限流立刻停止撞墙并友好提示剩余等待秒数）；限流冷却期间自动静默跳过 `embed_enrich_tracks`、`check_tracks_liked` 等非核心后台请求；自有公开歌单遇 429 时还可自动走 0 配额公开嵌入页降级展示曲目；
  - 前端 `loadPlaylists` 新增在途去重锁 `playlistsInFlightRef` 与 `12s` 静默刷新冷却，彻底消灭同秒双发 `GET /v1/me/playlists`。
- **放大右下角 3 微点缩放角标适配大号 Windows 鼠标光标（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - 热区扩大至 `32×32px`、三微点弧线放大至 `24×24px`（中心点 `r=2.35`，侧点 `r=1.85`）；悬浮到卡片任意区域时先以 `0.36` 柔显预览定位，鼠标移上角标再提亮至 `0.96` 纯白，即使使用最大号 Windows 光标也不再遮挡找不着。
- **对齐小卡片外部歌单行的曲目数与移除按钮位置（[DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 小卡片外部歌单行第二行改为与曲库歌单一致的 `Spotify` 副标题，右侧 `.queue-dur` 以同款 `Michroma` 字体显示 `100 首`，悬浮移除 `×` 按钮移至曲目数左侧。

### 当前状态
- `cargo test --lib` 与 `npm run build` 均 0 报错 0 警告通过。

---

## 2026-12-19 — V0.7.29 官方公开嵌入页曲目解析 + 底部柔白二次确认条 + 弧形三微点缩放角标

### 做了什么
- **接入 Spotify 官方公开嵌入页解析，补齐官方歌单曲目列表与曲目数（[spotify_byok.rs](src-tauri/src/spotify_byok.rs) + [mediaBridge.ts](src/bridge/mediaBridge.ts) + [DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 新增 `fetch_public_embed_playlist` 解析 `https://open.spotify.com/embed/playlist/{id}` 的 `__NEXT_DATA__` 结构化数据（最多 100 首曲目、标题、歌手、精确 `spotify:track:...` URI、时长与封面），并通过 `GET /v1/tracks?ids=...`（50 首/批）自动补齐每首歌独立专辑封面、`artist_id` 与 `album_id`；
  - `resolve_playlist_shortcut` 同步返回 `track_count`，已保存的旧快捷歌单点进详情后自动回填曲目数，外层卡片即可显示真实曲目数（如 `100 首`）；官方只读歌单的曲目菜单改为支持「加入歌单 / 查看歌手 / 查看专辑」，不再显示无效的「移出歌单」；
  - 无法从公开嵌入页获取的千人千面个性化推荐歌单仍平滑回退到直连播放提示。
- **高危操作统一接入底部居中二次确认卡片（方案 A）（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css) + [i18n/index.ts](src/i18n/index.ts)）**：
  - 覆盖「断开 Spotify 连接」「移除快捷歌单」「移出歌单 / 取消喜欢」全部 3 类操作；
  - 1:1 复用 Toast 的 `#f2f2f5` 柔白无描边平面卡片、方案 C 双层投影、`260ms / 420ms` 非对称淡入淡出与底部居中锚点（大卡片展开侧栏时锁在侧栏底部居中），含「取消」与沉稳暗红 `#b91c1c`「确认」按钮，点击外部或按 `Esc` 立即取消。
- **右下角缩放角标升级为「方案 3 · 弧形三微点」+ 断开图标光学等比校准（[DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 换用沿圆角内弧排布的三颗微点矢量图形，与圆角黑曜石卡片及声核设计语言完全协调；
  - `<Unlink />` 缩至 `size={10.5}`，光学尺寸与同行 `Link2` / `Search` 图标一致。
- 同步更新 [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md) 与 [GEMINI.md](GEMINI.md)。

### 当前状态
- `cargo test --lib` 与 `npm run build` 均 0 报错 0 警告通过，待用户本地实测确认。

---

## 2026-12-19 — V0.7.28 外链交互规范对齐 + 缩放角标与缩小时黑边修复 + 频谱 2 互补色发灰断层修复

### 做了什么
- **歌单页顶栏防误触重排与外链交互规范化（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [mediaBridge.ts](src/bridge/mediaBridge.ts) + [i18n/index.ts](src/i18n/index.ts)）**：
  - 顶栏图标按低频隔离 + 高频靠右重排为：`断开连接 (Unlink)` → `外链 (Link2)` → `搜索 (Search)` → `关闭 (X)`；
  - 移除外链输入框 `autoFocus`，遵守全站人工单击聚焦标准；
  - 外链输入与确认按钮 1:1 复用新建歌单的 `.create-pl-row` + `.byok-input` + `.byok-connect-btn`（纯白圆角实心底 + 黑色 `<Check />`）；
  - 单击已添加的外部歌单卡片不再自动播放（添加链接也不再擅自切歌），改为统一进入歌单详情页（普通公开歌单正常拉取曲目，Spotify 官方 `37i9d...` 歌单 0ms 打开干净详情页并提示点右上角播放）；只有点击播放图标才会起播。
- **修复右下角缩放角标裁切与 `< 100%` 缩放时右/底多出黑块 Bug（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - 角标位置内缩至 `right: 5–6px; bottom: 5–6px`（`22×22px` 热区 + `16×16` 同心圆弧矢量），彻底避开 `.island-shell` 的 `26px / 32px` 圆角裁剪边界，大小卡片均清晰可悬浮；
  - 为 `zoom` 缩放态下的 `.poster-shell-row` / `.island-expanded` 显式传入基准宽高 `width: baseDims.width, height: baseDims.height`，根除 Blink 在 `< 1.0x` 缩放时对 `width/height: 100%` 重复乘以 `zoom` 导致右侧与底部漏出黑色 `#08080b` 空块的偶发问题。
- **修复频谱 2 互补色封面出现左右配色断层/右半发灰 Bug（[SpectrumVisualizer.tsx](src/components/SpectrumVisualizer.tsx)）**：
  - 将水平双色插值由线性 RGB 改为 **HSL 最短弧色相插值 + 连续饱和度曲线**，彻底消除蓝+黄（如《BORDERS》）等互补色封面在 RGB 中段相消触发 `rawSat <= 0.06` 阈值断崖变灰的现象。
- 将「禁用 `autoFocus`」「复用 `.byok-connect-btn` 确认按钮」「单击外部歌单进详情不自动播」「顶栏图标防误触排序」全部写入 [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md) 与 [GEMINI.md](GEMINI.md)。

### 当前状态
- `npm run build`（`tsc` + Vite）0 报错通过，待用户本地实测确认。

---

## 2026-12-19 — V0.7.27 歌单链接快捷播放入口 + 右下角等比拖拽缩放（0.85x–1.2x）+ 频谱 2 加密至 12 行

### 做了什么
- **新增「手动粘贴歌单链接快捷播放入口」（[spotify_byok.rs](src-tauri/src/spotify_byok.rs) + [lib.rs](src-tauri/src/lib.rs) + [DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css) + [i18n/index.ts](src/i18n/index.ts)）**：
  - 后端新增 `spotify_resolve_playlist_shortcut`：支持粘贴任意 Spotify 网页链接（含 `/intl-zh/playlist/...`）、`spotify:playlist:...` URI 或裸歌单 ID，并通过公开 oEmbed 尽力补齐官方歌单标题与封面缩略图；
  - `play_context` 针对 Spotify 官方/算法歌单（`37i9d...`）自动跳过会被 Dev Mode 404 的曲目拉取，直接发送 `PUT /v1/me/player/play { context_uri }` 供一键实测播放；
  - 歌单页顶栏新增链接按钮，添加后持久化在本地 `localStorage`（上限 24 条），大小卡片均在「快捷入口」分区展示并支持点击直播与悬浮移除。
- **新增小卡片与大卡片右下角单角锁定纵横比拖拽缩放（`0.85x ~ 1.2x`，不在托盘加选项）（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - 仅在展开态（小卡片 / 大卡片）右下角提供隐形圆弧热区，悬浮显现、拖拽实时跟手（临时停用弹簧延迟与点击穿透）并显示极简 `Michroma` 百分比胶囊，双击热区一键重置为 `100%`，缩放比例持久化至 `localStorage`；
  - 外壳宽高、圆角、9 宫格吸附与 Win32 点击穿透热区按 `effectiveScale` 精确同步，内部布局采用 WebView2 原生 CSS `zoom` 重栅格（文字/图标零发糊），并同步按缩放倍率校准歌词 `.is-edge-clipped` 整行裁切守卫。
- **频谱 2（纯净电子 VFD 矩阵）由 9 行加密至 12 行（[SpectrumVisualizer.tsx](src/components/SpectrumVisualizer.tsx)）**：
  - 保持 100% 满亮实格、HSL 纯色渐变与施密特防抖滞回不变，将 `VFD_ROWS` 从 `9` 加密至 `12`、`rowGap` 调为 `1.3px`（单格约 `2.56px`），波峰曲线更线性细腻且无残格杂边。
- 同步更新 [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md)。

### 当前状态
- `cargo test --lib` 与 `npm run build` 均 0 报错 0 警告通过，待用户实测 3 项新特性手感。

---

## 2026-12-19 — V0.7.26 频谱 1 单次高阻尼微回弹 + 频谱 2 独立 Hi-Fi VFD 峰值滞留修复

### 做了什么
- **频谱 1（柱状重力键帽）新增单次高阻尼微回弹（[SpectrumVisualizer.tsx](src/components/SpectrumVisualizer.tsx)）**：
  - 完整保留原柱体推升与惯性抛起曲线；新增每列 `capBounced` 状态位，键帽从高处落回柱顶或底面（`v < -1.15`）时按 `0.34`（撞柱）/ `0.31`（落地）轻磕回弹一次（约 `3–4px`），二次触碰立即稳停，杜绝连环碎颤。
- **重构频谱 2（纯净电子 VFD 矩阵）为无白点逐格荧光粉连续辉度引擎，彻底根治迟钝、掉帧与闪烁（[SpectrumVisualizer.tsx](src/components/SpectrumVisualizer.tsx)）**：
  - 移除顶部白色峰值点，与样式 1 的重力键帽形成清晰差异化；直取原始封面色相改用纯 HSL 同色相明度渐变（`L: 0.34 → 0.78`，第 9 格最亮，彻底消除旧版 RGB 混白与去饱和导致的顶部发灰，同时自带暗色封面明度归一）；
  - 点亮逻辑升级为硬件级**施密特触发滞回**（点亮阈值 `+0.62`、熄灭阈值 `+0.18`，留出 `0.44` 格滞回死区 + `55ms` 单格反向抖动锁定，大跨度鼓点 0ms 放行），所有点亮格均 100% 满亮实色绘制——彻底根除顶格因半透明叠加黑底导致的“顶格反而更深”以及阈值边界闪烁；
  - 保持速升速降电子节拍响应（`barAttack=95 / barDecay=38`），移除每帧多次 `ctx.save / lighter / createRadialGradient` 泛光开销，锁定高帧率与纯净点阵观感。
- 同步更新 [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md) 频谱定稿说明。

### 当前状态
- `npm run build`（`tsc` + Vite）0 报错通过，待用户本地实测手感确认。

---

## 2026-12-19 — V0.7.25 曲库 API 容错重试加固 + 自轮转本地错误日志

### 做了什么
- **曲库与目录读取接口安全加固（[spotify_byok.rs](src-tauri/src/spotify_byok.rs)，前端零改动、正常请求 0ms 额外开销）**：
  - 新增统一 `get_with_retry` 容错层，覆盖 `get_user_playlists`、`get_playlist_detail`、`get_liked_songs_detail`、`get_album_detail`、`get_recently_played`、`search_catalog`：
    - 遭遇意外 `401`（如电脑休眠唤醒后 Token 提前失效）自动强制刷新 Token 并重试 1 次；
    - 遭遇 `429` 按 `Retry-After`（上限 3s）退避重试 1 次，遭遇瞬时 `5xx` 或网络闪断等待 `350–450ms` 重试 1 次；
  - 大歌单并发分页由 8 路降为 4 路，避免触发 Spotify 开发模式 30s 突发滑窗流控；
  - 所有非 2xx 报错统一透出 Spotify 响应体中的 `error.message`，便于快速判断原因；`loadPlaylists` 失败时继续保留已加载歌单。
- **新增轻量自轮转本地错误日志（`%APPDATA%\dev.levi.cymic\cymic_error.log`）**：
  - 零新增依赖、正常播放 0 磁盘 I/O，仅在实际报错时追加一行 `[UTC 时间] [模块] url=... status=... msg=...`；
  - 严禁记录 Token / Client ID 等任何凭据；单文件超过 256 KB 自动轮转为 `cymic_error.log.old`，卸载勾选清除用户数据时一并清理。
- **Toast 提示卡片改版为柔白底黑字无描边平面卡片 + 频谱同款非对称淡入淡出（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - 彻底移除反光高光、3D 立体/内描边、微颗粒、半透明毛玻璃及前置勾号/图标；
  - 改为无描边柔白实色平面卡片（`#f2f2f5` 底 + `12px / 500 Medium` `#09090b` 锐利黑字，报错态 `#b91c1c`；关闭 `font-synthesis` 与常驻 `will-change` 并用 `transform: none` 消除浅底亚像素模糊，搭配沉稳双层外投影）；
  - 大卡片展开侧栏抽屉时将 Toast 锚定在抽屉侧卡片底部居中（同时适配右侧贴边时的镜像方向），不再跨骑左右两卡拼缝；
  - 动效改写为常驻节点纯 CSS GPU 合成过渡（参考频谱切换按钮的非对称节奏：入场 `260ms cubic-bezier(0.22, 1, 0.36, 1)`、出场 `420ms cubic-bezier(0.4, 0, 0.2, 1)`，伴随 `4px` 轻微上浮/落回），消除卸载闪现与掉帧感；点击卡片可立即关闭且不触发水波纹。
- **沉淀全项目权威设计体系与项目级开发规则（[docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md) + [GEMINI.md](GEMINI.md)）**：
  - 将全局默认视觉铁律（纯实色无描边平面、禁用反光/3D/毛玻璃/硬分割线/彩色 Emoji）、品牌 `[Logo]YMIC` 像素级对齐参数、字体分工、四态尺寸、已定稿频谱/歌词/取色保护清单、全局 UX 交互标准、自定义安装向导定稿规范、性能护栏全部明文归档，供后续迭代直接遵循。

### 当前状态
- `cargo test --lib` 与 `npm run build`（`tsc` + Vite）全部 0 报错 0 警告通过；待用户确认后 `git push`（及按需刷新 `v0.1.0` Release）。

---

## 2026-12-19 — V0.7.24 根治间歇性全员卡顿（SMTC 封面广播风暴 + 笔记本双显卡/EcoQoS 限频）+ 修复当前曲目歌单归属未刷新

### 做了什么
- **彻底解决「RTX 3060 笔记本也会间歇全员卡顿、过一会儿又突然变流畅」的 4 项根因**：
  1. **消除 12.5 次/秒 Base64 封面 IPC 广播风暴与高频 COM 扫描（[smtc.rs](src-tauri/src/smtc.rs)）**：原 `run_watcher_loop` 每 `80ms` 无条件克隆 100–400 KB 封面 Base64 注入 WebView2（每秒 2.5–5 MB `ExecuteScript` JSON + 引发 V8 Major GC 冻结主线程），并每 `80ms` 枚举全系统 Windows 音频会话与进程。现改为差异化推送 + 封面仅变更时发送（稳态 IPC 从 **3.75 MB/s 降至 ~100 B/s**，暂停态 **0 次/秒**），WASAPI 音量探测降至 `480ms`。
  2. **修复双显卡 Optimus 跨卡拷贝与 Windows 11 EcoQoS / Chromium 后台限频（[tauri.conf.json](src-tauri/tauri.conf.json) + [lib.rs](src-tauri/src/lib.rs)）**：移除强制绑定独显的 `--force-high-performance-gpu`（消除与核显 DWM 跨 PCIe 拷贝及独显休眠唤醒 0.2–1.5s 冻结），改为全套 Chromium 非聚焦浮窗反限频参数（`--disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows --disable-features=CalculateNativeWinOcclusion,IntensiveWakeUpThrottling`）；并在 `lib.rs` 启动时通过 Win32 `SetProcessInformation(ProcessPowerThrottling)` 显式禁止 Windows 11 将 `cymic.exe` 压入效率模式（EcoQoS）。
  3. **消除前端高频无谓重渲染与 rAF 布局同步（[mediaBridge.ts](src/bridge/mediaBridge.ts) + [DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：`applyPayload` 与 `syncSpotifyExtra` 增加浅比较去重；`saveCachedSession` 移除对 `positionSec` 的依赖（消除每 2.5s 主线程同步 `localStorage.setItem` 卡顿）；`SmoothProgressBar` 改用 `ResizeObserver` 缓存宽度并将 `positionSec` 移出 rAF `useEffect` 依赖（消除每帧布局读取与每秒 4 次销毁重建 rAF）。
  4. **隐藏浮岛时暂停频谱空跑（[audio_fft.rs](src-tauri/src/audio_fft.rs)）**：仅在 `!island_visible` 时暂停 60Hz `media://spectrum` 推送，可见态 `16ms` 采样与手感 100% 保持原样。
- **修复当前播放歌曲点「加入歌单」不显示已加入状态（[mediaBridge.ts](src/bridge/mediaBridge.ts) + [DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [spotify_byok.rs](src-tauri/src/spotify_byok.rs) + [lib.rs](src-tauri/src/lib.rs)）**：
  - 切歌时同步清空旧 `trackId` / `trackUri`，并在 `300ms / 1.2s / 2.6s` 自动补齐 Spotify 云端播放状态，彻底杜绝旧曲目 URI 残留；当前歌曲打开「加入歌单」时始终实时拉取当前播放曲目 URI 与点赞态。
  - 歌单索引升级为 `v2`（同时索引 URI 与归一化 `曲名|主歌手`），自动匹配单曲版与专辑版等不同 Release URI（如《Lemon》单曲 vs 《STRAY SHEEP》专辑版），且取消勾选时可准确移出该歌单内对应的实际 URI。
- **根治关闭随机播放时短歌单末尾偶发串入另一个歌单的 Bug（[spotify_byok.rs](src-tauri/src/spotify_byok.rs)）**：
  - 新增 `resolve_verified_context_pool` 归属核验与 `extend_uris_from_pool` / `replenish_queue_or_continue` 强护栏：跳播或歌单末尾续播前，先验证待续接曲目确实属于该歌单；若发现上下文过期（如在 Spotify 客户端切了歌单导致旧 `context_uri` 残留），自动实时查 `/v1/me/player` 纠正，仍不归属则直接拒绝拼接，彻底杜绝把另一个歌单从第 0 首接到当前队列末尾。
- **优化歌单外/歌单顶栏点击播放按钮的首播规则（[spotify_byok.rs](src-tauri/src/spotify_byok.rs) + [DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 移除小卡片歌单行播放按钮硬编码的 `offsetPosition = 0`（最早添加曲目），并统一大小卡片与歌单顶栏播放按钮行为：
  - **随机开启时**：从该歌单中真正随机抽取一首云端曲目作为首播 `offset.uri` 并保持完整歌单上下文与原生随机开启（不再总是从最早添加的第 0 首开播）；
  - **随机关闭时**：严格按添加时间倒序（`added_at DESC`）从最新添加的那首歌起顺播。
- **六项界面与交互精细打磨（[spotify_byok.rs](src-tauri/src/spotify_byok.rs) + [lib.rs](src-tauri/src/lib.rs) + [i18n/index.ts](src/i18n/index.ts) + [mediaBridge.ts](src/bridge/mediaBridge.ts) + [DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [App.tsx](src/App.tsx) + [global.css](src/styles/global.css)）**：
  1. **设备页全多语言适配**：新增 `formatDeviceType` 映射全部 Spotify Connect 设备类型（`Computer -> 电脑`、`Smartphone -> 手机`、`Speaker -> 音箱`、`Tablet -> 平板`、`TV -> 电视` 等），刷新按钮与文案同步随中/英切换。
  2. **歌单曲目 `...` 菜单重构**：移除歌单内多余的「加入歌单」，为 `QueueTrackItem` 补充 `artist_id / album_id`，歌单曲目菜单升级为「查看歌手 / 查看专辑 / 移出歌单（或取消喜欢）」。
  3. **专辑详情 & 歌手主页热门歌曲增加「添加到歌单」**：悬浮展示圆环 `+` 或 Cymic 勾选图标，点击直达该曲目的「加入歌单」面板。
  4. **搜索结果 / 歌手热门 / 专辑曲目悬浮按已入歌单状态显示勾号或加号**：新增零延迟 `spotify_check_tracks_saved` 命令（内存直查 v2 歌单索引 + 单次批量校验已点赞），已加入任一歌单或已点赞的曲目悬浮即显示 Cymic 圆环勾号，加减操作后实时联动。
  5. **修复专辑页返回与歌手名跳错人 + 独立顶栏返回按钮**：为 `AlbumDetail` 补充 `artist_id`，将拥挤的 `< 歌手名` 拆分为独立的顶栏左上 `←` 返回按钮（按来路回到搜索/歌单或该专辑歌手主页）与独立可点歌手名（精准跳至该专辑歌手而非当前播放曲目歌手）。
  6. **屏蔽非输入框区域的原生浏览器右键菜单**：在 `App.tsx` 拦截全局 `contextmenu`，消除「返回 / 刷新 / 打印 / 检查」等浏览器菜单干扰，同时保留 `<input>` / `<textarea>` 的右键复制粘贴。
- **全页面曲目悬浮只读打勾状态 + 有界导航栈返回按钮与前端 LRU 缓存上限（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [mediaBridge.ts](src/bridge/mediaBridge.ts) + [global.css](src/styles/global.css)）**：
  - **全页面统一悬浮状态**：队列、最近播放、搜索结果歌曲、歌手主页热门、专辑曲目 5 个列表全部统一接入 `savedTrackUris`；未加入歌单时悬浮显示可点击 `+` 按钮，已加入任一歌单或已点赞时悬浮显示**纯只读 Cymic 勾号**（`.row-saved-indicator`，`pointer-events: none`，零误触取消动作）。
  - **统一同页下钻左上角返回按钮 + 有界导航栈（零 DOM 堆叠）**：新增轻量 `navStack`（上限 `24` 条纯字符串描述符，单条约 60 字节；关闭面板或从主播放卡片打开首层页面时自动清零，首层页不显示 `←`）；在歌手主页（左上角悬浮磨砂 `←`）、专辑页、加入歌单页均按栈深度自适应显隐 `←`，支持无限次「搜索 → 专辑 → 歌手 → 专辑 → 歌手」循环逐级返回。
  - **防套娃内存膨胀保护**：全站始终仅挂载 1 个活跃面板（`AnimatePresence mode="wait"`，O(1) DOM 节点）；为 [mediaBridge.ts](src/bridge/mediaBridge.ts) 补齐 `lruGet / lruSet` 上限（歌手缓存 ≤ 20、专辑缓存 ≤ 20、歌单详情缓存 ≤ 12），`savedTrackUris` 超过 400 条自动裁剪保留最近 320 条。
- **统一全站曲目行仅点击播放图标触发播放 + 列表渐隐截断 + 详情页顶栏按钮像素级对齐（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - 移除 `.album-track-row` 整行 `onClick`（改为仅点击曲目前播放三角按钮触发播放），与队列/最近/歌单详情/搜索/歌手热门 100% 统一，杜绝误点打勾图标或行内空白触发切歌。
  - `.queue-title` 与 `.queue-artist` 统一改为正在播放界面的纯 CSS 右侧 18px 渐隐截断（`text-overflow: clip` + `mask-image`），无生硬 `...` 省略号且绝不遮挡右侧按钮与时长；并新增零开销 `ListGlideText`（静息时零 `ResizeObserver` / 零 `useState`，仅在鼠标悬浮到超长文本时按需测量并按与主卡片完全一致的 `42px/s` + `0.18s` 缓动左滑展示剩余内容），全局覆盖队列、最近、歌单详情、搜索（歌曲/歌手/专辑）、歌单列表、加入歌单、歌手热门及专辑曲目。
  - 抽出共用 `renderSideDetailChrome`（`.side-detail-chrome`，固定 `padding: 14px 14px 4px 14px`），歌手主页（悬浮于肖像之上）与专辑页（固定顶栏不与滚动曲目重叠）以及所有 `.side-panel-inner` 侧栏的左上 `←` 与右上 `×` 实现像素级完全对齐。

### 当前状态
- 前端 `npm run build` 与后端 `cargo test --lib`（0 警告）均已验证通过，已实机确认并推送至 `main`（Release 安装包待后续需要时再统一打包刷新）。

---

## 2026-12-18 — V0.7.23 四级复合同步歌词引擎（本地磁盘缓存 + LRCLIB 繁简纠偏 + 酷狗 + 网易云）

### 做了什么
- **重构 [lyrics.rs](src-tauri/src/lyrics.rs) 升级为四级瀑布流同步歌词引擎（零新增第三方依赖，前端零改动）**：
  - **Tier 0 · 本地磁盘缓存**：通过 [lib.rs](src-tauri/src/lib.rs) 复用 `%APPDATA%\dev.levi.cymic\lyrics_cache\`（按归一化繁简一致键 SHA-256 落盘），仅持久化高置信度的同步 LRC 与纯音乐判定，不永久缓存纯文本或未命中结果；二次切回秒出且支持离线回放。
  - **Tier 1 · LRCLIB 增强**：修复 `/api/get` 拿到无时间戳纯文本就提前返回、跳过 `/api/search` 同步版本的缺陷（纯文本仅暂存为兜底候选）；新增零依赖内置繁简字映射（`trad_to_simp`），在原曲名/歌手含繁体字时自动补查简体版本，显著提升港台华语曲目同步命中率。
  - **Tier 2 · 酷狗公开歌词源**：无登录、无 Cookie、无风控，补齐 LRCLIB 缺失同步轴的华语/粤语/杰威尔系曲库；严格校验繁简归一化歌名、主歌手与 `±10s` 时长，拦截 Cover / 翻唱 / 伴奏 / Remix 误匹配，支持 UTF-8 BOM 与 `[offset:...]` 时间偏移解析。
  - **Tier 3 · 网易云公开歌词源**：补齐独立音乐、日韩与 ACG 同步歌词缺口，沿用同一严格匹配护栏并自动识别「纯音乐，请欣赏」。
  - **兜底**：三级均无同步轴时回落至已暂存的纯文本歌词，绝不伪造假时间戳。

### 当前状态
- `cargo test --lib lyrics::tests -- --include-ignored --nocapture` 全部通过且 0 警告：繁简匹配与 Cover 拦截单测、BOM+offset LRC 解析单测、以及实网三级直连测试（《人魚的眼淚 / 南拳媽媽》LRCLIB 同步命中 + 酷狗直连 36 行同步 LRC + 网易云《富士山下 / 陈奕迅》63 行同步 LRC）均验证通过。

---

## 2026-12-18 — V0.7.22 托盘 `[Logo]YMIC` 与同心虚线涟漪图标 + 搜索专辑分形态排版与悬停淡入卡面

### 做了什么
- **系统托盘品牌头与液态涟漪图标升级（[TrayMenuCard.tsx](src/components/TrayMenuCard.tsx) + [global.css](src/styles/global.css)）**：
  - 托盘顶部升级为安装器同款 `[Logo]YMIC` 组合（紧裁 `viewBox` Logo `8.2×9.4` + `translateY(1.35px)` 与 `12px` 原生 `Michroma` `YMIC` 像素级对齐）。
  - 重绘「液态涟漪」简标为纯圆同心水波（中心圆点 `r=1.8` + 等距双层虚线圆环 `r=5.9 / 10.825`，内外径向留白严格相等 `3.275` 单位）。
- **搜索结果「专辑」方案 A 落地 + 统一间距 + 透明静息卡面（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - 小卡片搜索「专辑」改为横向紧凑列表行（`.search-album-row`，`34×34` 封面 + 完整专辑名与年份），单页完整容纳 3 张专辑零裁切；大卡片保留 2 列专辑画廊并将行距与内边距微调（`row-gap: 14px; padding: 8px`），精准贴合 2 整行不露第 3 行顶边。
  - 统一「搜索框 — 分类标签 — 结果列表」垂直间距（`.catalog-tabs` 上下对称 `2px`）。
  - `.release-card` 默认背景改为 `transparent`（静息时纯封面悬浮于黑曜石底面，无灰色底框），悬浮时以全局缓动（`220ms cubic-bezier(0.22, 1, 0.36, 1)`）柔和淡入。
- **彻底修复三种歌词动效顶部/底部残字（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - 保留小卡片已确认的 `14.5px` / `padding: 6.5px` / `gap: 7px` 排版，大卡片同步统一为 `14.5px` / `gap: 8px` 减少无谓折行。
  - 在歌词 FLIP `useLayoutEffect` 落位阶段加入「整行边界防裁切检测（`.is-edge-clipped`）」：凡文本墨迹会被视口顶部或底部切到的整行自动以各风格原生 GPU 透明度曲线渐隐至 `opacity: 0`（对单行与 2–3 行折行长歌词在大小卡片、流光/涟漪/静谧 3 种形态下均 100% 生效，且无 `mask-image` 伪影）；用户手动滚轮浏览时自动全显，2.2s 复位后自动恢复整行干净呈现。

### 当前状态
- 前端 `npm run build` 验证通过；待你复核实机效果后统一重打包、推送 GitHub `main` 并刷新 `v0.1.0` Release。

---

## 2026-12-18 — V0.7.21 根治系统托盘右键偶发卡顿 + 安装向导 Michroma 粗体品牌头

### 做了什么
- **查明并根治系统托盘右键偶发响应极慢/卡顿（[lib.rs](src-tauri/src/lib.rs) + [smtc.rs](src-tauri/src/smtc.rs) + [TrayMenuCard.tsx](src/components/TrayMenuCard.tsx)）**：
  - **根因 1（主线程阻塞风暴）**：`spawn_hover_wake_poller` 后台线程每 `20ms` 调 `window.outer_position()` 与 `window.scale_factor()`，在 Windows Tauri v2 下等同每秒向 Win32 主线程派发 `100` 次同步跨线程阻塞调用；托盘右键回调内部还叠加了 `outer_position` / `scale_factor` / 冗余 `win.show()`（触发全屏透明窗 DWM 重绘卡顿）。现改为无锁 `OverlayGeom`（`AtomicI32` / `AtomicU64` + `WindowEvent::Moved` / `ScaleFactorChanged` 监听），主线程跨线程轮询调用降至 **0 次/秒**，并移除托盘右键冗余 `win.show()`、优先 `emit("app://tray-menu")` 再聚焦。
  - **根因 2（任务栏焦点竞态吞右键）**：右键点托盘图标时 Windows 任务栏先触发 `MouseDown -> window.blur` 关闭菜单，随后 `MouseUp` 到达 Rust 造成状态竞态吞点击或闪关。现加入 `tray_last_closed_ms`（`260ms` 消抖）与 `TrayMenuCard` 打开前 `260ms` 忽略任务栏焦点交接 `blur`。
  - **根因 3（同步 COM 命令偶发卡主线程）**：将 `media_next` / `media_prev` / `media_seek` / `media_set_volume` / `media_set_mute` 改为 `async fn` + `spawn_blocking`，防止慢 SMTC / WASAPI COM 调用阻塞托盘消息循环。
- **修复全曲库搜索 `400 Bad Request`（[spotify_byok.rs](src-tauri/src/spotify_byok.rs)）**：
  - Spotify 2026 年 2 月 Web API 调整将 `/v1/search` 的 `limit` 上限由 `50` 降至 `10`，原 `limit=12` 被拒；现修正为 `limit=10`，并在非 2xx 错误时透出 Spotify 原始 `error.message` 便于排错。
- **安装向导品牌头升级（[installer/build.rs](installer/build.rs) + [installer/ui/index.html](installer/ui/index.html) + [installer/src/main.rs](installer/src/main.rs)）**：
  - 编译期内联本地 `Michroma-Regular.woff2`（零外网依赖），用紧裁 `viewBox` 的 Cymic Logo 直接替代首字母 `C` 组成 `[Logo]YMIC`（原生 `25px Michroma`，Logo `17.8×20.5` + `translateY(1.5px)` 顶底与字母精确齐平）；`23.0 MB` 体积提示移至目录栏下方并与下方复选框文字左对齐（`padding-left: 24px`）；版本号 `v0.1.0` 移至左下角，移除左侧底部提示文案。

### 当前状态
- 前端 `npm run build`（2.82s）、后端 `cargo check`（2.89s）、全量发布构建 `scripts/build-installer.ps1 -BuildApp`（`Cymic_0.1.0_x64-setup.exe` 19.15 MB + `Cymic_0.1.0_x64_portable.exe` 23.01 MB）及安装器启动冒烟测试全部通过（本地待确认后推送 GitHub & 刷新 Release）。

### 待办
- **制作 Cymic 产品发布渲染宣传视频**（Remotion + 真实组件 + FFmpeg / Blender）。
- **后续规划**：macOS 版 + Apple Music 接入 + 托盘可选打赏入口。

---

## 2026-12-18 — V0.7.20 暗底亮色点缀封面取色升级 + 竖胶囊暗封面边界 + 频谱样式 3 等速线性回流

### 做了什么
- **升级封面取色算法（[mediaBridge.ts](src/bridge/mediaBridge.ts)）**：
  - 将内部采样步长从隔像素（`28×28`）升级为全像素（`60×60`，边距 `2px`），精准捕获边缘排布的小字与徽标（如 *Dr. Dre — 2001* 顶部与底部的翠绿字样与绿叶）。
  - 在整体彩色占比 `< 12%` 时新增「暗底高饱和主体色识别门控」：当检测到高饱和焦点色簇（`avgSat >= 0.36` / `meanSat >= 0.40`，暗底面积 ≥ `0.7%` 或极简底 ≥ `2.2%`）时，不再误判为黑白灰阶，自动生成忠实高辨识度的同色系明暗渐变（实测 *2001* 提取翠绿 `#4dc679 → #255636`，*Down* 提取暖金 `#c09b53 → #534427`），同时继续保证纯黑白/低饱和人像封面不泛霓虹。
- **修复竖版/横版胶囊纯黑封面右侧与背景融为一体（[global.css](src/styles/global.css)）**：
  - 为 `.compact-side-cover-wrap::after`（`1px rgba(255,255,255,0.14)`）与 `.compact-cover-wrap::after`（`1px rgba(255,255,255,0.10)`）叠加极细微内描边轮廓环，纯黑封面在深黑曜石底色上四边边界清晰利落，彩色封面视觉无干扰。
- **升级主程序频谱样式 3 为恒定速率线性回流（[SpectrumVisualizer.tsx](src/components/SpectrumVisualizer.tsx)）**：
  - 为 `drawMirroredNeedles` 新增独立 `phys.needleH` 状态（零改动已定稿的样式 1 重力帽、样式 2 VFD 矩阵与 `audio_fft.rs`），所有 40 根对称细针按完全相同的恒定像素/秒速率线性下落（`maxHalf * 1.05 * dt`），短柱先归位、长柱慢归位，彻底消除指数衰减齐刷刷同时归零；暂停自动休眠至 `0fps` 同步覆盖 `needleH`。

### 当前状态
- 前端 `npm run build`（`tsc && vite build`，3.34s，0 errors）通过；使用真实 *2001* 与 *Down* 封面像素模拟验证取色结果准确。

### 待办
- **安装向导顶部品牌字与 Logo 调优**：顶部 `CYMIC` 改用 `Michroma` 字体（注：Michroma 原生仅有 Regular 400 字重，可结合极轻描边加粗），略微增大字号并等比放大左侧 Logo，完成后重新打包刷新安装器。
- **制作 Cymic 产品发布渲染宣传视频**（Remotion + 真实组件 + FFmpeg / Blender）。
- **后续规划**：macOS 版 + Apple Music 接入 + 托盘可选打赏入口。

---

## 2026-12-18 — V0.7.19 自研无边框黑曜石 WebView2 安装/卸载器 + 一键发布脚本（替代 NSIS）

### 做了什么
- **新增独立自研安装/卸载器 crate（[installer/](installer)）**：
  - 彻底替代 NSIS MUI2，复用仓库已有的 `tao 0.38` + `wry 0.58` + `flate2 1.1` + `windows 0.58` + `winreg 0.56` + `tauri-winres 0.3`（零新增第三方依赖）。
  - **一体化无边框黑曜石视觉（`756×444`，零分割线、全无损矢量 SVG、原生高 DPI）**：午夜靛紫黑曜石氛围底色 + 100% 原创零版权虚拟封面（`Still Water — Sora Veil`）+ 1:1 像素复刻真实 Cymic 胶囊与小卡片（默认样式 3 极简对称细针，恒定像素/秒线性匀速回流）；主按钮纯平白底黑粗字、次按钮半透明边框白粗字、零悬浮上移、无红色卸载警告、全文去重名统一称呼「浮岛」。
  - **完整安装/卸载能力**：`build.rs` 自动读取 `tauri.conf.json` 版本号、gzip-9 压入 `cymic.exe` 并内嵌官方 `icon.ico` 与 Windows 版本元数据；支持原生 Win32 `IFileOpenDialog` 选目录、升级前自动关闭旧进程、64KB 流式解压真实进度条、COM `IShellLinkW` 创建桌面与开始菜单快捷方式、注册 `HKCU\...\Uninstall\Cymic` 系统标准卸载项、复用自身作为 `uninstall.exe --uninstall`（支持可选清理 `%APPDATA%/dev.levi.cymic` 与延迟自清理残留目录）；WebView2 数据目录固定在 `%TEMP%\cymic-setup-wv2`，不污染下载目录与安装目录。
- **固化以后封装标准（[build-installer.ps1](scripts/build-installer.ps1) + [package.json](package.json)）**：
  - 新增 `npm run build:release` / `npm run build:installer` 一键产出 `release/Cymic_<ver>_x64-setup.exe` 与 `release/Cymic_<ver>_x64_portable.exe`。
  - 清理废弃的 NSIS 位图（`nsis-sidebar.bmp` / `nsis-header.bmp`）及 `tauri.conf.json` 旧 NSIS 配置，同步更新 [README.md](README.md)。

### 当前状态
- 发布版编译通过：`Cymic_0.1.0_x64-setup.exe`（19.1 MB，图标与 VersionInfo 验证通过），安装模式与 `--uninstall` 卸载模式实机启动、WebView2 渲染就绪与干净退出均已验证通过；已推送 GitHub `main` 并覆盖更新 `v0.1.0` Release 安装包。

### 待办
- 升级封面取色算法：修复黑底少量高饱和点缀封面（黑绿 `2001`、黑金 `Down`）在小卡片与横/竖胶囊频谱中被压成灰阶的问题。
- 优化左右吸附竖版迷你胶囊（`island-compact-side`）纯黑封面右侧与黑曜石背景融在一起的边界辨识度。
- 升级 Cymic 主程序频谱样式 3（`SpectrumVisualizer.tsx`）：改用恒定速率线性回流，让短柱先归位、长柱慢归位。
- 制作 Cymic 产品发布渲染宣传视频（Remotion + 真实组件 + FFmpeg / Blender）。
- 后续规划：macOS 版 + Apple Music 接入 + 托盘可选打赏入口。

---

## 2026-12-18 — V0.7.18 修复审计查出的 2 处隐性副作用（抽屉关闭跳动 + 队列行内过渡残留）

### 做了什么
- **修复左/右边缘与自由态小卡片关闭抽屉时的 +127px 跳动（[DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 新增同步闭抽保护状态 `keepDrawerLayout`（关闭抽屉瞬间同步保持 `.has-drawer` 顶对齐 `420ms`，待外壳从 `468px` 平滑缩回 `214px` 后无缝切换回居中锚定），彻底消除 1 帧下跳。
- **修复队列切歌 FLIP 后前 12 行悬停渐亮失效与合成层残留（[DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 在 `QueueTrackList` 上滑动画结束（`240ms`）及卸载时自动清空前 12 行的行内 `style.transition` 与 `style.transform`，恢复 `.queue-item` 的 `background 140ms ease` 柔和悬停过渡并释放多余合成层。

### 当前状态
- 前端 `tsc && vite build`（3.32s，0 errors）验证通过。

---

## 2026-12-18 — V0.7.17 回退 `audio_fft.rs` 休眠时长至 `16ms`，恢复白帽物理定稿手感

### 做了什么
- **回退 [audio_fft.rs](src-tauri/src/audio_fft.rs) 采样循环休眠为原定稿值 `16ms`**：
  - 核查确认 V0.7.15 将 `sleep(16ms)` 改为 `12ms` 后，因 `audio_fft.rs` 内的频段平滑系数（`0.62 / 0.24`）与 AGC 衰减（`0.992`）未做 `dt` 归一化，采样频率翻倍间接改变了柱体瞬时速度 `barVel` 与白帽抛起/落体手感；`SpectrumVisualizer.tsx` 中的 `stepPhysics` 本身未曾修改。现已精确还原 `16ms`。

### 当前状态
- Rust `cargo check`（2.14s，0 errors / 0 warnings）验证通过。

---

## 2026-12-18 — V0.7.16 小卡片歌名右侧避让频谱按钮 + 根治搜索框/新建歌单展开收起掉帧与末尾跳动

### 做了什么
- **为小卡片歌名划定右侧安全区（[global.css](src/styles/global.css)）**：
  - 将 `.expanded-title` 宽度限定为 `calc(100% - 26px)`，超长歌名在图钉左侧频谱图标前提前柔和渐隐并支持悬停滑动，彻底杜绝歌名覆盖频谱切换按钮（下方歌手/专辑行保持全宽不受影响）。
- **根治歌单搜索框与新建歌单表单展开/收起卡顿与末尾上顿 Bug（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [SmoothScrollArea.tsx](src/components/SmoothScrollArea.tsx) + [global.css](src/styles/global.css)）**：
  - **末尾忽然向上顿一下根因**：Flex 容器（小卡片 `gap: 6px` / 大卡片 `gap: 8px`）在搜索框高度缩至 `0` 时仍保留一份 `gap`，直到最后一帧卸载节点瞬间抽走 `6–8px` 造成列表猛跳。现同步补齐负 `marginTop`（`-6px` / `-8px` ↔ `0`）并用精确 `height: 28` 替代 `"auto"`，实现 **0.0px 无缝落地**。
  - **动画掉帧根因**：展开/收起高度变化每帧触发下方 `SmoothScrollArea` 的 `ResizeObserver` 同步强制布局测量。现将滚动条隐藏态下的尺寸测量合并为 `140ms` 防抖（滚动条可见态合批至 `rAF`），小卡片与大卡片搜索框展开/收起均恢复丝滑高帧数。

### 当前状态
- 前端 `tsc && vite build`（4.55s，0 errors）验证通过。

---

## 2026-12-18 — V0.7.15 根治队列页导致主频谱掉帧 + 全形态画布零布局读取 + Windows FFT 帧率翻倍修复

### 做了什么
- **根治小卡片 / 大卡片展开「队列」页时的掉帧元凶（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css) + [SmoothScrollArea.tsx](src/components/SmoothScrollArea.tsx)）**：
  - **原根因**：队列列表是全站唯一对 20–75 行全部包裹 `<AnimatePresence mode="popLayout">` + `<motion.div layout="position">` 的页面。每 250ms 播放时间时钟触发 `<DynamicIsland>` 重渲染时，Motion 对所有队列行执行同步 `getBoundingClientRect()` FLIP 强制重排（4 次/秒 × 数十节点），直接挤占 `<ExpandedSpectrum>` 的 `rAF` 帧预算，并同步拖累大卡片队列侧栏性能。
  - **修复**：抽离独立 `React.memo` 组件 `QueueTrackList` 与 250ms 进度重渲染彻底隔离（稳态 0 次/秒重渲染）；移除所有常驻 Motion `layout` 节点，改用普通 DOM + `.is-virtualized`（`content-visibility: auto`），仅在切歌队首变化时对可视前 12 行执行一次纯 GPU `translate3d` FLIP 上滑。同步增强 `SmoothScrollArea` 监听容器子元素高度变化。
- **消除 `FluidAmbientCanvas` 与 `ExpandedSpectrum` 每帧强制布局读取（[FluidAmbientCanvas.tsx](src/components/FluidAmbientCanvas.tsx) + [SpectrumVisualizer.tsx](src/components/SpectrumVisualizer.tsx)）**：
  - 用 `ResizeObserver` 缓存画布宽高，移除 60–120fps `rAF` 循环内每帧读取 `canvas.clientWidth / clientHeight` 的开销。
- **修复 Windows 音频 FFT 时钟跨滴答掉频（[audio_fft.rs](src-tauri/src/audio_fft.rs)）**：
  - 将工作线程休眠由 `16ms` 调整为 `12ms`，避免在 Windows 默认 `15.625ms` 系统时钟粒度下被向上取整到 2 个滴答（`31.25ms ≈ 32Hz`），让胶囊迷你频谱与主频谱的底层 FFT 采样稳定维持在 ~60–64Hz。

### 当前状态
- 前端 `tsc && vite build`（4.22s，0 errors）与 Rust `cargo check`（3.65s，0 errors / 0 warnings）均验证通过。

---

## 2026-12-18 — V0.7.14 全 9 位吸附内容精准锚定 + 方向感知展开微位移 + 回弹五轴同频弹簧

### 做了什么
- **全 9 种吸附/自由位置内容层精准锚定（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - 为 `.island-shell` 注入水平/垂直语义锚定类（`is-anchor-left/right/hcenter` × `is-anchor-top/bottom/vcenter`）：
    - **下边 / 左下 / 右下**：内容层底对齐（`bottom: 0` + `min-height: 214px`），彻底消除收回/展开时 166px 垂直拖影；
    - **上边 / 下边中段 / 自由态**：胶囊（300px）与小卡片（412px）水平居中锚定（`left: 50%` + 负半宽 `margin-left`，不干扰 Motion `transform`），消除 56px 横向微滑；
    - **左右中段 / 自由态**：胶囊与无抽屉小卡片垂直居中锚定（`top: 50%` + 负半高 `margin-top`），消除 68px 垂直微滑。
- **方向感知内容微位移（[DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 新增 `getDirectionalMorphVariants(dockEdge)`，使胶囊 ↔ 小卡片内容入/出场沿实际展开方向顺势微滑（上 `y: -3`、下 `y: +4`、左 `x: -5`、右 `x: +5`、自由态纯中心缩放）；保留大卡片 ↔ 小卡片既有过渡不变。
- **修复吸附回弹时的双弹簧不同步（[DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 拖拽松手触发磁吸回弹（如横胶囊拖到左右边缘变成竖胶囊）时，将 `x / y / w / h / r` 五个维度统一使用 `REBOUND_SPRING` 同频收口，消除回弹落地瞬间的边缘微晃。

### 当前状态
- 前端 `tsc && vite build`（3.30s，0 errors）验证通过。

---

## 2026-12-18 — V0.7.13 浮岛显隐双向缩放动画（0ms 实时打断）+ 根治右侧吸附展开/收回迟滞与残影

### 做了什么
- **浮岛显隐升级为双向柔和缩放 + 0ms 实时打断（[App.tsx](src/App.tsx) + [DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 移除 `{islandVisible && islandNode}` 的暴力卸载，改为常驻挂载并通过纯 GPU `visScaleMV`（`0.72 ↔ 1.00`，临界阻尼平滑弹簧 `stiffness: 195 / damping: 25`，约 450ms）与 `visOpacityMV`（`0 ↔ 1`）驱动对称入/出场动画，缩放锚点自动匹配当前吸附边缘（`top center` / `right center` / `bottom center` 等）。
  - 快速连续开关「显示浮岛」时保留当前运动速度即时反转，零闪烁、零 WebGL 重建；隐藏态自动停用频谱与流光循环、置 `pointer-events: none`，保持 0% GPU 占用。
- **根治右侧吸附展开与收回的迟滞感与残影（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - **单引擎坐标耦合**：将 `width / height / borderRadius / x / y` 全部统一至单个同步 `useLayoutEffect` 驱动，右侧吸附时每帧按 `x(t) = rightAnchorX - w(t)` 亚像素死锁右边距（底部吸附同步死锁底边距），彻底消除原双弹簧异步导致的 358px 右缘抖动与裁切。
  - **消除 `popLayout` 重排卡顿与左对齐残影**：将模式切换容器由 `AnimatePresence mode="popLayout"` 改为 `mode="sync"` + 绝对定位层，并在右侧吸附（`.is-right-docked`）时将内容层统一右对齐锚定（`left: auto; right: 0`），展开与收回时卡片文字/封面在屏幕空间绝对静止，如帘幕平滑开合，彻底消除横移拖影。

### 当前状态
- 前端 `tsc && vite build`（3.59s，0 errors）验证通过。

---

## 2026-12-18 — V0.7.12 液态涟漪默认关闭 + 托盘自动读取真实版本号

### 做了什么
- **液态涟漪默认关闭（[App.tsx](src/App.tsx) + [DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 将 `loadLiquidEnabled()` 与 `DynamicIsland` 的 `liquidEnabled` 默认值均改为 `false`，并切换存储键为 `cymic_liquid_effect_v2` 立即生效；用户仍可在系统托盘右键菜单随时手动开启。
- **托盘菜单版本号改为自动读取 + 固定「显示浮岛」开关语义（[vite.config.ts](vite.config.ts) + [TrayMenuCard.tsx](src/components/TrayMenuCard.tsx)）**：
  - 构建期从 `src-tauri/tauri.conf.json`（回退 `package.json`）注入 `__APP_VERSION__`，托盘抬头自动显示 `v{version}`（当前为 `v0.1.0`），零运行时开销。
  - 修复托盘菜单「隐藏浮岛」与右侧开关状态反向的歧义，固定显示 `显示浮岛`（英文 `Show Island`）与 `Eye` 图标，且切换开关后菜单保持展开不自动关闭（与「仅 Spotify」「液态涟漪」一致）。

### 当前状态
- 前端 `tsc && vite build`（3.48s，0 errors）验证通过。

---

## 2026-12-18 — V0.7.11 延长频谱图标隐藏等待 + 图钉升级为「锁定屏幕位置 + 保持展开」

### 做了什么
- **延长频谱切换按钮自动隐藏等待时间（[DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 鼠标离开频谱画布、移出整张卡片或失焦时统一走 **`1600ms`** 从容等待后再缓缓淡出（离开按钮本体 `480ms`），不再在快速划出卡片边缘时突然闪隐，同时杜绝卡死常亮。
- **图钉升级为方案 1：锁定屏幕位置 + 保持展开合一（[DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 点亮图钉（纯白实心）后，`handleShellPointerMove` 锁定拖拽——**小卡片**保持展开不自动收回且禁止拖动，**大卡片**钉死在当前屏幕区域防误拖（短按 `<6px` 点击大卡片封面仍可正常收起回小卡片，按住拖拽超过 6px 不会误触发收起）。
  - 取消图钉（空心）后恢复自由拖拽与小卡片自动收回。

### 当前状态
- 前端 `tsc && vite build`（3.50s，0 errors）验证通过。

---

## 2026-12-18 — V0.7.10 修复频谱图标光学比例、去除深色背景、根治快移卡死与取消图钉误唤醒

### 做了什么
- **增大频谱图标光学比例（[DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：`SpectrumStyleIcon` 升至 `15.5px` 并拓宽 3 套 SVG 内部坐标填充（2.5..21.5 / 24），与旁边 `图钉`（13.5px）和 `圆环 + 号`（15px）保持一致的视觉体量。
- **彻底移除深色背景（[global.css](src/styles/global.css)）**：将 `.spectrum-style-btn` 改为纯 `background: transparent` 并移除右侧悬停桥。
- **根治快移出画布后图标一直显现的 Bug（[DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 原根因：`handleMouseLeave` 调用 `clearTimers()` 清掉了延迟隐藏计时器却未置 `false`，导致固定/抽屉展开态下图标永久常亮。
  - 修复：拆分 `hideSpectrumBtnNow()`，在卡片 `onMouseLeave`、`document mouseleave`、`window blur` 立即熄灭，并在 `.island-expanded` 的 `onPointerMove` 兜底检查防漏事件。
- **取消悬浮图钉触发频谱图标（[DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：仅悬浮频谱区（`.expanded-spectrum-wrap`）唤醒，鼠标移到图标本体保持常亮，悬浮图钉不再触发。

### 当前状态
- 前端 `tsc && vite build`（3.53s，0 errors）验证通过。
- 待用户确认：图钉按钮是否升级为「锁定屏幕位置防误拖 + 小卡片保持展开」合一行为。

---

## 2026-12-18 — V0.7.9 频谱切换按钮移至图钉左侧（按需淡入淡出 + 频谱区零遮挡）

### 做了什么
- **频谱切换按钮移至右上角图钉左侧（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - 彻底清空频谱画布上方空间，三种频谱（尤其是矩阵点阵的 9 行暗底格）100% 零遮挡、零紧贴；右侧纵轴仅剩「图钉（顶）+ 圆环 `+` 号（底）」两颗，与 56px 封面上下齐平。
  - `.spectrum-style-btn` 以绝对定位悬停于图钉左侧 `28px` 处，平时完全隐藏，不挤压长歌名宽度、显现时零排版抖动；鼠标移到频谱区或右上角图钉区时 220ms 温柔滑入淡入，离开频谱后保留 520ms 移动宽限期（离开顶栏区 240ms）再 340ms 缓缓淡出。

### 当前状态
- 前端 `tsc && vite build`（3.49s，0 errors）验证通过。

---

## 2026-12-18 — V0.7.8 三态频谱定制 SVG 图标、右侧三键垂直节律重排与去描边外框

### 做了什么
- **移除频谱图标的矩形描边与微底框（[global.css](src/styles/global.css)）**：与全站无框单色线性图标体系完全统一，同时大幅缩小视觉占位。
- **重排右侧三键垂直间距，频谱图标上提至廊道避让柱体（[global.css](src/styles/global.css)）**：
  - `图钉`（顶部）与 `圆环 + 号`（上中）收敛为 6px 紧致间距（中心距 26px），在顶栏与频谱画布之间腾出干净的横向廊道；
  - 将 `.spectrum-style-fab` 上移至 `top: -15px`（中心距下方约 28px，三键垂直节律几乎等距），使其底边停在频谱柱体上方，三种频谱模式下几乎零遮挡，并通过 `.expanded-spectrum-wrap::before` 透明悬停桥保证鼠标由频谱滑向图标不掉悬停态。
- **为三种频谱类型分别绘制极简 SVG 图标 `SpectrumStyleIcon`（[DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - `caps`（悬浮帽）：3 根不等高柱体 + 顶部悬空高亮白帽；
  - `matrix`（矩阵点阵）：3 列错落的分段 VFD LED 方格；
  - `needles`（镜面微针）：5 根沿水平中轴对称分布的圆头微针。

### 当前状态
- 前端 `tsc && vite build`（3.10s，0 errors）验证通过。

---

## 2026-12-18 — V0.7.7 小卡片顶栏信息层级重构（方案 A：窗口图钉 / 曲目加单上下分置 + 频谱悬停切换）

### 做了什么
- **小卡片顶栏垂直分轨（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - 将原横排混放的 `[加入歌单] [切换频谱] [图钉]` 拆分为与 56px 封面等高的竖向两极 `.expanded-header-rail`：
    - **右上顶角（窗口层）**：`图钉`（静息 `0.44`、悬浮/钉住高亮纯白实心），与大卡片右上角图钉位置统一；
    - **右下侧（曲目层）**：`圆环 + 号`（静息 `0.68`，对齐歌手/专辑行，与大卡片曲目右侧加单呼应）。
  - 右侧占位从 `84px` 缩窄至 `24px`，为歌名/歌手/专辑行多释放 **60px** 横向空间。
- **「切换频谱」归位频谱区按需浮现（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - 静息时完全隐藏，鼠标悬停到 `.expanded-spectrum-wrap` 频谱区域时，在其右上角温柔淡入带熏黑微底的 `13px` 切换按钮（`.spectrum-style-fab`）；点击频谱其他空白处仍纯粹触发液态涟漪，零误触。

### 当前状态
- 前端 `tsc && vite build`（3.71s，0 errors）验证通过。

---

## 2026-12-18 — V0.7.6 全歌单快照归属索引（多歌单精准勾选）+ 队列/最近/搜索圆环加号直达

### 做了什么
- **队列 / 最近 / 搜索列表 `···` 直改圆环 `+` 号按钮（[DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 将「队列」、「最近」与「搜索·歌曲」每行悬停的 `MoreHorizontal`（`···`）替换为与主卡统一的 `CirclePlus`（14px 圆环 `+` 号），点击直接打开「加入歌单」面板并锁定该曲目，消除多余的一步菜单展开。
  - 「歌单详情页」每行保留 `···` 悬浮菜单（提供「加入歌单」与「移出歌单」）。
- **全歌单多归属快照索引（[spotify_byok.rs](src-tauri/src/spotify_byok.rs) + [lib.rs](src-tauri/src/lib.rs) + [mediaBridge.ts](src/bridge/mediaBridge.ts) + [App.tsx](src/App.tsx) + [DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 修复仅凭 `media.contextUri` 无法覆盖 `play_uris` 顺序/跳播与跨歌单多归属的问题。
  - Rust 后端新增持久化快照索引 `playlist_index.json` 与命令 `spotify_find_track_playlists`：基于 Spotify 每张歌单的 `snapshot_id` 增量同步（未改动歌单 0 次请求、毫秒级命中；首次建索引或变更歌单使用轻量 `fields` 投影 + 4 路信号量并发 + `/items`→`/tracks` 自动回退 + 429 退避与 403 跳过）。
  - 在 `add_to_playlist`、`remove_from_playlist`、`create_playlist`、`get_playlist_detail` 中实时同步本地索引与 `snapshot_id`，在 `disconnect` 时清理本地索引文件避免跨账号残留。
  - 前端打开「加入歌单」时并发校验「已点赞」与全量所属歌单：若一首歌同时存在于多个歌单，所有对应歌单均亮起纯白 `CymicCheckCircleIcon`，点击任意已勾选歌单即可直接移出。

### 当前状态
- 前端 `tsc && vite build`（3.38s，0 errors）与 Rust `cargo check`（3.43s，0 errors / 0 warnings）均验证通过。

---

## 2026-12-18 — V0.7.5 「已点赞」更名、彩色手写封面护盾升级、顶栏悬浮高亮修复与方案 A 双向勾选移出

### 做了什么
- **「喜欢」更名为「已点赞」（[i18n/index.ts](src/i18n/index.ts) + [spotify_byok.rs](src-tauri/src/spotify_byok.rs)）**：中英文统一更新为 `已点赞` / `Liked`。
- **封面顶部角标杂乱识别升级（[mediaBridge.ts](src/bridge/mediaBridge.ts)）**：
  - `pickAdaptiveCornerInk` 在原有亮度离散度检测之外，新增 **3D RGB 像素间边缘梯度能量（`meanRgbEdge` / `p90RgbEdge`）**与 **RGB 色彩扩散度（`rgbSpread`）**，并将左上/右上采样框对齐至完整 24px 按钮足迹，解决浅灰底+红蓝手写体（如 *Synchronicity*）漏触发磨砂黑曜石微盾的问题，同时保留纯色与平滑渐变的裸标通透感。
- **修复大卡片顶部右侧按钮悬浮高亮失效（[global.css](src/styles/global.css)）**：
  - 将封面悬浮微放大限定为 `.poster-hero:hover:not(:has(.poster-top-controls:hover)) .poster-hero-img`，悬浮顶栏按钮时封面不再被触发放大。
  - 为 `.poster-top-right .overlay-icon-btn` 恢复清晰的静息 / 悬浮对比度（无护盾 `0.72 → 1.0`；护盾态 `0.86 / 0.72底 → 1.0 / 0.92底`）。
- **方案 A：在「加入歌单」列表支持当前来源歌单的双向勾选移出（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - 定制 Cymic 视觉体系专属勾选图标 `CymicCheckCircleIcon`（14px 纯白实心圆 + `#0a0a0e` 黑曜石镂空圆头对勾，与未选态 `CirclePlus` 同尺寸光学对齐，零绿点）。
  - 打开「加入歌单」面板时自动标记当前播放来源歌单（`media.contextUri`）及顶部「已点赞」实时状态；点击已勾选歌单立即移除曲目并翻回 `⊕`，点击未勾选歌单直接加入并点亮纯白勾选图标。

### 当前状态
- 前端 `tsc && vite build`（3.29s，0 errors）与 Rust `cargo check`（2.01s，0 errors / 0 warnings）均验证通过。
- 待用户确认：队列 / 最近 / 搜索列表中当前 `···` 菜单仅剩「加入歌单」1 项，是否直接替换为单键悬停 `⊕` 以省去一次点击。

---

## 2026-12-18 — V0.7.4 统一「加入歌单」收藏入口、搜索横排分类切换与托盘 Spotify 默认锁定

### 做了什么
- **「我喜欢」更名为「喜欢」（[i18n/index.ts](src/i18n/index.ts) + [spotify_byok.rs](src-tauri/src/spotify_byok.rs)）**：中英文统一精简为 `喜欢` / `Liked`。
- **全曲库搜索升级为横排分类 Tab（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css) + [spotify_byok.rs](src-tauri/src/spotify_byok.rs)）**：
  - 搜索栏下方以等距横排展示 `歌曲` / `歌手` / `专辑` 三个切换标签，点击后仅展示对应分类结果，同时将搜索结果上限由 4 条提升至 10–12 条。
- **移除全部独立点赞按钮与菜单项，统一收口至「加入歌单（`⊕`）」（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - 大卡片移除 `Heart` 按钮，单独保留 `⊕` 并在 `.poster-meta-header` 中与左侧 3 行曲目信息严格垂直居中对齐。
  - 小卡片移除 `Heart` 按钮，将右侧按钮重排为与左侧 3 行曲目信息垂直居中的单排 `[⊕] [频谱] [固定]`。
  - 「加入歌单」列表顶部固定展示「喜欢」歌单（实时同步当前目标曲目的喜欢状态：已喜欢显示 `✓`，点击可直接切换喜欢 / 取消喜欢）。
  - `···` 悬浮菜单移除独立「喜欢」项：队列/最近/搜索页保留「加入歌单」，歌单详情内保留「加入歌单」与「移出歌单」。
- **系统托盘「仅 Spotify」默认开启 + 官方风格单色 SVG 图标（[smtc.rs](src-tauri/src/smtc.rs) + [App.tsx](src/App.tsx) + [TrayMenuCard.tsx](src/components/TrayMenuCard.tsx)）**：
  - `SmtcController::spotify_only` 默认改为 `true`；托盘图标替换为与 Lucide 线性图标同笔划粗细（`13.5px` / `strokeWidth=2.0`）的单色 Spotify 官方轮廓 SVG。

### 当前状态
- Rust `cargo check`（2.43s，0 errors / 0 warnings）与前端 `tsc && vite build`（3.27s，0 errors）均验证通过。

---

## 2026-12-18 — V0.7.3 全站中文文案极致精简 + 4 项 Spotify 实用能力 + Cymic 黑曜石 `···` 曲目菜单

### 做了什么
- **全站中文文案精简（[i18n/index.ts](src/i18n/index.ts) + [mediaBridge.ts](src/bridge/mediaBridge.ts)）**：
  - 托盘精简：`显示浮岛` / `隐藏浮岛`、`重置位置`、`仅 Spotify`、`液态涟漪`、`退出`。
  - 面板与状态精简：`队列` / `最近`、`歌单` / `我喜欢`、`设备`、`加入歌单`、`热门`、`专辑`、`加载中...`、`暂无队列`、`无在线设备` 等全部缩减为短词，同步精简所有底部 Toast 提示。
- **后端新增 4 项 Spotify Personal API 能力（[spotify_byok.rs](src-tauri/src/spotify_byok.rs) + [lib.rs](src-tauri/src/lib.rs)）**：
  1. **「我喜欢（Liked Songs）」置顶入口**：`get_user_playlists` 并发读取 `GET /v1/me/tracks?limit=1` 并置顶虚拟歌单 `__liked__`；`get_playlist_detail("__liked__")` 并发拉取最新 300 首收藏曲目并缓存至 `spotify:collection:tracks`，顺序/随机播放与空队列自动续播全链路打通。
  2. **全曲库快速搜索（`spotify_search`）**：调用 `GET /v1/search?type=track,artist,album`，返回歌曲、歌手、专辑三组结果，点击即播或直达歌手/专辑页。
  3. **云端「最近播放」（`spotify_get_recently_played`）**：`SCOPES` 新增 `user-read-recently-played`，调用 `GET /v1/me/player/recently-played?limit=30`；旧 Token 若返回 `403` 自动提示重连授权并优雅降级展示本地历史。
  4. **歌单移出曲目（`spotify_remove_from_playlist`）+ 单曲喜欢状态查询（`spotify_check_tracks_liked`）**：支持 `DELETE /v1/playlists/{id}/items`（含 `/tracks` 回退），在「我喜欢」内移出直接取消喜欢。
- **前端统一黑曜石 `···` 曲目菜单与新界面（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css) + [media.ts](src/types/media.ts) + [App.tsx](src/App.tsx)）**：
  - 队列页顶栏升级为极简双标签 **`队列 | 最近`**（带 380ms 溶解切换）；歌单页顶栏新增搜索图标，展开全曲库搜索（280ms 防抖）；「我喜欢」配有 Cymic 专属黑曜石爱心封面。
  - 在队列、最近播放、歌单详情与搜索结果每行时长左侧加入**悬停浮现的 `···` 按钮**，弹出与托盘菜单同源的 **Cymic 黑曜石悬浮卡**（`#0c0c10` + 专辑配色微光 + 噪点 + Spring 弹入 + 智能上下翻转防裁切），提供「喜欢 / 取消喜欢」、「加入歌单（支持指定该曲目）」与「移出歌单（仅歌单内显示，队列因 Spotify API 无移出接口不显示无效项）」。

### 当前状态
- Rust `cargo check`（0.93s，0 errors / 0 warnings）与前端 `tsc && vite build`（3.42s，0 errors）均验证通过。
- ⚠️ **使用提示**：本次新增了 `user-read-recently-played` 权限，若想查看云端「最近」记录，请在歌单页点一次右上角断开图标并重新授权；其余 3 项能力（「我喜欢」、全曲库搜索、歌单移出与 `···` 菜单）现有 Token 立即可用。

---

## 2026-12-18 — V0.7.2 精简面板标题文案（播放队列 → 队列、个人歌单 → 歌单）

### 做了什么
- **精简中文标题文案（[i18n/index.ts](src/i18n/index.ts)）**：
  - `播放队列` → `队列`、`个人歌单` → `歌单`（同步精简对应加载提示与引导文案）。

### 当前状态
- 前端 `tsc && vite build` 零报错通过。

---

## 2026-12-18 — V0.7.1 完整回退网易云第 1 期改动，回到 V0.6.9 稳定基线

### 做了什么
- **完整移除 V0.7.0 全部网易云相关代码与依赖**：
  - 删除 `src-tauri/src/netease.rs`，从 [Cargo.toml](src-tauri/Cargo.toml) 移除 `ncmapi` 与 `qrcode`，从 [lib.rs](src-tauri/src/lib.rs) 移除 5 个 `netease_*` Tauri 命令与状态字段。
  - 从 [media.ts](src/types/media.ts)、[i18n/index.ts](src/i18n/index.ts)、[TrayMenuCard.tsx](src/components/TrayMenuCard.tsx)（恢复 `CARD_HEIGHT = 288`）、[App.tsx](src/App.tsx)、[mediaBridge.ts](src/bridge/mediaBridge.ts)、[DynamicIsland.tsx](src/components/DynamicIsland.tsx) 与 [global.css](src/styles/global.css) 完整移除音乐源切换与网易云扫码登录卡片。
  - **完整保留 V0.6.9 之前的全部改动**：包含 Client ID 输入框全选/清空回弹修复（`lastSyncedClientIdRef` + `-webkit-user-select: text`）、同心三环声核歌词按钮（V0.6.8）、统一液体容器与托盘液体开关（V0.6.7）、方案 A 封面角标（V0.6.6）。
- **暂缓决策**：因网易云未开放个人开发者 API、第三方扫码接口触发服务端风控且 SMTC 伴侣模式功能受限，暂不接入网易云，保持 Cymic 专注官方开放生态。

### 当前状态
- Rust `cargo check`（2.12s，0 errors / 0 warnings）、前端 `tsc && vite build`（3.36s，0 errors）及全仓残留检索均验证通过。

---

## 2026-12-18 — V0.7.0 网易云音乐第 1 期：多音源底座 + Rust `ncmapi` 扫码登录 + 个人歌单直连

### 做了什么
- **全站文本输入框排查**：审计全项目全部 5 个 `<input>`（队列/歌单 BYOK 输入框、歌单内搜索、新建歌单名称与简介），确认仅 `clientIdInput` 存在 V0.6.9 已修复的回弹问题，其余 3 个输入框均无回弹且全站无默认 `autoFocus` 光标闪烁。
- **Rust 后端接入 `ncmapi` v1.10.6 + `qrcode` v0.14（[Cargo.toml](src-tauri/Cargo.toml) + [netease.rs](src-tauri/src/netease.rs) + [lib.rs](src-tauri/src/lib.rs)）**：
  - 新增 `NeteaseClient`（懒初始化 `NcmClient`，零冷启动耗时），基于 `eapi` 新端协议持久化 Cookie（`netease_cookies.json`）、设备指纹（`netease_device.id`，防 `8821` 风控校验）与用户档案缓存（`netease_profile.json`）至 `%APPDATA%\dev.levi.cymic\`。
  - 纯 Rust 生成高锐度单色矢量二维码 SVG（零外部图床请求）。
  - 注册 5 个 Tauri 命令：`netease_status`、`netease_qr_start`、`netease_qr_poll`、`netease_disconnect`、`netease_get_playlists`。
- **前端多音源切换与网易云扫码登录卡片（[media.ts](src/types/media.ts) + [mediaBridge.ts](src/bridge/mediaBridge.ts) + [DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [TrayMenuCard.tsx](src/components/TrayMenuCard.tsx) + [App.tsx](src/App.tsx) + [i18n/index.ts](src/i18n/index.ts) + [global.css](src/styles/global.css)）**：
  - 托盘右键菜单（高度 `288px → 324px`）与「个人歌单」顶栏同步新增 `Spotify / 网易云` 双源切换胶囊（持久化至 `localStorage`，切换带 380ms 交叉溶解动效）。
  - 切至网易云且未登录时自动拉取二维码并每 `1.8s` 轮询状态（等待扫码 / 手机已扫码显示头像昵称 / 过期点击刷新 / 确认后自动加载个人歌单并持久化登录态）；面板关闭即停轮询。
  - 登录后直接复用现有网格/列表 UI 展示真实网易云个人歌单，支持右上角一键断开；原有 Spotify 流程 100% 不受影响。

### 当前状态
- Rust `cargo check`（0 errors, 0 warnings）与前端 `tsc && vite build` 均验证通过。
- 本次改动包含 Rust 后端新依赖与新命令，运行中若处于 `npm run tauri dev` 会自动触发重编并重启桌面端。

### 下一步（网易云第 2 期）
1. 网易云歌单详情曲目加载 + Cymic 内置 `<audio>` 播放引擎（自动续签音源 URL、完整本地队列、顺序/随机/单曲循环、进度拖拽、独立音量、红心收藏、加入/新建歌单）+ 无缝驱动现有频谱。
2. 第 3 期：网易云歌手主页、专辑页及官方精准歌词（含双语翻译）。

---

## 2026-12-18 — V0.6.9 修复 Client ID 输入框清空回弹 Bug

### 做了什么
- **修复 Client ID 输入框无法全选删除/删不完（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - 根因：原先 `useEffect` 同时依赖 `[byokStatus.client_id, clientIdInput]`，当用户全选删除或删到最后一个字使 `clientIdInput === ""` 时，立即触发回填旧 `byokStatus.client_id`。
  - 修复：改为通过 `lastSyncedClientIdRef` 仅在后端 `byokStatus.client_id` 首次到达或真实变化时单次同步，不再监听 `clientIdInput`；同步为 `.byok-input` 与 `.playlist-search-input` 补齐 `-webkit-user-select: text`。
  - 核实全站 5 个 `<input>` 均无 `autoFocus`，默认状态下无光标闪烁。

### 当前状态
- 前端 `tsc && vite build` 零报错通过（纯前端改动，热重载或 `Ctrl+R` 刷新即生效）。

---

## 2026-12-18 — V0.6.8 定稿歌词风格切换按钮「同心三环声核」（全三态等距内边距几何补偿）

### 做了什么
- **歌词风格切换按钮正式定型（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - 移除临时对比的 3 个原型（`LyricMinimalIcon` / `.lyric-btn-showcase` / `.lyric-dots-btn`），替换为单一正式组件 `LyricConcentricIcon`（`5 · 同心三环声核`，`16px` 渲染）。
  - **严格等距内边距补偿**：针对点亮加粗后外环吃掉中环间距的问题，三态（流光 / 涟漪 / 静谧）均锁死外轮廓直径（`22.15` 单位）并按当前加粗层动态微调中环/外环半径，保证**核点↔中环**与**中环↔外环**两条径向间隙在 3 种状态下恒定相等（均为 `2.6875` 单位 ≈ `1.8px` 实屏呼吸缝），配合 `240ms` 半径与线宽平滑过渡。

### 当前状态
- 前端 `tsc && vite build` 零报错通过（纯前端改动，热重载或 `Ctrl+R` 刷新即生效）。
- 此前登记的所有功能与视觉待办已全部清零。

### 后续可选收尾（等用户确认后再执行）
1. 清理 `target/` 构建缓存、可选中文字体子集化瘦身、打发布版 `.exe`/`.msi` 安装包并推送至 GitHub。

---

## 2026-12-18 — V0.6.7 全局统一液体容器（大小卡片 + 右侧面板 + 按钮点击触发）与托盘液体开关

### 做了什么
- **涟漪触发区域与统一液体容器升级（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [FluidPhysicsEngine.ts](src/components/FluidPhysicsEngine.ts) + [FluidAmbientCanvas.tsx](src/components/FluidAmbientCanvas.tsx) + [WaterRefractFilter.tsx](src/components/WaterRefractFilter.tsx)）**：
  - 将液体涟漪与前景折射从「仅小卡片空白区」扩展为**小卡片 + 大卡片 + 大卡片右侧面板的统一整体容器**（实时以当前展开的 `.island-shell` 尺寸为准：`412×214` / `412×468` / `300×494` / `628×494`），左右侧卡片跨缝连续传导无断层。
  - 通过 `.island-shell` 捕获阶段事件（`onPointerDownCapture` / `onPointerUpCapture`）与窗口拖拽解耦：点击**除主封面（小卡 `.expanded-cover-wrap`、大卡 `.poster-hero` 及大卡返回缩小按钮）之外的任意区域或按钮**均触发涟漪，窗口拖动与进度条/滚动条拖拽（位移 `>= 6px`）不误触。
  - `ShallowWaterEngine` 改为基于实时容器宽高（`viewW × viewH`）动态锁定水滴物理半径（`~14.5px`）与波速（`~220 px/s`），并与 `WaterRefractFilter` 同步；背景 WebGL2 画布分辨率提升至 `640×512`，大卡展开侧栏时水波高光依然锐利。
- **系统托盘右键菜单新增「液体效果」开关（[TrayMenuCard.tsx](src/components/TrayMenuCard.tsx) + [App.tsx](src/App.tsx) + [i18n/index.ts](src/i18n/index.ts)）**：
  - 在「仅锁定 Spotify」下方新增「液体效果 / Liquid Ripple」胶囊开关（持久化至 `localStorage` `cymic_liquid_effect_v1`，默认开启），同步调整托盘卡片高度（`252px` → `288px`）。
  - 关闭时立即清空水波 FBO 并移除前景 SVG 滤镜，零额外 GPU 开销。

### 当前状态
- 前端 `tsc && vite build` 零报错通过（纯前端改动，热重载或 `Ctrl+R` 刷新即生效）。

### 待办（用户已登记，后续推进）
1. 歌词样式切换按钮最终方案定型（替换当前 3 个对比原型）。

---

## 2026-12-18 — V0.6.6 定稿方案 A：回退并锁定「噪点自适应微磨砂护盾 + 纯粹开放双纹声核 C」

### 做了什么
- **封面角标回退并定稿方案 A（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [mediaBridge.ts](src/bridge/mediaBridge.ts)）**：
  - 移除方案 B 的开口贯通实心圆镂空遮罩，恢复纯粹开放的「4 · 双纹声核 C」矢量线条。
  - `pickAdaptiveCornerInk` 恢复高噪点判定短路：遇到脏标、碎裂高对比文字等杂乱角（`stdDev >= 0.21 || lumaRange >= 0.48 || bestMonoP15 < 205`）时，自动启用 `shield: true` 浮现克制的黑曜石微磨砂圆托（`rgba(10,10,15,0.72)` + `blur(8px)`）+ 纯白角标；干净纯色或平滑渐变角则保持无底托与多色最坏像素高对比自适应。
  - 大卡片左上角（`15px` 护盾 / `18px` 裸标）与小卡片左下角（`11px` 护盾 / `13px` 裸标）恢复动态尺寸与 `is-shielded` 状态绑定。

### 当前状态
- 前端 `tsc && vite build` 零报错通过（纯前端改动，热重载或 `Ctrl+R` 刷新即生效）。

### 待办（用户已登记，后续推进）
1. 歌词样式切换按钮最终方案定型（替换当前 3 个对比原型）。

---

## 2026-12-18 — V0.6.5 试装方案 B：开口贯通镂空「双纹声核 C」徽章（零右侧实心块 + 全量多色高对比自适应）

### 做了什么
- **封面角标切换至方案 B「开口贯通镂空 C 徽章」（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [mediaBridge.ts](src/bridge/mediaBridge.ts)）**：
  - 将大卡片左上角（`19px`）与小卡片左下角（`14px`）的 Cymic Logo 换为实心圆镂空「双纹声核 C」+ **右侧开口贯通切穿**（彻底去掉此前残留的右侧弯月实心块），自成抗噪单层矢量徽章，不再额外加磨砂圆托。
  - `pickAdaptiveCornerInk` 在任意场景下均完整执行多色最坏像素高对比求解器，为镂空 C 徽章精准匹配最佳高对比色与反向微光晕；大卡片右上角的固定/缩放线条按钮仍保留噪点自适应磨砂圆托。

### 当前状态
- 前端 `tsc && vite build` 零报错通过（纯前端改动，热重载后按 `Ctrl+R` 刷新或切歌即可对比方案 A 与方案 B 实装观感）。

### 待办（用户已登记，后续推进）
1. 对比方案 A / B 并定稿最终封面角标形态。
2. 歌词样式切换按钮最终方案定型（替换当前 3 个对比原型）。

---

## 2026-12-18 — V0.6.4 方案 A 噪点自适应黑曜石微磨砂护盾（精准镇压脏标与高噪点杂乱文字）

### 做了什么
- **封面角标与右上按钮升级为方案 A「噪点自适应微磨砂托底」（[media.ts](src/types/media.ts) + [mediaBridge.ts](src/bridge/mediaBridge.ts) + [DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - 在 `64×64` 封面精确像素落点采样中新增高噪点杂乱判定：当局部亮度标准差 `stdDev >= 0.21`、动态范围 `p90 - p10 >= 0.48` 或黑白最坏对比度 `< 205`（如 `PARENTAL ADVISORY` 脏标、碎裂黑白字、强对比条纹）时，自动启用 `shield: true`。
  - **高噪点角**：平滑浮现一层极克制的黑曜石微磨砂圆托（`rgba(10,10,15,0.72)` + `blur(8px)`）+ 纯白「双纹声核 C」（大卡片右上固定/缩放按钮与小卡片左下角标同步生效），100% 隔绝斑马纹干扰。
  - **干净纯色 / 平滑渐变角**：`shield: false`，继续保持零底托的纯粹开放「双纹声核 C」+ 精准多色自适应对比。

### 当前状态
- 前端 `tsc && vite build` 零报错通过（纯前端改动，热重载后按 `Ctrl+R` 刷新或切歌即可生效）。

### 待办（用户已登记，后续推进）
1. 歌词样式切换按钮最终方案定型（替换当前 3 个对比原型）。

---

## 2026-12-18 — V0.6.3 去除镂空圆右侧实心块、回归纯粹开放「双纹声核 C」与精准多色高对比自适应算法

### 做了什么
- **去除实心圆镂空在 C 字开口处残留的“一小坨”实心块（[DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 根因：由于「4 · 双纹声核 C」右侧天然敞开，在实心圆里镂空必然在右侧留下多余的弯月实心块。
  - 修复：移除外层实心圆遮罩，回归纯粹开放的双纹声核 C 线条（与桌面图标、系统托盘标、托盘卡片头 100% 视觉统一）。
- **升级为 `64×64` 精确像素落点采样 + 多色最坏像素高对比求解器（[media.ts](src/types/media.ts) + [mediaBridge.ts](src/bridge/mediaBridge.ts) + [DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - 精确锁定每个角标在封面上的实际像素区域（左上 `18×18px` Logo、右上固定/缩放按钮、小卡片左下角标），不再用粗放 `84×84px` 平均亮度误判。
  - 扩展候选色池（纯白、深黑曜石、冰青、香槟金、珊瑚橙、电光蓝紫 + 实时计算的局部互补高对比色），按区域内全部像素的 **15% 分位最坏情况感知色差（Redmean ΔE + 亮度差）** 打分：纯暗/纯亮干净封面仍克制选用黑白；遇到黑白混杂字（如 *DEJA VU*、*Stronger*）或红白条纹（如 *Life Is Cool*）时，自动匹配对局部所有像素都具备高对比度的专属色并配反向微光晕，以 `360ms` 平滑过渡。

### 当前状态
- 前端 `tsc && vite build` 零报错通过（纯前端改动，热重载后切歌或 `Ctrl+R` 刷新即可生效）。

### 待办（用户已登记，后续推进）
1. 歌词样式切换按钮最终方案定型（替换当前 3 个对比原型）。

---

## 2026-12-18 — V0.6.2 封面角标全面换装 Cymic 镂空「双纹声核 C」圆章

### 做了什么
- **封面角标统一为 Cymic 官方镂空圆章（[DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 将大卡片左上角与小卡片左下角的 Spotify 图标统一替换为 Cymic 自己的「4 · 双纹声核 C」SVG `<mask>` 真透明镂空圆章（同步略微放大圆章比例与线条粗细，确保 `13px / 18px` 下依然锐利醒目），保留四角亮度自适应黑白变色。

### 当前状态
- 前端 `tsc && vite build` 零报错通过（热重载即生效）。

### 待办（用户已登记，后续推进）
1. 歌词样式切换按钮最终方案定型（替换当前 3 个对比原型）。

---

## 2026-12-18 — V0.6.1 封面角标升级为自适应半透明镂空圆章（Spotify / Apple / Cymic 统一）

### 做了什么
- **封面角标改用真 SVG `<mask>` 半透明镂空圆章（[DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 将大卡片左上角与小卡片左下角的 `MonochromePlatformLogo` 统一升级为实心圆 + 内部完全透明镂空设计：
    - Spotify：官方同款实心圆镂空 3 道弧波；
    - Apple Music：实心圆镂空双音符；
    - 通用 / 本地播放器：实心圆镂空 Cymic 官方「4 · 双纹声核 C」。
  - 结合 V0.6.0 封面四角实时亮度采样，暗角呈半透明白圆镂空、亮/纯白角（如 DMX）自动切为半透明深黑曜石圆镂空，在高噪点纹理封面上同样一眼清晰且透出底层封面原色。

### 当前状态
- 前端 `tsc && vite build` 零报错通过（纯前端改动，热重载即生效）。

### 待办（用户已登记，后续推进）
1. 歌词样式切换按钮最终方案定型（替换当前 3 个对比原型）。

---

## 2026-12-18 — V0.6.0 正式更名 Cymic、定稿「4 · 双纹声核 C」全套图标与封面四角自适应对比度变色

### 做了什么
- **全仓正式更名为 Cymic 并启用「4 · 双纹声核 C」品牌图标（[tauri.conf.json](src-tauri/tauri.conf.json) + [Cargo.toml](src-tauri/Cargo.toml) + [lib.rs](src-tauri/src/lib.rs) + [main.rs](src-tauri/src/main.rs) + [package.json](package.json) + [index.html](index.html) + [TrayMenuCard.tsx](src/components/TrayMenuCard.tsx)）**：
  - 使用 4 倍超采样 + Lanczos 下采样生成全新高精矢量风图标：`icon.png`（`512×512`）、多尺寸 Windows `icon.ico`（`16/24/32/48/64/128/256px`）与透明底系统托盘专用 `tray-icon.png`（`64×64`），同步将 `TrayMenuCard` 顶栏替换为 `双纹声核 C` SVG 标 + `CYMIC` 标识。
  - 更新应用 `productName`（`Cymic`）、`identifier`（`dev.levi.cymic`）、窗口标题、托盘提示、OAuth 授权回执页与 User-Agent；并在 [lib.rs](src-tauri/src/lib.rs) 加入 `dev.levi.pulse-island → dev.levi.cymic` 的 `spotify_byok.json` 一次性自动无感迁移，保留已有 Spotify Client ID 与登录态。
- **封面四角区域亮度采样与自适应对比度变色（[media.ts](src/types/media.ts) + [mediaBridge.ts](src/bridge/mediaBridge.ts) + [DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - 在 `extractPaletteFromImage` 已有的 `32×32` 画布中顺带采样左上、右上、左下三个边角区域感知亮度（`luma > 0.56` 判定亮底，耗时 `~0.005ms`）。
  - 当大卡片左上平台标、右上固定/缩放按钮或小卡片左下角标下方落入浅色/纯白封面区域（如 DMX 封面）时，自动从半透明白平滑切换为**半透明深黑曜石墨色**并反向配浅微光晕，确保暗/亮封面均清晰可辨。

### 当前状态
- 前端 `tsc && vite build` 与 Rust `cargo check` 均零报错通过；因修改了 `Cargo.toml` crate 名与 `tauri.conf.json` 图标/标识，需重启一次 `npm run tauri dev` 加载全新 `cymic.exe` 与托盘图标。

### 待办（用户已登记，后续推进）
1. 确认封面角标（平台 Logo / Cymic 标）是否进一步采用「Spotify 式镂空圆章 + 自适应变色」。
2. 歌词样式切换按钮最终方案定型（替换当前 3 个对比原型）。

---

## 2026-12-18 — V0.5.31 系统托盘右键菜单黑曜石卡片化定制（零原生灰框、实时专辑微光与弹簧弹出）

### 做了什么
- **替换 Windows 原生系统托盘右键菜单为黑曜石悬浮卡片（[lib.rs](src-tauri/src/lib.rs) + [TrayMenuCard.tsx](src/components/TrayMenuCard.tsx) + [App.tsx](src/App.tsx) + [global.css](src/styles/global.css) + [i18n/index.ts](src/i18n/index.ts)）**：
  - 移除原生系统灰框菜单，改由现有全工作区透明叠加层 0ms 零额外进程渲染 `TrayMenuCard`（`224px` 宽、`18px` 圆角、黑曜石哑光底座 + 实时专辑主色微光晕 + 细颗粒质感 + 弹簧上浮入场动效）。
  - 托盘交互升级：**左键单击**一键显示/隐藏灵动岛（隐藏时 React 卸载岛体 0% GPU 占用、保持右键托盘卡片随时可唤起）；**右键单击**在托盘图标正上方精准定位弹出，支持点空白处 / `Esc` / 失焦自动收起。
  - 卡片内置：状态呼吸灯 + 品牌头、显示/隐藏灵动岛开关、重置至顶部居中、仅锁定 Spotify 胶囊开关、内联三段式语言切换器（`自动 / 中 / EN`，取消原生级联二级菜单）、退出应用。

### 当前状态
- 前端 `tsc && vite build` 与 Rust `cargo check` 均零报错通过。
- 软件更名（单单词组合词/生造词）已整理候选清单待用户选定，定名后同步设计品牌 Logo 与全仓更名。

### 待办（用户已登记，后续推进）
1. 选定最终单单词品牌名 + 设计全新品牌 Logo/Icon 并完成全仓替换。
2. 歌词样式切换按钮最终方案定型（替换当前 3 个对比原型）。

---

## 2026-12-18 — V0.5.30 全链路冷启动提速优化（CJK 字体按需加载、水波与 TLS 惰性初始化、Release 瘦身）

### 做了什么
- **中文字体 CJK `unicode-range` 按需加载（[global.css](src/styles/global.css)）**：
  - 为 `Resource Han Rounded CN` 各字重补齐 CJK 字符区间，纯英文首屏 0ms 跳过 15.2MB 中文字体解析，遇到中文字符时即时加载生效。
- **水波引擎与法线贴图首次展开小卡片时惰性初始化（[FluidAmbientCanvas.tsx](src/components/FluidAmbientCanvas.tsx) + [WaterRefractFilter.tsx](src/components/WaterRefractFilter.tsx)）**：
  - 胶囊冷启动首帧不再编译 `ShallowWaterEngine` 浮点 FBO 与同步烘焙 `256×256` SVG 折射法线 PNG，改为首次进入小卡片态（`waterEnabled === true`）再一次性初始化。
- **Rust `setup()` 首屏解阻塞（[spotify_byok.rs](src-tauri/src/spotify_byok.rs) + [lib.rs](src-tauri/src/lib.rs)）**：
  - `SpotifyByokClient` 改为首次 API 请求时惰性构建 `reqwest/rustls` 客户端（避免窗口渲染前同步加载 TLS 根证书库阻塞 80–150ms）。
  - 调整 `setup()` 顺序先就位主窗口，再将后台静默拉起 `Spotify.exe` 延后 `650ms`，避免冷启动争抢 CPU 与磁盘 I/O。
- **Release 编译配置优化（[Cargo.toml](src-tauri/Cargo.toml)）**：
  - 新增 `[profile.release]`（`lto = "thin"`, `codegen-units = 1`, `opt-level = 3`, `strip = true`, `panic = "abort"`），正式打包体积可缩约 35%–45% 且冷读入内存更快。

### 当前状态
- 前端 `tsc && vite build` 与 Rust `cargo check` 均零报错通过。

### 待办（用户已登记，后续推进）
1. 歌词样式切换按钮最终方案定型（替换当前 3 个对比原型）。
2. 系统托盘右键菜单卡片化定制（配色、材质、动效等与灵动岛统一）。
3. 重新设计软件名称与品牌 Icon。

---

## 2026-12-18 — V0.5.29 修复续队 / 跨首跳转后随机播放按钮被自动点灭的 Bug

### 做了什么
- **保持托管 `uris` 续队期间的随机播放状态不熄灭（[mediaBridge.ts](src/bridge/mediaBridge.ts) + [spotify_byok.rs](src-tauri/src/spotify_byok.rs)）**：
  - **根因**：Spotify 服务端在收到 `PUT /play { uris: [...] }` 临时曲目列表时会强制将 `shuffle_state` 重置为 `false`（且 `context_uri` 为 `null`），随后 `syncSpotifyExtra` 轮询同步把插件界面的随机按钮点灭。
  - **修复**：
    1. 新增 `managedShuffleRef` 逻辑随机态：在随机模式下触发跨首跳转或队尾续接时锁定逻辑随机态；轮询检测到 `context_uri === null` 时保持界面随机按钮常亮，不让 Spotify 的 `uris` 默认态反向覆盖。
    2. 在托管 `uris` 会话中手动点击随机按钮也能顺畅开关，不再被 Spotify 的 `uris` 限制报错回弹。
    3. 切回原生歌单上下文（`play_context`）且逻辑随机为开启时，Rust 端自动同步调用 `set_shuffle(true)` 恢复 Spotify 原生随机状态，两端状态严丝合缝。

### 当前状态
- 前端 `tsc && vite build` 与 Rust `cargo check` 均零报错通过。

### 待办（用户已登记，后续推进）
1. 歌词样式切换按钮最终方案定型（替换当前 3 个对比原型）。
2. 系统托盘右键菜单卡片化定制（配色、材质、动效等与灵动岛统一）。
3. 重新设计软件名称与品牌 Icon。

---

## 2026-12-18 — V0.5.28 顺序播放队列按新添加在前排序、根治歌单续接 `/tracks` 403 空池与空队列上下曲循环续播

### 做了什么
- **根治队列尾断播、点上下曲反复重播当前歌的真正元凶（[spotify_byok.rs](src-tauri/src/spotify_byok.rs)）**：
  - **根因**：此前 `get_context_cloud_uris` 错调了 Spotify 2026 开发模式已受限的 `/playlists/{id}/tracks` 接口，导致每次静默返回空列表（0 首），方案 B+ 续接与空队点下一首全部落空，最终只剩 1 首歌反复重播。
  - **修复**：改为直接复用已验证可用的 `get_playlist_detail`（走 `/items` 并兼容 `/tracks` 回退、并发分页、已按 `added_at` 倒序排好「新添加在前」）与 `get_album_detail`，并在打开歌单详情时自动预热 `context_tracks_cache`（0ms 命中）；同时将 `last_context_uri` 持久化至 `spotify_byok.json`，重启也不丢歌单记忆。
- **顺序播放严格按「新添加的歌曲在前」排序（[spotify_byok.rs](src-tauri/src/spotify_byok.rs) + [lib.rs](src-tauri/src/lib.rs) + [mediaBridge.ts](src/bridge/mediaBridge.ts)）**：
  - 关闭随机播放并点播歌单（或其中任意曲目）时，不再直接交给 Spotify 服务端默认的正序（最老在前）上下文，而是按 `added_at` 倒序从目标曲目起一口气装入最多 **75 首**（到歌单末尾自动无缝循环接回最新曲目），队列展示与歌单列表顺序 100% 一致。
- **队列末尾自动无痕续播 + 空队上/下一首均可用（[spotify_byok.rs](src-tauri/src/spotify_byok.rs) + [mediaBridge.ts](src/bridge/mediaBridge.ts)）**：
  - 在不触碰 Spotify 持久用户插队区的前提下：播至 75 首批次最后一首尾声（剩余 `≤1.6s`）自动同歌单无缝衔接下一批 75 首；空队列状态下点击「下一首」或（播放前 5 秒内）点击「上一首」均在当前同歌单内准确前后切歌并补满队列，不再原地重播当前曲目。

### 当前状态
- 前端 `tsc && vite build` 与 Rust `cargo check` 均零报错通过；本轮涉及 Rust 后端改动（`spotify_byok.rs`、`lib.rs`），需重启 `npm run tauri dev` 生效。

### 待办（用户已登记，后续推进）
1. 歌词样式切换按钮最终方案定型（替换当前 3 个对比原型）。
2. 系统托盘右键菜单卡片化定制（配色、材质、动效等与灵动岛统一）。
3. 重新设计软件名称与品牌 Icon。

---

## 2026-12-18 — V0.5.27 彻底根治跨歌单污染与新开歌单卡旧队列 Bug（删除 `/me/player/queue` 写入与红心曲库跨源回退）

### 做了什么
- **根治点击下一首跨歌单、新开指定歌单仍残留旧队列 Bug（[spotify_byok.rs](src-tauri/src/spotify_byok.rs) + [mediaBridge.ts](src/bridge/mediaBridge.ts)）**：
  - **根因**：V0.5.26 在空队时通过 `POST /v1/me/player/queue` 静默插队 6 首并回退读取了「红心喜欢曲库」，而 Spotify 的用户插队区（User Queue）在开启全新歌单时**不会被 `PUT /play` 清空**，导致那 6 首异源曲目永久置顶卡在新歌单前面。
  - **修复**：
    1. 彻底移除 `POST /v1/me/player/queue` 自动插队逻辑（含前端空队监听 `useEffect` 与后端 `add_to_queue_uri`），永不再污染 Spotify 持久用户队列。
    2. 彻底移除 `get_fallback_library_uris`（红心曲库 / 歌手热曲跨源兜底），方案 B+ 尾部续接与空队点击下一首**严格只从当前同一歌单/专辑取曲**（并将单歌单拉取范围从 200 首扩至 500 首），绝不跨歌单乱播。

### 当前状态
- 前端 `tsc && vite build` 与 Rust `cargo check` 均零报错通过；涉及 Rust 后端改动（`spotify_byok.rs`），需重启 `npm run tauri dev` 生效，并在 Spotify 桌面端右侧队列面板点击一次「清除队列」清掉上轮残留的 6 首用户插队曲目。

### 待办（用户已登记，后续推进）
1. 歌词样式切换按钮最终方案定型（替换当前 3 个对比原型）。
2. 系统托盘右键菜单卡片化定制（配色、材质、动效等与灵动岛统一）。
3. 重新设计软件名称与品牌 Icon。

---

## 2026-12-18 — V0.5.26 迷你频谱色谱排序与占比平滑分配、方案 B+ 自动续队（根治队列末尾断播）

### 做了什么
- **迷你频谱按色谱顺序 + 封面占比分配至 7 柱并平滑衔接（[media.ts](src/types/media.ts) + [mediaBridge.ts](src/bridge/mediaBridge.ts) + [SpectrumVisualizer.tsx](src/components/SpectrumVisualizer.tsx) + [DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 双重点色封面自动按标准光学色谱（红 → 橙 → 黄 → 绿 → 青 → 蓝 → 紫，色相角升序）排布左右端点色，同时计算两色在封面中的面积占比 `split`（钳位在 `0.22–0.78`）。
  - `MiniSpectrum` 按占比将两色分配到 7 根柱体上，在交界点 `split` 处以平滑 `smoothstep` S 曲线（约 2–3 柱过渡带）做直线 RGB 渐溶，衔接柔和自然；卡片背景仍锚定封面第一主色不变。
- **根治方案 B 播到队列最后一首断播 / 显示「暂无待播曲目」（[spotify_byok.rs](src-tauri/src/spotify_byok.rs) + [lib.rs](src-tauri/src/lib.rs) + [mediaBridge.ts](src/bridge/mediaBridge.ts)）**：
  - **根因**：Spotify 服务端对 `PUT /play { uris: [...] }` 临时曲目列表不触发原生「自动播放」，且此前仅发送 20 首以内可见队列（点到队列最后一首时只剩 1 首），播完即空队列断播。
  - **修复（方案 B+ 队列尾部自动续接 + 空队兜底）**：
    1. Rust 端记忆最近活动歌单/专辑 `last_context_uri` 并缓存其云端曲目列表（0ms 命中），将 `play_uris` 上限从 25 扩至 **75 首**：跨首点击队列中任意曲目（哪怕是最后第 20 首）时，先原序放入可见队列剩余曲目，再自动从同歌单续接至最多 75 首（顺序播放按原序循环续接，随机播放随机抽样续接）。
    2. 新增 `spotify_replenish_queue` 空队自动续播守护（含实时队列二次校验防重复）：若播放中检测到队列见底，自动向 Spotify 队列静默补充 6 首后续曲目（优先同歌单，其次红心曲库/歌手热曲）；在空队状态下点击「下一首」也立即启动新一批曲目续播，永不断播。

### 当前状态
- 前端 `tsc && vite build` 与 Rust `cargo check` 均零报错通过；本轮涉及 Rust 后端改动（`spotify_byok.rs`、`lib.rs`），需重启 `npm run tauri dev` 生效。

### 待办（用户已登记，后续推进）
1. 歌词样式切换按钮最终方案定型（替换当前 3 个对比原型）。
2. 系统托盘右键菜单卡片化定制（配色、材质、动效等与灵动岛统一）。
3. 重新设计软件名称与品牌 Icon。

---

## 2026-12-18 — V0.5.25 播放队列切歌切为方案 B（第 1 首单次 `/next` 保上下文，跨首单次 `uris` 瞬间无缝保序）

### 做了什么
- **队列跨首切歌改为方案 B（[spotify_byok.rs](src-tauri/src/spotify_byok.rs) + [mediaBridge.ts](src/bridge/mediaBridge.ts)）**：
  - 彻底移除 V0.5.23 的多步循环 `/next` 与临时静音逻辑，告别逐首翻页延迟：
    - 点击队列第 1 首（`index === 0`）：直接发单次 `POST /v1/me/player/next` 瞬间到位，完整保留整张歌单上下文与原队列顺序（且兼容本地文件）。
    - 跨多首点击（`index >= 1`）：直接发单次 `PUT /v1/me/player/play` 传入当前队列从目标曲目起的有序 `uris` 切片——**瞬间一步无缝落位、100% 保持后续可见队列原顺序不重洗牌**，播完剩余队列后由 Spotify 桌面端已开启的自动播放顺滑续接。
  - 针对无法通过 `uris` 远程直跳的本地导入曲目补上明确中文提示，防止静默误跳。

### 当前状态
- 前端 `tsc && vite build` 与 Rust `cargo check` 均零报错零警告通过；涉及 Rust 后端改动（`spotify_byok.rs`），需重启 `npm run tauri dev` 生效。

### 待办（用户已登记，后续推进）
1. 歌词样式切换按钮最终方案定型（替换当前 3 个对比原型）。
2. 系统托盘右键菜单卡片化定制（配色、材质、动效等与灵动岛统一）。
3. 重新设计软件名称与品牌 Icon。

---

## 2026-12-18 — V0.5.24 方案 2+3 封面取色根因修复与纯双端点线性 RGB 渐变

### 做了什么
- **根治 *The Fame* 等低饱和/黑白系封面取色跑出霓虹紫粉的 3 个 Bug（[mediaBridge.ts](src/bridge/mediaBridge.ts) + [SpectrumVisualizer.tsx](src/components/SpectrumVisualizer.tsx)）**：
  1. **全图面积占比分母**：聚类面积改按全图内部像素 `totalInterior`（784 像素）计算而非仅彩色像素，且副色须真实占全图 `≥12%` 且彩度 `≥0.20`，彻底杜绝暗色/黑白封面上小块肤色或高光杂点冒充第二主色。
  2. **取消低饱和度硬拉高**：移除 `Math.max(0.28, s * 1.1)` 人工提鲜，忠实保留灰蓝、冷银、暗金等克制饱和度；低彩度/黑白封面（彩度像素 `<12%`）直接走端到端白到深石墨渐变（`#eef1f6 → #4a5160`）。
  3. **纯双端点线性 RGB 渐变**：彻底放弃 HSL 绕色相环插值，`MiniSpectrum` 直接在左端点 `palette[0]` 与右端点 `palette[2]` 之间做直线 RGB 插值，冷蓝与暖色之间自然过渡为清透中性过渡带，绝不无中生有造出假紫/玫红。

### 当前状态
- 前端 `tsc && vite build` 零报错通过（按 `Ctrl+R` 刷新即可生效）。
- 播放队列跳多首切歌的 Spotify Web API 三难权衡（方案 A `context_uri` 一步到位但随机态会重洗牌 vs 方案 B `uris` 一步到位且保当前 20 首队列顺序 vs 混合策略）已查证官方 API 文档并呈交用户拍板。

### 待办（用户已登记，后续推进）
1. 确认播放队列跨首切歌策略（A / B / 混合），替换当前的循环 `/next` 步进。
2. 歌词样式切换按钮最终方案定型（替换当前 3 个对比原型）。
3. 系统托盘右键菜单卡片化定制（配色、材质、动效等与灵动岛统一）。
4. 重新设计软件名称与品牌 Icon。

---

## 2026-12-18 — V0.5.23 修复播放队列切歌打乱后续顺序 Bug（实时队列步进跳转 + 静音防爆音守护）

### 做了什么
- **根治队列切歌（非下一首）打乱后续队列顺序 Bug（[spotify_byok.rs](src-tauri/src/spotify_byok.rs) + [lib.rs](src-tauri/src/lib.rs) + [mediaBridge.ts](src/bridge/mediaBridge.ts)）**：
  - **根因**：此前点击播放队列中的歌曲时调用了 `PUT /v1/me/player/play` 并传入 `context_uri + offset`，Spotify 服务端会把每次带 `context_uri` 的 `/play` 请求当作全新会话，**强制重新洗牌（Re-shuffle）整张歌单**（或重置自定义排序/插队曲目），导致后续队列顺序全部被打乱。
  - **修复**：
    - Rust 端 `play_queue_track_preserving_context` 改为先查询实时 `/v1/me/player/queue` 精确定位目标曲目的实时序号 `live_idx`（兼容重名曲目、自动切歌位移及队列中的本地导入曲目），直接通过 `POST /v1/me/player/next` 连续步进 `live_idx + 1` 次，**完全不触发上下文重建与重洗牌**，后续队列 100% 保持原顺序续接。
    - 跨多首跳转（`steps >= 2`）时启用 RAII `LocalMuteGuard`（调用本机 WASAPI 临时静音 Spotify 进程 1ms，到达目标曲目后自动恢复，且前端同步挂起音量图标轮询防闪烁），确保跳过中间曲目零杂音残留。
    - 前端 `skipGuardRef` 升级为 `targetTitle` 目标锁，屏蔽跨首步进期间 SMTC 短暂上报的中间曲目标题，UI 一步直达目标曲目；同时在当前播放歌单内点选已在队列前 20 首的曲目时，也自动复用此无损步进链路。

### 当前状态
- 前端 `tsc && vite build` 与 Rust `cargo check` 均零报错通过；本轮涉及 Rust 后端改动（`spotify_byok.rs`、`lib.rs`），需重启 `npm run tauri dev` 生效。
- 迷你频谱是否改为严格按标准色谱顺序（红→橙→黄→绿→青→蓝→紫）从左到右排列，已向用户如实说明现状并待确认。

### 待办（用户已登记，后续推进）
1. 歌词样式切换按钮最终方案定型（替换当前 3 个对比原型）。
2. 系统托盘右键菜单卡片化定制（配色、材质、动效等与灵动岛统一）。
3. 重新设计软件名称与品牌 Icon。

---

## 2026-12-18 — V0.5.22 180Hz 真实水波增速扩程、前景元素同步光学折射、≤3 重点色精简梯度与大卡片封面无痕渐溶

### 做了什么
- **浅水波物理步频提至 180Hz、全卡扩散并直达四壁（[FluidPhysicsEngine.ts](src/components/FluidPhysicsEngine.ts) + [DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 根因：此前 `48Hz` 步频的实测波速仅 `58.6 px/s`（慢动作感），且 `0.9885` 阻尼导致波峰走到一半就消散，叠加 `DynamicIsland.tsx` 里硬编码的 `strength: -0.5` 覆盖了新冲量。
  - 修复：提升至 **180Hz** 固定步进（`K = 1.92`、阻尼 `0.9966`、冲量 `-0.82`），真实波速达 **`220 px/s`**，单击即疾速扩散至四边边界、自然反弹干涉并平稳消散。
- **前景 UI 元素同频光学折射（[WaterRefractFilter.tsx](src/components/WaterRefractFilter.tsx) + [DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - 新增零闪烁 120fps SVG `<feDisplacementMap>` 前景折射层（启动一次烘焙静态毛细波法线贴图 + 5 波线性叠加 + 严格锁定 `220 px/s` 物理波速，与底层 WebGL2 水波波峰逐像素同频），包裹 `.island-refract-stage`（`14px` 四边超采样出血防边缘吸附）。
  - 水波掠过封面、歌名、歌手、频谱柱、进度条与按钮时，真实产生液面光学折射扭曲，波圈平稳扫出最远角后自动清空 `filter` 回归 0% 开销。
- **迷你频谱与取色严格收敛至「不超过 3 个重点色」（[mediaBridge.ts](src/bridge/mediaBridge.ts) + [SpectrumVisualizer.tsx](src/components/SpectrumVisualizer.tsx)）**：
  - 提高副色面积门槛（第 2 色 `≥14%`、第 3 色 `≥11%`），彻底杜绝杂色凑数：
    - 黑白/低彩度封面：端到端纯黑白/深石墨渐变（`#f2f4f8 → #98a0ae → #434956`）；
    - 单主色封面：同色系由亮到深端到端渐变；
    - 双主色封面：两主色经最短色相弧自然端到端渐变；
    - 三重点色封面：按最短色相顺序顺滑排列，不来回跳色；
  - `MiniSpectrum` 改用最短色相弧 HSL 插值（黑白封面走线性灰度插值），7 根柱体色带干净统一。
- **大卡片封面与控件交界无痕平滑渐溶（[global.css](src/styles/global.css)）**：
  - 将 `.poster-hero-img` 底部生硬的 2 节点线性遮罩（`68% → 100%`）替换为 **12 节点 $C^1$ 平滑余弦渐隐曲线**（从 `40%` 起柔缓过渡至 `100%`），并让 `.poster-deck` 上移 `18px` 轻叠在透明尾端之上，即使面对纯白/浅灰底封面（如 *Closer*）也零马赫带横缝。

### 当前状态
- 前端 `tsc && vite build` 零报错通过；含 WebGL2 着色器与取色逻辑更新，请按 `Ctrl+R` 刷新（或重启 `npm run tauri dev`）生效。

### 待办（用户已登记，后续推进）
1. 歌词样式切换按钮最终方案定型（替换当前 3 个对比原型）。
2. 系统托盘右键菜单卡片化定制（配色、材质、动效等与灵动岛统一）。
3. 重新设计软件名称与品牌 Icon。

---

## 2026-12-18 — V0.5.21 胶囊超长文本柔滑渐隐、浅水波光学增亮与 36 桶主色聚类取色

### 做了什么
- **胶囊超长歌名/歌手名统一为卡片同款处理逻辑（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - 将横胶囊的 `.compact-title` 与 `.compact-sub` 从生硬省略号（`...`）切换为 `HoverGlideText`：超长歌名自动微缩一档字号（`12.5px → 11.5px`）、右侧柔和渐隐遮罩、鼠标移上文本区平滑滚动展开全文（因仅封面区触发展开小卡片，文本悬停滚动互不冲突）。
  - 同时为 `HoverGlideText` 补充 `ResizeObserver`，确保形态切换后宽度变化瞬间重测溢出像素。
- **修复方向 B 透明水体涟漪视觉偏暗（[FluidAmbientCanvas.tsx](src/components/FluidAmbientCanvas.tsx) + [FluidPhysicsEngine.ts](src/components/FluidPhysicsEngine.ts)）**：
  - 根因：除黑曜石底色偏暗外，此前法线增益过保守（`slope * 5.2` 仅产生约 `3°–8°` 倾角），导致菲涅尔边缘光趋近于 0、高光增亮不足 `6/255`。
  - 优化：将水滴初始冲量适度提升至 `-0.72`（阻尼 `0.9885`），片元着色器将水面折射法线放大至 `slope * 25.0`（约 `15°–35°` 玻璃水波曲率），加入双掠射棚灯高光（冷白主光 + 专辑微染背光，严格扣除平水面基线）与环周菲涅尔边缘光，并把斯涅尔折射位移提升至 `0.88`，在保持静止区 `0.0000` 零灰底的同时，让波纹在暗色黑曜石上清晰透亮。
- **升级专辑封面取色算法（[mediaBridge.ts](src/bridge/mediaBridge.ts) + [FluidAmbientCanvas.tsx](src/components/FluidAmbientCanvas.tsx)）**：
  - 替换旧版 144 点单像素饱和度排序，改为 `32×32` 去边缘 `2px`（784 像素）**36 桶色相面积聚类**，按 `邻域面积^0.62 × 饱和度 × 明度钟形权重` 评选主色与 `≥32°` 分离的副色，并对单色系封面自动生成协调邻近色、对低彩度黑白封面自动切入银灰黑曜石三色组；输出统一校准至感知明度 `44%–72%`，同时略微放宽背景 `calmColor()` 色相保真度（`0.64 → 0.78`）。

### 当前状态
- 前端 `tsc && vite build` 零报错通过；涉及 WebGL2 着色器与取色缓存，请按 `Ctrl+R` 刷新（或重启 `npm run tauri dev`）生效。

### 待办（用户已登记，后续推进）
1. 歌词样式切换按钮最终方案定型（替换当前 3 个对比原型）。
2. 系统托盘右键菜单卡片化定制（配色、材质、动效等与灵动岛统一）。
3. 重新设计软件名称与品牌 Icon。

---

## 2026-12-18 — V0.5.20 定型方向 B 浅水波引擎：修水泥灰底与椭圆拉伸，切透明水体折射光学

### 做了什么
- **移除方向 A 对比分支，定型方向 B（[FluidPhysicsEngine.ts](src/components/FluidPhysicsEngine.ts) + [DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 彻底清理 Navier-Stokes 丝绸流体着色器、鼠标悬停拖尾与右键 A/B 切换逻辑，重命名为轻量单一的 `ShallowWaterEngine`。
- **修复涟漪扩散呈椭圆形（[FluidPhysicsEngine.ts](src/components/FluidPhysicsEngine.ts)）**：
  - 将高度场改为 `256×256` 正方形 `RGBA16F` 双缓冲（原生 WebGL2 `gl.LINEAR` 过滤），并在 `WATER_STEP_FRAG` 中按 `u_aspect` 传入等物理步长（`dx = u_stepPhys / u_aspect`，`dy = u_stepPhys`，且双轴步长恒 `>= 1` texel）。无论小卡片（`412×214`）还是展开抽屉（`412×468`），波前均呈严格正圆扩散并保持真实四壁反射与波峰干涉。
- **修复点击后背景发灰成水泥色，改纯透明水体 + 光学折射（[FluidAmbientCanvas.tsx](src/components/FluidAmbientCanvas.tsx)）**：
  - 根因：此前高光项 `pow(dot(N, H2), 22.0)` 在平水面（`slope = 0`）仍输出约 `0.052` 常数灰底，叠加在黑曜石背景上整张卡瞬间变水泥灰。
  - 修复：引入严格坡度掩码 `waveMask = smoothstep(0.0025, 0.035, slopeMag)` 并扣除平水面基线高光，保证平静区域增加精确 `0.0000` 灰雾；波纹处按斯涅尔定律对底层专辑黑曜石流光做等比折射与轻微光学色散，仅在隆起波峰叠加清透白菲涅尔高光。

### 当前状态
- 前端 `tsc && vite build` 零报错通过；因改动了 WebGL2 着色器源码，热重载后需按 `Ctrl+R` 刷新或重启 `npm run tauri dev` 让着色器重新编译生效。
- 专辑封面取色算法改造方案已评估完毕，待用户确认后落地。

### 待办（用户已登记，后续推进）
1. 专辑封面取色算法升级（36 桶主色面积聚类 + 黑白封面感知 + 感知明度归一化，待用户确认）。
2. 歌词样式切换按钮最终方案定型（替换当前 3 个对比原型）。
3. 系统托盘右键菜单卡片化定制（配色、材质、动效等与灵动岛统一）。
4. 重新设计软件名称与品牌 Icon。

---

## 2026-12-18 — V0.5.19 WebGL2 真实双液态物理引擎（方向 B 浅水波方程 + 方向 A 丝绸流体对比）

### 做了什么
- **WebGL2 Ping-Pong `RGBA16F` 双液态物理内核（[FluidPhysicsEngine.ts](src/components/FluidPhysicsEngine.ts) + [FluidAmbientCanvas.tsx](src/components/FluidAmbientCanvas.tsx)）**：
  - 借鉴两个 MIT 协议开源标杆算法（`evanw/webgl-water` 与 `PavelDoGreat/WebGL-Fluid-Simulation`），零外部 npm 依赖，直接在现有 WebGL2 上下文中内置两套真 GPU 偏微分方程求解器，平息后自动 0fps 休眠：
    - **方向 B（默认 · 真实水面波纹 `water`）**：2D 八邻域各向同性浅水波高度场 PDE（`240×128` 浮点双缓冲），支持真实四壁边界反射折返、多点击波峰波谷干涉交织、斯涅尔定律底层专辑流光折射、双光源菲涅尔镜面高光与波峰焦散微光。
    - **方向 A（如丝如缕 · 液态丝绸 `silk`）**：2D 不可压缩 Navier-Stokes 黏性流体 + 涡度约束（Vorticity Confinement）+ 10 轮压力 Jacobi 投影 + 染料平流（`320×176`），左键点击绽放四瓣旋涡丝缕，鼠标轻划小卡片空白区拖出柔和丝绸尾迹，并随专辑色调自然消融回黑曜石底色。
- **零侵入 A/B 实时对比切换（[DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 仅在小卡片生效（大卡片保持关闭）：**左键点击空白处**触发水滴/旋涡，**右键点击空白处**一键在「方向 B · 真实水面波纹」与「方向 A · 如丝如缕液态丝绸」间实时切换对比（偏好写入 `localStorage`）；移除了旧版预烘焙同心圆 SVG 滤镜与 `LiquidRipple.tsx`。

### 当前状态
- 前端 `tsc && vite build`（3.18s）零报错通过，纯前端改动，热重载即可直接体验与 A/B 对比。

### 待办（用户已登记，后续推进）
1. 歌词样式切换按钮最终方案定型（替换当前 3 个对比原型）。
2. 系统托盘右键菜单卡片化定制（配色、材质、动效等与灵动岛统一）。
3. 重新设计软件名称与品牌 Icon。

---

## 2026-12-18 — V0.5.18 表单搜索统一淡入淡出收展、横胶囊 7 柱迷你频谱与大卡片顶底吸附偏移修复

### 做了什么
- **新建歌单与歌单搜索栏统一淡入淡出展开收起（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - 将两个内联输入区包裹在 `.inline-dissolve-collapse` 中，使用与全站一致的 `PANEL_DISSOLVE_TRANSITION`（`0.38s`, `cubic-bezier(0.32, 0.08, 0.24, 1)`）同步执行 `opacity` 与 `height: 0 ↔ auto` 柔缓展开/收起，下方列表不再硬跳。
- **横胶囊迷你频谱扩展为 7 柱（[SpectrumVisualizer.tsx](src/components/SpectrumVisualizer.tsx) + [DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - `MiniSpectrum` 新增 `bars={7}` 模式，将全量 32 个乐音频段均分为 7 段（宽 `36px` × 高 `22px`），连续三色横向平滑渐变，纯平 120fps GPU `scaleY` 直驱；侧边 `54×78` 竖胶囊保持 5 柱不变。
- **修复大卡片展开右侧卡片时在顶/底吸附向右偏移 `164px` Bug（[DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 根因：`computeMagneticSnap` 此前记录了 628px 整体中心（`finalLeft + 314`），但 `computeRestRect` 按 300px 海报主卡中心回算（`cx - 150`），导致顶/底吸附时净偏 `+164px`。
  - 修复：大卡片展开侧栏时（非右对齐）将 `cx` 锚定到海报主卡中心（`finalLeft + 150`），顶底吸附松手原地直吸、零右偏，后续收放侧栏时主卡位置也严丝合缝。

### 当前状态
- 前端 `tsc && vite build`（3.16s）零报错通过，纯前端改动，热重载即可直接体验。

### 待办（用户已登记，后续推进）
1. 歌词样式切换按钮最终方案定型（替换当前 3 个对比原型）。
2. 系统托盘右键菜单卡片化定制（配色、材质、动效等与灵动岛统一）。
3. 重新设计软件名称与品牌 Icon。

---

## 2026-12-18 — V0.5.17 输入框去默认光标、迷你频谱纯平 120fps 重构与轻盈回弹手感调校

### 做了什么
- **移除所有输入框默认聚焦与闪烁光标（[DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 去除歌单内搜索栏与新建歌单名称输入框的 `autoFocus`，强制需鼠标点击框体后才进入输入态。
- **迷你频谱去 3D 立体反光 + 去中段水平分割线 + 加高 + 恢复原生 120fps（[SpectrumVisualizer.tsx](src/components/SpectrumVisualizer.tsx) + [global.css](src/styles/global.css)）**：
  - 根因：原纵向三段渐变（白高光顶 `0%` → `48%` 暗色过渡）制造出圆柱 3D 光泽与中段水平分界线；同时 `22ms` 限帧 + JS 平滑 + CSS `height` 55ms 过渡三重叠加导致帧率下降与布局重排。
  - 修复：改为纯平面 2D 横向连续 RGB 插值色（无纵深高光、零中段分割线）；高度由 `16px` 增至 `22px`（竖胶囊 `15px → 18px`）；全面改用无回流的 GPU `transform: scaleY(...)` 按显示器原生刷新率（60/120/144fps）直驱，振幅顺滑干脆。
- **优化拖动跟手度与轻盈回弹手感（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - `will-change` 收敛为纯 `transform`、收紧阴影栅格开销并将拖动起手阈值由 `4px` 降至 `3px`；
  - 回弹弹簧由沉重参数（`stiffness: 148, mass: 1.06`）调轻为灵动敏捷参数（`stiffness: 255, damping: 24, mass: 0.68`），跟手轻快、回弹利落柔和。

### 当前状态
- 前端 `tsc && vite build`（3.25s）零报错通过，纯前端改动，热重载即可直接体验。
- 待用户确认：横胶囊迷你频谱是否由 5 柱（`24px`）扩至 7 柱（`36px`）以让三色渐变与频段层次更细腻。

### 待办（用户已登记，后续推进）
1. 歌词样式切换按钮最终方案定型（替换当前 3 个对比原型）。
2. 系统托盘右键菜单卡片化定制（配色、材质、动效等与灵动岛统一）。
3. 重新设计软件名称与品牌 Icon。

---

## 2026-12-18 — V0.5.16 迷你频谱全频段连续渐变重构 + 全工作区单坐标系彻底根治 1 帧大重影与 120Hz 柔和磁吸回弹

### 做了什么
- **胶囊极简频谱全频段覆盖 + 平滑色彩渐变重构（[SpectrumVisualizer.tsx](src/components/SpectrumVisualizer.tsx)）**：
  - 根因核查：原 5 柱仅单点抽样 `[2, 6, 12, 18, 25]`，遗漏了 `0–1` 超低音底鼓与 `26–31` 高频泛音，且颜色用 `idx < 2 / < 4` 硬切三段，过渡割裂。
  - 修复：改为将全部 32 个对数乐音频段（`55Hz–11.5kHz`）完整聚合成 5 个连续频带（超低音 / 暖中低 / 核心人声 / 中高频存在感 / 空气高音）并加听感增益补偿，5 柱颜色改用连续 RGB 样条插值 + 柱体纵/横渐变微光，融为一整条流畅色带。
- **架构级根治边缘吸附 1 帧大重影（[lib.rs](src-tauri/src/lib.rs) + [App.tsx](src/App.tsx) + [DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - 根因：Windows 上 Win32 `SetWindowPos`（DWM 进程）与 WebView2 DOM 重排（Chromium GPU 进程）天生异步，只要同时移动 OS 窗口并切换内部 Flex 对齐，就必然产生 1 帧整岛错位大重影。
  - 根治：将透明穿透叠加窗改为**覆盖当前显示器完整工作区（绝不遮挡任务栏，岛外 100% 穿透）**，删除约 380 行跨进程换锚补丁代码；岛体的拖动、边缘阻力、吸附回弹与形态缩放全部在同一 WebView2 GPU 坐标系内通过 `MotionValue` 完成，**全程零 `SetWindowPos`，从物理机制上 100% 杜绝 1 帧重影**。
- **120–240fps 柔和弹性回弹动画（[DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 推到边缘时加入 `0.28x` 阻尼橡皮筋阻力，松手后以柔和的长弹簧（`stiffness: 148, damping: 21, mass: 1.06`，约 `460ms`）在显示器原生刷新率下顺滑回弹至统一 `10px` 边距（含四角与大卡片展开侧栏，零闪屏零跳位）。

### 当前状态
- 前端 `tsc && vite build`（3.24s）与后端 `cargo check`（2.46s）均零报错零警告通过。
- 本轮重构了 Rust 窗口工作区初始化与热区命令（[lib.rs](src-tauri/src/lib.rs)），需重启 `npm run tauri dev` 生效。

### 待办（用户已登记，后续推进）
1. 歌词样式切换按钮最终方案定型（替换当前 3 个对比原型）。
2. 系统托盘右键菜单卡片化定制（配色、材质、动效等与灵动岛统一）。
3. 重新设计软件名称与品牌 Icon。

---

## 2026-12-18 — V0.5.15 输入框去白描边、全页面前进后退统一交叉溶解与消除回弹闪烁/大卡片左右跳位

### 做了什么
- **移除新建歌单与歌单搜索输入框白色描边（[global.css](src/styles/global.css)）**：
  - 彻底清除 `.byok-input` 与 `.playlist-search-input` / `.playlist-search-bar` 的 `border`、`outline` 与 `box-shadow`，聚焦时改以柔和的暗玻璃微提亮反馈，与整套无描边黑曜石风格统一。
- **全页面前进后退与展开统一为 `0.38s` 交叉溶解（[DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 将个人歌单列表 ↔ 歌单详情的前进/后退、歌手主页 ↔ 专辑主页跳转与加载完成、以及新建歌单表单与歌单搜索栏显隐，全部接入与菜单切换一致的 `PANEL_DISSOLVE_TRANSITION`（`0.38s`, `cubic-bezier(0.32, 0.08, 0.24, 1)`）柔和淡入淡出动效。
- **根治边缘用力拖出回弹后的闪烁与大卡片+侧栏左右位移 Bug（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - **消除闪烁**：撤除此前换锚时故意隐藏 `81ms` 的 `reanchoring`（`opacity: 0`）遮蔽，改用 `flushSync` 同步提交新对齐锚点与 OS 窗口坐标。
  - **消除大卡片展开侧栏时的左移再右移（右侧相反）Bug**：根因在于跨边换锚时 `dims.offsetX` 由 `164 → 0`，被外层 `motion.div` 的 `SPRING_TRANSITION` 拖成 350ms 弹簧回弹，同时 `set_island_bounds` 竞态触发了 `clamp_island_in_monitor`。现改用 `instantShellSwap` 在换锚瞬间将 `motion.div` 过渡置 `duration: 0` 并阻断竞态 `set_island_bounds`，实现 0px 错位、零闪烁、零左右摇摆。

### 当前状态
- 前端 `tsc && vite build`（3.26s）零报错通过，本轮纯前端改动，热重载即可直接体验。

### 待办（用户已登记，后续推进）
1. 歌词样式切换按钮最终方案定型（替换当前 3 个对比原型）。
2. 系统托盘右键菜单卡片化定制（配色、材质、动效等与灵动岛统一）。
3. 重新设计软件名称与品牌 Icon。

---

## 2026-12-18 — V0.5.14 歌单内 0ms 瞬时搜索、回归 1.0 纯不透明黑曜石流光与全向边缘吸附平滑回弹修复

### 做了什么
- **歌单详情页新增 0ms 瞬时站内搜索（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [i18n/index.ts](src/i18n/index.ts) + [global.css](src/styles/global.css)）**：
  - 在歌单详情顶栏播放按钮左侧新增极简搜索图标，展开后支持按歌名、歌手、专辑对已加载的全量歌单曲目进行 0ms 本地瞬时筛选（零额外 API 请求，输入时锁定展开不误收，按 `Esc` 或切换歌单自动清空重置），点播筛选结果仍完整保留整张歌单播放上下文。
- **切回 `1.0` 纯不透明黑曜石流光材质（[FluidAmbientCanvas.tsx](src/components/FluidAmbientCanvas.tsx) + [global.css](src/styles/global.css)）**：
  - WebGL2 切回 `alpha: false`、`outColor = vec4(col, 1.0)` 纯不透明黑曜石底，外壳同步恢复 `#08080b`，零背后杂字穿透；同时保留大卡片底部与右侧栏统一的专辑流光配色。
- **彻底修复边缘吸附偶发 0 帧瞬移不回弹 Bug（[lib.rs](src-tauri/src/lib.rs)）**：
  - 根因：此前跨锚点吸附（如 `top → bottom`、`top → top-left`、`free → left`）时因 `align_changed == true`，直接跳过了磁吸缓动循环，走前端 `commit_island_reanchor` 0 帧瞬移到位。
  - 修复：将 `snap_island_to_edge` 改为两阶段异步执行——**阶段 1** 一律先在原有 `old_align` 下沿反向向量做 14 步（~154ms）三次缓出磁吸回弹动画滑到准确 `10px` 边距；**阶段 2** 落地静止后如锚点变化再原地静默提交新对齐锚点，全方向/全边角均有丝滑物理回弹。

### 当前状态
- 前端 `tsc && vite build`（2.94s）与后端 `cargo check`（2.47s）均零报错零警告通过。
- 本轮改动了 Rust 后端（`lib.rs` 两阶段全向平滑回弹），需重启 `npm run tauri dev` 生效。

### 待办（用户已登记，后续推进）
1. 歌词样式切换按钮最终方案定型（替换当前 3 个对比原型）。
2. 系统托盘右键菜单卡片化定制（配色、材质、动效等与灵动岛统一）。
3. 重新设计软件名称与品牌 Icon。

---

## 2026-12-18 — V0.5.13 玻璃透明度 0.99 试测与无损保留 Spotify 完整歌单上下文

### 做了什么
- **熏黑玻璃透明度调至 `0.99` + 热更新 Uniform 化（[FluidAmbientCanvas.tsx](src/components/FluidAmbientCanvas.tsx)）**：
  - 将 `glassAlpha` 抽为 WebGL2 实时 Uniform `u_alpha` 并设为 `0.99`（后续微调无需重启即可热重载即时生效；如效果一般可一键回退纯不透明）。
- **无损保留 Spotify 歌单 / 专辑播放上下文（[spotify_byok.rs](src-tauri/src/spotify_byok.rs) + [lib.rs](src-tauri/src/lib.rs) + [mediaBridge.ts](src/bridge/mediaBridge.ts) + [media.ts](src/types/media.ts)）**：
  - `get_extra_state` 读取并缓存当前完整播放上下文 `context.uri`（歌单 / 专辑）。
  - 在播放队列点播与冷启动恢复播放时，优先以 `context_uri + offset.uri` 跳转，彻底避免此前发 `uris` 数组将大歌单截断为 ≤20 首的临时队列；若无上下文或目标曲目属于临时插队，则自动无感回退原有 `uris` 播放链路，零破坏现有功能。

### 当前状态
- 前端 `tsc && vite build`（2.75s）与后端 `cargo check`（3.14s）均零报错零警告通过。
- 本轮改动了 Rust 后端（`spotify_byok.rs` 与 `lib.rs` 上下文保留命令），需重启 `npm run tauri dev` 生效。

### 待办（用户已登记，后续推进）
1. 歌词样式切换按钮最终方案定型（替换当前 3 个对比原型）。
2. 系统托盘右键菜单卡片化定制（配色、材质、动效等与灵动岛统一）。
3. 重新设计软件名称与品牌 Icon。

---

## 2026-12-18 — V0.5.12 深熏黑玻璃透明度校准、阴影去裁切、涟漪超采样防边缘吸附、大卡片全区拖动与专辑玻璃统一

### 做了什么
- **全局根治封面拖拽图片文件（[App.tsx](src/App.tsx) + [DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - 在 `window` 捕获阶段全局拦截 `dragstart`，叠加全局 `img { pointer-events: none; -webkit-user-drag: none; }` 与封面 `draggable={false}`，彻底屏蔽原生拖出图片文件。
- **大卡片封面短按返回 + 按住拖动（[DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 将 `.poster-hero` 纳入统一指针手势判定：移动 `<4px` 松手仍快速返回小卡片，按住移动 `≥4px` 直接以 240Hz 原生拖动整张大卡片。
- **校准深熏黑玻璃透明度（[FluidAmbientCanvas.tsx](src/components/FluidAmbientCanvas.tsx)）**：
  - 将唯一 WebGL2 玻璃层 `glassAlpha` 由 `0.72` 调深至 `0.91`（压深黑曜石底色），在纯白/彩色背景下仅隐约透出底层色调光影，抑制背后杂乱文字穿透。
- **消除三形态单色背景阴影裁切灰块（[global.css](src/styles/global.css)）**：
  - 原 `52px` 外扩阴影超出透明窗口 `10px` 边距被硬裁成灰色方框；现收紧为 `0 3px 9px -2px rgba(0,0,0,0.42), 0 1px 3px rgba(0,0,0,0.24)`，完全收在 `10px` 透明留白内，纯白背景零色块残留。
- **修复涟漪触碰边缘吸附与白缝撕裂（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - 给 `.island-refract-stage` 加 `12px` 四边超采样出血（`inset: -12px; padding: 12px;`）并加大水波扩散半径（`maxCorner * 1.85`），外层 `.island-shell` 刚性裁切圆角；折射采样不再拉进容器外透明像素，波圈保持完整几何弧度平滑离场。
- **精简各页面刷新按钮（[DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 移除歌词、播放队列、个人歌单、添加到歌单顶栏的常驻刷新按钮（歌词空白/失败时在居中提示下方保留轻量重试图标），仅在「播放设备」页保留手动刷新扫描。
- **大卡片底部播放区 & 右侧展开卡片统一为专辑配色 + 深熏黑玻璃（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - 移除 `.island-poster` 纯黑死底与 `.poster-side-panel` 藏青硬底，改用 CSS `mask-image` 让专辑封面与歌手头图底部柔和溶入底层专辑色 WebGL2 深熏黑玻璃（侧栏仅叠一层极淡 `rgba(6,6,10,0.22)` 保证长列表高对比可读），整张大卡片浑然一体。

### 当前状态
- 前端 `tsc && vite build`（3.28s）零报错通过，本轮纯前端改动，热重载即可直接体验。

### 待办（用户已登记，后续推进）
1. 歌词样式切换按钮最终方案定型（替换当前 3 个对比原型）。
2. 系统托盘右键菜单卡片化定制（配色、材质、动效等与灵动岛统一）。
3. 重新设计软件名称与品牌 Icon。

---

## 2026-12-18 — V0.5.11 240Hz 原生拖动、无重影锚点解耦、真单层稳定半透明、反向封面展开与 5 圈物理同心涟漪

### 做了什么
- **240Hz Rust 原生实时窗口拖动（[lib.rs](src-tauri/src/lib.rs) + [DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 废弃原先每帧异步 `import` + JS IPC 调 `move_island_window` 的低帧拖动方式，改用 Rust `start_island_native_drag` 原生 4ms（~240Hz）轮询 Win32 `GetCursorPos` 直驱窗口位置，彻底消除拖动掉帧滞后。
- **彻底修复边缘 ↔ 屏幕中央拖动时的闪烁与重影（[lib.rs](src-tauri/src/lib.rs) + [App.tsx](src/App.tsx) + [DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 解耦 `dockEdge`（语义吸附边）与 `layoutAlign`（`980×540` 透明窗内 Flex 对齐锚点）：从任意边缘拖回屏幕中央（`free`）时保持原有 `layoutAlign` 不变，不再触发 300px OS 窗口瞬移与重影；跨边换锚时通过 `commit_island_reanchor` 原子掩蔽同步提交，零双影闪烁。
- **彻底修复半透明时灵时不灵 Bug（[FluidAmbientCanvas.tsx](src/components/FluidAmbientCanvas.tsx) + [global.css](src/styles/global.css)）**：
  - 根因：`.island-shell`（0.74）+ `<canvas>` 内联背景（0.78）+ WebGL2（0.82）三层叠加合成达 `99%` 不透明，且 WebGL2 缺 `preserveDrawingBuffer: true` 导致休眠停帧时缓冲被清掉。
  - 修复：移除外层重复底色，`.island-shell` 设为 `transparent`，WebGL2 启用 `preserveDrawingBuffer: true` 并作为唯一 `0.72` 熏黑玻璃层，全状态半透明 100% 稳定一致。
- **胶囊反向交互 + 禁用图片原生拖出（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - 胶囊态下**仅悬停专辑封面**触发自动展开小卡片，其余整条胶囊（歌名、歌手、背景内边距、频谱）均保持胶囊态供自由拖动；
  - 全局 `img` 禁用 `-webkit-user-drag: none` 并给封面补 `draggable={false}` 与 `onDragStart` 拦截，根治按下拖出图片文件变红禁止图标 Bug。
- **单次点击 5 圈物理同心水波扩散（[LiquidRipple.tsx](src/components/LiquidRipple.tsx)）**：
  - 单击即生成 5 圈振幅自然递减的同心水波列（`3100ms` 缓慢柔展扩散），仍支持最多 5 次点击波列同时叠加干涉。

### 当前状态
- 前端 `tsc && vite build`（3.59s）与后端 `cargo check`（2.82s）均零报错零警告通过。
- 本轮修改了 Rust 后端（240Hz 原生拖动与无重影原子锚点提交），需重启 `npm run tauri dev` 生效。
- 待用户拍板：1）除「播放设备」外是否移除其余菜单页右上角刷新按钮；2）大卡片底部播放区与右侧展开面板是否统一改用专辑配色 + 熏黑半透明玻璃。

### 待办（用户已登记，后续推进）
1. 歌词样式切换按钮最终方案定型（替换当前 3 个对比原型）。
2. 系统托盘右键菜单卡片化定制（配色、材质、动效等与灵动岛统一）。
3. 重新设计软件名称与品牌 Icon。

---

## 2026-12-18 — V0.5.10 多波叠加轻柔水波涟漪、方案 A 熏黑半透玻璃、9 锚点角落吸附与胶囊封面拖动区

### 做了什么
- **5 波并发叠加轻柔水波折射涟漪（[LiquidRipple.tsx](src/components/LiquidRipple.tsx) + [DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 改为支持最多 5 组水波同时独立传播与线性叠加（SVG `<feComposite operator="arithmetic">` 法线叠加 + `<feColorMatrix>` 每波独立衰减），快速连点不再中断前一波，而是自然叠加出层层密集的同心水波。
  - 放慢单波扩散时长至 `2600ms`（匀速柔缓向外舒展），降低空间频率与折射幅度（`scale: 22 → 9.5`）并柔化表层纯透明菲涅尔微光，彻底消除震动/喇叭脉冲感。
- **方案 A · 熏黑半透明玻璃材质试装（[FluidAmbientCanvas.tsx](src/components/FluidAmbientCanvas.tsx) + [global.css](src/styles/global.css)）**：
  - WebGL2 切为 `alpha: true` 预乘透明输出（`~77%–84%` 不透明度），外壳与海报侧栏底座同步微透化，桌面底层明暗色彩可隐约透出（如视觉不满意可一键回退纯黑曜石不透明）。
- **修复歌手名 / 专辑名右侧空白区误触跳转 Bug（[global.css](src/styles/global.css)）**：
  - `.expanded-meta-grid` 与 `.poster-text-stack` 改为 `align-items: flex-start`，所有歌手/专辑链接改为 `width: fit-content; max-width: 100%`，点击文字右侧空白处不再误触发跳转，照常响应点击涟漪与拖动。
- **胶囊态封面静默拖动区 · 方式 A（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - 胶囊（含横胶囊与侧边竖胶囊）的专辑封面设为静默拖动区（`data-pill-drag-zone="true"`，零新增 UI）：鼠标悬停在封面上不会自动展开小卡片，按住封面即可直接拖走胶囊；移至歌名或频谱区照常展开。
- **9 锚点角落吸附彻底消除底边/顶边左右 56px 间隙（[lib.rs](src-tauri/src/lib.rs) + [media.ts](src/types/media.ts) + [App.tsx](src/App.tsx) + [DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - 新增 `top-left` / `top-right` / `bottom-left` / `bottom-right` 四个角落锚点；在小卡片态拖到左下角或右下角时自动贴角锁定，收回为 `300px` 胶囊后紧贴左右 `10px` 边距，彻底消灭此前的 `56px` 间隙。

### 当前状态
- 前端 `tsc && vite build`（2.88s）与后端 `cargo check`（2.12s）均零报错零警告通过。
- 本轮修改了 Rust 后端（9 锚点角落磁吸与热区计算），需重启 `npm run tauri dev` 生效。

### 待办（用户已登记，后续推进）
1. 歌词样式切换按钮最终方案定型（替换当前 3 个对比原型）。
2. 系统托盘右键菜单卡片化定制（配色、材质、动效等与灵动岛统一）。
3. 重新设计软件名称与品牌 Icon。

---

## 2026-12-18 — V0.5.9 透明流体光学折射涟漪与小卡片歌名/歌手/专辑三行独立排版

### 做了什么
- **小卡片透明流体折射涟漪（[LiquidRipple.tsx](src/components/LiquidRipple.tsx) + [DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - 废弃原单环彩色 CSS 扫描波，改用启动一次烘焙的有机多波峰毛细水波法线贴图 + SVG `<feDisplacementMap>` 实时光学折射管线（`1480ms` 水动力学衰减扩散，主波峰 + 波谷 + 尾随次级涟漪，带细微角向有机扰动非死板正圆）。
  - 波峰划过背景色、专辑封面、歌名/歌手文字、频谱与按钮时，真实产生液面像素折射与微凸形变；表层叠加纯透明菲涅尔定向微光（零色染），动画落定后自动撤销 `filter` 回归 0 帧零开销。
- **小卡片歌名 / 歌手 / 专辑三行独立排版（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - 利用左侧 `56×56` 封面的既有纵向高度，将小卡片头部文字改为三行垂直叠排（歌名 `14.5px` / 歌手 `11.5px` / 专辑 `10.5px`），三行均独立占满宽度并接入 `HoverGlideText`（悬停柔滑滚显 + 点击直达歌手/专辑主页），消除超长歌手与专辑同行互相挤压省略的问题，且未增加小卡片总高度。

### 当前状态
- 前端 `tsc && vite build`（3.13s）零报错通过，热重载即可直接体验（无需重编 Rust）。
- 待用户拍板：半透明玻璃方案（熏黑半透 vs DXGI 真磨砂）与底边角对齐 + 胶囊无丑抓手拖动方案。

---

## 2026-12-18 — V0.5.8 侧边竖胶囊形态（方案 A）、四边锚点架构彻底修复底边上漂与独显优先渲染

### 做了什么
- **左右侧边吸附形态 · 方案 A（`54×78` 竖向极简微岛，[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - 吸附到屏幕左侧或右侧 `10px` 边距时，收回态自动变为竖向极简微岛（`54×78`，圆角 `20px`）：上方 `36×36` 专辑封面 + 下方 5 柱微光频谱，无文字不挡视野。
  - 鼠标悬停时直接向屏幕内侧丝滑展开为标准小卡片 / 大卡片；在右侧吸附态展开大卡片侧栏（歌词/队列/歌单等）时自动采用 `row-reverse` 向左内展开，海报主卡固定贴右侧不跑位。
- **四边锚点架构根治底边吸附悬空与上漂 Bug（[lib.rs](src-tauri/src/lib.rs) + [App.tsx](src/App.tsx) + [global.css](src/styles/global.css)）**：
  - 根因：原 `.tauri-overlay-root` 固定顶部对齐，导致底边收起胶囊时向上缩、展开大卡片时窗口被永久顶高无法回落。
  - 改造：引入 `dockEdge: "top" | "bottom" | "left" | "right" | "free"`，前端按吸附边动态切换 Flex 锚点（`dock-bottom` 贴底向上生长、`dock-left` 贴左向右生长、`dock-right` 贴右向左生长），Rust `island_inner_offset` 统一驱动磁吸、夹紧与鼠标穿透热区（同时将最小命中宽度下限由 `100px` 降至 `44px` 精确贴合 `54×78` 竖胶囊）。
  - 底边角落优先识别为 `bottom`（距离容差 `12px`），贴任务栏展开大卡片、切回小卡片、收回胶囊全程死死钉在任务栏上方 `10px`，零上漂。
- **GPU 独显优先调度（次选核显 / CPU 降级，[main.rs](src-tauri/src/main.rs) + [tauri.conf.json](src-tauri/tauri.conf.json) + [FluidAmbientCanvas.tsx](src/components/FluidAmbientCanvas.tsx)）**：
  - 进程级导出 `NvOptimusEnablement = 1` 与 `AmdPowerXpressRequestHighPerformance = 1`，请求 NVIDIA/AMD 独显优先接管；
  - WebView2 窗口追加 `additionalBrowserArgs: "--force-high-performance-gpu"`，无独显或 Eco 屏蔽独显时由 Chromium 自动无缝回退至核显/软件渲染；
  - WebGL2 背景切换 `powerPreference: "high-performance"` 并恢复播放态 60fps 丝滑流动，同时完整保留暂停态 0fps 自动休眠（不空转风扇）。

### 当前状态
- 前端 `tsc && vite build`（3.32s）与后端 `cargo check`（2.75s）均零报错零警告通过。
- 本轮修改了 Rust 后端（`main.rs`、`lib.rs`、`tauri.conf.json`），需重启 `npm run tauri dev` 生效。

---

## 2026-12-18 — V0.5.7 自由拖动与四边磁吸、小卡片点击涟漪与全链路低功耗休眠优化

### 做了什么
- **全形态自由拖动 + 四边统一 `10px` 磁吸（[lib.rs](src-tauri/src/lib.rs) + [DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 胶囊、小卡片、大卡片任意非交互区域按住移动 `≥5px` 即可自由拖动至屏幕任意位置（拖动期间自动锁定穿透防丢手，兼容高分屏 DPI 与多显示器）。
  - 松手或自动收回胶囊时，靠近屏幕顶/底/左/右边缘自动以三次缓动磁吸至统一 `10px` 边距（自动避开任务栏），位置自动持久化，并在系统托盘新增「重置位置到顶部居中」。
  - 在屏幕底边或侧边展开卡片时，自动夹紧保持完整可见不截断。
- **小卡片空白区点击水波涟漪（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - 仅在小卡片生效（大卡片不启用），点击任意非按钮/非链接区域泛起取自当前主题色与柔和白高光混合的同心清透涟漪（`1180ms` 扩散并缓缓归于平静）。
- **深度低功耗资源瘦身（省电降噪、平衡模式也丝滑）**：
  - [FluidAmbientCanvas.tsx](src/components/FluidAmbientCanvas.tsx)：WebGL2 背景降为 `480×380` + 锁定 **30fps**（砍掉 75%+ iGPU 着色器负载），暂停收敛后**自动休眠至 0fps**；
  - [SpectrumVisualizer.tsx](src/components/SpectrumVisualizer.tsx) 与 `SmoothProgressBar`：暂停落定后全部自动停帧（**0% GPU 空转**），迷你频谱播放态降频至 30fps；
  - [audio_fft.rs](src-tauri/src/audio_fft.rs)：静音/暂停超过 ~0.45s 自动跳过 2048-FFT 与 IPC 推送并降频休眠（0% CPU/IPC 空转）。

### 当前状态
- 前端 `tsc && vite build`（2.90s）与后端 `cargo check`（2.66s）均零报错零警告通过。
- 本轮修改了 Rust 后端（窗口自由拖动、四边磁吸、托盘重置位置与音频静音休眠），需重启 `npm run tauri dev` 生效。

---

## 2026-12-18 — V0.5.6 全站去绿纯白黑曜石统一、双层锚点多语言（中/英 + 动态 API 语言）与 120fps 形态双向流体变换

### 做了什么
- **全站去 Spotify 绿 · 方案 A（[global.css](src/styles/global.css)）**：将随机/重复按钮及底点、收藏实心、在线设备微光点、大卡片歌单右下角播放圆钮、歌词偏移数值与授权确认钮全部统一为纯粹的黑曜石高对比纯白（`#ffffff` + 柔和白晕），彻底消除第三方品牌色突兀感。
- **双层锚点多语言适配（[src/i18n/index.ts](src/i18n/index.ts) + [lib.rs](src-tauri/src/lib.rs) + [spotify_byok.rs](src-tauri/src/spotify_byok.rs)）**：
  - 第一锚点：自动检测操作系统语言（`navigator.language`，中文系统默认 `zh-CN`，其余自动切换 `en`）；
  - 第二锚点：系统托盘右键菜单新增「语言 / Language」子菜单（跟随系统 / 简体中文 / English），偏好持久化至 `localStorage`；
  - 后端 [spotify_byok.rs](src-tauri/src/spotify_byok.rs) 同步支持动态切换 `Accept-Language` 请求头（`zh-CN,zh-HK` ↔ `en-US`）并在切换语言时自动清空元数据缓存重新拉取对应语种。
- **120fps 双向形态流体变换优化（[FluidAmbientCanvas.tsx](src/components/FluidAmbientCanvas.tsx) + [DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - 修复此前形变期间 WebGL2 画布每帧重建 GPU Backbuffer 造成的管线卡顿，改为一次分配固定高清 `640×520` 缓冲（保留 IGN 三角抖动零色带）；
  - 弹簧参数微调至 `stiffness: 295, damping: 32, mass: 0.92`（无过冲回弹的丝绒开合感）；
  - 为小胶囊 ↔ 小卡片 ↔ 大卡片统一加入双向光学缩放 + 错峰入/出场编排（快速干净出场 `130ms` + 错峰柔和绽放入场 `310ms`），并锁定出场层最小宽度防止收起时内容被挤压折行。

### 当前状态
- 前端 `tsc && vite build`（2.77s）与后端 `cargo check`（2.33s）均零报错零警告通过。
- 本轮修改了 Rust 后端（系统托盘语言菜单与动态 `Accept-Language`），重启 `npm run tauri dev` 后可右键托盘测试语言切换。

---

## 2026-12-17 — V0.5.5 固定图钉实心白化、歌词切换静默化与 3 套无字极简几何原型

### 做了什么
- **图钉固定态改为纯白实心（[DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：大卡片与小卡片的固定按钮移除带斜线的 `<PinOff />`，钉住时保持 `<Pin />` 并切换为纯白实心（`fill="currentColor"`）。
- **静默切换歌词动效**：移除切换歌词动效时弹出的底部 Toast 提示。
- **歌词切换按钮 3 套零文字极简几何原型并排预览（[DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：围绕用户原版“三段选一”逻辑，上线 `粗胶囊三杠`、`三连变形圆点（iOS 分页器风）`、`左对齐厚阶梯三杠` 供实机挑一留用。

### 当前状态
- 前端 `tsc && vite build`（2.99s）零报错通过（纯前端改动，HMR 热更新生效）。

---

## 2026-12-17 — V0.5.4 进度条真圆角弹头化、修复 FLIP 瞬杀歌词明暗过渡 Bug 与歌词切换按钮 3 方案同屏预览

### 做了什么
- **进度条去笔尖 + 真实圆角弹头两端（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - 移除 `.progress-tip-glow` 柔光笔尖；
  - 将填充条动画由 `scaleX`（会横向压扁 `border-radius` 导致两端变直角）改为 `overflow: hidden; border-radius: 999px` 容器内的 GPU `translate3d`，轨道与实线两端在任意进度下均保持 100% 不变形的清晰圆角弹头（轨道厚 `4.5px` → 悬停 `6px`）。
- **修复歌词样式 1 & 3 切行高亮生硬跳变 Bug（[global.css](src/styles/global.css)）**：
  - 根因：V0.5.3 全量切入 FLIP 时，`useLayoutEffect` 对 `.lyric-row` 临时设置了 `transition: none` + `offsetHeight`，顺带把挂在 `.lyric-row` 上的 `opacity` 过渡直接 0ms 瞬切掉了！
  - 修复：将 `opacity` 过渡与缩放/扫光全部解耦迁移到内层 `.lyric-line-text`，外层 `.lyric-row` 专责 FLIP 位移，三套歌词全部恢复 `580ms–720ms` 极柔和明暗过渡 + 120fps GPU 滑动。
- **歌词切换按钮 3 套替代样式同屏预览**：在「歌词」右侧并排展示 `微胶囊（图标+2字）` / `饱满语义单图标` / `Apple 微标方章`，三者联动切换，选定后保留唯一最终样式。

### 当前状态
- 前端 `tsc && vite build`（3.13s）零报错通过（纯前端改动，HMR 热更新生效）。

---

## 2026-12-17 — V0.5.3 120fps GPU 进度条流光材质、修复歌词 1/3 滚动掉帧（全三套统一 GPU FLIP + 滚动条零回流）与断开连接钮迁至曲库页

### 做了什么
- **彻底修复歌词样式 1（流光）与样式 3（静谧）自然滚动掉帧（[SmoothScrollArea.tsx](src/components/SmoothScrollArea.tsx) + [DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - 根因 1：`SmoothScrollArea` 的 `onScroll` 此前每帧同步读取 `clientHeight / scrollHeight / rail.clientHeight` 造成布局抖动；现改为仅在 `ResizeObserver / MutationObserver` 缓存尺寸，且滚动条隐藏期间 `onScroll` 直接零读写返回。
  - 根因 2：样式 1 与 3 之前通过主线程每帧修改整数 `scrollTop` 推进，现与样式 2 统一升级为 **120fps GPU 合成 FLIP（`translate3d` 亚像素无级推进）**，全三套歌词均满帧丝滑。
- **播放进度条 120fps GPU 丝滑延伸 + 柔和流光材质（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css) + [mediaBridge.ts](src/bridge/mediaBridge.ts)）**：
  - 进度条从原先 `10Hz` 改 `width` 升级为独立 `rAF` 驱动 GPU `scaleX` + `translate3d`，向右延伸达到显示器原生 120Hz 亚像素无级流淌；同时主时钟刷新放宽至 `250ms` 进一步省掉 React 重渲染。
  - 材质升级为细窄暗凹槽轨道（`3.5px → 5.5px`）+ 左半亮银白向右渐变纯白填充 + 前端柔和微光笔尖（`.progress-tip-glow`）。
- **迁移断开连接按钮至曲库页（[DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：将队列页右上角的 `<Unlink />` 移至个人歌单（曲库）页刷新按钮右侧，并在曲库页未连接时同步支持直接填入 Client ID 授权。

### 当前状态
- 前端 `tsc && vite build`（3.35s）零报错通过（纯前端改动，HMR 热更新直接生效）。

---

## 2026-12-17 — V0.5.2 根治 WebGL2 暗部梯田色带（IGN 三角抖动 + 原生分辨率）、全局 120fps 自研悬浮滚动条与解除 60Hz React 全树重渲染

### 做了什么
- **根治背景渐变「梯田式块状色带」（[FluidAmbientCanvas.tsx](src/components/FluidAmbientCanvas.tsx)）**：
  - 取消原先写死的 `220×140` 低分拉伸，改为按容器实际尺寸 × DPR（最高 `1.5×`）原生像素渲染；
  - 在 GLSL 片元着色器输出前加入逐通道 **Interleaved Gradient Noise（IGN）三角概率分布抖动**（`±0.92/255`），无需迁移 WebGPU 即可将 8-bit 暗部色带彻底抹平为丝绸级渐变。
- **解除 60Hz 频谱引发的全树 React 重渲染（[mediaBridge.ts](src/bridge/mediaBridge.ts) + [SpectrumVisualizer.tsx](src/components/SpectrumVisualizer.tsx) + [App.tsx](src/App.tsx)）**：
  - 频谱数据改用 `spectrumRef` 直接在 `rAF` 内部读取（不再每秒 60 次 `setSpectrum` 触发整个 2200 行 `DynamicIsland` 重渲染），彻底根治拖动滚动条时的掉帧卡顿与播放队列闪烁。
- **全局自研 120fps 自动隐藏悬浮滚动条（[SmoothScrollArea.tsx](src/components/SmoothScrollArea.tsx) + [DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：
  - 统一接管歌词、播放队列、个人歌单、播放设备、添加到歌单、歌手主页、专辑页全部 7 个滚动区域，隐藏浏览器原生滚动条；
  - 静止时完全隐藏；滚轮输入或悬停滑轨时 `420ms` 缓慢亮起，静止 `1.15s` 后 `780ms` 缓慢熄灭；
  - 内置 `14px` 宽隐形热区，悬停或拖拽时滑块平滑从 `3px` 加宽至 `6.5px`；
  - 采用 `setPointerCapture` 直写 `scrollTop` + `translate3d`（拖动期间零 React 重渲染），顺滑满帧无闪烁。
- **歌词手动拖动与自动复位精调（[DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 按住滚动条拖动期间完全锁止自动追随，不再抢回；
  - 滚轮停止或松开滚动条后，固定 **`2.2s`** 后由临界阻尼弹簧主动平滑复位至当前歌词（不再拖到 5 秒等下一句切换）。

### 当前状态
- 前端 `tsc && vite build`（2.96s）零报错通过（纯前端改动，HMR 热更新直接生效）。

---

## 2026-12-17 — V0.5.1 全链路速度优化（歌手 3 路并发 + 缓存 + 0ms 队列移出）、专辑页点击歌手返回、三横线歌词图标与移除冗余光盘图标

### 做了什么
- **歌手/专辑页 3–4 倍提速（[spotify_byok.rs](src-tauri/src/spotify_byok.rs) + [mediaBridge.ts](src/bridge/mediaBridge.ts)）**：
  - `get_artist_detail` 跳过 2026 必挂的 `/top-tracks` 403 往返，通过 `tokio::spawn` **3 路并发**同时拉取歌手资料、热门曲目与专辑列表；热门曲目小封面改用 Spotify 64px 缩略图。
  - 前端新增 `artistCacheRef` 与 `albumCacheRef` 内存缓存，复开 **0ms 秒开**。
- **切歌提速与封面零丢帧（[smtc.rs](src-tauri/src/smtc.rs) + [mediaBridge.ts](src/bridge/mediaBridge.ts)）**：
  - SMTC 轮询间隔从 `160ms` 提速至 `80ms`，且当 Spotify 先写歌名、晚写缩略图时自动重试拉取封面。
  - 前端 `applyPayload` 取消 `await extractPaletteFromImage` 阻塞，歌名与封面 **0ms 立刻上屏**，后台异步取色；并提前预加载队列前 2 首封面。
- **彻底解决队列顶部滞留 1 秒 + 提升移出帧率（[mediaBridge.ts](src/bridge/mediaBridge.ts) + [DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 任意方式切歌瞬间，前端 **0ms 立刻弹出队列头部匹配曲目**；云端 `/me/player/queue` 刷新回包时自动过滤滞后返回的“当前在播曲目”，杜绝顶部滞留与闪回；移出动画改为纯 GPU `opacity + y` 高帧率弹簧。
- **专辑页返回歌手页交互（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：将专辑标题下方的歌手名改为可点击的 `‹ 歌手名` 返回入口（悬停高亮 + 左箭头微动），既不挤占右上角 `×`，也不破坏专辑封面视觉语义，点击直接从缓存 0ms 回到歌手主页。
- **歌词样式按钮重塑**：移至「歌词」二字右侧，改为**三条等长横线**图标（选第 1/2/3 种动效即高亮对应第 1/2/3 条横线）。
- **移除专辑页年份左侧无意义小图标**：删除装饰性 `<Disc3 />` 图标与多余引用，信息区更干净。

### 当前状态
- 前端 `tsc && vite build`（2.86s）与后端 `cargo check`（10.08s）均零报错零警告通过。
- 本轮修改了 Rust 后端（`spotify_byok.rs`、`smtc.rs`），`tauri dev` 会自动触发重编译或重启后生效。

---

## 2026-12-17 — V0.5.0 歌词三套动效定型（流光 / 涟漪 / 静谧）+ 单图标循环切换与分层微辉光

### 做了什么
- **单图标循环切换 + 本地持久化（[DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：移除临时 `A / B / C` 字母槽，改为刷新键左侧单枚动态几何图标（`LyricMotionIcon`），点击循环切换 `流光 (beam)` → `涟漪 (wave)` → `静谧 (calm)` 并闪现 1.5s 轻提示，偏好自动存 `localStorage`。
- **拉大「流光」与「静谧」的真实观感差异（[global.css](src/styles/global.css)）**：
  - **流光（`beam`）**：收紧渐变过渡带（`42%–55%`）并拉大暗亮反差（`0.34 → 1.00`）+ 放慢至 `640ms`，自上而下的聚光灯洗亮肉眼可清晰捕捉；叠加以 `filter: drop-shadow` 实现的轻柔白辉光（避免 `text-shadow` 破坏 `background-clip: text`）。
  - **涟漪（`wave`）**：零下坠 FLIP 液态逐行跟随 + 柔和白辉光。
  - **静谧（`calm`）**：更舒缓的弹簧推进 + 无辉光纯粹印刷高对比。

### 当前状态
- 前端 `tsc && vite build`（3.10s）零报错通过（纯前端改动，HMR 热更新生效）。

---

## 2026-12-17 — V0.5.0-rc1 歌词动效 A/B/C 三方案实时对比调试版（物理临界阻尼弹簧滚动）

### 做了什么
- **替换浏览器原生 `scrollTo` 为自定义物理弹簧引擎（[DynamicIsland.tsx](src/components/DynamicIsland.tsx)）**：
  - 采用临界阻尼弹簧（Critically-Damped Spring）逐帧驱动 `scrollTop`，彻底消除原生滚动的急刹与顿挫；手动滚轮浏览自动暂停追随 3 秒，点击任意歌词立即恢复追随。
  - 固定行字号与字重（改用 `transform: scale` 左对齐微抬），彻底消除切行时的布局重排跳动。
- **内置三套完整动效方案 + 临时标题栏 `A / B / C` 切换器（[global.css](src/styles/global.css)）**：
  - **方案 A（物理弹簧 + 自上而下聚光灯纵扫）**：进入当前行时，纯白柔光用 `520ms` 自上而下扫过文字点亮 + 距离阶梯透明度 + `scale(1.055)`。
  - **方案 B（Apple Music 液态波浪逐行跟随）**：改用同步 **FLIP（First–Last–Invert–Play）**在绘制前精确抵消滚动差值，每行严格从上一帧原位单向丝滑上浮（递增 `32ms` 波浪延迟，彻底消除旧版下坠顿挫），`scale(1.065)` 独立拆到内层文本避免位移冲突。
  - **方案 C（黑曜石极简焦点）**：更沉稳的临界阻尼滚动 + `640ms` 慢呼吸明暗过渡 + 极克制微抬 `scale(1.035)`。

### 当前状态
- 前端 `tsc && vite build`（3.09s）零报错通过（纯前端改动，HMR 热更新生效）。待用户逐一体验后选定最终方案，再移除临时 `A / B / C` 切换按钮。

---

## 2026-12-17 — V0.4.9 恢复镜面微针实心厚重质感 & 修复歌手主页专辑名/年份被裁剪隐藏

### 做了什么
- **恢复镜面微针（`needles`）实心质感（[SpectrumVisualizer.tsx](src/components/SpectrumVisualizer.tsx)）**：移除针芯纵向深浅渐变与双层半透明外罩，改回均匀厚实的实心微针填充，仅在强峰值（`val > 0.24`）时在背后保留极轻单层微晕，消除“半透明空心管”感。
- **修复歌手主页专辑列表缺少专辑名与发售年份（[DynamicIsland.tsx](src/components/DynamicIsland.tsx) + [global.css](src/styles/global.css)）**：之前歌手页 `.release-cover` 缺少 `.release-cover-wrap` 包裹且设置了 `height: 100%`，把下方的 `.release-name` 与 `.release-year` 挤出卡片边界；补齐 `.release-cover-wrap` 并将 `.release-card` 设为纵向 Flex 后，专辑名与发售年份正常完整展示。

### 当前状态
- 前端 `tsc && vite build`（3.03s）零报错通过（纯前端改动，HMR 热更新生效）。

---

## 2026-12-17 — V0.4.8 三套主频谱分层克制微辉光（零 `shadowBlur` 120Hz 立体光效）

### 做了什么
- **分层克制微辉光（[SpectrumVisualizer.tsx](src/components/SpectrumVisualizer.tsx)）**：全程采用轻量 `lighter` 径向/双层叠加（禁用高开销 `ctx.shadowBlur`），保持 120Hz 满帧与刀锋边缘：
  1. `caps`（重力峰值帽）：柱身保持锐利并在顶沿新增 `1px` 高光亮边，白色峰值帽叠加随 `capAlpha` 高度联动的紧致径向微辉光（跃起微亮、落地熄灭）。
  2. `matrix`（Hi-Fi 点阵）：顶格白色块叠加紧致 VFD 荧光晕并同步接入平滑 `capAlpha`，最高 2 格有效像素附带微弱荧光外溢。
  3. `needles`（镜面微针）：按振幅门控叠加双层窄光刃微辉光，针芯采用中亮边柔的纵向高光渐变。

### 当前状态
- 前端 `tsc && vite build`（2.98s）零报错通过（纯前端改动，HMR 热更新生效）。

---

## 2026-12-17 — V0.4.7 启动即静默预热 Spotify + 本地会话状态持久化缓存

### 做了什么
- **启动即后台静默预热 Spotify（[lib.rs](src-tauri/src/lib.rs)）**：应用 `.setup` 启动阶段立即在独立后台线程检测 `Spotify.exe`；若尚未运行，立刻以 `--minimized` 静默预拉起，在用户首次悬停或点击播放前即完成 Spotify Connect 热身，大幅消除冷启动迟滞。
- **跨重启会话缓存（[mediaBridge.ts](src/bridge/mediaBridge.ts)）**：
  - 使用 `localStorage`（`pulse_island_session_cache_v1`）持久化上次关闭时的**歌曲信息（标题/歌手/专辑/高清封面/主题取色/喜欢/随机/循环/音量）**、**播放进度**、**播放队列**与**个人歌单列表**。
  - 播放期间每 `2.5s` 节流刷盘，切歌/暂停/退出（`beforeunload` / `pagehide`）立即落盘。
  - 下次打开 Pulse Island 第一帧（0ms）即还原上次画面与进度（初始为暂停态，不伪造播放），且在 Spotify 冷启动尚未上报元数据期间自动防空帧覆盖。
- **精准断点续播兜底（[spotify_byok.rs](src-tauri/src/spotify_byok.rs) + [lib.rs](src-tauri/src/lib.rs)）**：若重启后 Spotify 云端播放上下文已失效，点击播放键时 `media_toggle_play` 会自动使用缓存的曲目 URI + 队列 + 上次 `position_ms` 精准续播。

### 当前状态
- 前端 `tsc && vite build`（2.85s）与后端 `cargo check`（2.61s）均零报错零警告通过。
- 本轮修改了 Rust 后端，需重启 `npm run tauri dev` 生效。

---

## 2026-12-17 — V0.4.6 后台静默自动唤醒 Spotify（方案 A：不弹主窗直接开播）

### 做了什么
- **全播控链路自动静默唤醒（[spotify_byok.rs](src-tauri/src/spotify_byok.rs)）**：
  - 新增 `put_play_with_auto_wake` 统一接入 `play_uris`、`play_context`、`resume_with_auto_wake`。
  - 当 Spotify API 返回 `404`（无活跃播放设备）时：
    1. 优先尝试指定当前已在线但待机的电脑设备直接开播；
    2. 若无任何在线设备，先用无窗 `tasklist` 确认 `Spotify.exe` 尚未运行（避免二次拉起把主窗弹到前台），再自动定位本机安装路径（兼容标准安装 `%APPDATA%\Spotify\Spotify.exe`、`%LOCALAPPDATA%\Spotify\Spotify.exe` 与微软商店版 `WindowsApps\Spotify.exe`）并以 `--minimized` 静默启动；
    3. 轮询等待 Spotify Connect 设备上线（最长 10s，默认优先选本机 Computer 设备），上线后自动下发原本的播放/歌单请求（带 1 次音频引擎预热重试）。
- **播放键冷启动直连（[lib.rs](src-tauri/src/lib.rs)）**：`media_toggle_play` 升级为异步命令，Spotify 完全关闭时直接点灵动岛中心播放键，也会后台静默拉起并恢复播放（未绑 BYOK 的用户亦支持静默拉起后等 SMTC 上线触发）。
- **冷启动状态提示（[mediaBridge.ts](src/bridge/mediaBridge.ts)）**：在「等待播放...」状态下点击播放或选歌单时，底部轻量提示「正在后台静默唤醒 Spotify...」，开播后自动消失。

### 当前状态
- 前端 `tsc && vite build`（3.11s）与后端 `cargo check`（14.43s）均零报错零警告通过。
- 本轮修改了 Rust 后端，需重启 `npm run tauri dev` 测试（可彻底退出 Spotify 客户端后，直接在灵动岛点播放键或个人歌单验证）。

---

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
