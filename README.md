# FlowOne

> 同一时间，只做一件事。一款为深度工作与心流体验打造的跨平台桌面净空应用（支持 **Windows** & **macOS**）。

[![Version](https://img.shields.io/badge/version-0.0.1-007AFF.svg)](https://github.com/xtom0369/FlowOne/releases)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS-34C759.svg)](https://github.com/xtom0369/FlowOne/releases)
[![License](https://img.shields.io/badge/license-MIT-5856D6.svg)](./LICENSE)

---

## 为什么做 FlowOne？

在电脑上进入心流，往往不是因为不够自律，而是被 5 个隐形干扰持续消耗注意力：
1. **视觉噪音**：桌面上堆满的文件图标、花哨壁纸、任务栏一排打开的文件、多显示器副屏的亮光；
2. **下意识切屏**：思路卡壳的 3 秒钟里，肌肉记忆按出微信、飞书，或在浏览器顺手点开 B站、知乎、微博；
3. **闪念焦虑**：脑子里突然蹦出一件待办，不去记怕忘，去处理心流就断；
4. **闹钟反噬**：好不容易在第 35 分钟进入巅峰状态，45 分钟一到弹窗直接把心流敲碎；
5. **缺少正向反馈**：专注了很久却看不见日复一日的积累。

**FlowOne** 用 Apple Human Interface Guidelines 的克制美学，一次性解决以上所有问题。

---

## 核心功能

### 1. 唯一主线 + 「灵动岛」置顶悬浮胶囊
- 输入接下来唯一要交付的一件事回车启动，主面板自动收起，仅在屏幕角落保留一枚极简置顶悬浮胶囊（带 Apple Watch 风格圆环进度与等宽倒计时）。
- **5 分钟微起步**：降低面对难任务的启动阻力，进入状态后可在胶囊中一键 `+15 分钟` 续时。
- **到点不打断（心流无感顺延）**：默认开启。倒计时归零时不强行弹窗恢复任务栏，只响一声极轻柔的泛音，圆环转为绿色 `+00:01` 正向计时，等你自然写完手头段落再点击完成。
- **双档退出自律**：默认 **10 秒呼吸冷静期确认**（过滤一时冲动），也支持开启 **严格锁定模式**（倒计时归零前彻底禁止提前中止或退出）。

### 2. 桌面、背景、任务栏与多屏四重深度净空
- **一键隐藏桌面所有文件图标**：进入专注瞬间隐藏桌面图标图层，结束或异常重启后 **100% 原位恢复**（不移动、不修改任何文件）。
- **彻底隐藏任务栏 / Dock**：Windows 端深度遮蔽任务栏（防止后台窗口闪烁红点强行顶出），macOS 端自动切换 Dock 自动隐藏。
- **多显示器单屏专注（副屏纯黑屏）**：可视化多屏选择器，指定保留点亮的 1 块专注主屏，其余所有副屏瞬间纯黑息屏覆盖；悬浮胶囊与弹窗自动定位到专注主屏。
- **5 款护眼纯净专注背景幕布**：彻底遮盖背后的杂乱窗口与花哨壁纸，只精准镂空你当前正在操作的唯一工作窗口（并自动兼容保存/查找等父子双窗口）：
  - **暖白米纸**（低眩光纸感，日间首选）
  - **松雾护眼**（低饱和北欧鼠尾草雾绿）
  - **暮色深蓝**（静谧夜幕流光）
  - **极简暗室**（哑光深炭黑影院幕布）
  - **柔和压暗**（半透明暗色薄纱，35% / 52% / 72% 可调）
- **防崩溃快照恢复**：进入专注前持久化系统状态快照，即便遭遇断电或强杀进程，下次启动也会自动还原任务栏、桌面图标与通知设置。

### 3. 微信 / 飞书守护 + 60 秒紧急放行 & 浏览器娱乐网页拦截
- **沟通软件守护 + 60 秒临时查看**：自动收起微信、飞书、钉钉、企业微信、QQ、Telegram/Discord/Slack、Steam 等受控软件；怕漏急事时，点悬浮窗 **「临时查看消息 60 秒」**，自动临时弹出聊天窗口与任务栏，倒计时归零（或点「收起」）立即自动重新隐藏并切回工作窗口。
- **浏览器娱乐网页精准拦截（免装插件）**：实时识别 Chrome / Edge / Brave / Firefox / Arc / Safari 当前标签页标题，命中 B站、知乎、微博、小红书、抖音、YouTube、淘宝等词库时弹出屏幕使用时间式拦截卡，支持回车一键关闭标签页（`Ctrl+W` / `Cmd+W`）或标记「这是工作资料，本轮放行此页面」。
- **高频切屏感知**：检测到 30 秒内连续高频切换窗口超过 10 次时，悬浮胶囊温和提示深呼吸、回到唯一主线。

### 4. 快捷键「闪念暂存箱」(`Alt + N`)
- 专注期间脑中冒出杂念，随时按 **`Alt + N`** 呼出 Spotlight 极简输入框，**3 秒敲完回车封存并立刻切回原窗口**。
- 专注结束后统一交还暂存清单，在「闪念暂存箱」中可一键将任意闪念转为下一轮专注目标。

### 5. 5 种离线实时合成专注白噪音
基于 Web Audio API 纯本地多层次声学合成，零外链依赖、无缝循环、支持主面板实时试听、音量调节与悬浮窗随时切换：
- **窗外雨声（默认）** · **纯净白噪** · **海边潮汐** · **林间微风** · **壁炉炭火**

### 6. GitHub 风格专注时间格子（正反馈热力图）
- 支持 **近半年（26 周） / 全年（52 周）** 5 档绿阶专注热力图，侧边栏常驻近 14 天小格子。
- 自动追踪 **当前连续专注天数（Streak）** 与 **最长连击记录**，点击任意日期格子可联动筛选当天交付的任务记录。

### 7. 苹果美学与原生系统适配
- 外观默认 **跟随系统浅色 / 深色模式** 实时切换（也支持手动固定浅色/深色）。
- **Windows**：采用原生窗口框架与 `titleBarOverlay`（完整支持双击最大化、边缘缩放、Aero Snap 分屏贴靠，Windows 11 自动启用 Mica 云母材质）。
- **macOS**：原生 `hiddenInset` 红绿灯与 `vibrancy: under-window` 毛玻璃透底效果。

---

## 全局快捷键

| 快捷键 | 功能 |
| :--- | :--- |
| `Alt + Shift + F` | 待命时快速呼出 / 隐藏主面板；专注中快速定位悬浮胶囊 |
| `Alt + N` | 随时呼出「闪念暂存箱」极简输入框（回车封存，`Esc` 取消） |
| `Enter` | 在主面板输入目标后直接进入心流模式 |

---

## 下载与安装

前往 [GitHub Releases](https://github.com/xtom0369/FlowOne/releases) 下载对应系统的安装包：
- **Windows**：
  - `FlowOne-0.0.1-Windows-Setup.exe`（标准安装程序，自动创建桌面快捷方式）
  - `FlowOne-0.0.1-Windows-Portable.exe`（免安装单文件便携版，双击即用）
- **macOS**：
  - `FlowOne-0.0.1-macOS-arm64.dmg`（Apple Silicon M 系列芯片）
  - `FlowOne-0.0.1-macOS-x64.dmg`（Intel 芯片）

> **macOS 首次运行提示**：首次进入心流模式时，系统会提示授权控制 `System Events`（系统设置 → 隐私与安全性 → 自动化），允许后即可正常启用自动隐藏无关窗口与 Dock 自动隐藏功能。

---

## 本地开发与构建

### 环境要求
- Node.js `>= 20`
- pnpm `>= 9`

### 常用命令

```bash
# 1. 克隆仓库并安装依赖
git clone https://github.com/xtom0369/FlowOne.git
cd FlowOne
pnpm install

# 2. 启动热更新开发模式（前端 UI 0.2s 热更新，无需重启）
pnpm dev

# 3. TypeScript 类型检查
pnpm typecheck

# 4. 打包 Windows 安装包与便携版
pnpm dist:win

# 5. 打包 macOS 安装包（需在 macOS 环境下执行）
pnpm dist:mac
```

> 中国大陆网络环境可在安装或打包前临时配置镜像环境变量加速下载 Electron 二进制包：
> ```powershell
> $env:ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
> $env:ELECTRON_BUILDER_BINARIES_MIRROR="https://npmmirror.com/mirrors/electron-builder-binaries/"
> ```

---

## 项目结构

```text
FlowOne/
├── src/
│   ├── shared/              # 跨进程共享 TypeScript 类型与音景/幕布预设
│   ├── main/
│   │   ├── index.ts         # Electron 主进程（多窗口管理、多屏黑屏、系统托盘、全局快捷键）
│   │   ├── flowManager.ts   # 心流状态机（计时、无感顺延、网页嗅探、高频切屏感知）
│   │   ├── store.ts         # 本地持久化配置、专注历史与防崩溃恢复快照
│   │   └── platform/        # 跨平台原生系统控制桥接
│   │       ├── windows.ts   # 常驻 C# Win32 P/Invoke 桥接（任务栏/桌面图标/窗口/DND）
│   │       └── macos.ts     # macOS JXA (System Events) 桥接（Dock/Finder/窗口/音量）
│   ├── preload/             # 安全的 contextBridge IPC 预加载桥
│   └── renderer/            # React + TypeScript + Tailwind CSS 多窗口界面
│       ├── src/App.tsx              # 主面板（专注启动台、受控规则、闪念箱、热力图记录）
│       ├── src/CapsuleApp.tsx       # 灵动岛置顶悬浮胶囊
│       ├── src/SpotlightApp.tsx     # 鼠标穿透式纯净专注背景幕布
│       ├── src/ModalApp.tsx         # Spotlight 闪念弹窗 & 浏览器娱乐网页拦截卡
│       ├── src/components/          # 苹果风基础控件与 GitHub 风格专注热力图
│       └── src/utils/               # 5 种多层次白噪音实时合成引擎 & 禅意提示音
├── resources/               # 应用图标资源
├── scripts/                 # 图标生成脚本
└── .github/workflows/       # Windows & macOS 自动打包发版 CI 工作流
```

---

## License

[MIT](./LICENSE) © 2026 xtom0369
