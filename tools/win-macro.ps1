param(
  [string]$Mode = 'list',
  [long]$Hwnd = 0,
  [int]$IntervalMs = 5000,
  [int]$Lines = 3,
  [int]$Direction = 1,
  [string]$MatchTitle = ''
)

$ErrorActionPreference = 'Stop'
try {
  [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
  $OutputEncoding = [Console]::OutputEncoding
} catch {}

$source = @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public class WinMacro {
  public class WinInfo {
    public long hwnd;
    public uint pid;
    public string title;
  }

  delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

  [DllImport("user32.dll")] static extern bool EnumWindows(EnumWindowsProc cb, IntPtr lParam);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr hWnd, StringBuilder sb, int max);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowTextLength(IntPtr hWnd);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr hWnd);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr hWnd, IntPtr after, int x, int y, int cx, int cy, uint flags);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr hWnd, int cmd);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] static extern bool IsWindow(IntPtr hWnd);
  [DllImport("user32.dll")] static extern bool AttachThreadInput(uint a, uint b, bool attach);
  [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
  [DllImport("user32.dll", SetLastError = true)] static extern uint SendInput(uint n, INPUT[] inputs, int size);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
  [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(POINT pt);
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr hWnd, uint flags);
  [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam);

  [StructLayout(LayoutKind.Sequential)]
  struct RECT {
    public int Left, Top, Right, Bottom;
  }

  [StructLayout(LayoutKind.Sequential)]
  struct POINT {
    public int X, Y;
  }

  [StructLayout(LayoutKind.Sequential)]
  struct MOUSEINPUT {
    public int dx;
    public int dy;
    public uint mouseData;
    public uint dwFlags;
    public uint time;
    public IntPtr dwExtraInfo;
  }

  [StructLayout(LayoutKind.Sequential)]
  struct KEYBDINPUT {
    public ushort wVk;
    public ushort wScan;
    public uint dwFlags;
    public uint time;
    public IntPtr dwExtraInfo;
  }

  [StructLayout(LayoutKind.Explicit)]
  struct INPUTUNION {
    [FieldOffset(0)] public MOUSEINPUT mi;
    [FieldOffset(0)] public KEYBDINPUT ki;
  }

  [StructLayout(LayoutKind.Sequential)]
  struct INPUT {
    public uint type;
    public INPUTUNION U;
  }

  public static List<WinInfo> ListWindows() {
    var res = new List<WinInfo>();
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h)) return true;
      int len = GetWindowTextLength(h);
      if (len <= 0) return true;
      var sb = new StringBuilder(len + 2);
      GetWindowText(h, sb, sb.Capacity);
      string title = sb.ToString().Trim();
      if (title.Length == 0) return true;
      uint pid;
      GetWindowThreadProcessId(h, out pid);
      res.Add(new WinInfo { hwnd = h.ToInt64(), pid = pid, title = title });
      return true;
    }, IntPtr.Zero);
    return res;
  }

  public static bool IsWindowAlive(IntPtr h) { return IsWindow(h); }

  public static long ForegroundHandle() { return GetForegroundWindow().ToInt64(); }

  public static uint WindowPid(IntPtr h) {
    uint pid;
    GetWindowThreadProcessId(h, out pid);
    return pid;
  }

  // 发送一次虚拟 Alt 按下/抬起：让系统认为本进程刚收到用户输入，
  // 从而解锁「后台进程不能 SetForegroundWindow」的前台锁（标准做法）。
  public static void NudgeForegroundLock() {
    try {
      INPUT[] inputs = new INPUT[2];
      inputs[0].type = 1;
      inputs[0].U.ki.wVk = 0x12; // VK_MENU
      inputs[0].U.ki.dwFlags = 0;
      inputs[1].type = 1;
      inputs[1].U.ki.wVk = 0x12;
      inputs[1].U.ki.dwFlags = 2; // KEYEVENTF_KEYUP
      SendInput(2, inputs, Marshal.SizeOf(typeof(INPUT)));
    } catch {}
  }

  public static bool FocusWindow(IntPtr h) {
    if (!IsWindow(h)) return false;
    if (IsIconic(h)) ShowWindow(h, 9);
    IntPtr fg = GetForegroundWindow();
    uint dummy;
    uint fgTid = GetWindowThreadProcessId(fg, out dummy);
    uint tgtTid = GetWindowThreadProcessId(h, out dummy);
    uint curTid = GetCurrentThreadId();
    bool a1 = false, a2 = false;
    try {
      if (fgTid != 0 && fgTid != curTid) a1 = AttachThreadInput(curTid, fgTid, true);
      if (tgtTid != 0 && tgtTid != curTid && tgtTid != fgTid) a2 = AttachThreadInput(curTid, tgtTid, true);
      BringWindowToTop(h);
      SetForegroundWindow(h);
    } finally {
      if (a2) AttachThreadInput(curTid, tgtTid, false);
      if (a1) AttachThreadInput(curTid, fgTid, false);
    }
    if (GetForegroundWindow() != h) {
      // 后备 1：虚拟 Alt 解锁前台锁后再切
      NudgeForegroundLock();
      SetForegroundWindow(h);
    }
    if (GetForegroundWindow() != h) {
      // 后备 2：短暂 TOPMOST 浮升，把目标窗口压过全屏/前台窗口，再还回非置顶
      SetWindowPos(h, new IntPtr(-1), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010); // SWP_NOSIZE|NOMOVE|NOACTIVATE
      SetWindowPos(h, new IntPtr(-2), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010);
      SetForegroundWindow(h);
    }
    return GetForegroundWindow() == h;
  }

  public static void WheelDelta(int delta) {
    INPUT[] inputs = new INPUT[1];
    inputs[0].type = 0;
    inputs[0].U.mi.dx = 0;
    inputs[0].U.mi.dy = 0;
    inputs[0].U.mi.mouseData = unchecked((uint)delta);
    inputs[0].U.mi.dwFlags = 0x0800;
    inputs[0].U.mi.time = 0;
    inputs[0].U.mi.dwExtraInfo = IntPtr.Zero;
    SendInput(1, inputs, Marshal.SizeOf(typeof(INPUT)));
  }

  // Post WM_MOUSEWHEEL directly to the child window at the center of target window.
  // Independent of cursor position and focus on title bar/other controls.
  public static bool WheelAtCenter(IntPtr hwnd, int delta) {
    if (!IsWindow(hwnd)) return false;
    RECT r;
    if (!GetWindowRect(hwnd, out r)) return false;
    int cx = (r.Left + r.Right) / 2;
    int cy = (r.Top + r.Bottom) / 2;
    IntPtr target = WindowFromPoint(new POINT { X = cx, Y = cy });
    if (target == IntPtr.Zero || GetAncestor(target, 2) != hwnd) target = hwnd;
    uint wp = ((uint)delta & 0xFFFFu) << 16;
    uint lp = (((uint)cy & 0xFFFFu) << 16) | ((uint)cx & 0xFFFFu);
    SendMessage(target, 0x020A, new IntPtr(unchecked((int)wp)), new IntPtr(unchecked((int)lp)));
    return true;
  }

  public static string TitleOf(IntPtr h) {
    try {
      int len = GetWindowTextLength(h);
      if (len <= 0) return "";
      var sb = new StringBuilder(len + 2);
      GetWindowText(h, sb, sb.Capacity);
      return sb.ToString().Trim();
    } catch { return ""; }
  }

  public static string ProcOf(IntPtr h) {
    try {
      uint pid;
      GetWindowThreadProcessId(h, out pid);
      if (pid == 0) return "";
      return System.Diagnostics.Process.GetProcessById((int)pid).ProcessName;
    } catch { return ""; }
  }
}
'@

