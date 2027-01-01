using System;
using System.Collections.Generic;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;

static class Native {
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }
  [StructLayout(LayoutKind.Sequential)] public struct POINTER_INFO {
    public uint pointerType, pointerId, frameId, pointerFlags;
    public IntPtr sourceDevice, hwndTarget;
    public POINT ptPixelLocation, ptHimetricLocation, ptPixelLocationRaw, ptHimetricLocationRaw;
    public uint dwTime, historyCount;
    public int InputData;
    public uint dwKeyStates;
    public long PerformanceCount;
    public uint ButtonChangeType;
  }
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll", SetLastError=true)] public static extern bool GetPointerInfo(uint pointerId, out POINTER_INFO info);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr after, int x, int y, int cx, int cy, uint flags);
  [DllImport("user32.dll")] public static extern IntPtr GetMessageExtraInfo();
  [DllImport("user32.dll")] public static extern short GetKeyState(int vk);
}

static class Emit {
  static readonly object gate = new object();
  static StreamWriter writer;
  public static void Init() {
    writer = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)) { AutoFlush = true };
  }
  public static void Line(string s) {
    lock (gate) { try { writer.WriteLine(s); writer.Flush(); } catch (Exception) {} }
  }
}

class CatcherForm : Form {
  bool pendingDbl = false;
  public CatcherForm(bool solid) {
    FormBorderStyle = FormBorderStyle.None;
    ShowInTaskbar = false;
    StartPosition = FormStartPosition.Manual;
    TopMost = true;
    BackColor = Color.Black;
    Opacity = solid ? 1.0 : 0.01;
    Bounds = new Rectangle(-10000, -10000, 10, 10);
  }
  protected override bool ShowWithoutActivation { get { return true; } }
  protected override CreateParams CreateParams {
    get {
      var cp = base.CreateParams;
      cp.ExStyle |= 0x08000000 | 0x00000080; // WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW
      return cp;
    }
  }
  static string V(long v) { return v.ToString(CultureInfo.InvariantCulture); }
  static string B(bool b) { return b ? "true" : "false"; }
  static string Esc(string s) { return (s ?? "").Replace("\\", "\\\\").Replace("\"", "\\\""); }
  void KeyState(out bool shift, out bool ctrl, out bool alt, out bool meta) {
    shift = (Native.GetKeyState(0x10) & 0x8000) != 0;
    ctrl = (Native.GetKeyState(0x11) & 0x8000) != 0;
    alt = (Native.GetKeyState(0x12) & 0x8000) != 0;
    meta = (Native.GetKeyState(0x5B) & 0x8000) != 0 || (Native.GetKeyState(0x5C) & 0x8000) != 0;
  }
  string Mods(bool shift, bool ctrl, bool alt, bool meta) {
    return ",\"shiftKey\":" + B(shift) + ",\"ctrlKey\":" + B(ctrl) + ",\"altKey\":" + B(alt) + ",\"metaKey\":" + B(meta);
  }
  static int MapButtons(int wparam) {
    int b = 0;
    if ((wparam & 0x0001) != 0) b |= 1;
    if ((wparam & 0x0002) != 0) b |= 2;
    if ((wparam & 0x0010) != 0) b |= 4;
    return b;
  }
  void EmitMouse(string phase, int button, int buttons, int detail, int sx, int sy, bool shift, bool ctrl, bool alt, bool meta) {
    Emit.Line("{\"kind\":\"mouse\",\"phase\":\"" + phase + "\",\"x\":" + V(sx) + ",\"y\":" + V(sy) + ",\"button\":" + V(button) + ",\"buttons\":" + V(buttons) + ",\"detail\":" + V(detail) + Mods(shift, ctrl, alt, meta) + "}");
  }
  protected override void WndProc(ref Message m) {
    int msg = m.Msg;
    if (msg >= 0x0245 && msg <= 0x0247) { // WM_POINTERUPDATE / DOWN / UP
      Emit.Line("{\"kind\":\"dbg\",\"msg\":" + V(msg) + "}");
      int id = (int)(m.WParam.ToInt64() & 0xFFFF);
      Native.POINTER_INFO pi;
      if (Native.GetPointerInfo((uint)id, out pi)) {
        int pt = (int)pi.pointerType;
        string phase = msg == 0x0246 ? "down" : msg == 0x0247 ? "up" : "move";
        bool primary = (pi.pointerFlags & 0x2000) != 0;
        int sx = pi.ptPixelLocation.X, sy = pi.ptPixelLocation.Y;
        if (pt == 2) {
          bool shift, ctrl, alt, meta; KeyState(out shift, out ctrl, out alt, out meta);
          Emit.Line("{\"kind\":\"touch\",\"phase\":\"" + phase + "\",\"pointerId\":" + V(id) + ",\"isPrimary\":" + B(primary) + ",\"x\":" + V(sx) + ",\"y\":" + V(sy) + ",\"button\":0,\"buttons\":" + (phase == "up" ? "0" : "1") + ",\"detail\":1,\"pressure\":" + (phase == "up" ? "0" : "0.5") + ",\"width\":1,\"height\":1" + Mods(shift, ctrl, alt, meta) + "}");
        } else if (pt == 3) {
          bool shift, ctrl, alt, meta; KeyState(out shift, out ctrl, out alt, out meta);
          EmitMouse(phase, 0, phase == "up" ? 0 : 1, 1, sx, sy, shift, ctrl, alt, meta);
        }
      }
      m.Result = IntPtr.Zero;
      return;
    }
    if (msg == 0x024C) { // WM_POINTERCAPTURECHANGED
      Emit.Line("{\"kind\":\"cancelall\"}");
      m.Result = IntPtr.Zero;
      return;
    }
    if (msg >= 0x0200 && msg <= 0x020E) {
      long extra = Native.GetMessageExtraInfo().ToInt64();
      if ((extra & 0xFFFFFF00L) == 0xFF515700L) { m.Result = IntPtr.Zero; return; }
      bool shift, ctrl, alt, meta; KeyState(out shift, out ctrl, out alt, out meta);
      int wp = m.WParam.ToInt32();
      if (msg == 0x020A || msg == 0x020E) {
        int delta = (short)((wp >> 16) & 0xFFFF);
        int sx = (short)(m.LParam.ToInt64() & 0xFFFF);
        int sy = (short)((m.LParam.ToInt64() >> 16) & 0xFFFF);
        if (msg == 0x020E) Emit.Line("{\"kind\":\"wheel\",\"deltaX\":" + V(delta) + ",\"deltaY\":0,\"x\":" + V(sx) + ",\"y\":" + V(sy) + Mods(shift, ctrl, alt, meta) + "}");
        else Emit.Line("{\"kind\":\"wheel\",\"deltaX\":0,\"deltaY\":" + V(delta) + ",\"x\":" + V(sx) + ",\"y\":" + V(sy) + Mods(shift, ctrl, alt, meta) + "}");
        m.Result = IntPtr.Zero; return;
      }
      long lp = m.LParam.ToInt64();
      int cx = (short)(lp & 0xFFFF);
      int cy = (short)((lp >> 16) & 0xFFFF);
      Point sp = PointToScreen(new Point(cx, cy));
      int buttons = MapButtons(wp);
      if (msg == 0x0200) {
        if (buttons != 0) EmitMouse("move", 0, buttons, 0, sp.X, sp.Y, shift, ctrl, alt, meta);
        m.Result = IntPtr.Zero; return;
      }
      if (msg == 0x0201 || msg == 0x0204 || msg == 0x0207 || msg == 0x0203 || msg == 0x0206 || msg == 0x0209) {
        int button = (msg == 0x0201 || msg == 0x0203) ? 0 : (msg == 0x0204 || msg == 0x0206) ? 2 : 1;
        bool dbl = (msg == 0x0203 || msg == 0x0206 || msg == 0x0209);
        int add = button == 0 ? 1 : button == 2 ? 2 : 4;
        if (dbl) pendingDbl = true;
        EmitMouse("down", button, buttons | add, dbl ? 2 : 1, sp.X, sp.Y, shift, ctrl, alt, meta);
        m.Result = IntPtr.Zero; return;
      }
      if (msg == 0x0202 || msg == 0x0205 || msg == 0x0208) {
        int button = msg == 0x0202 ? 0 : msg == 0x0205 ? 2 : 1;
        int rem = button == 0 ? 1 : button == 2 ? 2 : 4;
        EmitMouse("up", button, buttons & ~rem, 1, sp.X, sp.Y, shift, ctrl, alt, meta);
        if (pendingDbl && button == 0) {
          pendingDbl = false;
          EmitMouse("dblclick", 0, 0, 2, sp.X, sp.Y, shift, ctrl, alt, meta);
        }
        m.Result = IntPtr.Zero; return;
      }
      m.Result = IntPtr.Zero; return;
    }
    base.WndProc(ref m);
  }
}

