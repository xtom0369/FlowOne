import {
  app,
  BrowserWindow,
  type Display,
  globalShortcut,
  ipcMain,
  Menu,
  nativeTheme,
  screen,
  systemPreferences,
  Tray
} from 'electron'
import { release } from 'os'
import { join } from 'path'
import { createPlatformController } from './platform'
import { AppStore } from './store'
import { FlowManager } from './flowManager'
import { createAppIcon } from './iconGen'
import {
  AmbientSoundId,
  BackdropStyleId,
  BrowserInterceptAlert,
  DisplayInfo,
  FlowConfig,
  FlowLiveState,
  ModalOverlayMode,
  SpotlightStatePayload,
  StartFlowPayload,
  SystemThemeState,
  ThemePreference,
  WindowRect
} from '@shared/types'

let mainWindow: BrowserWindow | null = null
let capsuleWindow: BrowserWindow | null = null
let spotlightWindow: BrowserWindow | null = null
let modalWindow: BrowserWindow | null = null
const blackoutWindows = new Map<number, BrowserWindow>()
let tray: Tray | null = null
let isQuitting = false
let currentModalMode: ModalOverlayMode = { type: 'hidden' }

let store: AppStore
let flowManager: FlowManager

const CAPSULE_WIDTH = 428
const CAPSULE_COLLAPSED_HEIGHT = 78
const CAPSULE_EXPANDED_HEIGHT = 352

const BLACKOUT_HTML_DATA_URL =
  'data:text/html;charset=utf-8,' +
  encodeURIComponent(`<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  html, body {
    margin: 0; padding: 0; width: 100%; height: 100%;
    background: #000000; overflow: hidden; user-select: none;
    display: flex; align-items: center; justify-content: center;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Microsoft YaHei UI", sans-serif;
  }
  .hint {
    color: rgba(255, 255, 255, 0.22);
    font-size: 13px;
    letter-spacing: 0.04em;
    opacity: 0;
    transition: opacity 400ms ease;
    pointer-events: none;
  }
  body:hover .hint {
    opacity: 1;
  }
</style>
</head>
<body>
  <div class="hint">单屏专注中 · 此屏幕已息屏防干扰</div>
</body>
</html>`)

function isDev(): boolean {
  return !app.isPackaged && Boolean(process.env['ELECTRON_RENDERER_URL'])
}

function isWindows11OrNewer(): boolean {
  if (process.platform !== 'win32') return false
  const parts = release().split('.')
  const build = parseInt(parts[2] || '0', 10)
  return build >= 22000
}

function hasNativeWindowBackdrop(): boolean {
  return process.platform === 'darwin' || isWindows11OrNewer()
}

function listDisplaysInfo(): DisplayInfo[] {
  const primary = screen.getPrimaryDisplay()
  const sorted = [...screen.getAllDisplays()].sort((a, b) => a.bounds.x - b.bounds.x)
  return sorted.map((d, idx) => {
    const isPrimary = d.id === primary.id
    const w = Math.round(d.bounds.width * d.scaleFactor)
    const h = Math.round(d.bounds.height * d.scaleFactor)
    return {
      id: d.id,
      label: isPrimary ? `屏幕 ${idx + 1}（主屏 · ${w}×${h}）` : `屏幕 ${idx + 1}（副屏 · ${w}×${h}）`,
      isPrimary,
      bounds: { ...d.bounds },
      workArea: { ...d.workArea },
      scaleFactor: d.scaleFactor
    }
  })
}

function resolveFocusDisplay(focusDisplayId: number | null): Display {
  const all = screen.getAllDisplays()
  if (focusDisplayId !== null) {
    const found = all.find((d) => d.id === focusDisplayId)
    if (found) return found
  }
  return screen.getPrimaryDisplay()
}

function broadcastDisplays(): void {
  const list = listDisplaysInfo()
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('displays:changed', list)
  }
}

function readAccentHex(): string {
  try {
    if (process.platform === 'win32' || process.platform === 'darwin') {
      const raw = systemPreferences.getAccentColor?.()
      if (raw && raw.length >= 6) {
        return `#${raw.slice(0, 6)}`
      }
    }
  } catch {
    // ignore
  }
  return '#007AFF'
}

