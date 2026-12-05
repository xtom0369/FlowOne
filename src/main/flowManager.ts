import { EventEmitter } from 'events'
import {
  AmbientSoundId,
  BackdropStyleId,
  BrainDumpItem,
  BrowserInterceptAlert,
  FlowLiveState,
  FlowSessionRecord,
  RunningAppInfo,
  StartFlowPayload,
  SystemCleanseOptions,
  SystemStatusSnapshot,
  WindowRect
} from '@shared/types'
import { PlatformController } from './platform/types'
import { AppStore } from './store'

const BROWSER_PROCESS_NAMES = new Set([
  'chrome',
  'msedge',
  'firefox',
  'brave',
  'arc',
  'vivaldi',
  'opera',
  'safari',
  'google chrome',
  'microsoft edge',
  '360se',
  '360chrome',
  'qqbrowser',
  'sogouexplorer',
  'quark',
  'doubao'
])

export class FlowManager extends EventEmitter {
  private state: FlowLiveState
  private tickTimer: NodeJS.Timeout | null = null
  private guardTimer: NodeJS.Timeout | null = null
  private idleTrackTimer: NodeJS.Timeout | null = null
  private activeCleanse: SystemCleanseOptions | null = null
  private systemSnapshot: SystemStatusSnapshot | null = null
  private lastExternalProcess: string | null = null
  private prePeekProcess: string | null = null
  private guardBusy = false

  // Context switch frequency & browser site guard tracking
  private lastTrackedWindowKey: string | null = null
  private recentSwitchTimes: number[] = []
  private sessionAllowedPageTitles = new Set<string>()
  private lastBrowserAlertAt = 0
  private lastFocusRawRects: WindowRect[] = []
  private lastFocusMaximized = false

  constructor(
    private readonly platform: PlatformController,
    private readonly store: AppStore
  ) {
    super()
    const cfg = this.store.getConfig()
    this.state = this.createIdleState(cfg.defaultDurationMinutes, cfg.exitLockMode)
  }

  private createIdleState(
    durationMinutes: number,
    exitLockMode: FlowLiveState['exitLockMode']
  ): FlowLiveState {
    const cfg = this.store.getConfig()
    return {
      phase: 'idle',
      sessionId: null,
      taskTitle: '',
      totalSeconds: durationMinutes * 60,
      remainingSeconds: durationMinutes * 60,
      isOvertime: false,
      overtimeSeconds: 0,
      exitLockMode,
      cooldownSeconds: cfg.cooldownSeconds,
      peekRemainingSeconds: 0,
      peekUsedCount: 0,
      maxPeeksPerSession: cfg.maxPeeksPerSession,
      interceptCount: 0,
      lastInterceptedApp: null,
      lastInterceptedAt: null,
      frequentSwitchAlertAt: null,
      whiteNoiseActive: cfg.cleanse.whiteNoiseEnabled,
      whiteNoiseSound: cfg.cleanse.whiteNoiseSound,
      whiteNoiseVolume: cfg.cleanse.whiteNoiseVolume,
      spotlightActive: cfg.cleanse.enableSpotlight,
      backdropStyle: cfg.cleanse.backdropStyle,
      spotlightDimOpacity: cfg.cleanse.spotlightDimOpacity,
      blackoutOtherDisplays: cfg.cleanse.blackoutOtherDisplays,
      focusDisplayId: cfg.cleanse.focusDisplayId,
      sessionBrainDumps: [],
      activeAllowedApps: [],
      startedAt: null
    }
  }

  async initialize(): Promise<void> {
    await this.platform.init()

    const leftover = this.store.loadSystemSnapshot()
    if (leftover) {
      try {
        await this.platform.restoreFromSnapshot(leftover)
      } catch (err) {
        console.warn('[FlowManager] Failed restoring leftover snapshot:', err)
      } finally {
        this.store.clearSystemSnapshot()
      }
    }

    this.idleTrackTimer = setInterval(async () => {
      if (this.state.phase !== 'idle') return
      try {
        const fg = await this.platform.getForegroundApp()
        if (!fg || fg.pid === process.pid) return
        if (!this.matchesGuardedKeywords(fg.processName, fg.title)) {
          this.lastExternalProcess = fg.processName
        }
      } catch {
        // ignore
      }
    }, 2000)
  }

