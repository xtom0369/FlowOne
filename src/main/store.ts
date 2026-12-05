import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'fs'
import { join } from 'path'
import {
  BrainDumpItem,
  BrowserSiteRule,
  FlowConfig,
  FlowSessionRecord,
  GuardedAppRule,
  SystemStatusSnapshot
} from '@shared/types'

export const DEFAULT_GUARDED_RULES: GuardedAppRule[] = [
  {
    id: 'wechat',
    label: '微信 WeChat',
    keywords: ['WeChat', 'Weixin', '微信'],
    category: 'im',
    enabled: true
  },
  {
    id: 'feishu',
    label: '飞书 Feishu / Lark',
    keywords: ['Feishu', 'Lark', '飞书'],
    category: 'im',
    enabled: true
  },
  {
    id: 'dingtalk',
    label: '钉钉 DingTalk',
    keywords: ['DingTalk', '钉钉'],
    category: 'im',
    enabled: true
  },
  {
    id: 'wecom',
    label: '企业微信 WeCom',
    keywords: ['WXWork', 'WeCom', '企业微信'],
    category: 'im',
    enabled: true
  },
  {
    id: 'qq',
    label: 'QQ / TIM',
    keywords: ['QQ', 'TIM'],
    category: 'im',
    enabled: true
  },
  {
    id: 'global-im',
    label: 'Telegram / Discord / Slack',
    keywords: ['Telegram', 'Discord', 'Slack'],
    category: 'im',
    enabled: true
  },
  {
    id: 'games-video',
    label: 'Steam / 本地视频娱乐客户端',
    keywords: ['steam', 'steamwebhelper', '爱奇艺', '腾讯视频', 'PotPlayer'],
    category: 'entertainment',
    enabled: true
  }
]

export const DEFAULT_BROWSER_SITE_RULES: BrowserSiteRule[] = [
  {
    id: 'site_bilibili',
    label: '哔哩哔哩 Bilibili',
    keywords: ['哔哩哔哩', 'bilibili'],
    enabled: true
  },
  {
    id: 'site_zhihu',
    label: '知乎 Zhihu',
    keywords: ['知乎', 'zhihu'],
    enabled: true
  },
  {
    id: 'site_social',
    label: '微博 / 小红书 / 抖音',
    keywords: ['微博', '小红书', '抖音', 'TikTok', '快手'],
    enabled: true
  },
  {
    id: 'site_video',
    label: 'YouTube / 在线影视',
    keywords: ['YouTube', 'Netflix', '爱奇艺', '优酷', '腾讯视频'],
    enabled: true
  },
  {
    id: 'site_forum',
    label: 'X (Twitter) / Reddit / 虎扑 / 贴吧 / 豆瓣',
    keywords: [' / X', 'Twitter', 'Reddit', '百度贴吧', '虎扑', '豆瓣'],
    enabled: true
  },
  {
    id: 'site_shop',
    label: '淘宝 / 京东 / 拼多多',
    keywords: ['淘宝', '天猫', '京东', '拼多多'],
    enabled: true
  }
]

export const DEFAULT_CONFIG: FlowConfig = {
  defaultDurationMinutes: 45,
  exitLockMode: 'cooldown',
  cooldownSeconds: 10,
  emergencyPeekSeconds: 60,
  maxPeeksPerSession: 3,
  cleanse: {
    autoHideTaskbar: true,
    hideDesktopIcons: true,
    enableSpotlight: true,
    backdropStyle: 'warm-linen',
    spotlightDimOpacity: 0.52,
    blackoutOtherDisplays: true,
    focusDisplayId: null,
    enableDoNotDisturb: true,
    minimizeUnrelatedOnStart: true,
    guardDistractingApps: true,
    guardBrowserSites: true,
    overtimeFlow: true,
    whiteNoiseEnabled: true,
    whiteNoiseSound: 'window-rain',
    whiteNoiseVolume: 0.55
  },
  allowedProcesses: [],
  guardedRules: DEFAULT_GUARDED_RULES,
  browserSiteRules: DEFAULT_BROWSER_SITE_RULES,
  recentTasks: [
    '完成核心模块代码开发与自测',
    '撰写方案文档（不看消息不切网页）',
    '深度阅读与整理重点笔记'
  ],
  brainDumps: [],
  themePreference: 'system',
  capsuleOpacity: 0.94
}

export class AppStore {
  private baseDir: string
  private configPath: string
  private historyPath: string
  private snapshotPath: string
  private configCache: FlowConfig | null = null

  constructor() {
    this.baseDir = app.getPath('userData')
    if (!existsSync(this.baseDir)) {
      mkdirSync(this.baseDir, { recursive: true })
    }
    this.configPath = join(this.baseDir, 'flow-config.json')
    this.historyPath = join(this.baseDir, 'flow-history.json')
    this.snapshotPath = join(this.baseDir, 'system-snapshot.json')
  }

