import { spawn, type ChildProcessWithoutNullStreams } from 'child_process'
import type { RunningAppInfo, SystemStatusSnapshot } from '../../shared/types'
import type { ForegroundWindowInfo, PlatformController } from './types'

interface PendingRequest {
  resolve: (val: any) => void
  reject: (err: Error) => void
  timer: NodeJS.Timeout
}

const PS_BRIDGE_SCRIPT = `
$ErrorActionPreference = 'Stop'

$csharpSource = @"
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

public class WindowEntry {
    public string ProcessName { get; set; }
    public string Title { get; set; }
    public int Pid { get; set; }
    public long Hwnd { get; set; }
    public bool IsMinimized { get; set; }
    public bool IsMaximized { get; set; }
    public int X { get; set; }
    public int Y { get; set; }
    public int Width { get; set; }
    public int Height { get; set; }
    public int OwnerX { get; set; }
    public int OwnerY { get; set; }
    public int OwnerWidth { get; set; }
    public int OwnerHeight { get; set; }
}

public static class FlowWin32 {
    static FlowWin32() {
        try { SetProcessDPIAware(); } catch {}
    }

    public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    [DllImport("user32.dll")]
    public static extern bool SetProcessDPIAware();

    [DllImport("user32.dll")]
    public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

    [DllImport("user32.dll")]
    public static extern bool IsWindowVisible(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern bool IsIconic(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern bool IsZoomed(IntPtr hWnd);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

    [DllImport("user32.dll")]
    public static extern int GetWindowTextLength(IntPtr hWnd);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

    [DllImport("user32.dll")]
    public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

    [DllImport("user32.dll")]
    public static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    public static extern IntPtr GetAncestor(IntPtr hwnd, uint gaFlags);

    [DllImport("user32.dll")]
    public static extern bool SetForegroundWindow(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

    [DllImport("user32.dll")]
    public static extern bool ShowWindowAsync(IntPtr hWnd, int nCmdShow);

    [DllImport("user32.dll")]
    public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

    [DllImport("user32.dll")]
    public static extern int GetWindowLong(IntPtr hWnd, int nIndex);

    [DllImport("dwmapi.dll")]
    public static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out int pvAttribute, int cbAttribute);

    [DllImport("dwmapi.dll")]
    public static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out RECT pvAttribute, int cbAttribute);

    [DllImport("shell32.dll")]
    public static extern uint SHAppBarMessage(uint dwMessage, ref APPBARDATA pData);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern IntPtr FindWindow(string lpClassName, string lpWindowName);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern IntPtr FindWindowEx(IntPtr hwndParent, IntPtr hwndChildAfter, string lpszClass, string lpszWindow);

    [DllImport("user32.dll")]
    public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);

    [DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Auto)]
    public static extern IntPtr SendMessageTimeout(
        IntPtr hWnd, uint Msg, IntPtr wParam, string lParam,
        uint fuFlags, uint uTimeout, out IntPtr lpdwResult);

    [StructLayout(LayoutKind.Sequential)]
    public struct RECT {
        public int left;
        public int top;
        public int right;
        public int bottom;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct APPBARDATA {
        public int cbSize;
        public IntPtr hWnd;
        public uint uCallbackMessage;
        public uint uEdge;
        public RECT rc;
        public IntPtr lParam;
    }

    private const uint ABM_GETSTATE = 0x00000004;
    private const uint ABM_SETSTATE = 0x0000000A;
    private const int ABS_AUTOHIDE = 0x00000001;
    private const int ABS_ALWAYSONTOP = 0x00000002;

    private const int SW_HIDE = 0;
    private const int SW_SHOW = 5;
    private const int SW_MINIMIZE = 6;
    private const int SW_RESTORE = 9;
    private const int SW_FORCEMINIMIZE = 11;

    private const int GWL_EXSTYLE = -20;
    private const int WS_EX_TOOLWINDOW = 0x00000080;
    private const int DWMWA_EXTENDED_FRAME_BOUNDS = 9;
    private const int DWMWA_CLOAKED = 14;

    private static readonly HashSet<string> IgnoredClasses = new HashSet<string>(StringComparer.OrdinalIgnoreCase) {
        "Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd",
        "Windows.UI.Core.CoreWindow", "MultitaskingViewFrame", "NotifyIconOverflowWindow"
    };

    private static readonly HashSet<string> IgnoredProcesses = new HashSet<string>(StringComparer.OrdinalIgnoreCase) {
        "SearchHost", "SearchApp", "StartMenuExperienceHost", "ShellExperienceHost",
        "TextInputHost", "LockApp", "ApplicationFrameHost"
    };

    public static bool GetTaskbarAutoHide() {
        APPBARDATA abd = new APPBARDATA();
        abd.cbSize = Marshal.SizeOf(typeof(APPBARDATA));
        abd.hWnd = FindWindow("Shell_TrayWnd", null);
        uint state = SHAppBarMessage(ABM_GETSTATE, ref abd);
        return (state & ABS_AUTOHIDE) != 0;
    }

    public static void SetTaskbarAutoHide(bool enable, bool deepHide) {
        IntPtr primaryTray = FindWindow("Shell_TrayWnd", null);

        // Always restore visibility first when unhiding, or apply deep hide after setting autohide
        if (!deepHide) {
            if (primaryTray != IntPtr.Zero) ShowWindow(primaryTray, SW_SHOW);
            EnumWindows(delegate(IntPtr h, IntPtr lp) {
                if (string.Equals(ReadClassName(h), "Shell_SecondaryTrayWnd", StringComparison.OrdinalIgnoreCase)) {
                    ShowWindow(h, SW_SHOW);
                }
                return true;
            }, IntPtr.Zero);
        }

        APPBARDATA abd = new APPBARDATA();
        abd.cbSize = Marshal.SizeOf(typeof(APPBARDATA));
        abd.hWnd = primaryTray;
        abd.lParam = (IntPtr)(enable ? (ABS_AUTOHIDE | ABS_ALWAYSONTOP) : ABS_ALWAYSONTOP);
        SHAppBarMessage(ABM_SETSTATE, ref abd);

        if (deepHide) {
            if (primaryTray != IntPtr.Zero) ShowWindow(primaryTray, SW_HIDE);
            EnumWindows(delegate(IntPtr h, IntPtr lp) {
                if (string.Equals(ReadClassName(h), "Shell_SecondaryTrayWnd", StringComparison.OrdinalIgnoreCase)) {
                    ShowWindow(h, SW_HIDE);
                }
                return true;
            }, IntPtr.Zero);
        }
    }

    private static IntPtr FindDesktopIconsListView() {
        IntPtr progman = FindWindow("Progman", null);
        IntPtr defView = FindWindowEx(progman, IntPtr.Zero, "SHELLDLL_DefView", null);
        if (defView == IntPtr.Zero) {
            EnumWindows(delegate(IntPtr topHwnd, IntPtr lParam) {
                if (string.Equals(ReadClassName(topHwnd), "WorkerW", StringComparison.OrdinalIgnoreCase)) {
                    IntPtr found = FindWindowEx(topHwnd, IntPtr.Zero, "SHELLDLL_DefView", null);
                    if (found != IntPtr.Zero) {
                        defView = found;
                        return false;
                    }
                }
                return true;
            }, IntPtr.Zero);
        }
        if (defView == IntPtr.Zero) return IntPtr.Zero;
        IntPtr listView = FindWindowEx(defView, IntPtr.Zero, "SysListView32", null);
        return listView != IntPtr.Zero ? listView : defView;
    }

    public static bool GetDesktopIconsVisible() {
        IntPtr lv = FindDesktopIconsListView();
        if (lv == IntPtr.Zero) return true;
        return IsWindowVisible(lv);
    }

    public static void SetDesktopIconsVisible(bool visible) {
        IntPtr lv = FindDesktopIconsListView();
        if (lv != IntPtr.Zero) {
            ShowWindow(lv, visible ? SW_SHOW : SW_HIDE);
        }
    }

    public static void CloseBrowserTab(long hwndVal) {
        if (hwndVal != 0) {
            SetForegroundWindow(new IntPtr(hwndVal));
            Thread.Sleep(35);
        }
        // Ctrl + W
        keybd_event(0x11, 0, 0, UIntPtr.Zero);
        keybd_event(0x57, 0, 0, UIntPtr.Zero);
        keybd_event(0x57, 0, 2, UIntPtr.Zero);
        keybd_event(0x11, 0, 2, UIntPtr.Zero);
    }

    public static void BroadcastSettingChange() {
        IntPtr result;
        SendMessageTimeout((IntPtr)0xffff, 0x001A, IntPtr.Zero, "ImmersiveColorSet", 0x0002, 500, out result);
    }

    private static string ReadWindowTitle(IntPtr hWnd) {
        int len = GetWindowTextLength(hWnd);
        if (len <= 0) return string.Empty;
        StringBuilder sb = new StringBuilder(len + 2);
        GetWindowText(hWnd, sb, sb.Capacity);
        return sb.ToString().Trim();
    }

    private static string ReadClassName(IntPtr hWnd) {
        StringBuilder sb = new StringBuilder(128);
        GetClassName(hWnd, sb, sb.Capacity);
        return sb.ToString();
    }

    private static bool IsCloaked(IntPtr hWnd) {
        int cloaked = 0;
        int hr = DwmGetWindowAttribute(hWnd, DWMWA_CLOAKED, out cloaked, sizeof(int));
        return hr == 0 && cloaked != 0;
    }

    private static RECT ReadWindowBounds(IntPtr hWnd) {
        RECT r = new RECT();
        int hr = DwmGetWindowAttribute(hWnd, DWMWA_EXTENDED_FRAME_BOUNDS, out r, Marshal.SizeOf(typeof(RECT)));
        if (hr != 0) {
            GetWindowRect(hWnd, out r);
        }
        return r;
    }

    public static List<WindowEntry> EnumUserWindows(int ownPid) {
        List<WindowEntry> list = new List<WindowEntry>();
        EnumWindows(delegate(IntPtr hWnd, IntPtr lParam) {
            if (!IsWindowVisible(hWnd)) return true;
            if (IsCloaked(hWnd)) return true;

            int exStyle = GetWindowLong(hWnd, GWL_EXSTYLE);
            if ((exStyle & WS_EX_TOOLWINDOW) != 0) return true;

            string cls = ReadClassName(hWnd);
            if (IgnoredClasses.Contains(cls)) return true;

            string title = ReadWindowTitle(hWnd);
            if (string.IsNullOrEmpty(title)) return true;

            uint pid = 0;
            GetWindowThreadProcessId(hWnd, out pid);
            if (pid == 0 || (int)pid == ownPid) return true;

            string procName = "";
            try {
                Process p = Process.GetProcessById((int)pid);
                procName = p.ProcessName;
            } catch {
                return true;
            }

            if (string.IsNullOrEmpty(procName) || IgnoredProcesses.Contains(procName)) return true;
            if (string.Equals(procName, "explorer", StringComparison.OrdinalIgnoreCase) && string.Equals(title, "Program Manager", StringComparison.OrdinalIgnoreCase)) {
                return true;
            }

            WindowEntry entry = new WindowEntry();
            entry.ProcessName = procName;
            entry.Title = title;
            entry.Pid = (int)pid;
            entry.Hwnd = hWnd.ToInt64();
            entry.IsMinimized = IsIconic(hWnd);
            entry.IsMaximized = IsZoomed(hWnd);
            list.Add(entry);
            return true;
        }, IntPtr.Zero);
        return list;
    }

    public static WindowEntry GetActiveWindow() {
        IntPtr hWnd = GetForegroundWindow();
        if (hWnd == IntPtr.Zero) return null;
        string cls = ReadClassName(hWnd);
        if (IgnoredClasses.Contains(cls)) return null;

        uint pid = 0;
        GetWindowThreadProcessId(hWnd, out pid);
        if (pid == 0) return null;
        string procName = "";
        try {
            procName = Process.GetProcessById((int)pid).ProcessName;
        } catch {
            return null;
        }

        RECT bounds = ReadWindowBounds(hWnd);
        WindowEntry entry = new WindowEntry();
        entry.ProcessName = procName;
        entry.Title = ReadWindowTitle(hWnd);
        entry.Pid = (int)pid;
        entry.Hwnd = hWnd.ToInt64();
        entry.IsMinimized = IsIconic(hWnd);
        entry.IsMaximized = IsZoomed(hWnd);
        entry.X = bounds.left;
        entry.Y = bounds.top;
        entry.Width = Math.Max(0, bounds.right - bounds.left);
        entry.Height = Math.Max(0, bounds.bottom - bounds.top);

        // Include root owner window bounds if foreground is a child dialog (e.g. Save/Find)
        IntPtr rootOwner = GetAncestor(hWnd, 3);
        if (rootOwner != IntPtr.Zero && rootOwner != hWnd && IsWindowVisible(rootOwner) && !IsIconic(rootOwner)) {
            RECT ownerBounds = ReadWindowBounds(rootOwner);
            entry.OwnerX = ownerBounds.left;
            entry.OwnerY = ownerBounds.top;
            entry.OwnerWidth = Math.Max(0, ownerBounds.right - ownerBounds.left);
            entry.OwnerHeight = Math.Max(0, ownerBounds.bottom - ownerBounds.top);
            if (IsZoomed(rootOwner)) entry.IsMaximized = true;
        }
        return entry;
    }

    public static List<string> MinimizeUnrelated(string[] allowedProcesses, int ownPid) {
        HashSet<string> allowed = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        if (allowedProcesses != null) {
            foreach (string s in allowedProcesses) {
                if (!string.IsNullOrWhiteSpace(s)) allowed.Add(s.Trim());
            }
        }
        List<string> minimized = new List<string>();
        List<WindowEntry> windows = EnumUserWindows(ownPid);
        IntPtr fg = GetForegroundWindow();
        foreach (WindowEntry w in windows) {
            if (w.IsMinimized) continue;
            if (allowed.Contains(w.ProcessName)) continue;
            IntPtr hWnd = new IntPtr(w.Hwnd);
            ShowWindowAsync(hWnd, hWnd == fg ? SW_FORCEMINIMIZE : SW_MINIMIZE);
            minimized.Add(w.ProcessName);
        }
        return minimized;
    }

    private static readonly HashSet<string> BrowserProcesses = new HashSet<string>(StringComparer.OrdinalIgnoreCase) {
        "chrome", "msedge", "firefox", "brave", "arc", "vivaldi", "opera",
        "360se", "360chrome", "qqbrowser", "sogouexplorer", "quark", "doubao"
    };

    private static bool MatchesKeywords(WindowEntry w, string[] keywords) {
        if (keywords == null) return false;
        bool isBrowser = BrowserProcesses.Contains(w.ProcessName);
        foreach (string kw in keywords) {
            if (string.IsNullOrWhiteSpace(kw)) continue;
            string k = kw.Trim();
            if (string.Equals(w.ProcessName, k, StringComparison.OrdinalIgnoreCase)) return true;
            // Only do process substring match for longer names (>= 4 chars) to avoid matching short tokens like "TIM" / "QQ"
            if (k.Length >= 4 && w.ProcessName.IndexOf(k, StringComparison.OrdinalIgnoreCase) >= 0) return true;
            // Never match browser tab titles in process-level app guard (browsers are handled by Browser Site Guard)
            // And for non-browser titles, require length >= 4 or non-ASCII (e.g. Chinese app names like 微信/飞书/钉钉)
            if (!isBrowser && !string.IsNullOrEmpty(w.Title)) {
                bool hasNonAscii = false;
                for (int i = 0; i < k.Length; i++) {
                    if (k[i] > 127) { hasNonAscii = true; break; }
                }
                if ((hasNonAscii && k.Length >= 2) || k.Length >= 5) {
                    if (w.Title.IndexOf(k, StringComparison.OrdinalIgnoreCase) >= 0) return true;
                }
            }
        }
        return false;
    }

    public static List<string> MinimizeMatching(string[] keywords, int ownPid, string[] excludeProcesses) {
        HashSet<string> excluded = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        if (excludeProcesses != null) {
            foreach (string s in excludeProcesses) {
                if (!string.IsNullOrWhiteSpace(s)) excluded.Add(s.Trim());
            }
        }
        List<string> matched = new List<string>();
        List<WindowEntry> windows = EnumUserWindows(ownPid);
        IntPtr fg = GetForegroundWindow();
        foreach (WindowEntry w in windows) {
            if (w.IsMinimized) continue;
            if (excluded.Contains(w.ProcessName)) continue;
            if (MatchesKeywords(w, keywords)) {
                IntPtr hWnd = new IntPtr(w.Hwnd);
                ShowWindowAsync(hWnd, hWnd == fg ? SW_FORCEMINIMIZE : SW_MINIMIZE);
                matched.Add(w.ProcessName);
            }
        }
        return matched;
    }

    public static void RestoreMatching(string[] keywords, int ownPid) {
        List<WindowEntry> windows = EnumUserWindows(ownPid);
        IntPtr firstHwnd = IntPtr.Zero;
        foreach (WindowEntry w in windows) {
            if (MatchesKeywords(w, keywords)) {
                IntPtr hWnd = new IntPtr(w.Hwnd);
                if (w.IsMinimized) {
                    ShowWindowAsync(hWnd, SW_RESTORE);
                }
                if (firstHwnd == IntPtr.Zero) firstHwnd = hWnd;
            }
        }
        if (firstHwnd != IntPtr.Zero) {
            SetForegroundWindow(firstHwnd);
        }
    }

    public static void FocusAllowed(string[] allowedProcesses, int ownPid) {
        if (allowedProcesses == null || allowedProcesses.Length == 0) return;
        HashSet<string> allowed = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (string s in allowedProcesses) {
            if (!string.IsNullOrWhiteSpace(s)) allowed.Add(s.Trim());
        }
        List<WindowEntry> windows = EnumUserWindows(ownPid);
        foreach (WindowEntry w in windows) {
            if (allowed.Contains(w.ProcessName)) {
                IntPtr hWnd = new IntPtr(w.Hwnd);
                if (w.IsMinimized) {
                    ShowWindowAsync(hWnd, SW_RESTORE);
                }
                SetForegroundWindow(hWnd);
                break;
            }
        }
    }
}
"@

Add-Type -TypeDefinition $csharpSource -Language CSharp

function Get-RegDwordOrNull($path, $name) {
    if (-not (Test-Path $path)) { return $null }
    $prop = Get-ItemProperty -Path $path -Name $name -ErrorAction SilentlyContinue
    if ($null -eq $prop) { return $null }
    return [int]$prop.$name
}

function Set-RegDwordOrRestore($path, $name, $val) {
    if (-not (Test-Path $path)) {
        New-Item -Path $path -Force | Out-Null
    }
    if ($null -eq $val) {
        Remove-ItemProperty -Path $path -Name $name -ErrorAction SilentlyContinue
    } else {
        Set-ItemProperty -Path $path -Name $name -Value ([int]$val) -Type DWord -Force
    }
}

Write-Output "@@READY@@"

while ($true) {
    $line = [Console]::In.ReadLine()
    if ($null -eq $line) { break }
    $line = $line.Trim()
    if ($line -eq "") { continue }

    $resp = @{ id = ""; ok = $true; data = $null; error = $null }
    try {
        $jsonIn = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($line))
        $req = $jsonIn | ConvertFrom-Json
        $resp.id = $req.id
        $action = $req.action
        $p = $req.payload

        switch ($action) {
            "listRunningApps" {
                $wins = [FlowWin32]::EnumUserWindows([int]$p.ownPid)
                $resp.data = $wins.ToArray()
            }
            "getForegroundApp" {
                $resp.data = [FlowWin32]::GetActiveWindow()
            }
            "getTaskbarAutoHide" {
                $resp.data = [FlowWin32]::GetTaskbarAutoHide()
            }
            "setTaskbarAutoHide" {
                [FlowWin32]::SetTaskbarAutoHide([bool]$p.enable, [bool]$p.deepHide)
                $resp.data = $true
            }
            "getDesktopIconsVisible" {
                $resp.data = [FlowWin32]::GetDesktopIconsVisible()
            }
            "setDesktopIconsVisible" {
                [FlowWin32]::SetDesktopIconsVisible([bool]$p.visible)
                $resp.data = $true
            }
            "closeBrowserTab" {
                $hwndVal = [long]0
                if ($null -ne $p.hwnd -and $p.hwnd -ne "") { $hwndVal = [long]$p.hwnd }
                [FlowWin32]::CloseBrowserTab($hwndVal)
                $resp.data = $true
            }
            "enableDnd" {
                $notifPath = "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Notifications\\Settings"
                $pushPath = "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\PushNotifications"
                $prev = @{
                    NOC_GLOBAL_SETTING_TOASTS_ENABLED = (Get-RegDwordOrNull $notifPath "NOC_GLOBAL_SETTING_TOASTS_ENABLED")
                    NOC_GLOBAL_SETTING_ALLOW_NOTIFICATION_SOUND = (Get-RegDwordOrNull $notifPath "NOC_GLOBAL_SETTING_ALLOW_NOTIFICATION_SOUND")
                    ToastEnabled = (Get-RegDwordOrNull $pushPath "ToastEnabled")
                }
                Set-RegDwordOrRestore $notifPath "NOC_GLOBAL_SETTING_TOASTS_ENABLED" 0
                Set-RegDwordOrRestore $notifPath "NOC_GLOBAL_SETTING_ALLOW_NOTIFICATION_SOUND" 0
                Set-RegDwordOrRestore $pushPath "ToastEnabled" 0
                [FlowWin32]::BroadcastSettingChange()
                $resp.data = $prev
            }
            "restoreDnd" {
                $notifPath = "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Notifications\\Settings"
                $pushPath = "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\PushNotifications"
                if ($null -ne $p.prev) {
                    Set-RegDwordOrRestore $notifPath "NOC_GLOBAL_SETTING_TOASTS_ENABLED" $p.prev.NOC_GLOBAL_SETTING_TOASTS_ENABLED
                    Set-RegDwordOrRestore $notifPath "NOC_GLOBAL_SETTING_ALLOW_NOTIFICATION_SOUND" $p.prev.NOC_GLOBAL_SETTING_ALLOW_NOTIFICATION_SOUND
                    Set-RegDwordOrRestore $pushPath "ToastEnabled" $p.prev.ToastEnabled
                    [FlowWin32]::BroadcastSettingChange()
                }
                $resp.data = $true
            }
            "minimizeUnrelated" {
                $allowed = @()
                if ($null -ne $p.allowed) { $allowed = [string[]]@($p.allowed) }
                $res = [FlowWin32]::MinimizeUnrelated($allowed, [int]$p.ownPid)
                $resp.data = $res.ToArray()
            }
            "minimizeGuarded" {
                $kws = @()
                if ($null -ne $p.keywords) { $kws = [string[]]@($p.keywords) }
                $excl = @()
                if ($null -ne $p.exclude) { $excl = [string[]]@($p.exclude) }
                $res = [FlowWin32]::MinimizeMatching($kws, [int]$p.ownPid, $excl)
                $resp.data = $res.ToArray()
            }
            "restoreGuarded" {
                $kws = @()
                if ($null -ne $p.keywords) { $kws = [string[]]@($p.keywords) }
                [FlowWin32]::RestoreMatching($kws, [int]$p.ownPid)
                $resp.data = $true
            }
            "focusWorkApp" {
                $allowed = @()
                if ($null -ne $p.allowed) { $allowed = [string[]]@($p.allowed) }
                [FlowWin32]::FocusAllowed($allowed, [int]$p.ownPid)
                $resp.data = $true
            }
            default {
                throw "Unknown action: $action"
            }
        }
    } catch {
        $resp.ok = $false
        $resp.error = $_.Exception.Message
    }

    $outJson = $resp | ConvertTo-Json -Compress -Depth 6
    $outB64 = [System.Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($outJson))
    Write-Output ("@@FLOW@@" + $outB64)
}
`