  getState(): FlowLiveState {
    return {
      ...this.state,
      sessionBrainDumps: [...this.state.sessionBrainDumps]
    }
  }

  async listOpenApps(): Promise<RunningAppInfo[]> {
    return this.platform.listRunningApps(process.pid)
  }

  private getEnabledKeywords(onlyIm = false): string[] {
    const cfg = this.store.getConfig()
    const rules = cfg.guardedRules.filter((r) => r.enabled && (!onlyIm || r.category === 'im'))
    const out = new Set<string>()
    for (const r of rules) {
      for (const kw of r.keywords) {
        if (kw.trim()) out.add(kw.trim())
      }
    }
    return Array.from(out)
  }

  private matchesGuardedKeywords(processName: string, title: string): boolean {
    const keywords = this.getEnabledKeywords(false)
    const pLower = processName.toLowerCase()
    const tLower = (title || '').toLowerCase()
    return keywords.some((kw) => {
      const k = kw.toLowerCase()
      if (pLower === k || pLower.includes(k)) return true
      if (k.length >= 2 && tLower.includes(k)) return true
      return false
    })
  }

  private matchBrowserDistraction(
    processName: string,
    pageTitle: string
  ): { label: string } | null {
    if (!pageTitle) return null
    const pLower = processName.toLowerCase()
    if (!BROWSER_PROCESS_NAMES.has(pLower)) return null
    if (this.sessionAllowedPageTitles.has(pageTitle)) return null

    const cfg = this.store.getConfig()
    const tLower = pageTitle.toLowerCase()
    for (const rule of cfg.browserSiteRules) {
      if (!rule.enabled) continue
      for (const kw of rule.keywords) {
        const k = kw.trim().toLowerCase()
        if (k && tLower.includes(k)) {
          return { label: rule.label }
        }
      }
    }
    return null
  }

  private emitState(): void {
    this.emit('state-changed', this.getState())
  }

  private emitSpotlight(): void {
    const shouldShow =
      this.state.phase === 'flowing' && Boolean(this.state.spotlightActive)
    this.emit('spotlight-changed', {
      enabled: shouldShow,
      style: this.state.backdropStyle,
      dimOpacity: this.state.spotlightDimOpacity,
      rawRects: this.lastFocusRawRects,
      isMaximized: this.lastFocusMaximized,
      focusDisplayId: this.state.focusDisplayId
    })
    this.emit('blackout-changed', {
      enabled: this.state.phase === 'flowing' && Boolean(this.state.blackoutOtherDisplays),
      focusDisplayId: this.state.focusDisplayId
    })
  }

