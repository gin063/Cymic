# Pulse Island

面向 Windows（后续计划扩展 macOS）的**黑曜石顶部灵动岛悬浮迷你播放器**，基于 **Tauri v2 + Rust + React 19 + TypeScript + Motion + WebGL2 + Windows SMTC + WASAPI Loopback + Spotify BYOK (PKCE)** 构建。

## 核心功能

- **多形态灵动岛**：支持顶部休眠态、紧凑小胶囊、标准展开卡片与 1:1 全出血唱片大卡片（右侧平滑展开侧栏，主卡零位移）。
- **零门槛基础播控 + 实时音频频谱**：通过 Windows SMTC + Core Audio 实现系统级切歌、进度拖动、应用独立音量控制，搭配 WASAPI 2048-FFT 实时频谱（支持物理重力峰值帽、Hi-Fi 点阵矩阵、镜面微针 3 种形态）。
- **Spotify BYOK（PKCE 免密钥授权）**：用户填入自己的 Spotify Client ID 即可解锁实时播放队列、随机/循环控制、红心收藏、个人歌单全量浏览与新建/加歌、Connect 设备切换、歌手/专辑详情页与 640px 高清封面。
- **同步歌词（LRCLIB）**：自动匹配同步 LRC 歌词，支持手调时间偏移与纯音乐识别。
- **黑曜石视觉与低干扰交互**：无边框纯黑曜石基底 + 低饱和 WebGL2 流体背景，固定透明大窗与空白区鼠标穿透，避免 Windows 窗口缩放闪烁。

---

## 开发环境要求

- Node.js 20+
- Rust 工具链（`rustup`，Windows 默认 MSVC）
- Visual Studio Build Tools（含 C++ 桌面开发与 Windows SDK）

---

## 本地运行

### 1. 仅前端浏览器预览（Mock 模式）

```powershell
npm install
npm run dev
```

打开 `http://localhost:1420` 即可调试 UI、动效与材质。

### 2. 启动完整 Windows 桌面悬浮窗

```powershell
npm install
npm run tauri dev
```

### 3. 连接个人 Spotify API（可选，BYOK PKCE）

1. 前往 [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) 创建一个 App（仅需个人账号，无需企业主体）。
2. 在 App 设置中添加 Redirect URI：`http://127.0.0.1:43821/callback`。
3. 在 Pulse Island 的「播放队列」面板中粘贴你的 Client ID 完成一键 PKCE 授权（凭据仅保存在本机应用配置目录，不上传任何服务器）。