function getSystemThemeState(): SystemThemeState {
  const pref: ThemePreference = store?.getConfig().themePreference || 'system'
  const effectiveDark = Boolean(nativeTheme.shouldUseDarkColors)
  return {
    themePreference: pref,
    systemIsDark: effectiveDark,
    effectiveDark,
    accentColor: readAccentHex(),
    hasNativeBackdrop: hasNativeWindowBackdrop()
  }
}

function applyThemePreference(pref: ThemePreference): SystemThemeState {
  nativeTheme.themeSource = pref
  const state = getSystemThemeState()
  broadcastTheme(state)
  return state
}

function getWinTitleBarOverlay(effectiveDark: boolean): {
  color: string
  symbolColor: string
  height: number
} {
  const isWin11 = isWindows11OrNewer()
  return {
    color: isWin11 ? '#00000000' : effectiveDark ? '#1c1c1e' : '#f5f5f7',
    symbolColor: effectiveDark ? '#f5f5f7' : '#1d1d1f',
    height: 40
  }
}

function broadcastTheme(theme: SystemThemeState): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (process.platform === 'win32') {
      try {
        if (!isWindows11OrNewer()) {
          mainWindow.setBackgroundColor(theme.effectiveDark ? '#1c1c1e' : '#f5f5f7')
        }
        mainWindow.setTitleBarOverlay(getWinTitleBarOverlay(theme.effectiveDark))
      } catch (err) {
        console.warn('[Theme] Failed updating titleBarOverlay:', err)
      }
    }
    mainWindow.webContents.send('theme:changed', theme)
  }
  for (const w of [capsuleWindow, modalWindow]) {
    if (w && !w.isDestroyed()) {
      w.webContents.send('theme:changed', theme)
    }
  }
}