  async startFlow(payload: StartFlowPayload): Promise<FlowLiveState> {
    if (this.state.phase === 'flowing' || this.state.phase === 'peeking') {
      return this.getState()
    }

    const cfg = this.store.getConfig()
    const cleanTitle = payload.taskTitle.trim() || '专注当前唯一任务'
    const durationMinutes = Math.max(1, Math.min(300, Math.round(payload.durationMinutes)))
    const totalSeconds = durationMinutes * 60

    this.store.saveConfig({
      defaultDurationMinutes: durationMinutes,
      exitLockMode: payload.exitLockMode,
      cleanse: payload.cleanse,
      allowedProcesses: payload.allowedProcesses
    })
    this.store.addRecentTask(cleanTitle)

    let effectiveAllowed = [...payload.allowedProcesses]
    if (effectiveAllowed.length === 0 && this.lastExternalProcess) {
      effectiveAllowed = [this.lastExternalProcess]
    }

    this.activeCleanse = { ...payload.cleanse }
    this.sessionAllowedPageTitles.clear()
    this.recentSwitchTimes = []
    this.lastTrackedWindowKey = null
    this.lastFocusRawRects = []
    this.lastFocusMaximized = false

    const snapshot: SystemStatusSnapshot = {
      platform: this.platform.platformName,
      capturedAt: new Date().toISOString()
    }

    try {
      if (payload.cleanse.autoHideTaskbar) {
        snapshot.taskbarWasAutoHide = await this.platform.getTaskbarAutoHide()
        snapshot.taskbarDeepHidden = true
      }
      if (payload.cleanse.hideDesktopIcons) {
        snapshot.desktopIconsWereVisible = await this.platform.getDesktopIconsVisible()
      }
      if (payload.cleanse.enableDoNotDisturb) {
        snapshot.dndPreviousState = await this.platform.enableDoNotDisturb()
      }

      // Persist snapshot BEFORE modifying taskbar/icons so even sudden power loss recovers cleanly
      this.systemSnapshot = snapshot
      this.store.saveSystemSnapshot(snapshot)

      if (payload.cleanse.autoHideTaskbar) {
        await this.platform.setTaskbarAutoHide(true, true)
      }
      if (payload.cleanse.hideDesktopIcons) {
        await this.platform.setDesktopIconsVisible(false)
      }

      if (payload.cleanse.minimizeUnrelatedOnStart) {
        await this.platform.minimizeUnrelatedWindows(effectiveAllowed, process.pid)
      } else if (payload.cleanse.guardDistractingApps) {
        const keywords = this.getEnabledKeywords(false)
        await this.platform.minimizeGuardedApps(keywords, process.pid, effectiveAllowed)
      }

      if (effectiveAllowed.length > 0) {
        await this.platform.focusWorkApp(effectiveAllowed)
      }
    } catch (err) {
      console.error('[FlowManager] Error applying system cleanse:', err)
    }

    this.state = {
      phase: 'flowing',
      sessionId: `flow_${Date.now()}`,
      taskTitle: cleanTitle,
      totalSeconds,
      remainingSeconds: totalSeconds,
      isOvertime: false,
      overtimeSeconds: 0,
      exitLockMode: payload.exitLockMode,
      cooldownSeconds: cfg.cooldownSeconds,
      peekRemainingSeconds: 0,
      peekUsedCount: 0,
      maxPeeksPerSession: cfg.maxPeeksPerSession,
      interceptCount: 0,
      lastInterceptedApp: null,
      lastInterceptedAt: null,
      frequentSwitchAlertAt: null,
      whiteNoiseActive: payload.cleanse.whiteNoiseEnabled,
      whiteNoiseSound: payload.cleanse.whiteNoiseSound,
      whiteNoiseVolume: payload.cleanse.whiteNoiseVolume,
      spotlightActive: payload.cleanse.enableSpotlight,
      backdropStyle: payload.cleanse.backdropStyle,
      spotlightDimOpacity: payload.cleanse.spotlightDimOpacity,
      blackoutOtherDisplays: payload.cleanse.blackoutOtherDisplays,
      focusDisplayId: payload.cleanse.focusDisplayId,
      sessionBrainDumps: [],
      activeAllowedApps: effectiveAllowed,
      startedAt: Date.now()
    }

    this.startTimers()
    this.emit('flow-started', this.getState())
    this.emitState()
    this.emitSpotlight()
    return this.getState()
  }

  private startTimers(): void {
    this.clearTimers()

    this.tickTimer = setInterval(() => {
      if (this.state.phase !== 'flowing' && this.state.phase !== 'peeking') return

      if (this.state.phase === 'peeking') {
        if (this.state.peekRemainingSeconds > 1) {
          this.state.peekRemainingSeconds -= 1
        } else {
          void this.finishEmergencyPeek()
        }
      }

      if (this.state.isOvertime) {
        this.state.overtimeSeconds += 1
        this.emitState()
        return
      }

      if (this.state.remainingSeconds > 1) {
        this.state.remainingSeconds -= 1
        this.emitState()
      } else {
        this.state.remainingSeconds = 0
        if (this.activeCleanse?.overtimeFlow) {
          this.state.isOvertime = true
          this.state.overtimeSeconds = 1
          this.emit('overtime-started', this.getState())
          this.emitState()
        } else {
          void this.completeSession()
        }
      }
    }, 1000)

    this.guardTimer = setInterval(() => {
      void this.runWindowGuardTick()
    }, 550)
  }

