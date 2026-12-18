# Cymic

面向 Windows 的**黑曜石浮岛声学播放器**，基于 **Tauri v2 + Rust + React 19 + TypeScript + Motion + WebGL2 + Windows SMTC + WASAPI Loopback + Spotify BYOK (PKCE)** 构建。

> 完整操作说明请查阅 **[用户操作手册（USER_GUIDE.md）](docs/USER_GUIDE.md)**。

---

## 核心特性

- **四态流体浮岛 & 全屏自由磁吸**：支持横胶囊、左右边缘竖胶囊、小卡片与 1:1 全出血唱片大卡片；支持全屏自由拖动与四边 / 四角 9 锚点磁吸，空白区域鼠标穿透不干扰底层窗口。
- **实时音频频谱（WASAPI 2048-FFT）**：
  - 胶囊态：横 7 柱 / 竖 5 柱纯平色谱渐变迷你频谱；
  - 小卡片：物理重力峰值帽（Velocity Verlet 牛顿抛体）、Hi-Fi VFD 矩阵点阵、镜面中心微针 3 套可切换频谱。
- **三套同步歌词动效（多源复合引擎）**：内置本地磁盘缓存 + LRCLIB（繁简纠偏）+ 酷狗 + 网易云四级复合匹配，高覆盖中/英/粤/日韩同步 LRC，支持「流光 / 涟漪 / 静谧」3 种滚动与高亮风格、±0.5s 时间微调、滚轮浏览后自动复位及纯音乐识别。
- **Spotify BYOK（PKCE 免密钥直连）**：仅需填入个人 Spotify Client ID（凭据只保存在本机，不经过任何第三方服务器），即可解锁：
  - 实时队列与云端「最近播放」、不打乱队列顺序的精准跳播、顺序新添加在前与同歌单自动续播；
  - 顶置「已点赞」歌单、全歌单快照多归属勾选与双向一键移出、全曲库搜索（歌曲 / 歌手 / 专辑）；
  - 歌手主页、专辑详情页、Spotify Connect 设备切换与后台静默唤醒 Spotify。
- **黑曜石材质与定制托盘**：纯不透明黑曜石基底 + WebGL2 IGN 抗色带流光（可选开启 180Hz 液态点击涟漪与前景光学折射）、封面角标噪点自适应微磨砂护盾、全定制黑曜石右键托盘菜单与中/英双语自适应。

---

## 下载与运行（Windows 10 / 11 x64）

前往本仓库 **[Releases](../../releases)** 下载 `v0.1.0` 产物：

- **安装版（推荐）**：`Cymic_0.1.0_x64-setup.exe`（定制无边框黑曜石 WebView2 安装器，支持自定义目录、桌面/开始菜单快捷方式、系统标准应用卸载）
- **便携版（免安装）**：`Cymic_0.1.0_x64_portable.exe`（双击即跑，不写注册表，适合试玩或放 U 盘）

> 首次运行需系统具备 Microsoft Edge WebView2 Runtime（Windows 11 默认内置，Windows 10 若缺失可按系统提示自动安装）。

---

## 连接 Spotify 个人 API（推荐，解锁完整功能）

不连接 API 也能通过 Windows SMTC 控制播放、音量与查看歌词和频谱；连接后可解锁队列、歌单、全曲库搜索与设备切换。

1. 登录 [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) 创建一个个人 App（免费，无需企业资质）。
2. 在 App 设置中添加 Redirect URI：`http://127.0.0.1:43821/callback` 并保存。
3. 复制该 App 的 **Client ID**。
4. 在 Cymic 中打开「歌单」或「队列」面板，粘贴 Client ID 并点击连接图标，在弹出的浏览器页面确认授权即可。

所有 Token 仅加密保存在本机 `%APPDATA%\dev.levi.cymic\spotify_byok.json`，不上传至任何外部服务器。

---

## 本地开发与自行构建

### 环境要求

- Node.js 20+
- Rust 工具链（`rustup`，Windows MSVC）
- Visual Studio Build Tools（勾选「使用 C++ 的桌面开发」与 Windows SDK）

### 常用命令

```powershell
# 安装前端依赖
npm install

# 仅浏览器 UI 预览（Mock 数据）
npm run dev

# 启动完整 Windows 桌面开发版
npm run tauri dev

# 构建 Windows 正式版 + 黑曜石定制安装器与便携版（输出至 release/）
npm run build:release

# 仅重新封装黑曜石安装器（复用已编译的 release/cymic.exe）
npm run build:installer
```

---

## 变更日志

完整迭代记录见 [CHANGELOG.md](CHANGELOG.md)。

---

## 开源协议

本项目基于 [MIT License](LICENSE) 开源。