function createMainWindow(): BrowserWindow {
  const isMac = process.platform === 'darwin'
  const isWin11 = isWindows11OrNewer()
  const initialDark = Boolean(nativeTheme.shouldUseDarkColors)

  const win = new BrowserWindow({
    width: 960,
    height: 700,
    minWidth: 820,
    minHeight: 580,
    show: false,
    resizable: true,
    minimizable: true,
    maximizable: true,
    fullscreenable: true,
    ...(isMac
      ? {
          titleBarStyle: 'hiddenInset' as const,
          trafficLightPosition: { x: 18, y: 14 },
          transparent: true,
          vibrancy: 'under-window' as const,
          visualEffectState: 'active' as const,
          backgroundColor: '#00000000'
        }
      : {
          titleBarStyle: 'hidden' as const,
          titleBarOverlay: getWinTitleBarOverlay(initialDark),
          ...(isWin11
            ? {
                backgroundMaterial: 'mica' as const,
                backgroundColor: '#00000000'
              }
            : {
                backgroundColor: initialDark ? '#1c1c1e' : '#f5f5f7'
              })
        }),
    icon: createAppIcon(128, false),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  win.on('ready-to-show', () => {
    const state = flowManager.getState()
    if (state.phase === 'idle' || state.phase === 'completed') {
      win.show()
    }
  })

  win.on('close', (e) => {
    if (flowManager.isHardcoreLocked()) {
      e.preventDefault()
      isQuitting = false
      return
    }
    if (isQuitting) return

    const st = flowManager.getState()
    const isFlowing = st.phase === 'flowing' || st.phase === 'peeking'
    if (isFlowing || process.platform === 'darwin') {
      e.preventDefault()
      win.hide()
      return
    }
    e.preventDefault()
    isQuitting = true
    globalShortcut.unregisterAll()
    clearAllBlackoutWindows()
    void flowManager.shutdown().finally(() => app.exit(0))
  })

  if (isDev() && process.env['ELECTRON_RENDERER_URL']) {
    void win.loadURL(`${process.env['ELECTRON_RENDERER_URL']}/index.html`)
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }

  return win
}

function getCapsulePositionForDisplay(targetDisplay: Display): { x: number; y: number } {
  const cfg = store.getConfig()
  const { x: areaX, y: areaY, width: areaW, height: areaH } = targetDisplay.workArea

  if (cfg.capsulePosition) {
    const { x, y } = cfg.capsulePosition
    // Keep saved position only if it actually resides inside the target focus display
    if (
      x >= areaX - 40 &&
      x <= areaX + areaW - 100 &&
      y >= areaY &&
      y <= areaY + areaH - 40
    ) {
      return { x, y }
    }
  }

  return {
    x: Math.round(areaX + areaW - CAPSULE_WIDTH - 18),
    y: Math.round(areaY + 14)
  }
}

function createCapsuleWindow(): BrowserWindow {
  const pos = getCapsulePositionForDisplay(screen.getPrimaryDisplay())

  const win = new BrowserWindow({
    width: CAPSULE_WIDTH,
    height: CAPSULE_COLLAPSED_HEIGHT,
    x: pos.x,
    y: pos.y,
    show: false,
    frame: false,
    transparent: true,
    resizable: false,
    movable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    alwaysOnTop: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  win.setAlwaysOnTop(true, 'screen-saver')
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })

  win.on('moved', () => {
    if (!win.isDestroyed()) {
      const [x, y] = win.getPosition()
      store.saveConfig({ capsulePosition: { x, y } })
    }
  })

  win.on('close', (e) => {
    if (!isQuitting || flowManager.isHardcoreLocked()) {
      e.preventDefault()
    }
  })

  if (isDev() && process.env['ELECTRON_RENDERER_URL']) {
    void win.loadURL(`${process.env['ELECTRON_RENDERER_URL']}/capsule.html`)
  } else {
    void win.loadFile(join(__dirname, '../renderer/capsule.html'))
  }

  return win
}

function createSpotlightWindow(): BrowserWindow {
  const primary = screen.getPrimaryDisplay()
  const { x, y, width, height } = primary.bounds

  const win = new BrowserWindow({
    x,
    y,
    width,
    height,
    show: false,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    focusable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    enableLargerThanScreen: true,
    skipTaskbar: true,
    hasShadow: false,
    alwaysOnTop: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  win.setIgnoreMouseEvents(true)
  win.setAlwaysOnTop(true, 'floating')
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })

  win.on('close', (e) => {
    if (!isQuitting) e.preventDefault()
  })

  if (isDev() && process.env['ELECTRON_RENDERER_URL']) {
    void win.loadURL(`${process.env['ELECTRON_RENDERER_URL']}/spotlight.html`)
  } else {
    void win.loadFile(join(__dirname, '../renderer/spotlight.html'))
  }

  return win
}

function syncBlackoutWindows(enabled: boolean, focusDisplayId: number | null): void {
  if (!enabled) {
    clearAllBlackoutWindows()
    return
  }

  const allDisplays = screen.getAllDisplays()
  if (allDisplays.length <= 1) {
    clearAllBlackoutWindows()
    return
  }

  const focusDisplay = resolveFocusDisplay(focusDisplayId)
  const targetBlackoutIds = new Set<number>()

  for (const disp of allDisplays) {
    if (disp.id === focusDisplay.id) continue
    targetBlackoutIds.add(disp.id)

    let bw = blackoutWindows.get(disp.id)
    if (!bw || bw.isDestroyed()) {
      bw = new BrowserWindow({
        x: disp.bounds.x,
        y: disp.bounds.y,
        width: disp.bounds.width,
        height: disp.bounds.height,
        show: false,
        frame: false,
        transparent: false,
        backgroundColor: '#000000',
        resizable: false,
        movable: false,
        focusable: false,
        minimizable: false,
        maximizable: false,
        fullscreenable: false,
        enableLargerThanScreen: true,
        skipTaskbar: true,
        hasShadow: false,
        alwaysOnTop: true,
        webPreferences: {
          contextIsolation: true,
          nodeIntegration: false
        }
      })
      bw.setAlwaysOnTop(true, 'screen-saver')
      bw.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
      bw.on('close', (e) => {
        if (!isQuitting) {
          e.preventDefault()
          bw?.hide()
        }
      })
      void bw.loadURL(BLACKOUT_HTML_DATA_URL)
      blackoutWindows.set(disp.id, bw)
    }

    // Explicitly apply bounds twice to ensure mixed-DPI Windows monitors match edge-to-edge
    bw.setBounds(disp.bounds)
    if (!bw.isVisible()) {
      bw.showInactive()
      bw.setBounds(disp.bounds)
      bw.setAlwaysOnTop(true, 'screen-saver')
    }
  }

  // Hide/remove any stale blackout windows (e.g. if user switched focus screen or unplugged a monitor)
  for (const [dispId, bw] of blackoutWindows.entries()) {
    if (!targetBlackoutIds.has(dispId)) {
      if (!bw.isDestroyed()) {
        bw.hide()
      }
    }
  }
}

function clearAllBlackoutWindows(): void {
  for (const [, bw] of blackoutWindows.entries()) {
    if (!bw.isDestroyed()) {
      bw.hide()
    }
  }
}

function createModalWindow(): BrowserWindow {
  const primary = screen.getPrimaryDisplay()
  const { x, y, width, height } = primary.workArea
  const modalW = 520
  const modalH = 290

  const win = new BrowserWindow({
    width: modalW,
    height: modalH,
    x: Math.round(x + (width - modalW) / 2),
    y: Math.round(y + Math.max(80, height * 0.22)),
    show: false,
    frame: false,
    transparent: true,
    resizable: false,
    movable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    alwaysOnTop: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  win.setAlwaysOnTop(true, 'screen-saver')
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })

  win.on('blur', () => {
    if (currentModalMode.type === 'brain-dump') {
      hideModalWindow()
    }
  })

  win.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault()
      hideModalWindow()
    }
  })

  if (isDev() && process.env['ELECTRON_RENDERER_URL']) {
    void win.loadURL(`${process.env['ELECTRON_RENDERER_URL']}/modal.html`)
  } else {
    void win.loadFile(join(__dirname, '../renderer/modal.html'))
  }

  return win
}

