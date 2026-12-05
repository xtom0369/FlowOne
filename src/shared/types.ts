export type ExitLockMode = 'cooldown' | 'hardcore'
export type ThemePreference = 'system' | 'light' | 'dark'
export type AmbientSoundId =
  | 'window-rain'
  | 'white-noise'
  | 'ocean-waves'
  | 'forest-wind'
  | 'fireplace'

export type BackdropStyleId =
  | 'warm-linen'
  | 'sage-mist'
  | 'apple-aurora'
  | 'zen-obsidian'
  | 'dim'

export interface AmbientSoundPreset {
  id: AmbientSoundId
  name: string
  shortName: string
  description: string
}

export interface BackdropPreset {
  id: BackdropStyleId
  name: string
  shortName: string
  description: string
  isOpaque: boolean
}

export const AMBIENT_SOUND_PRESETS: AmbientSoundPreset[] = [
  {
    id: 'window-rain',
    name: '窗外雨声',
    shortName: '雨声',
    description: '细雨轻叩玻璃窗，温暖静谧的室内雨天氛围'
  },
  {
    id: 'white-noise',
    name: '纯净白噪',
    shortName: '白噪',
    description: '柔和均衡的经典专注白噪音，有效遮蔽环境杂音'
  },
  {
    id: 'ocean-waves',
    name: '海边潮汐',
    shortName: '海浪',
    description: '舒缓有节律的海浪涨落，帮助放慢呼吸进入心流'
  },
  {
    id: 'forest-wind',
    name: '林间微风',
    shortName: '风声',
    description: '微风拂过松林与树叶的自然沙沙声'
  },
  {
    id: 'fireplace',
    name: '壁炉炭火',
    shortName: '炉火',
    description: '温暖低沉的炉火伴随轻微木柴噼啪声'
  }
]

export const BACKDROP_STYLE_PRESETS: BackdropPreset[] = [
  {
    id: 'warm-linen',
    name: '暖白米纸',
    shortName: '米纸',
    description: '低眩光暖纸质感，彻底遮盖杂乱桌面，日间护眼首选',
    isOpaque: true
  },
  {
    id: 'sage-mist',
    name: '松雾护眼',
    shortName: '松雾',
    description: '低饱和北欧鼠尾草雾绿，舒缓眼部压力与焦虑',
    isOpaque: true
  },
  {
    id: 'apple-aurora',
    name: '暮色深蓝',
    shortName: '暮蓝',
    description: '苹果夜幕静谧流光，极轻柔呼吸氛围，深度沉浸',
    isOpaque: true
  },
  {
    id: 'zen-obsidian',
    name: '极简暗室',
    shortName: '暗室',
    description: '影院级哑光深炭黑幕布，0 视觉噪音纯聚焦',
    isOpaque: true
  },
  {
    id: 'dim',
    name: '柔和压暗',
    shortName: '压暗',
    description: '半透明暗色薄纱，保留隐约背景感知',
    isOpaque: false
  }
]

export interface DisplayInfo {
  id: number
  label: string
  isPrimary: boolean
  bounds: WindowRect
  workArea: WindowRect
  scaleFactor: number
}

export interface SystemThemeState {
  themePreference: ThemePreference
  systemIsDark: boolean
  effectiveDark: boolean
  accentColor: string
  hasNativeBackdrop: boolean
}

export interface GuardedAppRule {
  id: string
  label: string
  /** Case-insensitive process names or window title keywords (Windows & macOS) */
  keywords: string[]
  category: 'im' | 'entertainment' | 'custom'
  enabled: boolean
}

export interface BrowserSiteRule {
  id: string
  label: string
  keywords: string[]
  enabled: boolean
}

export interface BrainDumpItem {
  id: string
  text: string
  createdAt: string
  taskContext: string
}

export interface RunningAppInfo {
  id: string
  processName: string
  title: string
  pid: number
  isMinimized: boolean
}

export interface WindowRect {
  x: number
  y: number
  width: number
  height: number
}

export interface SystemCleanseOptions {
  autoHideTaskbar: boolean
  hideDesktopIcons: boolean
  enableSpotlight: boolean
  backdropStyle: BackdropStyleId
  spotlightDimOpacity: number
  blackoutOtherDisplays: boolean
  focusDisplayId: number | null
  enableDoNotDisturb: boolean
  minimizeUnrelatedOnStart: boolean
  guardDistractingApps: boolean
  guardBrowserSites: boolean
  overtimeFlow: boolean
  whiteNoiseEnabled: boolean
  whiteNoiseSound: AmbientSoundId
  whiteNoiseVolume: number
}

export interface FlowConfig {
  defaultDurationMinutes: number
  exitLockMode: ExitLockMode
  cooldownSeconds: number
  emergencyPeekSeconds: number
  maxPeeksPerSession: number
  cleanse: SystemCleanseOptions
  allowedProcesses: string[]
  guardedRules: GuardedAppRule[]
  browserSiteRules: BrowserSiteRule[]
  recentTasks: string[]
  brainDumps: BrainDumpItem[]
  themePreference: ThemePreference
  capsuleOpacity: number
  capsulePosition?: { x: number; y: number }
}

export interface FlowSessionRecord {
  id: string
  taskTitle: string
  plannedMinutes: number
  actualSeconds: number
  completed: boolean
  interceptCount: number
  peekCount: number
  brainDumpCount?: number
  startedAt: string
  endedAt: string
}

export type FlowPhase = 'idle' | 'flowing' | 'peeking' | 'completed'

export interface BrowserInterceptAlert {
  matchedRuleLabel: string
  pageTitle: string
  processName: string
  hwnd?: string
}

export interface FlowLiveState {
  phase: FlowPhase
  sessionId: string | null
  taskTitle: string
  totalSeconds: number
  remainingSeconds: number
  isOvertime: boolean
  overtimeSeconds: number
  exitLockMode: ExitLockMode
  cooldownSeconds: number
  peekRemainingSeconds: number
  peekUsedCount: number
  maxPeeksPerSession: number
  interceptCount: number
  lastInterceptedApp: string | null
  lastInterceptedAt: number | null
  frequentSwitchAlertAt: number | null
  whiteNoiseActive: boolean
  whiteNoiseSound: AmbientSoundId
  whiteNoiseVolume: number
  spotlightActive: boolean
  backdropStyle: BackdropStyleId
  spotlightDimOpacity: number
  blackoutOtherDisplays: boolean
  focusDisplayId: number | null
  sessionBrainDumps: BrainDumpItem[]
  activeAllowedApps: string[]
  startedAt: number | null
}

export interface SpotlightStatePayload {
  enabled: boolean
  style: BackdropStyleId
  dimOpacity: number
  /** One or two cutout rectangles (active window + parent owner if dialog is open) */
  focusRects: WindowRect[]
  isMaximized: boolean
}

export type ModalOverlayMode =
  | { type: 'hidden' }
  | { type: 'brain-dump'; taskTitle: string }
  | { type: 'browser-intercept'; taskTitle: string; alert: BrowserInterceptAlert }

export interface StartFlowPayload {
  taskTitle: string
  durationMinutes: number
  exitLockMode: ExitLockMode
  cleanse: SystemCleanseOptions
  allowedProcesses: string[]
}

export interface SystemStatusSnapshot {
  platform: 'win32' | 'darwin' | 'other'
  capturedAt: string
  taskbarWasAutoHide?: boolean
  taskbarDeepHidden?: boolean
  desktopIconsWereVisible?: boolean
  dndPreviousState?: Record<string, number | null>
  macAlertVolume?: number | null
}