  getConfig(): FlowConfig {
    if (this.configCache) return this.configCache
    try {
      if (existsSync(this.configPath)) {
        const raw = JSON.parse(readFileSync(this.configPath, 'utf8'))
        const rawCleanse = raw.cleanse || {}
        // Migrate legacy brownNoiseEnabled if present
        const migratedWhiteNoiseEnabled =
          typeof rawCleanse.whiteNoiseEnabled === 'boolean'
            ? rawCleanse.whiteNoiseEnabled
            : typeof rawCleanse.brownNoiseEnabled === 'boolean'
              ? rawCleanse.brownNoiseEnabled
              : DEFAULT_CONFIG.cleanse.whiteNoiseEnabled
        this.configCache = {
          ...DEFAULT_CONFIG,
          ...raw,
          cleanse: {
            ...DEFAULT_CONFIG.cleanse,
            ...rawCleanse,
            whiteNoiseEnabled: migratedWhiteNoiseEnabled
          },
          guardedRules: Array.isArray(raw.guardedRules)
            ? raw.guardedRules
            : DEFAULT_GUARDED_RULES,
          browserSiteRules: Array.isArray(raw.browserSiteRules)
            ? raw.browserSiteRules
            : DEFAULT_BROWSER_SITE_RULES,
          brainDumps: Array.isArray(raw.brainDumps) ? raw.brainDumps : []
        }
        return this.configCache!
      }
    } catch (err) {
      console.warn('[AppStore] Failed reading config, using defaults:', err)
    }
    this.configCache = structuredClone(DEFAULT_CONFIG)
    return this.configCache!
  }

  saveConfig(partial: Partial<FlowConfig>): FlowConfig {
    const current = this.getConfig()
    const next: FlowConfig = {
      ...current,
      ...partial,
      cleanse: {
        ...current.cleanse,
        ...(partial.cleanse || {})
      }
    }
    this.configCache = next
    try {
      writeFileSync(this.configPath, JSON.stringify(next, null, 2), 'utf8')
    } catch (err) {
      console.error('[AppStore] Failed writing config:', err)
    }
    return next
  }

  addRecentTask(taskTitle: string): void {
    const trimmed = taskTitle.trim()
    if (!trimmed) return
    const current = this.getConfig()
    const deduped = [trimmed, ...current.recentTasks.filter((t) => t !== trimmed)].slice(0, 8)
    this.saveConfig({ recentTasks: deduped })
  }

  addBrainDump(text: string, taskContext: string): BrainDumpItem {
    const item: BrainDumpItem = {
      id: `dump_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      text: text.trim(),
      createdAt: new Date().toISOString(),
      taskContext
    }
    const current = this.getConfig()
    const nextList = [item, ...current.brainDumps].slice(0, 100)
    this.saveConfig({ brainDumps: nextList })
    return item
  }

  deleteBrainDump(id: string): BrainDumpItem[] {
    const current = this.getConfig()
    const nextList = current.brainDumps.filter((d) => d.id !== id)
    this.saveConfig({ brainDumps: nextList })
    return nextList
  }

  clearBrainDumps(): void {
    this.saveConfig({ brainDumps: [] })
  }

  getHistory(): FlowSessionRecord[] {
    try {
      if (existsSync(this.historyPath)) {
        const parsed = JSON.parse(readFileSync(this.historyPath, 'utf8'))
        if (Array.isArray(parsed)) return parsed
      }
    } catch {
      // ignore
    }
    return []
  }

  appendSessionRecord(record: FlowSessionRecord): FlowSessionRecord[] {
    const list = [record, ...this.getHistory()].slice(0, 5000)
    try {
      writeFileSync(this.historyPath, JSON.stringify(list, null, 2), 'utf8')
    } catch (err) {
      console.error('[AppStore] Failed saving session history:', err)
    }
    return list
  }

  /** Crash-safe snapshot of pre-Flow OS state */
  saveSystemSnapshot(snapshot: SystemStatusSnapshot): void {
    try {
      writeFileSync(this.snapshotPath, JSON.stringify(snapshot, null, 2), 'utf8')
    } catch (err) {
      console.error('[AppStore] Failed writing system snapshot:', err)
    }
  }

  loadSystemSnapshot(): SystemStatusSnapshot | null {
    try {
      if (existsSync(this.snapshotPath)) {
        return JSON.parse(readFileSync(this.snapshotPath, 'utf8')) as SystemStatusSnapshot
      }
    } catch {
      // ignore
    }
    return null
  }

  clearSystemSnapshot(): void {
    try {
      if (existsSync(this.snapshotPath)) {
        unlinkSync(this.snapshotPath)
      }
    } catch {
      // ignore
    }
  }
}
