import type { RunningAppInfo, SystemStatusSnapshot, WindowRect } from '../../shared/types'

export interface ForegroundWindowInfo {
  processName: string
  title: string
  pid: number
  hwnd?: string
  rect?: WindowRect
  ownerRect?: WindowRect
  isMaximized?: boolean
}

export interface PlatformController {
  readonly platformName: 'win32' | 'darwin' | 'other'
  init(): Promise<void>
  dispose(): Promise<void>

  /** List currently visible user-facing apps/windows */
  listRunningApps(ownPid: number): Promise<RunningAppInfo[]>

  /** Get currently active foreground app/window including bounds for Spotlight */
  getForegroundApp(): Promise<ForegroundWindowInfo | null>

  /** Read and set Taskbar (Windows) or Dock (macOS) auto-hide / deep hide */
  getTaskbarAutoHide(): Promise<boolean>
  setTaskbarAutoHide(enable: boolean, deepHide?: boolean): Promise<void>

  /** Read and set Desktop file/folder icons visibility */
  getDesktopIconsVisible(): Promise<boolean>
  setDesktopIconsVisible(visible: boolean): Promise<void>

  /** Enable Do Not Disturb / silence notifications, returning previous state for restoration */
  enableDoNotDisturb(): Promise<Record<string, number | null>>
  restoreDoNotDisturb(previousState: Record<string, number | null>): Promise<void>

  /** Minimize/hide all windows not in allowedProcessNames (case-insensitive) */
  minimizeUnrelatedWindows(allowedProcessNames: string[], ownPid: number): Promise<string[]>

  /** Minimize/hide windows matching guarded keywords (skipping excluded/whitelisted processes) */
  minimizeGuardedApps(
    keywords: string[],
    ownPid: number,
    excludeProcesses?: string[]
  ): Promise<string[]>

  /** Restore/bring forward guarded IM apps during 60s Emergency Peek */
  restoreGuardedApps(keywords: string[]): Promise<void>

  /** Focus one of the user's allowed work apps */
  focusWorkApp(allowedProcessNames: string[]): Promise<void>

  /** Send Ctrl+W (Win) or Cmd+W (Mac) to close an intercepted distracting browser tab */
  closeActiveBrowserTab(hwnd?: string): Promise<void>

  /** Apply saved crash-recovery snapshot if needed */
  restoreFromSnapshot(snapshot: SystemStatusSnapshot): Promise<void>
}