  private async runWindowGuardTick(): Promise<void> {
    if (this.guardBusy) return
    if (this.state.phase !== 'flowing') return

    this.guardBusy = true
    try {
      const fg = await this.platform.getForegroundApp()

      if (fg && fg.pid !== process.pid) {
        this.lastExternalProcess = fg.processName

        // 1. Update Spotlight / Unified Backdrop Active Window Cutout Bounds
        if (fg.rect && fg.rect.width > 40 && fg.rect.height > 40) {
          const rects: WindowRect[] = [fg.rect]
          if (fg.ownerRect && fg.ownerRect.width > 40 && fg.ownerRect.height > 40) {
            rects.push(fg.ownerRect)
          }
          this.lastFocusRawRects = rects
          this.lastFocusMaximized = Boolean(fg.isMaximized)
          if (this.state.spotlightActive) {
            this.emitSpotlight()
          }
        }

        // 2. Context-switch frequency detection (10+ window switches within 30s)
        const winKey = `${fg.processName}:${fg.hwnd || fg.title}`
        if (this.lastTrackedWindowKey && this.lastTrackedWindowKey !== winKey) {
          const now = Date.now()
          this.recentSwitchTimes.push(now)
          this.recentSwitchTimes = this.recentSwitchTimes.filter((t) => now - t <= 30000)
          if (
            this.recentSwitchTimes.length >= 10 &&
            (!this.state.frequentSwitchAlertAt || now - this.state.frequentSwitchAlertAt > 60000)
          ) {
            this.state.frequentSwitchAlertAt = now
            this.recentSwitchTimes = []
            this.emitState()
          }
        }
        this.lastTrackedWindowKey = winKey

        // 3. Browser Entertainment Site Title Sniffing
        if (this.activeCleanse?.guardBrowserSites && fg.title) {
          const matchedSite = this.matchBrowserDistraction(fg.processName, fg.title)
          if (matchedSite) {
            const now = Date.now()
            if (now - this.lastBrowserAlertAt > 3500) {
              this.lastBrowserAlertAt = now
              this.state.interceptCount += 1
              this.state.lastInterceptedApp = matchedSite.label
              this.state.lastInterceptedAt = now
              this.emitState()

              const alert: BrowserInterceptAlert = {
                matchedRuleLabel: matchedSite.label,
                pageTitle: fg.title,
                processName: fg.processName,
                hwnd: fg.hwnd
              }
              this.emit('browser-intercept', alert)
            }
          }
        }
      }

      // 4. App Process Blacklist Guard (strictly skips explicitly allowed work processes)
      if (this.activeCleanse?.guardDistractingApps) {
        const keywords = this.getEnabledKeywords(false)
        if (keywords.length > 0) {
          const allowedSet = new Set(this.state.activeAllowedApps.map((s) => s.toLowerCase()))
          const activeKeywords = keywords.filter((k) => !allowedSet.has(k.toLowerCase()))
          if (activeKeywords.length > 0) {
            const minimizedNow = await this.platform.minimizeGuardedApps(
              activeKeywords,
              process.pid,
              this.state.activeAllowedApps
            )
            if (minimizedNow.length > 0) {
              this.state.interceptCount += minimizedNow.length
              this.state.lastInterceptedApp = minimizedNow[0]
              this.state.lastInterceptedAt = Date.now()
              if (this.state.activeAllowedApps.length > 0) {
                await this.platform.focusWorkApp(this.state.activeAllowedApps)
              }
              this.emitState()
            }
          }
        }
      }
    } catch {
      // ignore transient OS query error
    } finally {
      this.guardBusy = false
    }
  }

  async handleBrowserInterceptAction(
    action: 'close-tab' | 'allow-page',
    alert: BrowserInterceptAlert
  ): Promise<void> {
    if (action === 'allow-page') {
      if (alert.pageTitle) {
        this.sessionAllowedPageTitles.add(alert.pageTitle)
      }
      return
    }
    try {
      await this.platform.closeActiveBrowserTab(alert.hwnd)
    } catch (err) {
      console.warn('[FlowManager] closeActiveBrowserTab failed:', err)
    }
  }

  async captureBrainDump(text: string): Promise<BrainDumpItem | null> {
    const trimmed = text.trim()
    if (!trimmed) return null
    const context = this.state.taskTitle || '日常闪念'
    const item = this.store.addBrainDump(trimmed, context)
    if (this.state.phase === 'flowing' || this.state.phase === 'peeking') {
      this.state.sessionBrainDumps = [item, ...this.state.sessionBrainDumps]
      this.emitState()
    }
    if (this.lastExternalProcess) {
      await this.platform.focusWorkApp([this.lastExternalProcess])
    }
    return item
  }

  extendFlowMinutes(minutes: number): FlowLiveState {
    if (this.state.phase !== 'flowing' && this.state.phase !== 'peeking') {
      return this.getState()
    }
    const addSec = Math.max(60, Math.round(minutes * 60))
    this.state.totalSeconds += addSec
    if (this.state.isOvertime) {
      this.state.isOvertime = false
      this.state.overtimeSeconds = 0
      this.state.remainingSeconds = addSec
    } else {
      this.state.remainingSeconds += addSec
    }
    this.emitState()
    return this.getState()
  }

