import { execFile } from 'child_process'
import { promisify } from 'util'
import type { RunningAppInfo, SystemStatusSnapshot } from '../../shared/types'
import type { ForegroundWindowInfo, PlatformController } from './types'

const execFileAsync = promisify(execFile)

async function runJxa<T = any>(script: string): Promise<T> {
  const { stdout } = await execFileAsync('osascript', ['-l', 'JavaScript', '-e', script], {
    timeout: 5000
  })
  const trimmed = stdout.trim()
  if (!trimmed) return null as unknown as T
  return JSON.parse(trimmed) as T
}

export class MacOSPlatformController implements PlatformController {
  readonly platformName = 'darwin' as const

  async init(): Promise<void> {}

  async dispose(): Promise<void> {}

  async listRunningApps(ownPid: number): Promise<RunningAppInfo[]> {
    try {
      const script = `
        const se = Application('System Events');
        const procs = se.processes.whose({ backgroundOnly: false })();
        const out = [];
        for (const p of procs) {
          const pid = p.unixId();
          if (pid === ${ownPid}) continue;
          const name = p.name();
          if (name === 'Finder' || name === 'Dock' || name === 'ControlCenter') continue;
          let title = name;
          try {
            const wins = p.windows();
            if (wins.length > 0 && wins[0].name()) title = wins[0].name();
          } catch (e) {}
          out.push({
            id: name,
            processName: name,
            title: title,
            pid: pid,
            isMinimized: !p.visible()
          });
        }
        JSON.stringify(out);
      `
      const apps = await runJxa<RunningAppInfo[]>(script)
      return Array.isArray(apps) ? apps : []
    } catch (err) {
      console.warn('[MacOSBridge] listRunningApps error:', err)
      return []
    }
  }

  async getForegroundApp(): Promise<ForegroundWindowInfo | null> {
    try {
      const script = `
        const se = Application('System Events');
        const procs = se.processes.whose({ frontmost: true })();
        if (!procs.length) {
          JSON.stringify(null);
        } else {
          const p = procs[0];
          let title = p.name();
          let rect = null;
          try {
            const wins = p.windows();
            if (wins.length > 0) {
              if (wins[0].name()) title = wins[0].name();
              const pos = wins[0].position();
              const sz = wins[0].size();
              if (pos && sz) {
                rect = { x: pos[0], y: pos[1], width: sz[0], height: sz[1] };
              }
            }
          } catch (e) {}
          JSON.stringify({
            processName: p.name(),
            title: title,
            pid: p.unixId(),
            rect: rect
          });
        }
      `
      return await runJxa<ForegroundWindowInfo | null>(script)
    } catch {
      return null
    }
  }

  async getTaskbarAutoHide(): Promise<boolean> {
    try {
      const script = `
        const se = Application('System Events');
        JSON.stringify(Boolean(se.dockPreferences.autohide()));
      `
      return Boolean(await runJxa<boolean>(script))
    } catch {
      return false
    }
  }

  async setTaskbarAutoHide(enable: boolean): Promise<void> {
    try {
      const script = `
        const se = Application('System Events');
        se.dockPreferences.autohide = ${enable ? 'true' : 'false'};
        JSON.stringify(true);
      `
      await runJxa(script)
    } catch (err) {
      console.warn('[MacOSBridge] setTaskbarAutoHide error:', err)
    }
  }

  async getDesktopIconsVisible(): Promise<boolean> {
    try {
      const { stdout } = await execFileAsync('defaults', [
        'read',
        'com.apple.finder',
        'CreateDesktop'
      ])
      const val = stdout.trim().toLowerCase()
      return val !== '0' && val !== 'false'
    } catch {
      return true
    }
  }

  async setDesktopIconsVisible(visible: boolean): Promise<void> {
    try {
      await execFileAsync('defaults', [
        'write',
        'com.apple.finder',
        'CreateDesktop',
        '-bool',
        visible ? 'true' : 'false'
      ])
      await execFileAsync('killall', ['Finder'])
    } catch {
      // ignore
    }
  }

  async enableDoNotDisturb(): Promise<Record<string, number | null>> {
    try {
      const { stdout } = await execFileAsync('osascript', [
        '-e',
        'alert volume of (get volume settings)'
      ])
      const prevAlertVol = parseInt(stdout.trim(), 10)
      await execFileAsync('osascript', ['-e', 'set volume alert volume 0'])
      return {
        macAlertVolume: Number.isNaN(prevAlertVol) ? 75 : prevAlertVol
      }
    } catch {
      return {}
    }
  }

