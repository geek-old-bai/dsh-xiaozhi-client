# SPDX-FileCopyrightText: 2026 geek-old-bai
# SPDX-License-Identifier: MIT
# https://github.com/geek-old-bai/dsh-xiaozhi-client

# Only the plugin's own host PID is supplied by Node. No HWND, PID, title,
# selection or command from a browser, a model or a remote device is accepted.
param([Parameter(Mandatory = $true)][int]$HostProcess)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
try {
    $parent = $HostProcess
    $found = $false
    $session = [System.Diagnostics.Process]::GetCurrentProcess().SessionId
    for ($i = 0; $i -lt 7 -and $parent -gt 0; $i++) {
        $p = [System.Diagnostics.Process]::GetProcessById($parent)
        if ($p.SessionId -ne $session) { break }
        if ($p.ProcessName -in @('DeepSeek Harness', 'electron') -and $p.MainWindowHandle -ne [IntPtr]::Zero) {
            $found = $true
            break
        }
        if ($p.ProcessName -notin @('DeepSeek Harness', 'electron', 'node')) { break }
        $parent = [int](Get-CimInstance -ClassName Win32_Process -Filter "ProcessId=$parent" -Property ParentProcessId).ParentProcessId
    }
    if (-not $found) { throw 'no host' }
    Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Diagnostics;
using System.Runtime.InteropServices;
public static class CallWindow {
    delegate bool EnumProc(IntPtr hwnd, IntPtr extra);
    [DllImport("user32.dll")] static extern bool EnumThreadWindows(int threadId, EnumProc callback, IntPtr extra);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr hwnd, StringBuilder name, int count);
    [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr hwnd, int index);
    // The DSH main window is maximizable. Its welcome and probe windows
    // must never stand in for a hidden main window. Pin once, never rebind.
    public static IntPtr Find(Process host) {
        IntPtr match = IntPtr.Zero;
        int count = 0;
        foreach (ProcessThread thread in host.Threads) {
            EnumThreadWindows(thread.Id, delegate(IntPtr hwnd, IntPtr unused) {
                uint owner;
                if (GetWindowThreadProcessId(hwnd, out owner) == 0 || owner != host.Id ||
                    !IsWindowVisible(hwnd) || (GetWindowLong(hwnd, -16) & 0x10000) == 0) return true;
                StringBuilder cls = new StringBuilder(80);
                if (GetClassName(hwnd, cls, 80) > 0 && cls.ToString() == "Chrome_WidgetWin_1") {
                    count++; match = hwnd;
                }
                return true;
            }, IntPtr.Zero);
        }
        return count == 1 ? match : IntPtr.Zero;
    }
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern IntPtr OpenInputDesktop(uint flags, bool inherit, uint access);
    [DllImport("kernel32.dll")] static extern bool QueryUnbiasedInterruptTime(out ulong value);
    static long? lastOffset;
    [DllImport("user32.dll")] static extern bool CloseDesktop(IntPtr desktop);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern bool GetUserObjectInformation(IntPtr obj, int index, StringBuilder name, uint length, out uint needed);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr hwnd, uint attr, out int value, int size);
    [DllImport("wtsapi32.dll", CharSet=CharSet.Unicode)] static extern bool WTSQuerySessionInformation(IntPtr server, int id, int kind, out IntPtr data, out uint bytes);
    [DllImport("wtsapi32.dll")] static extern void WTSFreeMemory(IntPtr data);
    // WTSINFOEXW level 1 starts with a DWORD level and a union aligned to LARGE_INTEGER.
    static bool Unlocked(int session) {
        IntPtr data; uint size;
        if (!WTSQuerySessionInformation(IntPtr.Zero, session, 25, out data, out size)) return false;
        try {
            if (size < 20 || Marshal.ReadInt32(data) != 1 || Marshal.ReadInt32(data, 8) != session
                || Marshal.ReadInt32(data, 12) != 0 || Marshal.ReadInt32(data, 16) != 1) return false;
        } finally { WTSFreeMemory(data); }
        IntPtr desk = OpenInputDesktop(0, false, 1);
        if (desk == IntPtr.Zero) return false;
        try {
            StringBuilder name = new StringBuilder(64);
            uint needed;
            return GetUserObjectInformation(desk, 2, name, 128, out needed)
                && string.Equals(name.ToString(), "Default", StringComparison.OrdinalIgnoreCase);
        } finally { CloseDesktop(desk); }
    }
    public static string State(IntPtr hwnd, uint expected, int session) {
        uint owner; int cloak;
        if (GetWindowThreadProcessId(hwnd, out owner) == 0 || owner != expected) return "unknown";
        if (!Unlocked(session)) return "locked";
        // Unbiased interrupt time excludes sleep. A resume must end even a
        // minimized call before a freshly unlocked session can restore input.
        ulong awake;
        if (!QueryUnbiasedInterruptTime(out awake)) return "unknown";
        long offset = DateTime.UtcNow.Ticks - (long)awake;
        long? previous = lastOffset;
        lastOffset = offset;
        if (previous.HasValue && Math.Abs(offset - previous.Value) > TimeSpan.TicksPerSecond) return "suspended";
        if (!IsWindowVisible(hwnd)) return "hidden";
        if (IsIconic(hwnd)) return "minimized";
        if (DwmGetWindowAttribute(hwnd, 14, out cloak, 4) != 0) return "unknown";
        if (cloak != 0) return "hidden";
        IntPtr foreground = GetForegroundWindow();
        if (foreground == IntPtr.Zero || foreground == hwnd) return "front";
        return "shown";
    }
}
'@
    $window = [CallWindow]::Find($p)
    if ($window -eq [IntPtr]::Zero) { throw 'ambiguous' }
    while ([Console]::ReadLine() -eq 'state') {
        if ($p.HasExited) { break }
        [Console]::WriteLine([CallWindow]::State($window, $parent, $session))
    }
} catch {
    [Console]::WriteLine('unknown')
}
