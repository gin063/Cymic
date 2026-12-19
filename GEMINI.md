# GEMINI.md — Cymic 项目开发与设计准则

本文件为 `E:\Code\cymic` 仓库的项目级规则。每次在此项目新增功能、修改界面、调整动效或打包发布前，必须先遵守本文件与权威设计规范。

## 1. 动手前必读
1. **UI / UX / 安装向导改动前**：必读 [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md)，严格按明文标准执行，不靠猜测或自由发挥。
2. **改代码前**：读取根目录 [CHANGELOG.md](CHANGELOG.md) 顶部近期记录，避免破坏已有修复与约定。

## 2. 不可违背的视觉红线
- **全局默认纯色无描边平面卡片**：参考 `.island-shell`（底色 `#08080b` / 浮层 `#141419`，零 `border`，零 `inset` 描边，仅保留柔和外投影）。
- **严禁私自添加**：反光/高光渐层、3D 立体/倒角/浮雕、半透明毛玻璃（`backdrop-filter`）、硬分割线、彩色 Emoji——除非用户本轮明确提出例外要求。
- **Toast 与二次确认**：与 `...` 悬浮菜单（`.track-menu-card`）完全统一视觉体系（无描边 `#0c0c10` 黑曜石实底 + `.track-menu-glow` 专辑/玫瑰柔光 + `.track-menu-grain` 微颗粒 + 深沉外投影）+ 无前置图标 + 常驻纯 CSS 非对称淡入淡出（入场 `260ms` / 出场 `420ms`）；所有移除/断开类危险操作复用同一黑曜石卡片与底部居中锚点做二次确认（点击外部或 `Esc` 取消）。
- **输入框与点击播放铁律**：全站输入框严禁加 `autoFocus`（必须人工单击聚焦）；行内确认按钮统一复用 `.byok-connect-btn`（纯白圆角矩形 + 黑勾）；单击歌单/外部歌单卡片只进详情页、绝不自动播放（仅点播放按钮才播）；自有歌单与「已点赞」严格按添加时间倒序（`added_at DESC`）显示并保留各自独立专辑封面；所有 `...` 菜单统一复用 `.track-menu-card` 视觉与弹簧动效。
- **文案称谓**：一律称**浮岛**（禁用“灵动岛”）、**队列**、**曲库**（歌单总页）、**已点赞**。

## 3. 已定稿模块保护（禁无故修改）
以下模块未经用户明确要求，严禁顺手改参数、物理曲线或布局：
- 频谱采集与 3 套可视化（`src-tauri/src/audio_fft.rs`、`src/components/SpectrumVisualizer.tsx`）
- 歌词 4 层引擎与 3 套动效 + `.is-edge-clipped` 裁切守卫（`src-tauri/src/lyrics.rs`）
- 系统托盘抬头 `[Logo]YMIC` 对齐与菜单开关行为（`src/components/TrayMenuCard.tsx`）
- 安装向导视觉、虚拟曲目 `Still Water — Sora Veil` 与按钮规范（`installer/ui/index.html`）

## 4. 性能与稳定性红线
- 保持 `smtc.rs` 差量推送（切歌/换图才发封面 base64），严禁高频重发大图。
- `src-tauri/tauri.conf.json` 严禁加回 `--force-high-performance-gpu`；保留反后台降频参数与 `lib.rs` 的 `disable_windows_ecoqos()`。
- 保持前端详情 LRU 缓存上限与 `navStack`（上限 24）O(1) DOM 约束。
- Spotify API 请求统一走 `get_with_retry` 并写 `%APPDATA%\dev.levi.cymic\cymic_error.log`（禁止记凭据）。

## 5. 验证与记录
- 前端改动必须通过 `npm run build`（含 `tsc` 零报错）。
- Rust 改动必须通过 `cargo test --lib`（零警告、零报错）。
- 每批改动完成后，按倒序追加到根目录 `CHANGELOG.md` 顶部；未经用户确认不执行 `git push` 或发布 Release。
