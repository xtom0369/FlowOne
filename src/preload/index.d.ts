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

export interface FlowBridgeAPI {
  getInitialData: () => Promise<FlowInitialData>
  listDisplays: () => Promise<DisplayInfo[]>
  saveConfig: (partial: Partial<FlowConfig>) => Promise<FlowConfig>
  setThemePreference: (pref: ThemePreference) => Promise<SystemThemeState>
  listRunningApps: () => Promise<RunningAppInfo[]>
  startFlow: (payload: StartFlowPayload) => Promise<FlowLiveState>
  stopFlow: (options?: { completedGoal?: boolean }) => Promise<{ ok: boolean; reason?: string }>
  acknowledgeCompletion: () => Promise<FlowLiveState>
  extendFlowMinutes: (minutes: number) => Promise<FlowLiveState>
  toggleWhiteNoise: (enable?: boolean) => Promise<FlowLiveState>
  setWhiteNoiseSound: (sound: AmbientSoundId) => Promise<FlowLiveState>
  setWhiteNoiseVolume: (volume: number) => Promise<FlowLiveState>
  toggleSpotlight: (enable?: boolean) => Promise<FlowLiveState>
  setBackdropStyle: (style: BackdropStyleId) => Promise<FlowLiveState>
  toggleBlackoutDisplays: (enable?: boolean) => Promise<FlowLiveState>
  openBrainDump: () => Promise<void>
  submitBrainDump: (text: string) => Promise<BrainDumpItem | null>
  deleteBrainDump: (id: string) => Promise<FlowConfig>
  clearBrainDumps: () => Promise<FlowConfig>
  browserInterceptAction: (
    action: 'close-tab' | 'allow-page',
    alert: BrowserInterceptAlert
  ) => Promise<{ ok: boolean }>
  closeModal: () => Promise<void>
  triggerEmergencyPeek: () => Promise<{ ok: boolean; reason?: string }>
  finishEmergencyPeek: () => Promise<{ ok: boolean }>
  getHistory: () => Promise<FlowSessionRecord[]>
  setCapsuleExpanded: (expanded: boolean) => Promise<void>
  minimizeMain: () => Promise<void>
  hideMain: () => Promise<void>
  openMain: () => Promise<void>
  onStateChanged: (cb: (state: FlowLiveState) => void) => () => void
  onHistoryUpdated: (cb: (history: FlowSessionRecord[]) => void) => () => void
  onConfigUpdated: (cb: (config: FlowConfig) => void) => () => void
  onThemeChanged: (cb: (theme: SystemThemeState) => void) => () => void
  onDisplaysChanged: (cb: (displays: DisplayInfo[]) => void) => () => void
  onSpotlightUpdated: (cb: (data: SpotlightStatePayload) => void) => () => void
  onModalModeChanged: (cb: (mode: ModalOverlayMode) => void) => () => void
}

declare global {
  interface Window {
    flowAPI: FlowBridgeAPI
  }
}