function showModalWindow(mode: ModalOverlayMode): void {
  if (!modalWindow || modalWindow.isDestroyed()) return
  currentModalMode = mode
  const st = flowManager.getState()
  const focusDisp = resolveFocusDisplay(st.focusDisplayId)
  const { x, y, width, height } = focusDisp.workArea
  const [modalW] = modalWindow.getSize()
  modalWindow.setPosition(
    Math.round(x + (width - modalW) / 2),
    Math.round(y + Math.max(70, height * 0.2))
  )
  modalWindow.webContents.send('modal:mode-changed', mode)
  modalWindow.show()
  modalWindow.focus()
  modalWindow.setAlwaysOnTop(true, 'screen-saver')
  if (capsuleWindow && capsuleWindow.isVisible()) {
    capsuleWindow.setAlwaysOnTop(true, 'screen-saver')
  }
}

function hideModalWindow(): void {
  currentModalMode = { type: 'hidden' }
  if (modalWindow && !modalWindow.isDestroyed()) {
    modalWindow.webContents.send('modal:mode-changed', currentModalMode)
    modalWindow.hide()
  }
}

function updateSpotlightOverlay(data: {
  enabled: boolean
  style: BackdropStyleId
  dimOpacity: number
  rawRects: WindowRect[]
  isMaximized: boolean
  focusDisplayId: number | null
}): void {
  if (!spotlightWindow || spotlightWindow.isDestroyed()) return
  if (!data.enabled) {
    if (spotlightWindow.isVisible()) {
      spotlightWindow.hide()
    }
    return
  }

  const focusDisplay = resolveFocusDisplay(data.focusDisplayId)
  const bounds = focusDisplay.bounds
  spotlightWindow.setBounds(bounds)

  const focusRects: WindowRect[] = []
  let activeIsOnFocusDisplay = false

  for (const raw of data.rawRects || []) {
    const dip =
      process.platform === 'win32' ? screen.screenToDipRect(spotlightWindow, raw) : raw
    const relX = dip.x - bounds.x
    const relY = dip.y - bounds.y
    // Check intersection with target focus display
    const intersects =
      relX < bounds.width &&
      relX + dip.width > 0 &&
      relY < bounds.height &&
      relY + dip.height > 0
    if (intersects) {
      activeIsOnFocusDisplay = true
      focusRects.push({
        x: relX,
        y: relY,
        width: dip.width,
        height: dip.height
      })
    }
  }

  const payload: SpotlightStatePayload = {
    enabled: true,
    style: data.style,
    dimOpacity: data.dimOpacity,
    focusRects,
    isMaximized: Boolean(data.isMaximized && activeIsOnFocusDisplay)
  }

  spotlightWindow.webContents.send('spotlight:update', payload)
  if (!spotlightWindow.isVisible()) {
    spotlightWindow.showInactive()
    spotlightWindow.setBounds(bounds)
    spotlightWindow.setIgnoreMouseEvents(true)
    spotlightWindow.setAlwaysOnTop(true, 'floating')
    if (capsuleWindow && capsuleWindow.isVisible()) {
      capsuleWindow.setAlwaysOnTop(true, 'screen-saver')
    }
  }
}

