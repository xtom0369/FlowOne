import type { PlatformController } from './types'
import { WindowsPlatformController } from './windows'
import { MacOSPlatformController } from './macos'
import type { RunningAppInfo, SystemStatusSnapshot } from '../../shared/types'

class FallbackPlatformController implements PlatformController {
  readonly platformName = 'other' as const
  async init(): Promise<void> {}
  async dispose(): Promise<void> {}
  async listRunningApps(): Promise<RunningAppInfo[]> {
    return []
  }
  async getForegroundApp() {
    return null
  }
  async getTaskbarAutoHide(): Promise<boolean> {
    return false
  }
  async setTaskbarAutoHide(): Promise<void> {}
  async getDesktopIconsVisible(): Promise<boolean> {
    return true
  }
  async setDesktopIconsVisible(): Promise<void> {}
  async enableDoNotDisturb(): Promise<Record<string, number | null>> {
    return {}
  }
  async restoreDoNotDisturb(): Promise<void> {}
  async minimizeUnrelatedWindows(): Promise<string[]> {
    return []
  }
  async minimizeGuardedApps(): Promise<string[]> {
    return []
  }
  async restoreGuardedApps(): Promise<void> {}
  async focusWorkApp(): Promise<void> {}
  async closeActiveBrowserTab(): Promise<void> {}
  async restoreFromSnapshot(_snapshot: SystemStatusSnapshot): Promise<void> {}
}

export function createPlatformController(): PlatformController {
  if (process.platform === 'win32') {
    return new WindowsPlatformController()
  }
  if (process.platform === 'darwin') {
    return new MacOSPlatformController()
  }
  return new FallbackPlatformController()
}
