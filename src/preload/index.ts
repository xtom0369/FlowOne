import { contextBridge, ipcRenderer } from 'electron'
import {
  AmbientSoundId,
  BackdropStyleId,
  BrainDumpItem,
  BrowserInterceptAlert,
  DisplayInfo,
  FlowConfig,
  FlowLiveState,
  FlowSessionRecord,
  ModalOverlayMode,
  RunningAppInfo,
  SpotlightStatePayload,
  StartFlowPayload,
  SystemThemeState,
  ThemePreference
} from '@shared/types'

export interface FlowInitialData {
  platform: string
  config: FlowConfig
  state: FlowLiveState
  history: FlowSessionRecord[]
  theme: SystemThemeState
  displays: DisplayInfo[]
  modalMode: ModalOverlayMode
}

const flowAPI = {
  getInitialData: (): Promise<FlowInitialData> => ipcRenderer.invoke('flow:get-initial-data'),
  listDisplays: (): Promise<DisplayInfo[]> => ipcRenderer.invoke('flow:list-displays'),
  saveConfig: (partial: Partial<FlowConfig>): Promise<FlowConfig> =>
    ipcRenderer.invoke('flow:save-config', partial),
  setThemePreference: (pref: ThemePreference): Promise<SystemThemeState> =>
    ipcRenderer.invoke('theme:set-preference', pref),
  listRunningApps: (): Promise<RunningAppInfo[]> => ipcRenderer.invoke('flow:list-running-apps'),
  startFlow: (payload: StartFlowPayload): Promise<FlowLiveState> =>
    ipcRenderer.invoke('flow:start', payload),
  stopFlow: (options?: { completedGoal?: boolean }): Promise<{ ok: boolean; reason?: string }> =>
    ipcRenderer.invoke('flow:stop', options || {}),
  acknowledgeCompletion: (): Promise<FlowLiveState> => ipcRenderer.invoke('flow:ack-complete'),
  extendFlowMinutes: (minutes: number): Promise<FlowLiveState> =>
    ipcRenderer.invoke('flow:extend-minutes', minutes),
  toggleWhiteNoise: (enable?: boolean): Promise<FlowLiveState> =>
    ipcRenderer.invoke('flow:toggle-white-noise', enable),
  setWhiteNoiseSound: (sound: AmbientSoundId): Promise<FlowLiveState> =>
    ipcRenderer.invoke('flow:set-white-noise-sound', sound),
  setWhiteNoiseVolume: (volume: number): Promise<FlowLiveState> =>
    ipcRenderer.invoke('flow:set-white-noise-volume', volume),
  toggleSpotlight: (enable?: boolean): Promise<FlowLiveState> =>
    ipcRenderer.invoke('flow:toggle-spotlight', enable),
  setBackdropStyle: (style: BackdropStyleId): Promise<FlowLiveState> =>
    ipcRenderer.invoke('flow:set-backdrop-style', style),
  toggleBlackoutDisplays: (enable?: boolean): Promise<FlowLiveState> =>
    ipcRenderer.invoke('flow:toggle-blackout-displays', enable),
  openBrainDump: (): Promise<void> => ipcRenderer.invoke('flow:open-brain-dump'),
  submitBrainDump: (text: string): Promise<BrainDumpItem | null> =>
    ipcRenderer.invoke('flow:submit-brain-dump', text),
  deleteBrainDump: (id: string): Promise<FlowConfig> =>
    ipcRenderer.invoke('flow:delete-brain-dump', id),
  clearBrainDumps: (): Promise<FlowConfig> => ipcRenderer.invoke('flow:clear-brain-dumps'),
  browserInterceptAction: (
    action: 'close-tab' | 'allow-page',
    alert: BrowserInterceptAlert
  ): Promise<{ ok: boolean }> =>
    ipcRenderer.invoke('flow:browser-intercept-action', { action, alert }),
  closeModal: (): Promise<void> => ipcRenderer.invoke('modal:close'),
  triggerEmergencyPeek: (): Promise<{ ok: boolean; reason?: string }> =>
    ipcRenderer.invoke('flow:emergency-peek'),
  finishEmergencyPeek: (): Promise<{ ok: boolean }> => ipcRenderer.invoke('flow:finish-peek'),
  getHistory: (): Promise<FlowSessionRecord[]> => ipcRenderer.invoke('flow:get-history'),
  setCapsuleExpanded: (expanded: boolean): Promise<void> =>
    ipcRenderer.invoke('window:set-capsule-expanded', expanded),
  minimizeMain: (): Promise<void> => ipcRenderer.invoke('window:minimize-main'),
  hideMain: (): Promise<void> => ipcRenderer.invoke('window:hide-main'),
  openMain: (): Promise<void> => ipcRenderer.invoke('window:open-main'),

  onStateChanged: (cb: (state: FlowLiveState) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, state: FlowLiveState) => cb(state)
    ipcRenderer.on('flow:state-changed', handler)
    return () => ipcRenderer.removeListener('flow:state-changed', handler)
  },
  onHistoryUpdated: (cb: (history: FlowSessionRecord[]) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, history: FlowSessionRecord[]) => cb(history)
    ipcRenderer.on('flow:history-updated', handler)
    return () => ipcRenderer.removeListener('flow:history-updated', handler)
  },
  onConfigUpdated: (cb: (config: FlowConfig) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, config: FlowConfig) => cb(config)
    ipcRenderer.on('flow:config-updated', handler)
    return () => ipcRenderer.removeListener('flow:config-updated', handler)
  },
  onThemeChanged: (cb: (theme: SystemThemeState) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, theme: SystemThemeState) => cb(theme)
    ipcRenderer.on('theme:changed', handler)
    return () => ipcRenderer.removeListener('theme:changed', handler)
  },
  onDisplaysChanged: (cb: (displays: DisplayInfo[]) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, displays: DisplayInfo[]) => cb(displays)
    ipcRenderer.on('displays:changed', handler)
    return () => ipcRenderer.removeListener('displays:changed', handler)
  },
  onSpotlightUpdated: (cb: (data: SpotlightStatePayload) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, data: SpotlightStatePayload) => cb(data)
    ipcRenderer.on('spotlight:update', handler)
    return () => ipcRenderer.removeListener('spotlight:update', handler)
  },
  onModalModeChanged: (cb: (mode: ModalOverlayMode) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, mode: ModalOverlayMode) => cb(mode)
    ipcRenderer.on('modal:mode-changed', handler)
    return () => ipcRenderer.removeListener('modal:mode-changed', handler)
  }
}

contextBridge.exposeInMainWorld('flowAPI', flowAPI)
