import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AppWindow,
  ArrowRight,
  AudioLines,
  BarChart3,
  BellOff,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  CloudRain,
  Contrast,
  Flame,
  FolderClosed,
  Globe,
  Infinity as InfinityIcon,
  Layers,
  Lock,
  Monitor,
  MonitorOff,
  NotebookPen,
  PanelBottomClose,
  Plus,
  RefreshCw,
  Shield,
  Square,
  Target,
  Trash2,
  Volume2,
  Waves,
  Wind,
  X
} from 'lucide-react'
import {
  AMBIENT_SOUND_PRESETS,
  BACKDROP_STYLE_PRESETS,
  type AmbientSoundId,
  type BackdropStyleId,
  type BrowserSiteRule,
  type DisplayInfo,
  type ExitLockMode,
  type FlowConfig,
  type FlowLiveState,
  type FlowSessionRecord,
  type GuardedAppRule,
  type RunningAppInfo,
  type SystemCleanseOptions,
  type SystemThemeState,
  type ThemePreference
} from '@shared/types'
import {
  AppleIconBadge,
  AppleSegmentedControl,
  AppleSwitch
} from './components/AppleControls'
import {
  FocusHeatmap,
  computeFocusStreaks,
  toLocalDateKey
} from './components/FocusHeatmap'
import { ambientNoise } from './utils/ambientNoise'
import { playCompletionChime, playStartFlowChime } from './utils/sound'

type ActiveTab = 'launch' | 'rules' | 'dumps' | 'history'
type RulesSubTab = 'apps' | 'sites' | 'prefs'

const PRESET_DURATIONS = [5, 25, 45, 60] as const