  toggleWhiteNoise(enable?: boolean): FlowLiveState {
    const next = typeof enable === 'boolean' ? enable : !this.state.whiteNoiseActive
    this.state.whiteNoiseActive = next
    const cfg = this.store.getConfig()
    this.store.saveConfig({
      cleanse: { ...cfg.cleanse, whiteNoiseEnabled: next }
    })
    this.emitState()
    return this.getState()
  }

  setWhiteNoiseSound(sound: AmbientSoundId): FlowLiveState {
    this.state.whiteNoiseSound = sound
    this.state.whiteNoiseActive = true
    const cfg = this.store.getConfig()
    this.store.saveConfig({
      cleanse: { ...cfg.cleanse, whiteNoiseSound: sound, whiteNoiseEnabled: true }
    })
    this.emitState()
    return this.getState()
  }

  setWhiteNoiseVolume(volume: number): FlowLiveState {
    const clamped = Math.max(0.05, Math.min(1, Number(volume) || 0.55))
    this.state.whiteNoiseVolume = clamped
    const cfg = this.store.getConfig()
    this.store.saveConfig({
      cleanse: { ...cfg.cleanse, whiteNoiseVolume: clamped }
    })
    this.emitState()
    return this.getState()
  }

  toggleSpotlight(enable?: boolean): FlowLiveState {
    const next = typeof enable === 'boolean' ? enable : !this.state.spotlightActive
    this.state.spotlightActive = next
    const cfg = this.store.getConfig()
    this.store.saveConfig({
      cleanse: { ...cfg.cleanse, enableSpotlight: next }
    })
    this.emitState()
    this.emitSpotlight()
    return this.getState()
  }

  setBackdropStyle(style: BackdropStyleId): FlowLiveState {
    this.state.backdropStyle = style
    this.state.spotlightActive = true
    const cfg = this.store.getConfig()
    this.store.saveConfig({
      cleanse: { ...cfg.cleanse, backdropStyle: style, enableSpotlight: true }
    })
    this.emitState()
    this.emitSpotlight()
    return this.getState()
  }

  toggleBlackoutOtherDisplays(enable?: boolean): FlowLiveState {
    const next = typeof enable === 'boolean' ? enable : !this.state.blackoutOtherDisplays
    this.state.blackoutOtherDisplays = next
    const cfg = this.store.getConfig()
    this.store.saveConfig({
      cleanse: { ...cfg.cleanse, blackoutOtherDisplays: next }
    })
    this.emitState()
    this.emitSpotlight()
    return this.getState()
  }

  async triggerEmergencyPeek(): Promise<{ ok: boolean; reason?: string }> {
    if (this.state.phase !== 'flowing') {
      return { ok: false, reason: '当前未处于专注守护状态' }
    }
    if (this.state.peekUsedCount >= this.state.maxPeeksPerSession) {
      return {
        ok: false,
        reason: `本轮临时查看次数已达上限（${this.state.maxPeeksPerSession} 次）`
      }
    }

    const cfg = this.store.getConfig()
    try {
      const fg = await this.platform.getForegroundApp()
      if (fg && fg.pid !== process.pid) {
        this.prePeekProcess = fg.processName
      }
    } catch {
      // ignore
    }

    this.state.phase = 'peeking'
    this.state.peekRemainingSeconds = cfg.emergencyPeekSeconds
    this.state.peekUsedCount += 1
    this.emitState()
    this.emitSpotlight()

    try {
      // Temporarily unhide taskbar during 60s peek so tray/taskbar IM icons are accessible
      if (this.activeCleanse?.autoHideTaskbar) {
        await this.platform.setTaskbarAutoHide(false, false)
      }
      const imKeywords = this.getEnabledKeywords(true)
      await this.platform.restoreGuardedApps(imKeywords)
    } catch (err) {
      console.warn('[FlowManager] restoreGuardedApps failed:', err)
    }

    return { ok: true }
  }