Add-Type -TypeDefinition $source -Language CSharp

function Write-JsonLine($obj) {
  [Console]::WriteLine(($obj | ConvertTo-Json -Compress -Depth 4))
  [Console]::Out.Flush()
}

function Get-WheelScrollLines {
  try {
    $v = (Get-ItemProperty -Path 'HKCU:\Control Panel\Desktop' -Name 'WheelScrollLines' -ErrorAction Stop).WheelScrollLines
    if ($v -eq 0) { return 12 }
    if ($v -gt 0) { return [int]$v }
  } catch {}
  return 3
}

function Get-WheelDelta([double]$lines, [int]$dir) {
  $per = Get-WheelScrollLines
  # 精确换算：允许不足一格（<120）的滚轮增量——Word 2013+ / WPS / 浏览器都会累加小数格。
  # 不要改回「整格量化」（Round($lines/$per) 再乘 120）：系统每格默认 3 行时 1/2/3/4 行全发同一格，调行数看不出反应。
  $mag = [int][Math]::Round(120.0 * $lines / [double]$per)
  if ($mag -lt 1) { $mag = 1 }
  if ($dir -ge 0) { return -$mag }
  return $mag
}

function Focus-Target([long]$h) {
  $ptr = [IntPtr]$h
  if (-not [WinMacro]::IsWindowAlive($ptr)) { return $false }
  [WinMacro]::FocusWindow($ptr) | Out-Null
  Start-Sleep -Milliseconds 80
  if ([WinMacro]::ForegroundHandle() -ne $h) {
    try {
      $p = [WinMacro]::WindowPid($ptr)
      $ws = New-Object -ComObject WScript.Shell
      $ws.AppActivate([int]$p) | Out-Null
    } catch {}
    Start-Sleep -Milliseconds 160
  }
  return ([WinMacro]::ForegroundHandle() -eq $h)
}