export class WindowsPlatformController implements PlatformController {
  readonly platformName = 'win32' as const
  private ps: ChildProcessWithoutNullStreams | null = null
  private readyPromise: Promise<void> | null = null
  private seq = 0
  private pending = new Map<string, PendingRequest>()
  private stdoutBuffer = ''

  async init(): Promise<void> {
    if (this.readyPromise) return this.readyPromise

    this.readyPromise = new Promise<void>((resolve, reject) => {
      const bootstrap =
        '$b=[Console]::In.ReadLine();$s=[System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($b));Invoke-Expression $s'
      const proc = spawn(
        'powershell.exe',
        ['-NoLogo', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', bootstrap],
        {
          windowsHide: true,
          stdio: ['pipe', 'pipe', 'pipe']
        }
      )

      const scriptB64 = Buffer.from(PS_BRIDGE_SCRIPT, 'utf8').toString('base64')
      proc.stdin.write(scriptB64 + '\n')

      this.ps = proc
      let initialized = false

      const initTimeout = setTimeout(() => {
        if (!initialized) {
          initialized = true
          reject(new Error('Windows PowerShell bridge initialization timed out'))
        }
      }, 10000)

      proc.stdout.setEncoding('utf8')
      proc.stdout.on('data', (chunk: string) => {
        this.stdoutBuffer += chunk
        const lines = this.stdoutBuffer.split(/\r?\n/)
        this.stdoutBuffer = lines.pop() ?? ''

        for (const rawLine of lines) {
          const line = rawLine.trim()
          if (!line) continue
          if (line === '@@READY@@') {
            if (!initialized) {
              initialized = true
              clearTimeout(initTimeout)
              resolve()
            }
            continue
          }
          if (line.startsWith('@@FLOW@@')) {
            const b64 = line.slice('@@FLOW@@'.length)
            try {
              const jsonStr = Buffer.from(b64, 'base64').toString('utf8')
              const parsed = JSON.parse(jsonStr)
              const req = this.pending.get(parsed.id)
              if (req) {
                clearTimeout(req.timer)
                this.pending.delete(parsed.id)
                if (parsed.ok) {
                  req.resolve(parsed.data)
                } else {
                  req.reject(new Error(parsed.error || 'Bridge error'))
                }
              }
            } catch (err) {
              console.error('[WindowsBridge] Failed to parse response:', err)
            }
          }
        }
      })

      proc.stderr.setEncoding('utf8')
      proc.stderr.on('data', (errText: string) => {
        console.warn('[WindowsBridge stderr]:', errText.trim())
      })

      proc.on('exit', () => {
        this.ps = null
        this.readyPromise = null
        for (const [, req] of this.pending) {
          clearTimeout(req.timer)
          req.reject(new Error('Windows bridge process exited'))
        }
        this.pending.clear()
      })
    })

    return this.readyPromise
  }

  private async call<T = any>(action: string, payload: Record<string, any> = {}): Promise<T> {
    await this.init()
    if (!this.ps || !this.ps.stdin.writable) {
      this.readyPromise = null
      await this.init()
    }
    const id = `req_${++this.seq}`
    const b64 = Buffer.from(JSON.stringify({ id, action, payload }), 'utf8').toString('base64')

    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`WindowsBridge timeout on action: ${action}`))
      }, 5000)

      this.pending.set(id, { resolve, reject, timer })
      this.ps!.stdin.write(b64 + '\n')
    })
  }

  async dispose(): Promise<void> {
    if (this.ps) {
      try {
        this.ps.stdin.end()
        this.ps.kill()
      } catch {
        // ignore
      }
      this.ps = null
      this.readyPromise = null
    }
  }

  async listRunningApps(ownPid: number): Promise<RunningAppInfo[]> {
    const raw = await this.call<any>('listRunningApps', { ownPid })
    const arr = Array.isArray(raw) ? raw : raw ? [raw] : []
    const byProcess = new Map<string, RunningAppInfo>()
    for (const item of arr) {
      const procName = String(item.ProcessName || '')
      if (!procName) continue
      const key = procName.toLowerCase()
      const existing = byProcess.get(key)
      if (!existing || (existing.isMinimized && !item.IsMinimized)) {
        byProcess.set(key, {
          id: procName,
          processName: procName,
          title: String(item.Title || procName),
          pid: Number(item.Pid || 0),
          isMinimized: Boolean(item.IsMinimized)
        })
      }
    }
    return Array.from(byProcess.values()).sort((a, b) => a.processName.localeCompare(b.processName))
  }

  async getForegroundApp(): Promise<ForegroundWindowInfo | null> {
    const res = await this.call<any>('getForegroundApp')
    if (!res || !res.ProcessName) return null
    const width = Number(res.Width || 0)
    const height = Number(res.Height || 0)
    const ownerWidth = Number(res.OwnerWidth || 0)
    const ownerHeight = Number(res.OwnerHeight || 0)
    return {
      processName: String(res.ProcessName),
      title: String(res.Title || ''),
      pid: Number(res.Pid || 0),
      hwnd: String(res.Hwnd || ''),
      isMaximized: Boolean(res.IsMaximized),
      rect:
        width > 0 && height > 0
          ? {
              x: Number(res.X || 0),
              y: Number(res.Y || 0),
              width,
              height
            }
          : undefined,
      ownerRect:
        ownerWidth > 0 && ownerHeight > 0
          ? {
              x: Number(res.OwnerX || 0),
              y: Number(res.OwnerY || 0),
              width: ownerWidth,
              height: ownerHeight
            }
          : undefined
    }
  }

  async getTaskbarAutoHide(): Promise<boolean> {
    return Boolean(await this.call<boolean>('getTaskbarAutoHide'))
  }

  async setTaskbarAutoHide(enable: boolean, deepHide = false): Promise<void> {
    await this.call('setTaskbarAutoHide', { enable, deepHide })
  }

  async getDesktopIconsVisible(): Promise<boolean> {
    return Boolean(await this.call<boolean>('getDesktopIconsVisible'))
  }

  async setDesktopIconsVisible(visible: boolean): Promise<void> {
    await this.call('setDesktopIconsVisible', { visible })
  }

  async enableDoNotDisturb(): Promise<Record<string, number | null>> {
    const prev = await this.call<Record<string, number | null>>('enableDnd')
    return prev || {}
  }

  async restoreDoNotDisturb(previousState: Record<string, number | null>): Promise<void> {
    await this.call('restoreDnd', { prev: previousState })
  }

  async minimizeUnrelatedWindows(allowedProcessNames: string[], ownPid: number): Promise<string[]> {
    const res = await this.call<any>('minimizeUnrelated', {
      allowed: allowedProcessNames,
      ownPid
    })
    const arr = Array.isArray(res) ? res : res ? [String(res)] : []
    return Array.from(new Set(arr))
  }

  async minimizeGuardedApps(
    keywords: string[],
    ownPid: number,
    excludeProcesses: string[] = []
  ): Promise<string[]> {
    const res = await this.call<any>('minimizeGuarded', {
      keywords,
      ownPid,
      exclude: excludeProcesses
    })
    const arr = Array.isArray(res) ? res : res ? [String(res)] : []
    return Array.from(new Set(arr))
  }

  async restoreGuardedApps(keywords: string[]): Promise<void> {
    await this.call('restoreGuarded', { keywords, ownPid: process.pid })
  }

  async focusWorkApp(allowedProcessNames: string[]): Promise<void> {
    await this.call('focusWorkApp', { allowed: allowedProcessNames, ownPid: process.pid })
  }

  async closeActiveBrowserTab(hwnd?: string): Promise<void> {
    await this.call('closeBrowserTab', { hwnd: hwnd || '' })
  }

  async restoreFromSnapshot(snapshot: SystemStatusSnapshot): Promise<void> {
    if (typeof snapshot.taskbarWasAutoHide === 'boolean' || snapshot.taskbarDeepHidden) {
      await this.setTaskbarAutoHide(Boolean(snapshot.taskbarWasAutoHide), false)
    }
    if (typeof snapshot.desktopIconsWereVisible === 'boolean') {
      await this.setDesktopIconsVisible(snapshot.desktopIconsWereVisible)
    }
    if (snapshot.dndPreviousState) {
      await this.restoreDoNotDisturb(snapshot.dndPreviousState)
    }
  }
}