  async finishEmergencyPeek(): Promise<void> {
    if (this.state.phase !== 'peeking') return

    this.state.phase = 'flowing'
    this.state.peekRemainingSeconds = 0
    this.emitState()
    this.emitSpotlight()

    try {
      const keywords = this.getEnabledKeywords(false)
      await this.platform.minimizeGuardedApps(keywords, process.pid, this.state.activeAllowedApps)
      if (this.activeCleanse?.autoHideTaskbar) {
        await this.platform.setTaskbarAutoHide(true, true)
      }
      const targetFocus = this.prePeekProcess
        ? [this.prePeekProcess]
        : this.state.activeAllowedApps
      if (targetFocus.length > 0) {
        await this.platform.focusWorkApp(targetFocus)
      }
    } catch (err) {
      console.warn('[FlowManager] Error re-minimizing after peek:', err)
    } finally {
      this.prePeekProcess = null
    }
  }

  async stopFlow(options: { completedGoal?: boolean; forceBypass?: boolean } = {}): Promise<{
    ok: boolean
    reason?: string
  }> {
    if (this.state.phase === 'idle' || this.state.phase === 'completed') {
      this.resetToIdle()
      return { ok: true }
    }

    if (this.isHardcoreLocked() && !options.forceBypass) {
      return {
        ok: false,
        reason: '当前处于「严格锁定」模式，倒计时结束前无法提前退出'
      }
    }

    const isDone = Boolean(options.completedGoal) || this.state.isOvertime
    await this.recordAndRestore(isDone)

    if (isDone) {
      this.state.phase = 'completed'
      this.state.remainingSeconds = 0
      this.state.peekRemainingSeconds = 0
      this.emitSpotlight()
      this.emit('flow-completed', this.getState())
      this.emitState()
    } else {
      this.resetToIdle()
      this.emit('flow-ended', { completed: false })
    }
    return { ok: true }
  }

  private async completeSession(): Promise<void> {
    await this.recordAndRestore(true)
    this.state.phase = 'completed'
    this.state.remainingSeconds = 0
    this.state.peekRemainingSeconds = 0
    this.emitSpotlight()
    this.emit('flow-completed', this.getState())
    this.emitState()
  }

  acknowledgeCompletion(): void {
    this.resetToIdle()
  }

  private async recordAndRestore(completed: boolean): Promise<void> {
    this.clearTimers()

    const actualSeconds = Math.max(
      1,
      this.state.totalSeconds - this.state.remainingSeconds + this.state.overtimeSeconds
    )
    if (this.state.sessionId && this.state.startedAt) {
      const record: FlowSessionRecord = {
        id: this.state.sessionId,
        taskTitle: this.state.taskTitle,
        plannedMinutes: Math.round(this.state.totalSeconds / 60),
        actualSeconds,
        completed,
        interceptCount: this.state.interceptCount,
        peekCount: this.state.peekUsedCount,
        brainDumpCount: this.state.sessionBrainDumps.length,
        startedAt: new Date(this.state.startedAt).toISOString(),
        endedAt: new Date().toISOString()
      }
      this.store.appendSessionRecord(record)
    }

    await this.restoreSystemSettings()
  }

  async restoreSystemSettings(): Promise<void> {
    const snap = this.systemSnapshot || this.store.loadSystemSnapshot()
    this.systemSnapshot = null
    this.store.clearSystemSnapshot()
    if (!snap) return

    try {
      await this.platform.restoreFromSnapshot(snap)
    } catch (err) {
      console.error('[FlowManager] Failed restoring system settings:', err)
    }
  }

  private resetToIdle(): void {
    this.clearTimers()
    const cfg = this.store.getConfig()
    this.state = this.createIdleState(cfg.defaultDurationMinutes, cfg.exitLockMode)
    this.emitSpotlight()
    this.emitState()
  }

  private clearTimers(): void {
    if (this.tickTimer) {
      clearInterval(this.tickTimer)
      this.tickTimer = null
    }
    if (this.guardTimer) {
      clearInterval(this.guardTimer)
      this.guardTimer = null
    }
  }

  isHardcoreLocked(): boolean {
    return (
      (this.state.phase === 'flowing' || this.state.phase === 'peeking') &&
      this.state.exitLockMode === 'hardcore' &&
      !this.state.isOvertime &&
      this.state.remainingSeconds > 0
    )
  }

  async shutdown(): Promise<void> {
    if (this.idleTrackTimer) {
      clearInterval(this.idleTrackTimer)
      this.idleTrackTimer = null
    }
    this.clearTimers()
    await this.restoreSystemSettings()
    await this.platform.dispose()
  }
}