function Is-SystemWindow([string]$proc, [string]$title) {
  $p = ($proc + '').ToLowerInvariant()
  if ($p -in @('shellexperiencehost', 'searchhost', 'startmenuexperiencehost', 'textinputhost', 'lockapp', 'applicationframehost', 'systemsettings')) { return $true }
  if ($title -match '^(Program Manager|Windows Input Experience|Microsoft Text Input Application)$') { return $true }
  return $false
}

# 跟随当前焦点窗口时的「跳过」判定：
# 本工具箱窗口（浏览器标签页 / Electron 桌面版，进程名 chrome·msedge… 或 班级AI工具箱）与自动翻页悬浮窗（PiP）
# 只是操作面板，不能当作滚动目标——按标题判断，不限进程
function Test-SkipTarget([string]$proc, [string]$title) {
  $p = ($proc + '').ToLowerInvariant()
  $t = ($title + '').Trim()
  if ($t.Length -eq 0) { return $true }
  if ($t -match '(班级 ?AI ?工具箱|自动翻页)') { return $true }
  if ($t -in @('Program Manager', 'Windows Input Experience', 'Microsoft Text Input Application', '搜索', 'Search')) { return $true }
  return $false
}

if ($Mode -eq 'list') {
  $list = New-Object System.Collections.ArrayList
  foreach ($w in [WinMacro]::ListWindows()) {
    $proc = ''
    try { $proc = [System.Diagnostics.Process]::GetProcessById([int]$w.pid).ProcessName } catch {}
    if (Is-SystemWindow $proc $w.title) { continue }
    [void]$list.Add([pscustomobject]@{ hwnd = $w.hwnd; pid = $w.pid; title = $w.title; proc = $proc })
  }
  Write-JsonLine @{ ok = $true; windows = $list; wheelLines = (Get-WheelScrollLines) }
  exit 0
}

if ($Mode -eq 'step') {
  if ($Hwnd -le 0) {
    # 未指定窗口时按「当前焦点窗口」滚动（跳过本工具箱页面 / 悬浮窗）
    $fg = [IntPtr][WinMacro]::ForegroundHandle()
    $fgProc = ''
    $fgTitle = ''
    if ($fg -ne [IntPtr]::Zero) {
      $fgProc = [WinMacro]::ProcOf($fg)
      $fgTitle = [WinMacro]::TitleOf($fg)
    }
    if ($fg -eq [IntPtr]::Zero -or (Test-SkipTarget $fgProc $fgTitle)) {
      Write-JsonLine @{ ok = $false; error = 'no-target' }
      exit 0
    }
    $Hwnd = $fg.ToInt64()
  }
  $ptr = [IntPtr]$Hwnd
  if ($Hwnd -le 0 -or -not [WinMacro]::IsWindowAlive($ptr)) {
    Write-JsonLine @{ ok = $false; error = 'window-closed' }
    exit 0
  }
  $prev = [WinMacro]::ForegroundHandle()
  $focused = Focus-Target $Hwnd
  if (-not $focused) {
    Write-JsonLine @{ ok = $false; error = 'focus-failed' }
    exit 0
  }
  Start-Sleep -Milliseconds 100
  $delta = Get-WheelDelta $Lines $Direction
  [WinMacro]::WheelAtCenter($ptr, $delta) | Out-Null
  Start-Sleep -Milliseconds 140
  if ($prev -ne 0 -and $prev -ne $Hwnd -and [WinMacro]::IsWindowAlive([IntPtr]$prev)) {
    [WinMacro]::FocusWindow([IntPtr]$prev) | Out-Null
  }
  Write-JsonLine @{ ok = $true; delta = $delta }
  exit 0
}