static class Program {
  [STAThread]
  static void Main(string[] args) {
    Native.SetProcessDPIAware();
    Emit.Init();
    Application.EnableVisualStyles();
    Application.SetCompatibleTextRenderingDefault(false);
    bool solid = args.Length > 0 && args[0] == "solid";
    var form = new CatcherForm(solid);
    var th = new Thread(() => {
      try {
        var stdin = new StreamReader(Console.OpenStandardInput(), Encoding.UTF8);
        string line;
        while ((line = stdin.ReadLine()) != null) {
          line = line.Trim();
          if (line.Length == 0) continue;
          if (line.Contains("\"cmd\":\"quit\"")) break;
          while (!form.IsHandleCreated && !form.IsDisposed) Thread.Sleep(5);
          if (form.IsDisposed) break;
          string captured = line;
          form.BeginInvoke((Action)(() => Handle(captured, form)));
        }
      } catch (Exception) {}
      try { Environment.Exit(0); } catch (Exception) {}
    });
    th.IsBackground = true;
    th.Start();
    Emit.Line("{\"kind\":\"ready\"}");
    Application.Run(form);
  }
  static int Int(string s, string key, int def) {
    int i = s.IndexOf("\"" + key + "\":");
    if (i < 0) return def;
    i += key.Length + 3;
    int j = i;
    if (j < s.Length && s[j] == '-') j++;
    while (j < s.Length && s[j] >= '0' && s[j] <= '9') j++;
    int v;
    if (int.TryParse(s.Substring(i, j - i), NumberStyles.Integer, CultureInfo.InvariantCulture, out v)) return v;
    return def;
  }
  static void Handle(string line, CatcherForm form) {
    try {
      if (line.Contains("\"cmd\":\"hide\"")) {
        if (form.Visible) form.Hide();
        return;
      }
      if (line.Contains("\"cmd\":\"top\"")) {
        if (form.Visible) Native.SetWindowPos(form.Handle, new IntPtr(-1), 0, 0, 0, 0, 0x0003 | 0x0010);
        return;
      }
      if (line.Contains("\"cmd\":\"show\"")) {
        int x = Int(line, "x", 0), y = Int(line, "y", 0), w = Int(line, "w", 10), h = Int(line, "h", 10);
        var rects = new List<Rectangle>();
        int ri = line.IndexOf("\"rects\":[");
        if (ri >= 0) {
          string rs = line.Substring(ri + 9);
          int p = 0;
          while (true) {
            int a = rs.IndexOf('[', p); if (a < 0) break;
            int b = rs.IndexOf(']', a); if (b < 0) break;
            string body = rs.Substring(a + 1, b - a - 1);
            string[] parts = body.Split(',');
            if (parts.Length == 4) {
              int rx, ry, rw, rh;
              if (int.TryParse(parts[0].Trim(), out rx) && int.TryParse(parts[1].Trim(), out ry) && int.TryParse(parts[2].Trim(), out rw) && int.TryParse(parts[3].Trim(), out rh)) rects.Add(new Rectangle(rx - x, ry - y, rw, rh));
            }
            p = b + 1;
          }
        }
        form.SuspendLayout();
        form.Bounds = new Rectangle(x, y, w, h);
        var region = new Region();
        region.MakeEmpty();
        if (rects.Count == 0) region.Union(new Rectangle(0, 0, w, h));
        foreach (var r in rects) { if (r.Width > 0 && r.Height > 0) region.Union(r); }
        form.Region = region;
        if (!form.Visible) form.Show();
        Native.SetWindowPos(form.Handle, new IntPtr(-1), x, y, w, h, 0x0001 | 0x0002 | 0x0010 | 0x0040);
        form.ResumeLayout();
        Emit.Line("{\"kind\":\"dbg\",\"cmd\":\"shown\",\"bounds\":[\"" + form.Bounds.X + "\",\"" + form.Bounds.Y + "\",\"" + form.Bounds.Width + "\",\"" + form.Bounds.Height + "\"],\"visible\":" + (form.Visible ? "true" : "false") + ",\"topmost\":" + (form.TopMost ? "true" : "false") + "}");
        return;
      }
    } catch (Exception ex) { Emit.Line("{\"kind\":\"error\",\"msg\":\"" + (ex.Message ?? "").Replace("\\", "\\\\").Replace("\"", "\\\"") + "\"}"); }
  }
}