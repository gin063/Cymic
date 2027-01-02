<div align="center">

# Cymic

**面向 Windows 的黑曜石浮岛声学播放器**

基于 **Tauri v2 · Rust · React 19 · TypeScript · Motion · WebGL2 · Spotify Web Playback SDK · Windows SMTC · WASAPI Loopback · Spotify BYOK (PKCE)** 构建

**简体中文** · [English](README_EN.md)

[下载最新版本](../../releases) · [用户操作手册](docs/USER_GUIDE.md) · [更新日志](CHANGELOG.md) · [Ko-fi 赞赏](https://ko-fi.com/gin063) · [爱发电赞助](https://afdian.com/a/gin063)

</div>

![Cymic 四态浮岛与实时声学总览](docs/showcase/01-hero.png)

---

## 界面与功能预览

### 三套实时音频频谱引擎（WASAPI 2048-FFT）

直采系统回环音频，根据当前播放封面实时提取动态主色并驱动三套独立频谱：**重力峰值帽（Velocity Verlet 物理抛体回弹）**、**Hi-Fi 矩阵点阵（12 行施密特滞回抗闪烁）**、**镜面中心微针**。

![Cymic 三套声学频谱引擎与封面主色自适应](docs/showcase/02-spectrums.png)

### 多源同步歌词、实时队列与无缝抽屉

支持小卡片向下延展抽屉与 1:1 全出血唱片大卡片左右无缝侧栏；内置 **LRCLIB 多源时间轴共识引擎**（繁简纠偏、纯音乐识别、±0.5s 时间轴就地微调、流光 / 涟漪 / 竖向扫光 3 套全居中歌词动效），并直连 Spotify 实时队列、曲库管理与设备切换。

![Cymic 同步歌词抽屉与无缝播放队列侧栏](docs/showcase/03-lyrics-queue.png)

### 双列曲库、外部歌单与多端设备无缝切换

顶置「已点赞」与个人歌单按最近播放排序，支持外部歌单链接直达与全曲库检索；一键无缝续播切换电脑、手机、音箱等 Spotify Connect 设备。

![Cymic 双列曲库网格与 Spotify Connect 设备切换](docs/showcase/05-library-devices.png)

### 全定制黑曜石系统托盘与无边框安装器

告别系统原生白底菜单与老旧安装向导：托盘菜单与安装向导均统一采用黑曜石视觉语言，封面主色实时联动、支持左/右键直接操作、中英双语即时切换。

![Cymic 定制黑曜石托盘菜单与无边框安装向导](docs/showcase/04-tray-installer.png)

---

## 核心特性

- **内置轻量播放引擎（v1.1 默认开启，免开 Spotify 桌面端）**：内嵌官方 Spotify Web Playback SDK（Widevine DRM，最高 256 kbps AAC），将 Cymic 注册为独立 `"Cymic"` Spotify Connect 设备，彻底告别官方桌面端的高内存占用；支持托盘一键与 Spotify 桌面端（无损 FLAC / 离线缓存）**热切换无缝续播**且保留完整队列，并具备独立音量记忆与键盘媒体键支持。
- **四态流体浮岛 & 全屏自由磁吸**：支持横胶囊、左右边缘竖胶囊、声学小卡片与 1:1 全出血唱片大卡片；支持全屏自由拖动、四边 / 四角 9 锚点磁吸、右下角 75%–125% 等比缩放、主卡底层顺滑滑出式抽屉与物理像素级防抖形变，空白区域鼠标穿透不干扰底层窗口；支持单实例进程保护。
- **实时音频频谱（WASAPI 2048-FFT）**：
  - 胶囊态：横 7 柱 / 竖 5 柱纯平色谱渐变迷你频谱；
  - 小卡片：重力峰值帽、Hi-Fi 矩阵点阵、镜面中心微针 3 套可切换频谱（内置播放与桌面端均实时同步）。
- **三套同步歌词动效（多源复合引擎）**：内置本地磁盘缓存 + LRCLIB（并发时间轴共识与繁简纠偏）+ 酷狗 + 网易云四级复合匹配，高覆盖中/英/粤/日韩同步 LRC，支持「流光 / 涟漪 / 扫光」3 种全居中动效与整屏柔顺滚动、±0.5s 时间微调、滚轮浏览后自动复位及纯音乐识别。
- **Spotify BYOK（PKCE 免密钥直连）**：仅需填入个人 Spotify Client ID（凭据只保存在本机，不经过任何第三方服务器），即可解锁：
  - **队列 3D 六面骰一键重新随机**（角支点物理旋转 + 零卡顿全歌单重洗）、实时本地 + 云端合并「最近播放」、不打乱队列顺序的精准跳播与顺序播放本地曲目补回；
  - 顶置「已点赞」歌单、全歌单多归属勾选与双向移出、歌单全字段搜索（歌名 / 歌手 / 专辑）与外部歌单链接直达；
  - **歌手主页全量升级**（实时热榜 Top 10 展开、全部发行二级页与专辑/单曲筛选、网格/列表双布局、月听众数、主控与菜单多歌手独立跳转）、专辑详情页、Spotify Connect 无缝续播设备切换与窗口级快捷键。
- **双态黑曜石材质与定制托盘**：胶囊态保留立体高光与封面溢色，展开卡片线性过渡至均匀克制的宝石色黑曜石基底（可选开启 180Hz 液态点击涟漪与前景光学折射）、封面角标噪点自适应护盾、全定制黑曜石右键托盘菜单（含内置播放热切换、应用内自动更新与原子热替换）及中/英双语自适应。

---

## 下载与运行（Windows 10 / 11 x64）

前往本仓库 **[Releases](../../releases)** 下载最新产物：

- **安装版（推荐）**：`Cymic_1.1.0_x64-setup.exe`（定制无边框黑曜石 WebView2 安装器，支持自定义目录、桌面/开始菜单快捷方式、系统标准应用卸载）
- **便携版（免安装）**：`Cymic_1.1.0_x64_portable.exe`（双击即跑，不写注册表，适合试玩或放 U 盘）

> 首次运行需系统具备 Microsoft Edge WebView2 Runtime（Windows 11 默认内置，Windows 10 若缺失可按系统提示自动安装）。

---

## 连接 Spotify 个人 API（推荐，解锁完整功能）

不连接 API 也能通过 Windows SMTC 控制播放、音量与查看歌词和频谱；连接后可解锁队列、歌单、全曲库搜索与设备切换。

1. 登录 [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) 创建一个个人 App（免费，无需企业资质）。
2. 在 App 设置中添加 Redirect URI：`http://127.0.0.1:43821/callback` 并保存。
3. 复制该 App 的 **Client ID**。
4. 在 Cymic 中打开「曲库」或「队列」面板（或右键系统托盘选择「连接 Spotify」），粘贴 Client ID 并在弹出的浏览器页面确认授权即可。

所有 Token 仅保存在本机 `%APPDATA%\dev.levi.cymic\spotify_byok.json`，不上传至任何外部服务器。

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

## 支持作者

Cymic 完全免费且基于 MIT 协议开源。如果它让你的桌面听歌体验更愉悦，欢迎请作者喝杯咖啡：

- **海外 / PayPal**：[Ko-fi (`ko-fi.com/gin063`)](https://ko-fi.com/gin063)
- **国内 / 微信 · 支付宝**：[爱发电 (`afdian.com/a/gin063`)](https://afdian.com/a/gin063)

---

## 变更日志

完整迭代记录见 [CHANGELOG.md](CHANGELOG.md)。

---

## 开源协议

本项目基于 [MIT License](LICENSE) 开源。