# 跟随当前焦点窗口：不预定目标，每拍取「最近一次不是本工具箱/悬浮窗的前台窗口」向其发送滚轮
if ($Mode -eq 'follow') {
  $lastTarget = [IntPtr]0
  $waiting = $false
  Write-JsonLine @{ event = 'ready'; focused = $false; wheelLines = (Get-WheelScrollLines) }
  $step = 0
  while ($true) {
    Start-Sleep -Milliseconds $IntervalMs
    $fg = [IntPtr][WinMacro]::ForegroundHandle()
    if ($fg -ne [IntPtr]::Zero -and [WinMacro]::IsWindowAlive($fg)) {
      $fgProc = [WinMacro]::ProcOf($fg)
      $fgTitle = [WinMacro]::TitleOf($fg)
      if (-not (Test-SkipTarget $fgProc $fgTitle)) {
        if ($fg -ne $lastTarget) {
          $lastTarget = $fg
          Write-JsonLine @{ event = 'target'; hwnd = $fg.ToInt64(); proc = $fgProc; title = $fgTitle }
        }
      }
    }
    if ($lastTarget -eq [IntPtr]::Zero -or -not [WinMacro]::IsWindowAlive($lastTarget)) {
      $lastTarget = [IntPtr]0
      if (-not $waiting) {
        $waiting = $true
        Write-JsonLine @{ event = 'waiting' }
      }
      continue
    }
    $waiting = $false
    $delta = Get-WheelDelta $Lines 1
    [WinMacro]::WheelAtCenter($lastTarget, $delta) | Out-Null
    $step++
    Write-JsonLine @{ event = 'step'; count = $step; delta = $delta; at = [DateTimeOffset]::Now.ToUnixTimeMilliseconds() }
  }
}

# 按「标题包含」找到班级 AI 工具箱所在浏览器窗口并拉回前台：
# 小黑悬浮球（常驻桌面的独立软件）在全屏应用（如 WPS 演示）期间保持可见，点它即走此模式唤回工具箱。
# Focus-Target 已含 IsIconic 恢复 + AttachThreadInput 抢前台（与 step 模式同一套，实战可靠）。
if ($Mode -eq 'raise') {
  $match = ($MatchTitle + '').Trim()
  if ($match.Length -eq 0) {
    Write-JsonLine @{ ok = $false; error = 'no-match' }
    exit 0
  }
  $found = $null
  foreach ($w in [WinMacro]::ListWindows()) {
    if (($w.title + '').Contains($match)) { $found = $w; break }
  }
  if (-not $found) {
    Write-JsonLine @{ ok = $false; error = 'window-not-found' }
    exit 0
  }
  $focused = Focus-Target ([long]$found.hwnd)
  $proc = ''
  try { $proc = [WinMacro]::ProcOf([IntPtr]$found.hwnd) } catch {}
  Write-JsonLine @{ ok = $focused; hwnd = $found.hwnd; title = $found.title; proc = $proc; error = $(if ($focused) { '' } else { 'focus-failed' }) }
  exit 0
}

if ($Mode -eq 'loop') {
  $ptr = [IntPtr]$Hwnd
  if ($Hwnd -le 0 -or -not [WinMacro]::IsWindowAlive($ptr)) {
    Write-JsonLine @{ event = 'error'; message = 'window-closed' }
    exit 1
  }
  $focused = Focus-Target $Hwnd
  Write-JsonLine @{ event = 'ready'; focused = $focused; wheelLines = (Get-WheelScrollLines) }
  $step = 0
  $waiting = $false
  while ($true) {
    Start-Sleep -Milliseconds $IntervalMs
    if (-not [WinMacro]::IsWindowAlive($ptr)) {
      Write-JsonLine @{ event = 'exit'; reason = 'window-closed' }
      exit 0
    }
    $fg = [WinMacro]::ForegroundHandle()
    if ($fg -ne $Hwnd) {
      if (-not $waiting) {
        $waiting = $true
        Write-JsonLine @{ event = 'waiting'; foreground = $fg }
      }
      continue
    }
    $waiting = $false
    $delta = Get-WheelDelta $Lines 1
    [WinMacro]::WheelAtCenter($ptr, $delta) | Out-Null
    $step++
    Write-JsonLine @{ event = 'step'; count = $step; delta = $delta; at = [DateTimeOffset]::Now.ToUnixTimeMilliseconds() }
  }
}

Write-JsonLine @{ ok = $false; error = 'unknown-mode' }
exit 1