export default function App(): React.JSX.Element {
  const [platform, setPlatform] = useState<string>('win32')
  const [activeTab, setActiveTab] = useState<ActiveTab>('launch')
  const [rulesSubTab, setRulesSubTab] = useState<RulesSubTab>('apps')
  const [config, setConfig] = useState<FlowConfig | null>(null)
  const [liveState, setLiveState] = useState<FlowLiveState | null>(null)
  const [history, setHistory] = useState<FlowSessionRecord[]>([])
  const [themeState, setThemeState] = useState<SystemThemeState>({
    themePreference: 'system',
    systemIsDark: false,
    effectiveDark: false,
    accentColor: '#007AFF',
    hasNativeBackdrop: false
  })

  // Launch form states
  const [taskTitle, setTaskTitle] = useState('')
  const [durationMinutes, setDurationMinutes] = useState(45)
  const [customMode, setCustomMode] = useState(false)
  const [exitLockMode, setExitLockMode] = useState<ExitLockMode>('cooldown')
  const [cleanse, setCleanse] = useState<SystemCleanseOptions>({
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
  })
  const [displays, setDisplays] = useState<DisplayInfo[]>([])
  const [previewPlaying, setPreviewPlaying] = useState(false)
  const [allowedProcesses, setAllowedProcesses] = useState<string[]>([])
  const [whitelistExpanded, setWhitelistExpanded] = useState(false)
  const [runningApps, setRunningApps] = useState<RunningAppInfo[]>([])
  const [loadingApps, setLoadingApps] = useState(false)
  const [starting, setStarting] = useState(false)

  // Custom app rule creator
  const [newRuleLabel, setNewRuleLabel] = useState('')
  const [newRuleKeywords, setNewRuleKeywords] = useState('')
  const [newRuleCategory, setNewRuleCategory] = useState<'im' | 'entertainment'>('im')

  // Custom browser site rule creator
  const [newSiteLabel, setNewSiteLabel] = useState('')
  const [newSiteKeywords, setNewSiteKeywords] = useState('')

  // Manual brain dump input in Dumps tab
  const [manualDumpInput, setManualDumpInput] = useState('')
  // Selected day filter from GitHub-style FocusHeatmap
  const [selectedHistoryDate, setSelectedHistoryDate] = useState<string | null>(null)

  const taskInputRef = useRef<HTMLInputElement>(null)
  const prevPhaseRef = useRef<string>('idle')

  const applyDomDarkClass = useCallback((isDark: boolean) => {
    const root = document.documentElement
    if (isDark) root.classList.add('dark')
    else root.classList.remove('dark')
  }, [])

  const refreshOpenApps = useCallback(async () => {
    setLoadingApps(true)
    try {
      const apps = await window.flowAPI.listRunningApps()
      setRunningApps(apps)
    } catch {
      // ignore
    } finally {
      setLoadingApps(false)
    }
  }, [])

  useEffect(() => {
    void (async () => {
      const init = await window.flowAPI.getInitialData()
      setPlatform(init.platform)
      setConfig(init.config)
      setLiveState(init.state)
      setHistory(init.history)
      if (init.theme) {
        setThemeState(init.theme)
        applyDomDarkClass(init.theme.effectiveDark)
      }
      if (Array.isArray(init.displays)) {
        setDisplays(init.displays)
      }

      const defMin = init.config.defaultDurationMinutes
      setDurationMinutes(defMin)
      setCustomMode(!PRESET_DURATIONS.includes(defMin as (typeof PRESET_DURATIONS)[number]))
      setExitLockMode(init.config.exitLockMode)
      setCleanse(init.config.cleanse)
      setAllowedProcesses(init.config.allowedProcesses || [])
      prevPhaseRef.current = init.state.phase
      await refreshOpenApps()
      setTimeout(() => taskInputRef.current?.focus(), 100)
    })()

    const unsubState = window.flowAPI.onStateChanged((next) => {
      if (prevPhaseRef.current !== 'completed' && next.phase === 'completed') {
        playCompletionChime()
      }
      prevPhaseRef.current = next.phase
      setLiveState(next)
    })

    const unsubHistory = window.flowAPI.onHistoryUpdated((nextHist) => {
      setHistory(nextHist)
    })

    const unsubConfig = window.flowAPI.onConfigUpdated((nextCfg) => {
      setConfig(nextCfg)
    })

    const unsubTheme = window.flowAPI.onThemeChanged((nextTheme) => {
      setThemeState(nextTheme)
      applyDomDarkClass(nextTheme.effectiveDark)
    })

    const unsubDisplays = window.flowAPI.onDisplaysChanged((nextDisplays) => {
      setDisplays(nextDisplays)
    })

    return () => {
      ambientNoise.stop()
      unsubState()
      unsubHistory()
      unsubConfig()
      unsubTheme()
      unsubDisplays()
    }
  }, [applyDomDarkClass, refreshOpenApps])

  const stopPreview = useCallback(() => {
    setPreviewPlaying(false)
    ambientNoise.stop()
  }, [])

  const togglePreviewSound = () => {
    if (previewPlaying) {
      stopPreview()
    } else {
      setPreviewPlaying(true)
      ambientNoise.play(cleanse.whiteNoiseSound, cleanse.whiteNoiseVolume)
    }
  }

  const selectWhiteNoiseSound = (soundId: AmbientSoundId) => {
    setCleanse((c) => ({ ...c, whiteNoiseEnabled: true, whiteNoiseSound: soundId }))
    if (previewPlaying) {
      ambientNoise.play(soundId, cleanse.whiteNoiseVolume)
    }
  }

  const handleVolumeChange = (vol: number) => {
    setCleanse((c) => ({ ...c, whiteNoiseVolume: vol }))
    if (previewPlaying) {
      ambientNoise.setVolume(vol)
    }
  }

  const persistConfig = async (partial: Partial<FlowConfig>) => {
    const updated = await window.flowAPI.saveConfig(partial)
    setConfig(updated)
  }

  const handleThemeChange = async (pref: ThemePreference) => {
    const updatedTheme = await window.flowAPI.setThemePreference(pref)
    setThemeState(updatedTheme)
    applyDomDarkClass(updatedTheme.effectiveDark)
    setConfig((prev) => (prev ? { ...prev, themePreference: pref } : prev))
  }

  const handleStartFlow = async () => {
    if (starting) return
    stopPreview()
    const finalTitle = taskTitle.trim() || '专注当前唯一任务'
    setStarting(true)
    try {
      playStartFlowChime()
      await window.flowAPI.startFlow({
        taskTitle: finalTitle,
        durationMinutes,
        exitLockMode,
        cleanse,
        allowedProcesses
      })
      const updatedInit = await window.flowAPI.getInitialData()
      setConfig(updatedInit.config)
    } finally {
      setStarting(false)
    }
  }

  const toggleAllowedProcess = (procName: string) => {
    setAllowedProcesses((prev) => {
      const next = prev.includes(procName)
        ? prev.filter((p) => p !== procName)
        : [...prev, procName]
      void window.flowAPI.saveConfig({ allowedProcesses: next })
      return next
    })
  }

  const toggleRuleEnabled = async (ruleId: string) => {
    if (!config) return
    const nextRules = config.guardedRules.map((r) =>
      r.id === ruleId ? { ...r, enabled: !r.enabled } : r
    )
    await persistConfig({ guardedRules: nextRules })
  }

  const removeCustomRule = async (ruleId: string) => {
    if (!config) return
    const nextRules = config.guardedRules.filter((r) => r.id !== ruleId)
    await persistConfig({ guardedRules: nextRules })
  }

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!config) return
    const kws = newRuleKeywords
      .split(/[,，\s]+/)
      .map((s) => s.trim())
      .filter(Boolean)
    if (kws.length === 0) return

    const label = newRuleLabel.trim() || kws[0]
    const rule: GuardedAppRule = {
      id: `custom_${Date.now()}`,
      label,
      keywords: kws,
      category: newRuleCategory,
      enabled: true
    }
    await persistConfig({ guardedRules: [...config.guardedRules, rule] })
    setNewRuleLabel('')
    setNewRuleKeywords('')
  }

  const toggleSiteRuleEnabled = async (ruleId: string) => {
    if (!config) return
    const nextSites = config.browserSiteRules.map((r) =>
      r.id === ruleId ? { ...r, enabled: !r.enabled } : r
    )
    await persistConfig({ browserSiteRules: nextSites })
  }

  const removeSiteRule = async (ruleId: string) => {
    if (!config) return
    const nextSites = config.browserSiteRules.filter((r) => r.id !== ruleId)
    await persistConfig({ browserSiteRules: nextSites })
  }

  const handleAddSiteRule = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!config) return
    const kws = newSiteKeywords
      .split(/[,，]+/)
      .map((s) => s.trim())
      .filter(Boolean)
    if (kws.length === 0) return
    const label = newSiteLabel.trim() || kws[0]
    const siteRule: BrowserSiteRule = {
      id: `custom_site_${Date.now()}`,
      label,
      keywords: kws,
      enabled: true
    }
    await persistConfig({ browserSiteRules: [...config.browserSiteRules, siteRule] })
    setNewSiteLabel('')
    setNewSiteKeywords('')
  }

  const quickAddRunningAppToGuard = async (app: RunningAppInfo) => {
    if (!config) return
    const exists = config.guardedRules.some((r) =>
      r.keywords.some((k) => k.toLowerCase() === app.processName.toLowerCase())
    )
    if (exists) return
    const rule: GuardedAppRule = {
      id: `custom_${Date.now()}`,
      label: app.processName,
      keywords: [app.processName],
      category: 'entertainment',
      enabled: true
    }
    await persistConfig({ guardedRules: [...config.guardedRules, rule] })
  }

  const handleAddManualDump = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!manualDumpInput.trim()) return
    await window.flowAPI.submitBrainDump(manualDumpInput)
    setManualDumpInput('')
  }

  const promoteDumpToTask = async (dumpId: string, text: string) => {
    setTaskTitle(text)
    await window.flowAPI.deleteBrainDump(dumpId)
    setActiveTab('launch')
    setTimeout(() => taskInputRef.current?.focus(), 60)
  }

  const stats = useMemo(() => {
    const streaks = computeFocusStreaks(history)
    let totalCompleted = 0
    let totalIntercepts = 0

    for (const item of history) {
      if (item.completed) totalCompleted += 1
      totalIntercepts += item.interceptCount
    }

    // Build last 14 days mini strip for sidebar positive feedback
    const dayMap = new Map<string, number>()
    for (const item of history) {
      const dt = new Date(item.startedAt)
      if (Number.isNaN(dt.getTime())) continue
      const k = toLocalDateKey(dt)
      dayMap.set(k, (dayMap.get(k) || 0) + Math.max(1, Math.round(item.actualSeconds / 60)))
    }
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const mini14: Array<{ key: string; mins: number; level: 0 | 1 | 2 | 3 | 4; isToday: boolean }> =
      []
    for (let i = 13; i >= 0; i--) {
      const d = new Date(today)
      d.setDate(today.getDate() - i)
      const k = toLocalDateKey(d)
      const mins = dayMap.get(k) || 0
      const level: 0 | 1 | 2 | 3 | 4 =
        mins <= 0 ? 0 : mins < 30 ? 1 : mins < 90 ? 2 : mins < 180 ? 3 : 4
      mini14.push({ key: k, mins, level, isToday: i === 0 })
    }

    return {
      todayMinutes: streaks.todayMinutes,
      currentStreak: streaks.currentStreak,
      bestStreak: streaks.bestStreak,
      activeDaysTotal: streaks.activeDaysTotal,
      totalCompleted,
      totalIntercepts,
      mini14
    }
  }, [history])

  const filteredHistory = useMemo(() => {
    if (!selectedHistoryDate) return history
    return history.filter((item) => {
      const dt = new Date(item.startedAt)
      if (Number.isNaN(dt.getTime())) return false
      return toLocalDateKey(dt) === selectedHistoryDate
    })
  }, [history, selectedHistoryDate])

  const isMac = platform === 'darwin'
  const taskbarTerm = isMac ? '程序坞 (Dock)' : '任务栏'
  const durationSegmentValue = customMode ? 'custom' : String(durationMinutes)
  const dumpCount = config?.brainDumps?.length || 0

  return (
    <div
      className="h-screen w-screen flex overflow-hidden transition-colors duration-300"
      style={{
        backgroundColor: themeState.hasNativeBackdrop
          ? 'var(--apple-canvas-vibrant)'
          : 'var(--apple-canvas)'
      }}
    >
      {/* Left Vibrancy Sidebar */}
      <aside
        className="w-[220px] xl:w-[248px] shrink-0 flex flex-col justify-between border-r backdrop-blur-2xl transition-all duration-300"
        style={{
          backgroundColor: 'var(--apple-sidebar)',
          borderColor: 'var(--apple-border)'
        }}
      >
        <div>
          {/* Native Titlebar Drag Region */}
          {isMac ? (
            <div className="drag-region h-[42px] px-4 flex items-center justify-end">
              <span className="text-[11px] font-medium text-[var(--apple-text-tertiary)]">
                Alt+Shift+F
              </span>
            </div>
          ) : (
            <div className="drag-region h-[40px] px-4 flex items-center justify-between">
              <div className="flex items-center gap-2 pointer-events-none">
                <div className="w-5 h-5 rounded-[6px] bg-gradient-to-b from-[#0A84FF] to-[#0066DB] flex items-center justify-center shadow-sm">
                  <div className="w-2.5 h-2.5 rounded-full border-[1.8px] border-white" />
                </div>
                <span className="text-[12.5px] font-semibold tracking-tight">FlowOne</span>
              </div>
              <span className="text-[10.5px] font-medium text-[var(--apple-text-tertiary)] pointer-events-none">
                Alt+N 闪念
              </span>
            </div>
          )}

          {isMac ? (
            <div className="px-4 pb-3 pt-1">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-[9px] bg-gradient-to-b from-[#0A84FF] to-[#0066DB] flex items-center justify-center shadow-[0_2px_6px_rgba(0,122,255,0.28),inset_0_0.5px_0_rgba(255,255,255,0.35)]">
                  <div className="w-3.5 h-3.5 rounded-full border-[2.2px] border-white" />
                </div>
                <div>
                  <div className="text-[14px] font-semibold tracking-tight leading-tight">
                    FlowOne
                  </div>
                  <div className="text-[11px] text-[var(--apple-text-secondary)]">
                    单任务心流空间
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="px-4 pb-2 pt-1">
              <div className="text-[11px] font-medium text-[var(--apple-text-secondary)]">
                单任务心流与桌面净空
              </div>
            </div>
          )}

          {/* Sidebar Navigation */}
          <nav className="px-2.5 pt-2 space-y-1">
            <SidebarItem
              active={activeTab === 'launch'}
              onClick={() => setActiveTab('launch')}
              badgeColor="blue"
              icon={<Target className="w-3.5 h-3.5" />}
              label="专注此刻"
            />
            <SidebarItem
              active={activeTab === 'rules'}
              onClick={() => setActiveTab('rules')}
              badgeColor="indigo"
              icon={<Shield className="w-3.5 h-3.5" />}
              label="受控与网页"
            />
            <SidebarItem
              active={activeTab === 'dumps'}
              onClick={() => setActiveTab('dumps')}
              badgeColor="orange"
              icon={<NotebookPen className="w-3.5 h-3.5" />}
              label="闪念暂存箱"
              trailing={dumpCount > 0 ? String(dumpCount) : undefined}
            />
            <SidebarItem
              active={activeTab === 'history'}
              onClick={() => setActiveTab('history')}
              badgeColor="green"
              icon={<BarChart3 className="w-3.5 h-3.5" />}
              label="专注记录"
              trailing={stats.todayMinutes > 0 ? `${stats.todayMinutes}m` : undefined}
            />
          </nav>
        </div>

        {/* Bottom Mini 14-Day Streak Card + Appearance Mode Selector */}
        <div
          className="p-3.5 border-t space-y-3"
          style={{ borderColor: 'var(--apple-border)' }}
        >
          {/* Compact 14-Day Positive Feedback Grid */}
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className="w-full p-2.5 rounded-[11px] border text-left transition-all hover:brightness-105 active:scale-[0.985] space-y-2"
            style={{
              backgroundColor: 'var(--apple-card)',
              borderColor: 'var(--apple-border)'
            }}
            title="查看完整专注时间格子"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold">近 14 天专注</span>
              <span className="text-[10.5px] font-semibold text-[#248A3D] dark:text-[#30D158]">
                {stats.currentStreak > 0
                  ? `连续 ${stats.currentStreak} 天`
                  : stats.todayMinutes > 0
                    ? `今日 ${stats.todayMinutes}m`
                    : '待点亮'}
              </span>
            </div>
            <div className="grid grid-cols-14 gap-[3px]" style={{ gridTemplateColumns: 'repeat(14, minmax(0, 1fr))' }}>
              {stats.mini14.map((d) => {
                const colors = themeState.effectiveDark
                  ? ['rgba(255,255,255,0.08)', '#154726', '#1E733B', '#29AD4C', '#32D74B']
                  : ['rgba(118,118,128,0.13)', '#B8F2C7', '#64DF83', '#34C759', '#1D8F3B']
                return (
                  <span
                    key={d.key}
                    className="aspect-square rounded-[2.5px] block"
                    style={{
                      backgroundColor: colors[d.level],
                      boxShadow: d.isToday
                        ? themeState.effectiveDark
                          ? '0 0 0 1px rgba(255,255,255,0.65)'
                          : '0 0 0 1px rgba(0,122,255,0.65)'
                        : undefined
                    }}
                  />
                )
              })}
            </div>
          </button>

          <div className="space-y-2">
            <div className="flex items-center justify-between px-0.5">
              <span className="text-[11px] font-medium text-[var(--apple-text-secondary)]">
                外观
              </span>
              <span className="text-[10.5px] text-[var(--apple-text-tertiary)]">
                {themeState.themePreference === 'system'
                  ? `跟随系统 (${themeState.effectiveDark ? '深色' : '浅色'})`
                  : themeState.effectiveDark
                    ? '固定深色'
                    : '固定浅色'}
              </span>
            </div>
            <AppleSegmentedControl<ThemePreference>
              size="sm"
              value={themeState.themePreference}
              onChange={(val) => void handleThemeChange(val)}
              options={[
                { value: 'system', label: '跟随系统' },
                { value: 'light', label: '浅色' },
                { value: 'dark', label: '深色' }
              ]}
            />
          </div>
        </div>
      </aside>

      {/* Right Content Pane */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Native Titlebar Drag Region */}
        <div
          className={`drag-region h-[40px] shrink-0 flex items-center ${
            isMac ? 'justify-end px-6' : 'justify-between pl-8 pr-[148px]'
          }`}
        >
          <span className="text-[11px] text-[var(--apple-text-tertiary)] pointer-events-none">
            Alt+Shift+F 呼出面板 · Alt+N 随时记闪念
          </span>
        </div>

        <main className="flex-1 overflow-y-auto px-8 lg:px-12 pb-8 pt-1 lg:pt-2">
          {/* Completion Celebration Card + Returned Brain Dumps */}
          {liveState?.phase === 'completed' && (
            <div
              className="animate-sheet-in max-w-[640px] xl:max-w-[780px] mx-auto mb-5 p-4 rounded-[14px] border backdrop-blur-xl space-y-3"
              style={{
                backgroundColor: 'var(--apple-card)',
                borderColor: 'var(--apple-border)'
              }}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3.5">
                  <AppleIconBadge color="green">
                    <CheckCircle2 className="w-4 h-4" />
                  </AppleIconBadge>
                  <div>
                    <div className="text-[14px] font-semibold">
                      已完成「{liveState.taskTitle}」
                    </div>
                    <div className="text-[12px] text-[var(--apple-text-secondary)] mt-0.5">
                      专注{' '}
                      {Math.max(
                        1,
                        Math.round((liveState.totalSeconds + liveState.overtimeSeconds) / 60)
                      )}{' '}
                      分钟 · 拦截分心 {liveState.interceptCount} 次 ·{' '}
                      <span className="text-[#248A3D] dark:text-[#30D158] font-medium">
                        今日时间格子已点亮
                        {stats.currentStreak > 0 ? `（连续 ${stats.currentStreak} 天）` : ''}
                      </span>
                    </div>
                  </div>
                </div>
                <button
                  onClick={() => {
                    setTaskTitle('')
                    void window.flowAPI.acknowledgeCompletion()
                  }}
                  className="px-4 py-1.5 rounded-full bg-[#007AFF] dark:bg-[#0A84FF] text-white text-[12px] font-medium active:scale-95 transition-transform"
                >
                  好
                </button>
              </div>

              {liveState.sessionBrainDumps.length > 0 && (
                <div
                  className="pt-2.5 border-t space-y-1.5"
                  style={{ borderColor: 'var(--apple-border)' }}
                >
                  <div className="text-[11.5px] font-medium text-[var(--apple-text-secondary)]">
                    本轮专注期间为你封存了 {liveState.sessionBrainDumps.length} 条闪念（可在「闪念暂存箱」处理）：
                  </div>
                  <div className="space-y-1">
                    {liveState.sessionBrainDumps.slice(0, 4).map((d) => (
                      <div
                        key={d.id}
                        className="text-[12px] px-2.5 py-1 rounded-lg flex items-center justify-between"
                        style={{ backgroundColor: 'var(--apple-subtle-fill)' }}
                      >
                        <span className="truncate">{d.text}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'launch' && (
            <div
              key="launch"
              className="animate-sheet-in max-w-[640px] xl:max-w-[780px] mx-auto space-y-5"
            >
              <div>
                <h1 className="text-[22px] font-semibold tracking-tight">专注此刻</h1>
                <p className="text-[12.5px] text-[var(--apple-text-secondary)] mt-0.5">
                  写下唯一要交付的事，一键净空桌面文件、背景窗口与任务栏干扰。
                </p>
              </div>

              {/* Single-Task Spotlight Card */}
              <section
                className="rounded-[14px] border p-4 backdrop-blur-xl shadow-[0_1px_3px_rgba(0,0,0,0.03)] transition-colors"
                style={{
                  backgroundColor: 'var(--apple-card)',
                  borderColor: 'var(--apple-border)'
                }}
              >
                <div className="relative flex items-center">
                  <input
                    ref={taskInputRef}
                    type="text"
                    value={taskTitle}
                    onChange={(e) => setTaskTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void handleStartFlow()
                    }}
                    placeholder="输入唯一目标，例如：写完架构方案初稿（回车直接开启）…"
                    className="w-full pr-7 py-1.5 bg-transparent text-[15.5px] font-medium placeholder:text-[var(--apple-text-tertiary)] focus:outline-none select-text"
                  />
                  {taskTitle && (
                    <button
                      type="button"
                      onClick={() => {
                        setTaskTitle('')
                        taskInputRef.current?.focus()
                      }}
                      className="w-[18px] h-[18px] rounded-full bg-[#8E8E93]/30 hover:bg-[#8E8E93]/50 flex items-center justify-center text-[var(--apple-text-secondary)] transition-colors"
                      title="清除"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>

                {config && config.recentTasks.length > 0 && (
                  <div
                    className="mt-3 pt-2.5 border-t flex items-center gap-1.5 flex-wrap"
                    style={{ borderColor: 'var(--apple-border)' }}
                  >
                    <span className="text-[11px] text-[var(--apple-text-tertiary)] mr-0.5">
                      最近:
                    </span>
                    {config.recentTasks.slice(0, 3).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setTaskTitle(t)}
                        className="px-2.5 py-0.5 rounded-full text-[11.5px] text-[var(--apple-text-secondary)] hover:text-[var(--apple-text-primary)] active:scale-95 transition-all truncate max-w-[185px]"
                        style={{ backgroundColor: 'var(--apple-subtle-fill)' }}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                )}
              </section>

              {/* Rhythm, Overtime Flow & Brown Noise Card */}
              <section className="space-y-1.5">
                <div className="px-1 text-[11.5px] font-medium text-[var(--apple-text-secondary)]">
                  心流节奏与声音锚定
                </div>
                <div
                  className="rounded-[14px] border backdrop-blur-xl shadow-[0_1px_3px_rgba(0,0,0,0.03)] overflow-hidden"
                  style={{
                    backgroundColor: 'var(--apple-card)',
                    borderColor: 'var(--apple-border)'
                  }}
                >
                  {/* Duration Row */}
                  <div className="p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <AppleIconBadge color="blue" size="sm">
                          <Clock className="w-3.5 h-3.5" />
                        </AppleIconBadge>
                        <div>
                          <span className="text-[13.5px] font-medium">专注时长</span>
                          {durationMinutes === 5 && !customMode && (
                            <span className="ml-2 text-[11px] text-[#007AFF] dark:text-[#0A84FF]">
                              5 分钟低阻力起步，进入状态后可在悬浮窗一键续时
                            </span>
                          )}
                        </div>
                      </div>
                      {customMode && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDurationMinutes((d) => Math.max(1, d - 5))}
                            className="w-6 h-6 rounded-md text-xs font-medium active:scale-95"
                            style={{ backgroundColor: 'var(--apple-subtle-fill)' }}
                          >
                            −
                          </button>
                          <input
                            type="number"
                            min={1}
                            max={300}
                            value={durationMinutes}
                            onChange={(e) =>
                              setDurationMinutes(
                                Math.max(1, Math.min(300, Number(e.target.value) || 25))
                              )
                            }
                            className="w-12 text-center py-0.5 rounded-md text-[12.5px] font-semibold bg-transparent border focus:outline-none select-text"
                            style={{ borderColor: 'var(--apple-border)' }}
                          />
                          <span className="text-[12px] text-[var(--apple-text-secondary)]">
                            分钟
                          </span>
                          <button
                            type="button"
                            onClick={() => setDurationMinutes((d) => Math.min(300, d + 5))}
                            className="w-6 h-6 rounded-md text-xs font-medium active:scale-95"
                            style={{ backgroundColor: 'var(--apple-subtle-fill)' }}
                          >
                            +
                          </button>
                        </div>
                      )}
                    </div>

                    <AppleSegmentedControl
                      value={durationSegmentValue}
                      onChange={(val) => {
                        if (val === 'custom') {
                          setCustomMode(true)
                        } else {
                          setCustomMode(false)
                          setDurationMinutes(Number(val))
                        }
                      }}
                      options={[
                        { value: '5', label: '5m 起步' },
                        { value: '25', label: '25 分钟' },
                        { value: '45', label: '45 分钟' },
                        { value: '60', label: '60 分钟' },
                        { value: 'custom', label: '自定义' }
                      ]}
                    />
                  </div>

                  <IndentedDivider />

                  {/* Overtime Flow Toggle */}
                  <GroupedSwitchRow
                    badgeColor="green"
                    icon={<InfinityIcon className="w-3.5 h-3.5" />}
                    title="到点不打断（心流无感顺延）"
                    subtitle="倒计时归零时不弹窗恢复任务栏，自动转正向计时直到手头思路写完"
                    checked={cleanse.overtimeFlow}
                    onChange={(v) => setCleanse((c) => ({ ...c, overtimeFlow: v }))}
                  />

                  <IndentedDivider />

                  {/* White Noise Toggle + 5 Ambient Sound Presets + Live Audition */}
                  <div>
                    <GroupedSwitchRow
                      badgeColor="teal"
                      icon={<CloudRain className="w-3.5 h-3.5" />}
                      title="专注白噪音"
                      subtitle={
                        AMBIENT_SOUND_PRESETS.find((p) => p.id === cleanse.whiteNoiseSound)
                          ? `${AMBIENT_SOUND_PRESETS.find((p) => p.id === cleanse.whiteNoiseSound)!.name} · ${AMBIENT_SOUND_PRESETS.find((p) => p.id === cleanse.whiteNoiseSound)!.description}`
                          : '柔和白噪音遮蔽环境杂音，建立入定条件反射'
                      }
                      checked={cleanse.whiteNoiseEnabled}
                      onChange={(v) => {
                        setCleanse((c) => ({ ...c, whiteNoiseEnabled: v }))
                        if (!v) stopPreview()
                      }}
                    />

                    {cleanse.whiteNoiseEnabled && (
                      <div className="pl-12 pr-3.5 pb-3.5 pt-0.5 space-y-2.5">
                        {/* 5 White Noise Preset Buttons */}
                        <div className="grid grid-cols-5 gap-1.5">
                          {AMBIENT_SOUND_PRESETS.map((preset) => {
                            const selected = cleanse.whiteNoiseSound === preset.id
                            return (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() => selectWhiteNoiseSound(preset.id)}
                                className={`py-2 px-1.5 rounded-[10px] flex flex-col items-center justify-center gap-1 transition-all duration-200 ease-apple active:scale-95 ${
                                  selected
                                    ? 'bg-[#007AFF] dark:bg-[#0A84FF] text-white shadow-[0_2px_8px_rgba(0,122,255,0.28)] font-semibold'
                                    : 'text-[var(--apple-text-secondary)] hover:text-[var(--apple-text-primary)] font-medium'
                                }`}
                                style={
                                  selected
                                    ? undefined
                                    : { backgroundColor: 'var(--apple-subtle-fill)' }
                                }
                              >
                                <SoundPresetIcon id={preset.id} className="w-3.5 h-3.5" />
                                <span className="text-[11px] leading-none">{preset.name}</span>
                              </button>
                            )
                          })}
                        </div>

                        {/* Preview & Volume Bar */}
                        <div className="flex items-center justify-between gap-3 pt-0.5">
                          <button
                            type="button"
                            onClick={togglePreviewSound}
                            className={`px-2.5 py-1 rounded-full text-[11.5px] font-medium flex items-center gap-1.5 transition-all active:scale-95 shrink-0 ${
                              previewPlaying
                                ? 'bg-[#FF3B30]/14 text-[#D70015] dark:bg-[#FF453A]/20 dark:text-[#FF6961]'
                                : 'bg-[#007AFF]/12 text-[#007AFF] dark:bg-[#0A84FF]/20 dark:text-[#409CFF]'
                            }`}
                          >
                            {previewPlaying ? (
                              <>
                                <Square className="w-2.5 h-2.5 fill-current" />
                                <span>停止试听</span>
                              </>
                            ) : (
                              <>
                                <Volume2 className="w-3 h-3" />
                                <span>试听效果</span>
                              </>
                            )}
                          </button>

                          <div className="flex items-center gap-2 flex-1 max-w-[230px]">
                            <span className="text-[11px] text-[var(--apple-text-tertiary)] shrink-0">
                              音量
                            </span>
                            <input
                              type="range"
                              min={10}
                              max={100}
                              value={Math.round(cleanse.whiteNoiseVolume * 100)}
                              onChange={(e) => handleVolumeChange(Number(e.target.value) / 100)}
                              className="flex-1 h-1 accent-[#007AFF] cursor-pointer"
                            />
                            <span className="text-[11px] font-mono tabular-nums text-[var(--apple-text-secondary)] w-7 text-right">
                              {Math.round(cleanse.whiteNoiseVolume * 100)}%
                            </span>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  <IndentedDivider />

                  {/* Exit Mode Row */}
                  <div className="p-3.5 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <AppleIconBadge
                        color={exitLockMode === 'hardcore' ? 'orange' : 'indigo'}
                        size="sm"
                      >
                        <Lock className="w-3.5 h-3.5" />
                      </AppleIconBadge>
                      <div className="min-w-0">
                        <div className="text-[13.5px] font-medium">退出限制</div>
                        <div className="text-[11.5px] text-[var(--apple-text-secondary)] truncate">
                          {exitLockMode === 'cooldown'
                            ? `提前结束需等待 ${config?.cooldownSeconds ?? 10} 秒冷静确认`
                            : '倒计时归零前禁止提前中止或退出程序'}
                        </div>
                      </div>
                    </div>

                    <div className="w-[208px] shrink-0">
                      <AppleSegmentedControl<ExitLockMode>
                        size="sm"
                        value={exitLockMode}
                        onChange={(val) => setExitLockMode(val)}
                        options={[
                          { value: 'cooldown', label: '冷静期确认' },
                          { value: 'hardcore', label: '严格锁定' }
                        ]}
                      />
                    </div>
                  </div>
                </div>
              </section>

              {/* Desktop, Taskbar, Spotlight & Guard Sanctuary */}
              <section className="space-y-1.5">
                <div className="px-1 flex items-center justify-between">
                  <span className="text-[11.5px] font-medium text-[var(--apple-text-secondary)]">
                    桌面、背景与系统净空
                  </span>
                  <span className="text-[11px] text-[var(--apple-text-tertiary)]">
                    退出时 100% 自动原位恢复（含防崩溃快照）
                  </span>
                </div>

                <div
                  className="rounded-[14px] border backdrop-blur-xl shadow-[0_1px_3px_rgba(0,0,0,0.03)] overflow-hidden"
                  style={{
                    backgroundColor: 'var(--apple-card)',
                    borderColor: 'var(--apple-border)'
                  }}
                >
                  <GroupedSwitchRow
                    badgeColor="blue"
                    icon={<FolderClosed className="w-3.5 h-3.5" />}
                    title="一键隐藏桌面所有文件图标"
                    subtitle="瞬间清空满桌面的文件与文件夹视觉干扰，结束自动原位恢复"
                    checked={cleanse.hideDesktopIcons}
                    onChange={(v) => setCleanse((c) => ({ ...c, hideDesktopIcons: v }))}
                  />
                  <IndentedDivider />

                  <GroupedSwitchRow
                    badgeColor="blue"
                    icon={<PanelBottomClose className="w-3.5 h-3.5" />}
                    title={`彻底隐藏${taskbarTerm}`}
                    subtitle={`遮蔽${taskbarTerm}上堆积的一排文件与闪烁红点（临时查看消息时自动浮现）`}
                    checked={cleanse.autoHideTaskbar}
                    onChange={(v) => setCleanse((c) => ({ ...c, autoHideTaskbar: v }))}
                  />
                  <IndentedDivider />

                  {/* Multi-Monitor Single-Screen Focus & Blackout Selector */}
                  <div>
                    <GroupedSwitchRow
                      badgeColor="indigo"
                      icon={<Monitor className="w-3.5 h-3.5" />}
                      title="单屏专注（其余副屏直接黑屏）"
                      subtitle={
                        displays.length > 1
                          ? `检测到 ${displays.length} 块屏幕 · 专注时仅点亮下方选中的 1 块屏幕，其余副屏纯黑息屏`
                          : '当前检测到 1 块屏幕 · 接入多显示器时将自动黑屏其余副屏'
                      }
                      checked={cleanse.blackoutOtherDisplays}
                      onChange={(v) => setCleanse((c) => ({ ...c, blackoutOtherDisplays: v }))}
                    />

                    {cleanse.blackoutOtherDisplays && displays.length > 0 && (
                      <div className="pl-12 pr-3.5 pb-3 pt-0.5 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] text-[var(--apple-text-secondary)]">
                            点击选择要保留点亮的专注主屏：
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void window.flowAPI.listDisplays().then((d) => setDisplays(d))
                            }
                            className="text-[11px] text-[#007AFF] dark:text-[#0A84FF] flex items-center gap-1 active:opacity-70"
                          >
                            <RefreshCw className="w-2.5 h-2.5" />
                            刷新屏幕
                          </button>
                        </div>

                        <div className="flex items-stretch gap-2 flex-wrap">
                          {displays.map((disp, idx) => {
                            const effectiveSelectedId =
                              cleanse.focusDisplayId ??
                              displays.find((d) => d.isPrimary)?.id ??
                              displays[0]?.id
                            const isFocus = disp.id === effectiveSelectedId
                            const physW = Math.round(disp.bounds.width * disp.scaleFactor)
                            const physH = Math.round(disp.bounds.height * disp.scaleFactor)
                            return (
                              <button
                                key={disp.id}
                                type="button"
                                onClick={() =>
                                  setCleanse((c) => ({ ...c, focusDisplayId: disp.id }))
                                }
                                className={`flex-1 min-w-[140px] max-w-[230px] p-2.5 rounded-[11px] border text-left transition-all duration-200 ease-apple active:scale-[0.98] ${
                                  isFocus
                                    ? 'border-[#007AFF] dark:border-[#0A84FF] bg-[#007AFF]/[0.07] dark:bg-[#0A84FF]/[0.14]'
                                    : 'border-[var(--apple-border)] opacity-80 hover:opacity-100'
                                }`}
                                style={
                                  isFocus
                                    ? undefined
                                    : { backgroundColor: 'var(--apple-subtle-fill)' }
                                }
                              >
                                <div className="flex items-center justify-between mb-1.5">
                                  <span className="text-[12px] font-semibold flex items-center gap-1.5">
                                    {isFocus ? (
                                      <Monitor className="w-3.5 h-3.5 text-[#007AFF] dark:text-[#0A84FF]" />
                                    ) : (
                                      <MonitorOff className="w-3.5 h-3.5 text-[var(--apple-text-tertiary)]" />
                                    )}
                                    屏幕 {idx + 1}
                                    {disp.isPrimary ? '（主）' : ''}
                                  </span>
                                  <span
                                    className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${
                                      isFocus
                                        ? 'bg-[#007AFF] dark:bg-[#0A84FF] text-white'
                                        : 'bg-black/80 text-white/80'
                                    }`}
                                  >
                                    {isFocus ? '专注屏' : '将黑屏'}
                                  </span>
                                </div>
                                <div className="text-[10.5px] text-[var(--apple-text-tertiary)] font-mono">
                                  {physW} × {physH}
                                </div>
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                  <IndentedDivider />

                  {/* Unified Focus Backdrop Gallery (Warm Linen / Sage Mist / Aurora / Obsidian / Dim) */}
                  <div>
                    <GroupedSwitchRow
                      badgeColor="indigo"
                      icon={<Contrast className="w-3.5 h-3.5" />}
                      title="专注纯净背景幕布"
                      subtitle={
                        BACKDROP_STYLE_PRESETS.find((b) => b.id === cleanse.backdropStyle)
                          ? `${BACKDROP_STYLE_PRESETS.find((b) => b.id === cleanse.backdropStyle)!.name} · ${BACKDROP_STYLE_PRESETS.find((b) => b.id === cleanse.backdropStyle)!.description}`
                          : '统一替换杂乱壁纸与背后窗口，只清晰呈现当前唯一工作窗口'
                      }
                      checked={cleanse.enableSpotlight}
                      onChange={(v) => setCleanse((c) => ({ ...c, enableSpotlight: v }))}
                    />
                    {cleanse.enableSpotlight && (
                      <div className="pl-12 pr-3.5 pb-3.5 pt-0.5 space-y-2.5">
                        {/* 5 Visual Backdrop Swatch Cards */}
                        <div className="grid grid-cols-5 gap-2">
                          {BACKDROP_STYLE_PRESETS.map((preset) => {
                            const selected = cleanse.backdropStyle === preset.id
                            return (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() =>
                                  setCleanse((c) => ({ ...c, backdropStyle: preset.id }))
                                }
                                className="group flex flex-col items-center gap-1.5 text-center active:scale-95 transition-transform"
                              >
                                <div
                                  className={`w-full h-[46px] rounded-[9px] p-2 flex items-center justify-center relative overflow-hidden transition-all ${
                                    selected
                                      ? 'ring-2 ring-[#007AFF] dark:ring-[#0A84FF] ring-offset-2 ring-offset-[var(--apple-card)]'
                                      : 'border border-black/10 dark:border-white/15 opacity-85 group-hover:opacity-100'
                                  }`}
                                  style={getBackdropPreviewStyle(preset.id)}
                                >
                                  {/* Tiny simulated active work window floating cleanly inside backdrop */}
                                  <div
                                    className={`w-[58%] h-[68%] rounded-[3px] shadow-sm ${
                                      preset.id === 'warm-linen' || preset.id === 'sage-mist'
                                        ? 'bg-white border border-black/10'
                                        : 'bg-white/90'
                                    }`}
                                  />
                                </div>
                                <span
                                  className={`text-[11px] leading-none ${
                                    selected
                                      ? 'font-semibold text-[#007AFF] dark:text-[#0A84FF]'
                                      : 'font-medium text-[var(--apple-text-secondary)]'
                                  }`}
                                >
                                  {preset.name}
                                </span>
                              </button>
                            )
                          })}
                        </div>

                        {cleanse.backdropStyle === 'dim' && (
                          <div className="flex items-center justify-between pt-1">
                            <span className="text-[11.5px] text-[var(--apple-text-secondary)]">
                              半透明压暗浓度
                            </span>
                            <div className="w-[216px]">
                              <AppleSegmentedControl<string>
                                size="sm"
                                value={String(cleanse.spotlightDimOpacity)}
                                onChange={(val) =>
                                  setCleanse((c) => ({ ...c, spotlightDimOpacity: Number(val) }))
                                }
                                options={[
                                  { value: '0.35', label: '轻柔 35%' },
                                  { value: '0.52', label: '标准 52%' },
                                  { value: '0.72', label: '深暗 72%' }
                                ]}
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                  <IndentedDivider />

                  <GroupedSwitchRow
                    badgeColor="teal"
                    icon={<Layers className="w-3.5 h-3.5" />}
                    title="启动时收起无关窗口"
                    subtitle="最小化桌面其他已打开窗口，只留当前主线应用"
                    checked={cleanse.minimizeUnrelatedOnStart}
                    onChange={(v) => setCleanse((c) => ({ ...c, minimizeUnrelatedOnStart: v }))}
                  />
                  <IndentedDivider />

                  <GroupedSwitchRow
                    badgeColor="red"
                    icon={<BellOff className="w-3.5 h-3.5" />}
                    title="开启系统免打扰静默"
                    subtitle="静默系统横幅通知弹窗与提示音"
                    checked={cleanse.enableDoNotDisturb}
                    onChange={(v) => setCleanse((c) => ({ ...c, enableDoNotDisturb: v }))}
                  />
                  <IndentedDivider />

                  <GroupedSwitchRow
                    badgeColor="orange"
                    icon={<Shield className="w-3.5 h-3.5" />}
                    title="守护微信/飞书与娱乐软件"
                    subtitle="自动收起受控软件，悬浮胶囊提供 60 秒临时查看按钮"
                    checked={cleanse.guardDistractingApps}
                    onChange={(v) => setCleanse((c) => ({ ...c, guardDistractingApps: v }))}
                  />
                  <IndentedDivider />

                  <GroupedSwitchRow
                    badgeColor="indigo"
                    icon={<Globe className="w-3.5 h-3.5" />}
                    title="拦截浏览器娱乐网页标签页"
                    subtitle="无需装插件，打开 B站/知乎/微博/小红书/淘宝等页面时自动提醒并支持一键关页"
                    checked={cleanse.guardBrowserSites}
                    onChange={(v) => setCleanse((c) => ({ ...c, guardBrowserSites: v }))}
                  />
                  <IndentedDivider />

                  {/* Disclosure Row: Allowed Work Windows */}
                  <div>
                    <button
                      type="button"
                      onClick={() => {
                        const next = !whitelistExpanded
                        setWhitelistExpanded(next)
                        if (next) void refreshOpenApps()
                      }}
                      className="w-full px-3.5 py-2.5 flex items-center justify-between hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
                    >
                      <div className="flex items-center gap-2.5">
                        <AppleIconBadge color="gray" size="sm">
                          <AppWindow className="w-3.5 h-3.5" />
                        </AppleIconBadge>
                        <div className="text-left">
                          <div className="text-[13.5px] font-medium">保留的工作窗口</div>
                          <div className="text-[11.5px] text-[var(--apple-text-secondary)]">
                            {allowedProcesses.length === 0
                              ? '默认自动保留上一个活动工作窗口'
                              : `已指定保留 ${allowedProcesses.length} 个应用`}
                          </div>
                        </div>
                      </div>
                      <ChevronRight
                        className={`w-4 h-4 text-[var(--apple-text-tertiary)] transition-transform duration-200 ease-apple ${
                          whitelistExpanded ? 'rotate-90' : ''
                        }`}
                      />
                    </button>

                    {whitelistExpanded && (
                      <div
                        className="px-4 pb-3.5 pt-2 border-t space-y-2"
                        style={{ borderColor: 'var(--apple-border)' }}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-[11.5px] text-[var(--apple-text-secondary)]">
                            点选进入专注时不收起的应用（可不选）：
                          </span>
                          <button
                            type="button"
                            onClick={() => void refreshOpenApps()}
                            className="text-[11.5px] text-[#007AFF] dark:text-[#0A84FF] flex items-center gap-1 active:opacity-70"
                          >
                            <RefreshCw
                              className={`w-3 h-3 ${loadingApps ? 'animate-spin' : ''}`}
                            />
                            刷新
                          </button>
                        </div>

                        {runningApps.length === 0 ? (
                          <div className="text-[11.5px] text-[var(--apple-text-tertiary)] py-1">
                            未检测到其他已打开的桌面窗口。
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 flex-wrap max-h-20 overflow-y-auto">
                            {runningApps.map((app) => {
                              const selected = allowedProcesses.includes(app.processName)
                              return (
                                <button
                                  key={app.id}
                                  type="button"
                                  onClick={() => toggleAllowedProcess(app.processName)}
                                  title={app.title}
                                  className={`px-2.5 py-1 rounded-full text-[12px] flex items-center gap-1 transition-all active:scale-95 ${
                                    selected
                                      ? 'bg-[#007AFF] dark:bg-[#0A84FF] text-white font-medium shadow-sm'
                                      : 'text-[var(--apple-text-secondary)] hover:text-[var(--apple-text-primary)]'
                                  }`}
                                  style={
                                    selected
                                      ? undefined
                                      : { backgroundColor: 'var(--apple-subtle-fill)' }
                                  }
                                >
                                  {selected && <Check className="w-3 h-3" />}
                                  <span>{app.processName}</span>
                                </button>
                              )
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </section>

              {/* Primary Apple Action Button */}
              <div className="pt-1 pb-2">
                <button
                  type="button"
                  disabled={starting}
                  onClick={() => void handleStartFlow()}
                  className="w-full h-[44px] rounded-[12px] bg-[#007AFF] hover:bg-[#0071EB] dark:bg-[#0A84FF] dark:hover:bg-[#2090FF] active:scale-[0.985] text-white font-semibold text-[14.5px] shadow-[0_4px_14px_rgba(0,122,255,0.28),inset_0_0.5px_0_rgba(255,255,255,0.28)] transition-all duration-200 ease-apple flex items-center justify-center gap-2"
                >
                  <span>开始净空专注 · {durationMinutes} 分钟</span>
                </button>
              </div>
            </div>
          )}

          {activeTab === 'rules' && config && (
            <div
              key="rules"
              className="animate-sheet-in max-w-[640px] xl:max-w-[780px] mx-auto space-y-5"
            >
              <div className="flex items-end justify-between gap-4">
                <div>
                  <h1 className="text-[22px] font-semibold tracking-tight">受控与网页</h1>
                  <p className="text-[12.5px] text-[var(--apple-text-secondary)] mt-0.5">
                    管理专注期间自动收起的软件、浏览器娱乐网页词库与放行策略。
                  </p>
                </div>
              </div>

              <AppleSegmentedControl<RulesSubTab>
                value={rulesSubTab}
                onChange={(v) => setRulesSubTab(v)}
                options={[
                  { value: 'apps', label: '桌面软件名单' },
                  { value: 'sites', label: '浏览器娱乐网页词库' },
                  { value: 'prefs', label: '放行与冷静期参数' }
                ]}
              />

              {rulesSubTab === 'apps' && (
                <div className="space-y-4">
                  <section
                    className="rounded-[14px] border backdrop-blur-xl overflow-hidden"
                    style={{
                      backgroundColor: 'var(--apple-card)',
                      borderColor: 'var(--apple-border)'
                    }}
                  >
                    {config.guardedRules.map((rule, idx) => (
                      <React.Fragment key={rule.id}>
                        {idx > 0 && (
                          <div
                            className="ml-3.5 border-t"
                            style={{ borderColor: 'var(--apple-border)' }}
                          />
                        )}
                        <div className="px-3.5 py-2.5 flex items-center justify-between">
                          <div className="min-w-0 pr-3">
                            <div className="flex items-center gap-2">
                              <span className="text-[13.5px] font-medium truncate">
                                {rule.label}
                              </span>
                              <span
                                className={`text-[10.5px] px-2 py-0.5 rounded-full font-medium ${
                                  rule.category === 'im'
                                    ? 'bg-[#007AFF]/12 text-[#007AFF] dark:bg-[#0A84FF]/20 dark:text-[#409CFF]'
                                    : 'bg-[#FF9500]/14 text-[#CC7700] dark:bg-[#FF9F0A]/20 dark:text-[#FFB340]'
                                }`}
                              >
                                {rule.category === 'im' ? '支持60s临时查看' : '全程收起'}
                              </span>
                            </div>
                            <div className="text-[11.5px] text-[var(--apple-text-tertiary)] truncate">
                              {rule.keywords.join(' · ')}
                            </div>
                          </div>

                          <div className="flex items-center gap-2.5 shrink-0">
                            {rule.id.startsWith('custom_') && (
                              <button
                                type="button"
                                onClick={() => void removeCustomRule(rule.id)}
                                className="p-1 text-[var(--apple-text-tertiary)] hover:text-[#FF3B30] transition-colors"
                                title="移除"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <AppleSwitch
                              checked={rule.enabled}
                              onChange={() => void toggleRuleEnabled(rule.id)}
                            />
                          </div>
                        </div>
                      </React.Fragment>
                    ))}
                  </section>

                  <section
                    className="rounded-[14px] border p-3.5 backdrop-blur-xl space-y-2.5"
                    style={{
                      backgroundColor: 'var(--apple-card)',
                      borderColor: 'var(--apple-border)'
                    }}
                  >
                    <form onSubmit={handleAddRule} className="flex items-center gap-2">
                      <input
                        type="text"
                        placeholder="名称（如 网易云）"
                        value={newRuleLabel}
                        onChange={(e) => setNewRuleLabel(e.target.value)}
                        className="w-36 px-3 py-1.5 rounded-[9px] text-[12.5px] bg-transparent border focus:outline-none select-text"
                        style={{ borderColor: 'var(--apple-border)' }}
                      />
                      <input
                        type="text"
                        placeholder="进程关键词（如 cloudmusic）"
                        value={newRuleKeywords}
                        onChange={(e) => setNewRuleKeywords(e.target.value)}
                        className="flex-1 px-3 py-1.5 rounded-[9px] text-[12.5px] bg-transparent border focus:outline-none select-text"
                        style={{ borderColor: 'var(--apple-border)' }}
                      />
                      <select
                        value={newRuleCategory}
                        onChange={(e) =>
                          setNewRuleCategory(e.target.value as 'im' | 'entertainment')
                        }
                        className="px-2.5 py-1.5 rounded-[9px] text-[12.5px] bg-transparent border focus:outline-none"
                        style={{
                          borderColor: 'var(--apple-border)',
                          color: 'var(--apple-text-primary)'
                        }}
                      >
                        <option value="im" className="text-black">
                          支持临时查看
                        </option>
                        <option value="entertainment" className="text-black">
                          全程收起
                        </option>
                      </select>
                      <button
                        type="submit"
                        className="px-3 py-1.5 rounded-[9px] bg-[#007AFF] dark:bg-[#0A84FF] text-white text-[12.5px] font-medium flex items-center gap-1 active:scale-95 transition-transform shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        添加
                      </button>
                    </form>

                    {runningApps.length > 0 && (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[11px] text-[var(--apple-text-tertiary)]">
                          从当前运行软件快速加入:
                        </span>
                        {runningApps.map((app) => (
                          <button
                            key={app.id}
                            type="button"
                            onClick={() => void quickAddRunningAppToGuard(app)}
                            className="text-[11px] px-2 py-0.5 rounded-full text-[var(--apple-text-secondary)] hover:text-[var(--apple-text-primary)] active:scale-95 transition-all"
                            style={{ backgroundColor: 'var(--apple-subtle-fill)' }}
                          >
                            + {app.processName}
                          </button>
                        ))}
                      </div>
                    )}
                  </section>
                </div>
              )}

              {rulesSubTab === 'sites' && (
                <div className="space-y-4">
                  <section
                    className="rounded-[14px] border backdrop-blur-xl overflow-hidden"
                    style={{
                      backgroundColor: 'var(--apple-card)',
                      borderColor: 'var(--apple-border)'
                    }}
                  >
                    {config.browserSiteRules.map((site, idx) => (
                      <React.Fragment key={site.id}>
                        {idx > 0 && (
                          <div
                            className="ml-3.5 border-t"
                            style={{ borderColor: 'var(--apple-border)' }}
                          />
                        )}
                        <div className="px-3.5 py-2.5 flex items-center justify-between">
                          <div className="min-w-0 pr-3">
                            <div className="text-[13.5px] font-medium truncate">{site.label}</div>
                            <div className="text-[11.5px] text-[var(--apple-text-tertiary)] truncate">
                              标题匹配词：{site.keywords.join(' · ')}
                            </div>
                          </div>

                          <div className="flex items-center gap-2.5 shrink-0">
                            {site.id.startsWith('custom_site_') && (
                              <button
                                type="button"
                                onClick={() => void removeSiteRule(site.id)}
                                className="p-1 text-[var(--apple-text-tertiary)] hover:text-[#FF3B30] transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <AppleSwitch
                              checked={site.enabled}
                              onChange={() => void toggleSiteRuleEnabled(site.id)}
                            />
                          </div>
                        </div>
                      </React.Fragment>
                    ))}
                  </section>

                  <section
                    className="rounded-[14px] border p-3.5 backdrop-blur-xl"
                    style={{
                      backgroundColor: 'var(--apple-card)',
                      borderColor: 'var(--apple-border)'
                    }}
                  >
                    <form onSubmit={handleAddSiteRule} className="flex items-center gap-2">
                      <input
                        type="text"
                        placeholder="网站名称（如 掘金沸点）"
                        value={newSiteLabel}
                        onChange={(e) => setNewSiteLabel(e.target.value)}
                        className="w-44 px-3 py-1.5 rounded-[9px] text-[12.5px] bg-transparent border focus:outline-none select-text"
                        style={{ borderColor: 'var(--apple-border)' }}
                      />
                      <input
                        type="text"
                        placeholder="网页标题关键词，多个用逗号分隔"
                        value={newSiteKeywords}
                        onChange={(e) => setNewSiteKeywords(e.target.value)}
                        className="flex-1 px-3 py-1.5 rounded-[9px] text-[12.5px] bg-transparent border focus:outline-none select-text"
                        style={{ borderColor: 'var(--apple-border)' }}
                      />
                      <button
                        type="submit"
                        className="px-3 py-1.5 rounded-[9px] bg-[#007AFF] dark:bg-[#0A84FF] text-white text-[12.5px] font-medium flex items-center gap-1 active:scale-95 transition-transform shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        添加网页词
                      </button>
                    </form>
                  </section>
                </div>
              )}

              {rulesSubTab === 'prefs' && (
                <section
                  className="rounded-[14px] border backdrop-blur-xl overflow-hidden"
                  style={{
                    backgroundColor: 'var(--apple-card)',
                    borderColor: 'var(--apple-border)'
                  }}
                >
                  <div className="p-3.5 flex items-center justify-between">
                    <div>
                      <div className="text-[13.5px] font-medium">临时查看消息时长</div>
                      <div className="text-[11.5px] text-[var(--apple-text-secondary)]">
                        倒计时结束后自动重新隐藏微信/飞书与任务栏
                      </div>
                    </div>
                    <div className="w-[186px]">
                      <AppleSegmentedControl<number>
                        size="sm"
                        value={config.emergencyPeekSeconds}
                        onChange={(sec) => void persistConfig({ emergencyPeekSeconds: sec })}
                        options={[
                          { value: 30, label: '30 秒' },
                          { value: 60, label: '60 秒' },
                          { value: 120, label: '120 秒' }
                        ]}
                      />
                    </div>
                  </div>
                  <div
                    className="ml-3.5 border-t"
                    style={{ borderColor: 'var(--apple-border)' }}
                  />
                  <div className="p-3.5 flex items-center justify-between">
                    <div>
                      <div className="text-[13.5px] font-medium">每轮允许查看次数</div>
                      <div className="text-[11.5px] text-[var(--apple-text-secondary)]">
                        避免频繁查看消息打断深度专注
                      </div>
                    </div>
                    <div className="w-[186px]">
                      <AppleSegmentedControl<number>
                        size="sm"
                        value={config.maxPeeksPerSession}
                        onChange={(cnt) => void persistConfig({ maxPeeksPerSession: cnt })}
                        options={[
                          { value: 1, label: '1 次' },
                          { value: 3, label: '3 次' },
                          { value: 5, label: '5 次' }
                        ]}
                      />
                    </div>
                  </div>
                  <div
                    className="ml-3.5 border-t"
                    style={{ borderColor: 'var(--apple-border)' }}
                  />
                  <div className="p-3.5 flex items-center justify-between">
                    <div>
                      <div className="text-[13.5px] font-medium">提前退出冷静期</div>
                      <div className="text-[11.5px] text-[var(--apple-text-secondary)]">
                        提前结束专注前的呼吸确认等待时间
                      </div>
                    </div>
                    <div className="w-[186px]">
                      <AppleSegmentedControl<number>
                        size="sm"
                        value={config.cooldownSeconds}
                        onChange={(sec) => void persistConfig({ cooldownSeconds: sec })}
                        options={[
                          { value: 5, label: '5 秒' },
                          { value: 10, label: '10 秒' },
                          { value: 20, label: '20 秒' }
                        ]}
                      />
                    </div>
                  </div>
                </section>
              )}
            </div>
          )}

          {activeTab === 'dumps' && config && (
            <div
              key="dumps"
              className="animate-sheet-in max-w-[640px] xl:max-w-[780px] mx-auto space-y-5"
            >
              <div className="flex items-end justify-between">
                <div>
                  <h1 className="text-[22px] font-semibold tracking-tight">闪念暂存箱</h1>
                  <p className="text-[12.5px] text-[var(--apple-text-secondary)] mt-0.5">
                    专注时按下 <code className="font-mono">Alt + N</code>{' '}
                    将突然冒出的杂念封存于此，清空大脑内存，事后统一处理。
                  </p>
                </div>
                {config.brainDumps.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void window.flowAPI.clearBrainDumps()}
                    className="text-[12px] text-[#FF3B30] hover:underline"
                  >
                    清空全部
                  </button>
                )}
              </div>

              <section
                className="rounded-[14px] border p-3.5 backdrop-blur-xl"
                style={{
                  backgroundColor: 'var(--apple-card)',
                  borderColor: 'var(--apple-border)'
                }}
              >
                <form onSubmit={handleAddManualDump} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={manualDumpInput}
                    onChange={(e) => setManualDumpInput(e.target.value)}
                    placeholder="随时随手记下一件待办或杂念，稍后再做…"
                    className="flex-1 px-3 py-1.5 rounded-[9px] text-[13px] bg-transparent border focus:outline-none select-text"
                    style={{ borderColor: 'var(--apple-border)' }}
                  />
                  <button
                    type="submit"
                    className="px-3.5 py-1.5 rounded-[9px] bg-[#007AFF] dark:bg-[#0A84FF] text-white text-[12.5px] font-medium active:scale-95 transition-transform"
                  >
                    暂存
                  </button>
                </form>
              </section>

              <section
                className="rounded-[14px] border backdrop-blur-xl overflow-hidden"
                style={{
                  backgroundColor: 'var(--apple-card)',
                  borderColor: 'var(--apple-border)'
                }}
              >
                {config.brainDumps.length === 0 ? (
                  <div className="py-14 text-center text-[13px] text-[var(--apple-text-tertiary)]">
                    暂存箱为空 · 专注时按 Alt+N 可秒速记录杂念
                  </div>
                ) : (
                  <div className="max-h-[400px] overflow-y-auto">
                    {config.brainDumps.map((item, idx) => (
                      <React.Fragment key={item.id}>
                        {idx > 0 && (
                          <div
                            className="ml-4 border-t"
                            style={{ borderColor: 'var(--apple-border)' }}
                          />
                        )}
                        <div className="px-4 py-3 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-[13.5px] font-medium">{item.text}</div>
                            <div className="text-[11px] text-[var(--apple-text-tertiary)] mt-0.5">
                              记录于专注「{item.taskContext}」期间 ·{' '}
                              {new Date(item.createdAt).toLocaleString('zh-CN', {
                                month: 'numeric',
                                day: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit'
                              })}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => void promoteDumpToTask(item.id, item.text)}
                              className="px-2.5 py-1 rounded-full text-[11.5px] font-medium bg-[#007AFF]/12 text-[#007AFF] dark:bg-[#0A84FF]/20 dark:text-[#409CFF] flex items-center gap-1 active:scale-95 transition-transform"
                              title="转为下一轮唯一专注目标"
                            >
                              <span>去专注做它</span>
                              <ArrowRight className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void window.flowAPI.deleteBrainDump(item.id)}
                              className="p-1.5 rounded-full text-[var(--apple-text-tertiary)] hover:text-[#34C759] transition-colors"
                              title="已处理完成，移除"
                            >
                              <Check className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      </React.Fragment>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {activeTab === 'history' && (
            <div
              key="history"
              className="animate-sheet-in max-w-[640px] xl:max-w-[780px] mx-auto space-y-5"
            >
              <div>
                <h1 className="text-[22px] font-semibold tracking-tight">专注记录</h1>
                <p className="text-[12.5px] text-[var(--apple-text-secondary)] mt-0.5">
                  每一次深度专注，都会为你点亮今天的时间格子。
                </p>
              </div>

              <div className="grid grid-cols-4 gap-3">
                <MetricCard
                  label="今日专注"
                  value={String(stats.todayMinutes)}
                  unit="分钟"
                  accent="#007AFF"
                />
                <MetricCard
                  label="连续专注"
                  value={String(stats.currentStreak)}
                  unit="天"
                  accent="#34C759"
                />
                <MetricCard
                  label="累计完成"
                  value={String(stats.totalCompleted)}
                  unit="轮"
                  accent="#5856D6"
                />
                <MetricCard
                  label="拦截分心"
                  value={String(stats.totalIntercepts)}
                  unit="次"
                  accent="#FF9500"
                />
              </div>

              {/* GitHub-Style Focus Contribution Heatmap */}
              <FocusHeatmap
                history={history}
                isDark={themeState.effectiveDark}
                selectedDateKey={selectedHistoryDate}
                onSelectDateKey={setSelectedHistoryDate}
              />

              <section
                className="rounded-[14px] border backdrop-blur-xl overflow-hidden"
                style={{
                  backgroundColor: 'var(--apple-card)',
                  borderColor: 'var(--apple-border)'
                }}
              >
                {selectedHistoryDate && (
                  <div
                    className="px-4 py-2.5 border-b flex items-center justify-between text-[12px]"
                    style={{ borderColor: 'var(--apple-border)' }}
                  >
                    <span className="font-medium text-[var(--apple-text-secondary)]">
                      正在查看{' '}
                      <strong className="text-[var(--apple-text-primary)]">
                        {selectedHistoryDate}
                      </strong>{' '}
                      的专注记录（共 {filteredHistory.length} 条）
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedHistoryDate(null)}
                      className="text-[#007AFF] dark:text-[#0A84FF] font-medium hover:underline"
                    >
                      查看全部记录
                    </button>
                  </div>
                )}

                {filteredHistory.length === 0 ? (
                  <div className="py-12 text-center text-[13px] text-[var(--apple-text-tertiary)]">
                    {selectedHistoryDate ? '当天暂无专注记录' : '尚无专注记录'}
                  </div>
                ) : (
                  <div className="max-h-[340px] overflow-y-auto">
                    {filteredHistory.map((item, idx) => (
                      <React.Fragment key={item.id}>
                        {idx > 0 && (
                          <div
                            className="ml-4 border-t"
                            style={{ borderColor: 'var(--apple-border)' }}
                          />
                        )}
                        <div className="px-4 py-3 flex items-center justify-between">
                          <div className="min-w-0 pr-3">
                            <div className="flex items-center gap-2">
                              <span className="text-[13.5px] font-medium truncate">
                                {item.taskTitle}
                              </span>
                              <span
                                className={`text-[10.5px] px-2 py-0.5 rounded-full font-medium ${
                                  item.completed
                                    ? 'bg-[#34C759]/14 text-[#248A3D] dark:bg-[#30D158]/20 dark:text-[#30D158]'
                                    : 'text-[var(--apple-text-tertiary)]'
                                }`}
                                style={
                                  item.completed
                                    ? undefined
                                    : { backgroundColor: 'var(--apple-subtle-fill)' }
                                }
                              >
                                {item.completed ? '已完成' : '提前结束'}
                              </span>
                            </div>
                            <div className="text-[11.5px] text-[var(--apple-text-secondary)] mt-0.5">
                              {new Date(item.startedAt).toLocaleString('zh-CN', {
                                month: 'numeric',
                                day: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit'
                              })}{' '}
                              · 专注 {Math.max(1, Math.round(item.actualSeconds / 60))} 分钟
                            </div>
                          </div>

                          <div className="text-right text-[11.5px] text-[var(--apple-text-secondary)] shrink-0">
                            <div>拦截 {item.interceptCount} 次</div>
                            {item.peekCount > 0 && (
                              <div className="text-[var(--apple-text-tertiary)]">
                                查看 {item.peekCount} 次
                              </div>
                            )}
                          </div>
                        </div>
                      </React.Fragment>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}
        </main>
      </div>
    </div>
  )
}

function SidebarItem(props: {
  active: boolean
  onClick: () => void
  badgeColor: 'blue' | 'indigo' | 'green' | 'orange'
  icon: React.ReactNode
  label: string
  trailing?: string
}): React.JSX.Element {
  return (
    <button
      type="button"
      onClick={props.onClick}
      className={`w-full px-2.5 py-1.5 rounded-[9px] flex items-center justify-between transition-colors duration-150 ${
        props.active
          ? 'bg-black/[0.07] dark:bg-white/[0.11] font-semibold'
          : 'hover:bg-black/[0.035] dark:hover:bg-white/[0.05] font-medium text-[var(--apple-text-secondary)] hover:text-[var(--apple-text-primary)]'
      }`}
    >
      <div className="flex items-center gap-2.5">
        <AppleIconBadge color={props.badgeColor} size="sm">
          {props.icon}
        </AppleIconBadge>
        <span className="text-[13px]">{props.label}</span>
      </div>
      {props.trailing && (
        <span className="text-[11px] font-medium px-1.5 py-0.2 rounded-full bg-black/[0.05] dark:bg-white/[0.08] text-[var(--apple-text-secondary)]">
          {props.trailing}
        </span>
      )}
    </button>
  )
}

function IndentedDivider(): React.JSX.Element {
  return <div className="ml-12 border-t" style={{ borderColor: 'var(--apple-border)' }} />
}

function GroupedSwitchRow(props: {
  badgeColor: 'blue' | 'red' | 'teal' | 'orange' | 'indigo' | 'green'
  icon: React.ReactNode
  title: string
  subtitle: string
  checked: boolean
  onChange: (next: boolean) => void
}): React.JSX.Element {
  return (
    <div
      onClick={() => props.onChange(!props.checked)}
      className="px-3.5 py-2.5 flex items-center justify-between cursor-pointer hover:bg-black/[0.015] dark:hover:bg-white/[0.02] transition-colors"
    >
      <div className="flex items-center gap-2.5 pr-3">
        <AppleIconBadge color={props.badgeColor} size="sm">
          {props.icon}
        </AppleIconBadge>
        <div>
          <div className="text-[13.5px] font-medium leading-snug">{props.title}</div>
          <div className="text-[11.5px] text-[var(--apple-text-secondary)]">{props.subtitle}</div>
        </div>
      </div>
      <AppleSwitch checked={props.checked} onChange={props.onChange} />
    </div>
  )
}

function getBackdropPreviewStyle(id: BackdropStyleId): React.CSSProperties {
  switch (id) {
    case 'warm-linen':
      return { background: 'linear-gradient(135deg, #F2EFE9 0%, #E5DFD5 100%)' }
    case 'sage-mist':
      return { background: 'linear-gradient(135deg, #CEDBD3 0%, #B3C6BB 100%)' }
    case 'apple-aurora':
      return {
        background:
          'radial-gradient(circle at 20% 20%, #274D7A 0%, transparent 55%), linear-gradient(135deg, #0D1524 0%, #15213B 100%)'
      }
    case 'zen-obsidian':
      return { background: 'radial-gradient(circle at 50% 40%, #21242D 0%, #0B0C0F 100%)' }
    case 'dim':
      return {
        background:
          'repeating-linear-gradient(45deg, rgba(120,120,128,0.18) 0 4px, rgba(20,22,28,0.58) 4px 8px)'
      }
  }
}

function SoundPresetIcon(props: {
  id: AmbientSoundId
  className?: string
}): React.JSX.Element {
  const cls = props.className || 'w-3.5 h-3.5'
  switch (props.id) {
    case 'window-rain':
      return <CloudRain className={cls} />
    case 'white-noise':
      return <AudioLines className={cls} />
    case 'ocean-waves':
      return <Waves className={cls} />
    case 'forest-wind':
      return <Wind className={cls} />
    case 'fireplace':
      return <Flame className={cls} />
  }
}

function MetricCard(props: {
  label: string
  value: string
  unit: string
  accent: string
}): React.JSX.Element {
  return (
    <div
      className="rounded-[14px] border p-4 backdrop-blur-xl"
      style={{
        backgroundColor: 'var(--apple-card)',
        borderColor: 'var(--apple-border)'
      }}
    >
      <div className="text-[12px] font-medium text-[var(--apple-text-secondary)]">
        {props.label}
      </div>
      <div className="mt-1.5 flex items-baseline gap-1">
        <span
          className="text-[26px] font-semibold tracking-tight tabular-nums"
          style={{ color: props.accent }}
        >
          {props.value}
        </span>
        <span className="text-[12px] text-[var(--apple-text-secondary)]">{props.unit}</span>
      </div>
    </div>
  )
}