function broadcastState(state: FlowLiveState): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('flow:state-changed', state)
  }
  if (capsuleWindow && !capsuleWindow.isDestroyed()) {
    capsuleWindow.webContents.send('flow:state-changed', state)
  }
  updateTrayMenu(state)
}

function formatMMSS(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

function updateTrayMenu(state: FlowLiveState): void {
  if (!tray) return
  const flowing = state.phase === 'flowing' || state.phase === 'peeking'
  tray.setImage(createAppIcon(32, flowing))

  const locked = flowManager.isHardcoreLocked()
  const timeText = state.isOvertime
    ? `+${formatMMSS(state.overtimeSeconds)}`
    : formatMMSS(state.remainingSeconds)
  const statusLabel = flowing
    ? `专注中 (${timeText}) · ${state.taskTitle.slice(0, 18)}`
    : 'FlowOne · 待命'

  tray.setToolTip(statusLabel)

  const menu = Menu.buildFromTemplate([
    { label: statusLabel, enabled: false },
    { type: 'separator' },
    {
      label: flowing ? '显示悬浮灵动胶囊' : '打开主窗口 (Alt+Shift+F)',
      click: () => {
        if (flowing) {
          capsuleWindow?.showInactive()
          capsuleWindow?.setAlwaysOnTop(true, 'screen-saver')
        } else {
          mainWindow?.show()
          mainWindow?.focus()
        }
      }
    },
    {
      label: '记一条闪念 (Alt+N)',
      click: () => {
        showModalWindow({
          type: 'brain-dump',
          taskTitle: flowManager.getState().taskTitle || '日常闪念'
        })
      }
    },
    ...(flowing
      ? [
          {
            label:
              state.phase === 'peeking'
                ? `立即结束放行（剩余 ${state.peekRemainingSeconds}s）`
                : '临时查看消息 60 秒',
            click: () => {
              if (state.phase === 'peeking') {
                void flowManager.finishEmergencyPeek()
              } else {
                void flowManager.triggerEmergencyPeek()
              }
            }
          }
        ]
      : []),
    { type: 'separator' },
    {
      label: locked
        ? `严格锁定中 (${formatMMSS(state.remainingSeconds)} 后可退出)`
        : '退出 FlowOne',
      enabled: !locked,
      click: async () => {
        if (flowManager.isHardcoreLocked()) return
        isQuitting = true
        globalShortcut.unregisterAll()
        clearAllBlackoutWindows()
        await flowManager.shutdown()
        app.exit(0)
      }
    }
  ])
  tray.setContextMenu(menu)
}

function setupTray(): void {
  tray = new Tray(createAppIcon(32, false))
  tray.on('click', () => {
    const state = flowManager.getState()
    if (state.phase === 'flowing' || state.phase === 'peeking') {
      capsuleWindow?.show()
      capsuleWindow?.setAlwaysOnTop(true, 'screen-saver')
    } else {
      mainWindow?.show()
      mainWindow?.focus()
    }
  })
  updateTrayMenu(flowManager.getState())
}

function registerIpcHandlers(): void {
  ipcMain.handle('flow:get-initial-data', () => {
    return {
      platform: process.platform,
      config: store.getConfig(),
      state: flowManager.getState(),
      history: store.getHistory(),
      theme: getSystemThemeState(),
      displays: listDisplaysInfo(),
      modalMode: currentModalMode
    }
  })

  ipcMain.handle('flow:list-displays', () => {
    return listDisplaysInfo()
  })

  ipcMain.handle('flow:save-config', (_event, partial: Partial<FlowConfig>) => {
    const next = store.saveConfig(partial)
    if (partial.themePreference) {
      applyThemePreference(partial.themePreference)
    }
    return next
  })

  ipcMain.handle('theme:set-preference', (_event, pref: ThemePreference) => {
    store.saveConfig({ themePreference: pref })
    return applyThemePreference(pref)
  })

  ipcMain.handle('flow:list-running-apps', async () => {
    return await flowManager.listOpenApps()
  })

  ipcMain.handle('flow:start', async (_event, payload: StartFlowPayload) => {
    mainWindow?.hide()
    const nextState = await flowManager.startFlow(payload)
    if (capsuleWindow && !capsuleWindow.isDestroyed()) {
      const targetDisplay = resolveFocusDisplay(payload.cleanse.focusDisplayId)
      const pos = getCapsulePositionForDisplay(targetDisplay)
      capsuleWindow.setPosition(pos.x, pos.y)
      capsuleWindow.setSize(CAPSULE_WIDTH, CAPSULE_COLLAPSED_HEIGHT)
      capsuleWindow.showInactive()
      capsuleWindow.setAlwaysOnTop(true, 'screen-saver')
    }
    return nextState
  })

  ipcMain.handle(
    'flow:stop',
    async (_event, options: { completedGoal?: boolean } = {}) => {
      const res = await flowManager.stopFlow(options)
      if (res.ok) {
        hideModalWindow()
        clearAllBlackoutWindows()
        spotlightWindow?.hide()
        capsuleWindow?.hide()
        mainWindow?.show()
        mainWindow?.focus()
        mainWindow?.webContents.send('flow:config-updated', store.getConfig())
      }
      return res
    }
  )

  ipcMain.handle('flow:ack-complete', () => {
    flowManager.acknowledgeCompletion()
    capsuleWindow?.hide()
    mainWindow?.show()
    mainWindow?.focus()
    return flowManager.getState()
  })

  ipcMain.handle('flow:extend-minutes', (_event, minutes: number) => {
    return flowManager.extendFlowMinutes(minutes)
  })

  ipcMain.handle('flow:toggle-white-noise', (_event, enable?: boolean) => {
    return flowManager.toggleWhiteNoise(enable)
  })

  ipcMain.handle('flow:set-white-noise-sound', (_event, sound: AmbientSoundId) => {
    return flowManager.setWhiteNoiseSound(sound)
  })

  ipcMain.handle('flow:set-white-noise-volume', (_event, volume: number) => {
    return flowManager.setWhiteNoiseVolume(volume)
  })

  ipcMain.handle('flow:toggle-spotlight', (_event, enable?: boolean) => {
    return flowManager.toggleSpotlight(enable)
  })

  ipcMain.handle('flow:set-backdrop-style', (_event, style: BackdropStyleId) => {
    return flowManager.setBackdropStyle(style)
  })

  ipcMain.handle('flow:toggle-blackout-displays', (_event, enable?: boolean) => {
    return flowManager.toggleBlackoutOtherDisplays(enable)
  })

  ipcMain.handle('flow:open-brain-dump', () => {
    showModalWindow({
      type: 'brain-dump',
      taskTitle: flowManager.getState().taskTitle || '日常闪念'
    })
  })

  ipcMain.handle('flow:submit-brain-dump', async (_event, text: string) => {
    hideModalWindow()
    const item = await flowManager.captureBrainDump(text)
    mainWindow?.webContents.send('flow:config-updated', store.getConfig())
    return item
  })

  ipcMain.handle('flow:delete-brain-dump', (_event, id: string) => {
    store.deleteBrainDump(id)
    const cfg = store.getConfig()
    mainWindow?.webContents.send('flow:config-updated', cfg)
    return cfg
  })

  ipcMain.handle('flow:clear-brain-dumps', () => {
    store.clearBrainDumps()
    const cfg = store.getConfig()
    mainWindow?.webContents.send('flow:config-updated', cfg)
    return cfg
  })

  ipcMain.handle(
    'flow:browser-intercept-action',
    async (
      _event,
      payload: { action: 'close-tab' | 'allow-page'; alert: BrowserInterceptAlert }
    ) => {
      hideModalWindow()
      await flowManager.handleBrowserInterceptAction(payload.action, payload.alert)
      return { ok: true }
    }
  )

  ipcMain.handle('modal:close', () => {
    hideModalWindow()
  })

  ipcMain.handle('flow:emergency-peek', async () => {
    hideModalWindow()
    return await flowManager.triggerEmergencyPeek()
  })

  ipcMain.handle('flow:finish-peek', async () => {
    await flowManager.finishEmergencyPeek()
    return { ok: true }
  })

  ipcMain.handle('flow:get-history', () => {
    return store.getHistory()
  })

  ipcMain.handle('window:set-capsule-expanded', (_event, expanded: boolean) => {
    if (capsuleWindow && !capsuleWindow.isDestroyed()) {
      const targetHeight = expanded ? CAPSULE_EXPANDED_HEIGHT : CAPSULE_COLLAPSED_HEIGHT
      const [w] = capsuleWindow.getSize()
      capsuleWindow.setSize(w, targetHeight)
    }
  })

  ipcMain.handle('window:minimize-main', () => {
    mainWindow?.minimize()
  })

  ipcMain.handle('window:hide-main', () => {
    mainWindow?.hide()
  })

  ipcMain.handle('window:open-main', () => {
    mainWindow?.show()
    mainWindow?.focus()
  })
}

const gotSingleInstanceLock = app.requestSingleInstanceLock()
if (!gotSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    const state = flowManager?.getState()
    if (state && (state.phase === 'flowing' || state.phase === 'peeking')) {
      capsuleWindow?.show()
    } else if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.show()
      mainWindow.focus()
    }
  })

  app.whenReady().then(async () => {
    store = new AppStore()
    nativeTheme.themeSource = store.getConfig().themePreference || 'system'

    nativeTheme.on('updated', () => {
      broadcastTheme(getSystemThemeState())
    })

    if (process.platform === 'win32') {
      systemPreferences.on?.('accent-color-changed', () => {
        broadcastTheme(getSystemThemeState())
      })
    }

    screen.on('display-added', () => broadcastDisplays())
    screen.on('display-removed', () => broadcastDisplays())
    screen.on('display-metrics-changed', () => broadcastDisplays())

    const platformController = createPlatformController()
    flowManager = new FlowManager(platformController, store)
    await flowManager.initialize()

    registerIpcHandlers()
    mainWindow = createMainWindow()
    capsuleWindow = createCapsuleWindow()
    spotlightWindow = createSpotlightWindow()
    modalWindow = createModalWindow()
    setupTray()

    flowManager.on('state-changed', (st: FlowLiveState) => {
      broadcastState(st)
    })

    flowManager.on('spotlight-changed', (data) => {
      updateSpotlightOverlay(data)
    })

    flowManager.on('blackout-changed', (data: { enabled: boolean; focusDisplayId: number | null }) => {
      syncBlackoutWindows(data.enabled, data.focusDisplayId)
    })

    flowManager.on('browser-intercept', (alert: BrowserInterceptAlert) => {
      showModalWindow({
        type: 'browser-intercept',
        taskTitle: flowManager.getState().taskTitle,
        alert
      })
    })

    flowManager.on('flow-completed', () => {
      hideModalWindow()
      clearAllBlackoutWindows()
      spotlightWindow?.hide()
      capsuleWindow?.hide()
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.show()
        mainWindow.focus()
        mainWindow.webContents.send('flow:history-updated', store.getHistory())
        mainWindow.webContents.send('flow:config-updated', store.getConfig())
      }
    })

    flowManager.on('flow-ended', () => {
      hideModalWindow()
      clearAllBlackoutWindows()
      spotlightWindow?.hide()
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('flow:history-updated', store.getHistory())
        mainWindow.webContents.send('flow:config-updated', store.getConfig())
      }
    })

    globalShortcut.register('Alt+Shift+F', () => {
      const st = flowManager.getState()
      if (st.phase === 'idle' || st.phase === 'completed') {
        if (mainWindow?.isVisible() && mainWindow.isFocused()) {
          mainWindow.hide()
        } else {
          mainWindow?.show()
          mainWindow?.focus()
        }
      } else {
        capsuleWindow?.show()
        capsuleWindow?.setAlwaysOnTop(true, 'screen-saver')
      }
    })

    globalShortcut.register('Alt+N', () => {
      if (currentModalMode.type === 'brain-dump' && modalWindow?.isVisible()) {
        hideModalWindow()
      } else {
        showModalWindow({
          type: 'brain-dump',
          taskTitle: flowManager.getState().taskTitle || '日常闪念'
        })
      }
    })

    app.on('activate', () => {
      const st = flowManager.getState()
      if (st.phase === 'idle' || st.phase === 'completed') {
        mainWindow?.show()
        mainWindow?.focus()
      } else {
        capsuleWindow?.show()
      }
    })
  })
}

app.on('before-quit', async (e) => {
  if (flowManager && flowManager.isHardcoreLocked()) {
    e.preventDefault()
    return
  }
  if (!isQuitting) {
    e.preventDefault()
    isQuitting = true
    globalShortcut.unregisterAll()
    clearAllBlackoutWindows()
    await flowManager?.shutdown()
    app.exit(0)
  }
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    const st = flowManager?.getState()
    if (!st || (st.phase !== 'flowing' && st.phase !== 'peeking')) {
      app.quit()
    }
  }
})