  async restoreDoNotDisturb(previousState: Record<string, number | null>): Promise<void> {
    try {
      const vol = previousState?.macAlertVolume
      if (typeof vol === 'number') {
        await execFileAsync('osascript', [
          '-e',
          `set volume alert volume ${Math.max(0, Math.min(100, vol))}`
        ])
      }
    } catch {
      // ignore
    }
  }

  async minimizeUnrelatedWindows(allowedProcessNames: string[], ownPid: number): Promise<string[]> {
    try {
      const allowedJson = JSON.stringify(allowedProcessNames.map((s) => s.toLowerCase()))
      const script = `
        const allowed = new Set(${allowedJson});
        const se = Application('System Events');
        const procs = se.processes.whose({ backgroundOnly: false })();
        const hidden = [];
        for (const p of procs) {
          const pid = p.unixId();
          if (pid === ${ownPid}) continue;
          const name = p.name();
          if (name === 'Finder') continue;
          if (allowed.has(name.toLowerCase())) continue;
          if (p.visible()) {
            try {
              p.visible = false;
              hidden.push(name);
            } catch (e) {}
          }
        }
        JSON.stringify(hidden);
      `
      const res = await runJxa<string[]>(script)
      return Array.isArray(res) ? res : []
    } catch {
      return []
    }
  }

  async minimizeGuardedApps(
    keywords: string[],
    ownPid: number,
    excludeProcesses: string[] = []
  ): Promise<string[]> {
    try {
      const kwJson = JSON.stringify(keywords.map((s) => s.toLowerCase()).filter(Boolean))
      const exclJson = JSON.stringify(excludeProcesses.map((s) => s.toLowerCase()).filter(Boolean))
      const script = `
        const kws = ${kwJson};
        const excluded = new Set(${exclJson});
        const se = Application('System Events');
        const procs = se.processes.whose({ backgroundOnly: false })();
        const matched = [];
        for (const p of procs) {
          if (p.unixId() === ${ownPid}) continue;
          if (!p.visible()) continue;
          const name = p.name();
          const lower = name.toLowerCase();
          if (excluded.has(lower)) continue;
          const hit = kws.some(k => lower === k || (k.length >= 4 && lower.includes(k)));
          if (hit) {
            try {
              p.visible = false;
              matched.push(name);
            } catch (e) {}
          }
        }
        JSON.stringify(matched);
      `
      const res = await runJxa<string[]>(script)
      return Array.isArray(res) ? res : []
    } catch {
      return []
    }
  }

  async restoreGuardedApps(keywords: string[]): Promise<void> {
    try {
      const kwJson = JSON.stringify(keywords.map((s) => s.toLowerCase()).filter(Boolean))
      const script = `
        const kws = ${kwJson};
        const se = Application('System Events');
        const procs = se.processes.whose({ backgroundOnly: false })();
        for (const p of procs) {
          const name = p.name();
          const lower = name.toLowerCase();
          if (kws.some(k => lower.includes(k))) {
            try {
              p.visible = true;
              p.frontmost = true;
              break;
            } catch (e) {}
          }
        }
        JSON.stringify(true);
      `
      await runJxa(script)
    } catch {
      // ignore
    }
  }

  async focusWorkApp(allowedProcessNames: string[]): Promise<void> {
    if (!allowedProcessNames.length) return
    try {
      const allowedJson = JSON.stringify(allowedProcessNames.map((s) => s.toLowerCase()))
      const script = `
        const allowed = new Set(${allowedJson});
        const se = Application('System Events');
        const procs = se.processes.whose({ backgroundOnly: false })();
        for (const p of procs) {
          if (allowed.has(p.name().toLowerCase())) {
            p.visible = true;
            p.frontmost = true;
            break;
          }
        }
        JSON.stringify(true);
      `
      await runJxa(script)
    } catch {
      // ignore
    }
  }

  async closeActiveBrowserTab(): Promise<void> {
    try {
      await execFileAsync('osascript', [
        '-e',
        'tell application "System Events" to keystroke "w" using command down'
      ])
    } catch {
      // ignore
    }
  }

  async restoreFromSnapshot(snapshot: SystemStatusSnapshot): Promise<void> {
    if (typeof snapshot.taskbarWasAutoHide === 'boolean') {
      await this.setTaskbarAutoHide(snapshot.taskbarWasAutoHide)
    }
    if (typeof snapshot.desktopIconsWereVisible === 'boolean') {
      await this.setDesktopIconsVisible(snapshot.desktopIconsWereVisible)
    }
    if (snapshot.dndPreviousState) {
      await this.restoreDoNotDisturb(snapshot.dndPreviousState)
    }
  }
}
