# Windows helper for the deck server. Reads one JSON request per line on stdin,
# writes one JSON reply per line on stdout. Keep this file ASCII-only (PowerShell 5.1).
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$utf8 = New-Object System.Text.UTF8Encoding($false)
$reader = New-Object System.IO.StreamReader([Console]::OpenStandardInput(), $utf8)
$writer = New-Object System.IO.StreamWriter([Console]::OpenStandardOutput(), $utf8)
$writer.AutoFlush = $true

Add-Type -ReferencedAssemblies System.Drawing, System.Core, Accessibility, UIAutomationClient, UIAutomationTypes, WindowsBase -TypeDefinition @'
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Net.NetworkInformation;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Automation;

[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
class MMDeviceEnumeratorCom { }

[ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator {
  [PreserveSig] int EnumAudioEndpoints(int flow, int mask, out IMMDeviceCollection devices);
  [PreserveSig] int GetDefaultAudioEndpoint(int flow, int role, out IMMDevice device);
}

[ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice {
  [PreserveSig] int Activate(ref Guid iid, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o);
  [PreserveSig] int OpenPropertyStore(int access, out IPropertyStore store);
  [PreserveSig] int GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
}

[ComImport, Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceCollection {
  [PreserveSig] int GetCount(out uint n);
  [PreserveSig] int Item(uint i, out IMMDevice device);
}

[StructLayout(LayoutKind.Sequential, Pack = 4)]
struct PROPERTYKEY { public Guid fmtid; public uint pid; }
[StructLayout(LayoutKind.Sequential)]
struct PROPVARIANT { public ushort vt; public ushort r1, r2, r3; public IntPtr p; public IntPtr p2; }

[ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IPropertyStore {
  [PreserveSig] int GetCount(out uint n);
  [PreserveSig] int GetAt(uint i, out PROPERTYKEY key);
  [PreserveSig] int GetValue(ref PROPERTYKEY key, out PROPVARIANT value);
}

[ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionManager2 {
  [PreserveSig] int GetAudioSessionControl(IntPtr id, int flags, out IntPtr c);
  [PreserveSig] int GetSimpleAudioVolume(IntPtr id, int flags, out IntPtr v);
  [PreserveSig] int GetSessionEnumerator(out IAudioSessionEnumerator e);
}
[ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionEnumerator {
  [PreserveSig] int GetCount(out int n);
  [PreserveSig] int GetSession(int i, [MarshalAs(UnmanagedType.IUnknown)] out object s);
}
[ComImport, Guid("BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioSessionControl2 {
  [PreserveSig] int GetState(out int state);
  [PreserveSig] int GetDisplayName(out IntPtr s);
  [PreserveSig] int SetDisplayName(IntPtr s, IntPtr g);
  [PreserveSig] int GetIconPath(out IntPtr s);
  [PreserveSig] int SetIconPath(IntPtr s, IntPtr g);
  [PreserveSig] int GetGroupingParam(out Guid g);
  [PreserveSig] int SetGroupingParam(IntPtr g, IntPtr c);
  [PreserveSig] int RegisterAudioSessionNotification(IntPtr n);
  [PreserveSig] int UnregisterAudioSessionNotification(IntPtr n);
  [PreserveSig] int GetSessionIdentifier(out IntPtr s);
  [PreserveSig] int GetSessionInstanceIdentifier(out IntPtr s);
  [PreserveSig] int GetProcessId(out uint pid);
  [PreserveSig] int IsSystemSoundsSession();
}
[ComImport, Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface ISimpleAudioVolume {
  [PreserveSig] int SetMasterVolume(float v, ref Guid ctx);
  [PreserveSig] int GetMasterVolume(out float v);
  [PreserveSig] int SetMute(int mute, ref Guid ctx);
  [PreserveSig] int GetMute(out int mute);
}
[ComImport, Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioMeterInformation {
  [PreserveSig] int GetPeakValue(out float peak);
}

[ComImport, Guid("870AF99C-171D-4F9E-AF0D-E63DF40C2BC9")]
class PolicyConfigCom { }
[ComImport, Guid("F8679F50-850A-41CF-9C72-430F290290C8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IPolicyConfig {
  [PreserveSig] int U1(); [PreserveSig] int U2(); [PreserveSig] int U3(); [PreserveSig] int U4(); [PreserveSig] int U5();
  [PreserveSig] int U6(); [PreserveSig] int U7(); [PreserveSig] int U8(); [PreserveSig] int U9(); [PreserveSig] int U10();
  [PreserveSig] int SetDefaultEndpoint([MarshalAs(UnmanagedType.LPWStr)] string id, int role);
}

[StructLayout(LayoutKind.Sequential)]
struct KEYBDINPUT { public ushort vk; public ushort scan; public uint flags; public uint time; public IntPtr extra; }
// The union in INPUT is as large as MOUSEINPUT, so pad the keyboard variant to that size.
[StructLayout(LayoutKind.Sequential)]
struct KEYINPUT { public uint type; public KEYBDINPUT ki; public long pad; }

[ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioEndpointVolume {
  [PreserveSig] int RegisterControlChangeNotify(IntPtr p);
  [PreserveSig] int UnregisterControlChangeNotify(IntPtr p);
  [PreserveSig] int GetChannelCount(out uint n);
  [PreserveSig] int SetMasterVolumeLevel(float v, ref Guid ctx);
  [PreserveSig] int SetMasterVolumeLevelScalar(float v, ref Guid ctx);
  [PreserveSig] int GetMasterVolumeLevel(out float v);
  [PreserveSig] int GetMasterVolumeLevelScalar(out float v);
  [PreserveSig] int SetChannelVolumeLevel(uint c, float v, ref Guid ctx);
  [PreserveSig] int SetChannelVolumeLevelScalar(uint c, float v, ref Guid ctx);
  [PreserveSig] int GetChannelVolumeLevel(uint c, out float v);
  [PreserveSig] int GetChannelVolumeLevelScalar(uint c, out float v);
  [PreserveSig] int SetMute(int mute, ref Guid ctx);
  [PreserveSig] int GetMute(out int mute);
}

[ComImport, Guid("BCC18B79-BA16-442F-80C4-8A59C30C463B"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IShellItemImageFactory {
  [PreserveSig] int GetImage(SIZE size, int flags, out IntPtr hbmp);
}

[StructLayout(LayoutKind.Sequential)]
struct SIZE { public int cx; public int cy; }

public static class Deck {
  [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
  [DllImport("user32.dll")] static extern uint MapVirtualKey(uint code, uint type);
  [DllImport("user32.dll")] static extern bool LockWorkStation();
  [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr h);
  [DllImport("user32.dll")] static extern void mouse_event(uint flags, int dx, int dy, int data, UIntPtr extra);
  [DllImport("user32.dll", SetLastError = true)] static extern uint SendInput(uint n, KEYINPUT[] inputs, int size);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint msg, IntPtr w, IntPtr l);
  [DllImport("powrprof.dll")] static extern bool SetSuspendState(bool hibernate, bool force, bool noWake);
  [DllImport("ole32.dll")] static extern int PropVariantClear(ref PROPVARIANT v);
  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
  static extern bool QueryFullProcessImageName(IntPtr h, uint flags, StringBuilder name, ref uint size);
  [DllImport("kernel32.dll")] static extern bool GetProcessTimes(IntPtr h, out long created, out long exited, out long kernel, out long user);
  delegate bool WindowProc(IntPtr h, IntPtr p);
  delegate bool MonitorProc(IntPtr m, IntPtr dc, ref RECT r, IntPtr p);
  [StructLayout(LayoutKind.Sequential)] struct RECT { public int L, T, R, B; }
  [StructLayout(LayoutKind.Sequential)] struct POINT { public int X, Y; }
  [StructLayout(LayoutKind.Sequential)] struct ANIMATION { public int Size, On; }
  [StructLayout(LayoutKind.Sequential)] struct PLACEMENT { public int Size, Flags, Show; public POINT Min, Max; public RECT Normal; }
  [DllImport("user32.dll")] static extern bool EnumWindows(WindowProc each, IntPtr p);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr h, WindowProc each, IntPtr p);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int max);
  [DllImport("user32.dll")] static extern bool IsHungAppWindow(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr SendMessageTimeout(IntPtr h, uint msg, IntPtr w, IntPtr l, uint flags, uint ms, out IntPtr result);
  [DllImport("oleacc.dll")] static extern int AccessibleObjectFromWindow(IntPtr h, uint id, ref Guid g, [MarshalAs(UnmanagedType.Interface)] out object o);
  [DllImport("oleacc.dll")] static extern int AccessibleChildren(Accessibility.IAccessible a, int from, int n, [Out] object[] c, out int got);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] static extern bool ClientToScreen(IntPtr h, ref POINT p);
  [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr h, IntPtr dc, uint flags);
  [DllImport("user32.dll")] static extern bool GetWindowPlacement(IntPtr h, ref PLACEMENT p);
  [DllImport("user32.dll")] static extern bool SetWindowPlacement(IntPtr h, ref PLACEMENT p);
  [DllImport("user32.dll")] static extern bool SystemParametersInfo(uint what, uint n, ref ANIMATION a, uint how);
  [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint which);
  [DllImport("user32.dll")] static extern bool IsWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int how);
  [DllImport("user32.dll")] static extern bool ShowWindowAsync(IntPtr h, int how);
  [DllImport("user32.dll")] static extern IntPtr GetLastActivePopup(IntPtr h);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int what, out int value, int size);
  [DllImport("shell32.dll")] static extern int SHGetPropertyStoreForWindow(IntPtr h, ref Guid g, [MarshalAs(UnmanagedType.Interface)] out IPropertyStore s);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern int GetApplicationUserModelId(IntPtr process, ref uint size, StringBuilder id);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint which);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int what);
  [DllImport("user32.dll")] static extern bool EnumDisplayMonitors(IntPtr dc, IntPtr clip, MonitorProc each, IntPtr p);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int t, uint flags);
  [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
  [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
  static extern int SHCreateItemFromParsingName(string path, IntPtr bc, ref Guid iid,
    [MarshalAs(UnmanagedType.Interface)] out IShellItemImageFactory item);

  static IAudioEndpointVolume Endpoint(int flow, int role) {
    var e = (IMMDeviceEnumerator)(new MMDeviceEnumeratorCom());
    IMMDevice d;
    if (e.GetDefaultAudioEndpoint(flow, role, out d) != 0 || d == null) return null;
    var iid = typeof(IAudioEndpointVolume).GUID;
    object o;
    if (d.Activate(ref iid, 23, IntPtr.Zero, out o) != 0) return null;
    return (IAudioEndpointVolume)o;
  }

  // flow 0 = speakers, 1 = microphone. Returns -1 when there is no such device.
  public static int Volume(int flow) {
    var v = Endpoint(flow, flow == 1 ? 2 : 0);
    if (v == null) return -1;
    float f; v.GetMasterVolumeLevelScalar(out f);
    return (int)Math.Round(f * 100);
  }
  // Headsets such as HyperX put a virtual microphone in front of the real one, and programs may listen to either.
  // So every microphone is switched, and only when none is left on is the PC called muted.
  static List<IAudioEndpointVolume> Mics() {
    var found = new List<IAudioEndpointVolume>();
    var e = (IMMDeviceEnumerator)(new MMDeviceEnumeratorCom());
    IMMDeviceCollection all;
    if (e.EnumAudioEndpoints(1, 1, out all) != 0) return found;
    uint n; all.GetCount(out n);
    for (uint i = 0; i < n; i++) {
      IMMDevice d; object o;
      var iid = typeof(IAudioEndpointVolume).GUID;
      if (all.Item(i, out d) == 0 && d.Activate(ref iid, 23, IntPtr.Zero, out o) == 0) found.Add((IAudioEndpointVolume)o);
    }
    return found;
  }
  public static int Muted(int flow) {
    int m;
    if (flow == 1) {
      var mics = Mics();
      if (mics.Count == 0) return -1;
      foreach (var mic in mics) if (mic.GetMute(out m) == 0 && m == 0) return 0;
      return 1;
    }
    var v = Endpoint(0, 0);
    if (v == null) return -1;
    v.GetMute(out m);
    return m == 0 ? 0 : 1;
  }
  public static void SetVolume(int percent) {
    var v = Endpoint(0, 0);
    if (v == null) throw new Exception("no-speaker");
    var g = Guid.Empty;
    v.SetMasterVolumeLevelScalar(Math.Max(0, Math.Min(100, percent)) / 100f, ref g);
    if (percent > 0) v.SetMute(0, ref g);
  }
  public static void SetMuted(int flow, bool muted) {
    var g = Guid.Empty;
    if (flow == 1) {
      var mics = Mics();
      if (mics.Count == 0) throw new Exception("no-mic");
      foreach (var mic in mics) mic.SetMute(muted ? 1 : 0, ref g);
      return;
    }
    var v = Endpoint(0, 0);
    if (v == null) throw new Exception("no-speaker");
    v.SetMute(muted ? 1 : 0, ref g);
  }

  static bool Extended(int vk) {
    return (vk >= 0x21 && vk <= 0x28) || vk == 0x2C || vk == 0x2D || vk == 0x2E ||
           vk == 0x5B || vk == 0x5C || (vk >= 0xA6 && vk <= 0xB7);
  }
  public static void Keys(int[] vks) {
    foreach (int k in vks) {
      keybd_event((byte)k, (byte)MapVirtualKey((uint)k, 0), Extended(k) ? 1u : 0u, UIntPtr.Zero);
      System.Threading.Thread.Sleep(12);
    }
    for (int i = vks.Length - 1; i >= 0; i--) {
      int k = vks[i];
      keybd_event((byte)k, (byte)MapVirtualKey((uint)k, 0), (Extended(k) ? 1u : 0u) | 2u, UIntPtr.Zero);
    }
  }
  public static void Lock() { LockWorkStation(); }

  // ----- JSON written by hand: ConvertTo-Json in PowerShell 5.1 is too slow for live meters -----
  static string Q(string s) {
    var b = new StringBuilder("\"");
    foreach (char c in s ?? "") {
      if (c == '"' || c == '\\') b.Append('\\').Append(c);
      else if (c < 32) b.Append("\\u").Append(((int)c).ToString("x4"));
      else b.Append(c);
    }
    return b.Append('"').ToString();
  }
  static string N(double d) { return Math.Round(d, 3).ToString(CultureInfo.InvariantCulture); }

  // ----- Processes -----
  static readonly Dictionary<uint, string> paths = new Dictionary<uint, string>();
  static readonly Dictionary<string, string> titles = new Dictionary<string, string>();
  static string PathOf(uint pid) {
    IntPtr h = OpenProcess(0x1000, false, pid); // PROCESS_QUERY_LIMITED_INFORMATION
    if (h == IntPtr.Zero) return "";
    try {
      var b = new StringBuilder(1024); uint n = 1024;
      return QueryFullProcessImageName(h, 0, b, ref n) ? b.ToString() : "";
    } finally { CloseHandle(h); }
  }
  static string TitleOf(string path) {
    string t;
    if (titles.TryGetValue(path, out t)) return t;
    t = "";
    try { t = (FileVersionInfo.GetVersionInfo(path).FileDescription ?? "").Trim(); } catch { }
    if (t == "" || t.Length > 40) t = Path.GetFileNameWithoutExtension(path);
    titles[path] = t;
    return t;
  }

  // ----- Windows of programs -----
  static string OwnId(IntPtr h, uint pid) {
    var g = typeof(IPropertyStore).GUID;
    IPropertyStore s;
    if (SHGetPropertyStoreForWindow(h, ref g, out s) == 0 && s != null) {
      var key = new PROPERTYKEY(); key.fmtid = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"); key.pid = 5;
      PROPVARIANT v;
      if (s.GetValue(ref key, out v) == 0) {
        string id = v.vt == 31 ? Marshal.PtrToStringUni(v.p) : "";
        PropVariantClear(ref v);
        if (id != "") return id;
      }
    }
    // Apps from the Store do not write it on the window, only on the process.
    IntPtr p = OpenProcess(0x1000, false, pid);
    if (p == IntPtr.Zero) return "";
    try { var b = new StringBuilder(512); uint n = 512; return GetApplicationUserModelId(p, ref n, b) == 0 ? b.ToString() : ""; }
    finally { CloseHandle(p); }
  }
  // The windows a user can switch to, the one used last first. Whose they are is decided in lib/windows.js.
  public static string Windows() {
    var o = new StringBuilder("[");
    // A dialog in front counts as the window it belongs to.
    IntPtr now = GetForegroundWindow(), front = now == IntPtr.Zero ? now : GetAncestor(now, 3);
    EnumWindows(delegate(IntPtr h, IntPtr p) {
      int hidden;
      if (!IsWindowVisible(h) || GetWindow(h, 4) != IntPtr.Zero || (GetWindowLong(h, -20) & 0x80) != 0) return true;
      if (DwmGetWindowAttribute(h, 14, out hidden, 4) == 0 && hidden != 0) return true;
      var t = new StringBuilder(512);
      if (GetWindowText(h, t, 512) == 0) return true;
      uint pid;
      GetWindowThreadProcessId(h, out pid);
      if (o.Length > 1) o.Append(',');
      o.Append("{\"handle\":").Append(h.ToInt64()).Append(",\"id\":").Append(Q(OwnId(h, pid))).Append(",\"path\":").Append(Q(PathOf(pid))).Append(",\"title\":").Append(Q(t.ToString())).Append(",\"front\":").Append(h == front ? "true" : "false").Append('}');
      return true;
    }, IntPtr.Zero);
    return o.Append(']').ToString();
  }
  public static bool Front(long window) {
    IntPtr h = (IntPtr)window;
    if (!IsWindow(h)) return false;
    if (IsIconic(h)) ShowWindowAsync(h, 9);
    // A question the program is asking lies over its window and is the one to answer.
    IntPtr top = GetLastActivePopup(h);
    if (top == IntPtr.Zero || !IsWindowVisible(top)) top = h;
    for (int i = 0; i < 10; i++) {
      if (GetForegroundWindow() == top) return true;
      // Windows lets a program change the front window only right after some input.
      keybd_event(0, 0, 0, UIntPtr.Zero);
      keybd_event(0, 0, 2, UIntPtr.Zero);
      SetForegroundWindow(top);
      System.Threading.Thread.Sleep(30);
    }
    return GetForegroundWindow() == top;
  }
  // The same as the cross in the corner: the program may still ask what to do with unsaved work.
  public static bool Close(long[] windows) {
    bool ok = false;
    foreach (long w in windows) ok |= PostMessage((IntPtr)w, 0x10, IntPtr.Zero, IntPtr.Zero);
    return ok;
  }

  // ----- Discord's own window: what to share is picked there, by taps that come from the panel -----
  const int PEEK = 24;
  static IntPtr moved = IntPtr.Zero, above = IntPtr.Zero, front = IntPtr.Zero;
  static bool small = false;
  static PLACEMENT placed;
  static RECT stood;
  static IntPtr DiscordWindow() {
    SetThreadDpiAwarenessContext((IntPtr)(-4)); // real pixels on screens of any scale
    var pids = new HashSet<uint>();
    foreach (string name in new[] { "Discord", "DiscordPTB", "DiscordCanary" })
      foreach (var p in Process.GetProcessesByName(name)) using (p) pids.Add((uint)p.Id);
    IntPtr best = IntPtr.Zero;
    long size = -1;
    EnumWindows(delegate(IntPtr h, IntPtr p) {
      uint pid; RECT r;
      GetWindowThreadProcessId(h, out pid);
      if (!pids.Contains(pid) || !IsWindowVisible(h) || !GetWindowRect(h, out r)) return true;
      long area = (long)(r.R - r.L) * (r.B - r.T);
      if (area > size) { size = area; best = h; }
      return true;
    }, IntPtr.Zero);
    if (best == IntPtr.Zero) throw new Exception("discord-hidden");
    return best;
  }
  // The lower right corner of the lowest screen: nothing can lie below it.
  static POINT Corner() {
    var c = new POINT { X = int.MinValue, Y = int.MinValue };
    EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, delegate(IntPtr m, IntPtr dc, ref RECT r, IntPtr p) {
      if (r.B > c.Y || (r.B == c.Y && r.R > c.X)) { c.X = r.R; c.Y = r.B; }
      return true;
    }, IntPtr.Zero);
    return c;
  }
  static bool Away(IntPtr h) {
    RECT r;
    return !IsIconic(h) && GetWindowRect(h, out r) && r.T == Corner().Y - PEEK;
  }
  static void Place(IntPtr h, int after, int x, int y) { SetWindowPos(h, (IntPtr)after, x, y, 0, 0, 0x11); }
  // Without this Windows shows the window flying between the taskbar and its place.
  static void PlaceStill(IntPtr h, ref PLACEMENT p) {
    var a = new ANIMATION { Size = 8 };
    bool on = SystemParametersInfo(0x48, 8, ref a, 0) && a.On != 0;
    if (on) { a.On = 0; SystemParametersInfo(0x49, 8, ref a, 0); }
    try { SetWindowPlacement(h, ref p); }
    finally { if (on) { a.On = 1; SystemParametersInfo(0x49, 8, ref a, 0); } }
  }
  // Discord is chosen in on the panel only, so meanwhile its window waits outside the screen. A few points
  // have to stay visible and on top: Windows does not draw a window that is minimized, covered or wholly outside.
  public static void PickOpen() {
    IntPtr h = DiscordWindow();
    POINT c = Corner();
    if (moved == h && !IsIconic(h)) { Place(h, -1, c.X - PEEK, c.Y - PEEK); return; }
    if (Away(h)) PickClose();
    placed = new PLACEMENT { Size = Marshal.SizeOf(typeof(PLACEMENT)) };
    GetWindowPlacement(h, ref placed);
    small = IsIconic(h);
    above = IntPtr.Zero;
    front = GetForegroundWindow();
    if (small) {
      var p = placed;
      int w = p.Normal.R - p.Normal.L, t = p.Normal.B - p.Normal.T;
      p.Flags = 0;
      p.Show = 4;
      p.Normal = new RECT { L = c.X - PEEK, T = c.Y - PEEK, R = c.X - PEEK + w, B = c.Y - PEEK + t };
      PlaceStill(h, ref p);
    } else {
      GetWindowRect(h, out stood);
      // The nearest ordinary window of another program above, to get back under it.
      uint mine, pid;
      GetWindowThreadProcessId(h, out mine);
      for (IntPtr a = GetWindow(h, 3); a != IntPtr.Zero && above == IntPtr.Zero; a = GetWindow(a, 3)) {
        GetWindowThreadProcessId(a, out pid);
        if (pid != mine && IsWindowVisible(a) && !IsIconic(a) && (GetWindowLong(a, -20) & 8) == 0) above = a;
      }
    }
    moved = h;
    Place(h, -1, c.X - PEEK, c.Y - PEEK);
  }
  public static void PickClose() {
    IntPtr h = DiscordWindow();
    if (moved != h) {
      // Left outside by a panel that ended in the middle of choosing.
      if (Away(h)) Place(h, -2, 80, 80);
      return;
    }
    moved = IntPtr.Zero;
    // The taps gave Discord the keyboard; it goes back to where it was. Windows allows that only right after some input.
    if (GetForegroundWindow() == h && front != h && IsWindow(front) && !SetForegroundWindow(front)) {
      keybd_event(0, 0, 0, UIntPtr.Zero);
      keybd_event(0, 0, 2, UIntPtr.Zero);
      SetForegroundWindow(front);
    }
    if (small || IsIconic(h)) {
      SetWindowPos(h, (IntPtr)(-2), 0, 0, 0, 0, 0x13);
      if (placed.Show == 3) placed.Flags |= 2; // opens maximized again
      placed.Show = 7;
      PlaceStill(h, ref placed);
      return;
    }
    // It goes under the window that was above it while it is still outside, or it would flash over a running game.
    SetWindowPos(h, (IntPtr)(-2), 0, 0, 0, 0, 0x13);
    IntPtr under = IsWindow(above) ? above : front;
    if (under != h && IsWindow(under)) SetWindowPos(h, under, 0, 0, 0, 0, 0x13);
    SetWindowPos(h, IntPtr.Zero, stood.L, stood.T, 0, 0, 0x15);
  }
  // ----- What Discord offers to share -----
  // Discord describes its controls only to a program that asks the way a screen reader does.
  static void Wake(IntPtr h) {
    var parts = new List<IntPtr> { h };
    EnumChildWindows(h, delegate(IntPtr c, IntPtr p) { parts.Add(c); return true; }, IntPtr.Zero);
    foreach (IntPtr part in parts) {
      IntPtr r;
      SendMessageTimeout(part, 0x3D, IntPtr.Zero, (IntPtr)1, 2, 300, out r);
      var g = new Guid("618736E0-3C3D-11CF-810C-00AA00389B71");
      object o;
      if (AccessibleObjectFromWindow(part, 0xFFFFFFFC, ref g, out o) < 0) continue;
      for (int deep = 0; deep < 12 && o is Accessibility.IAccessible; deep++) {
        var a = (Accessibility.IAccessible)o;
        o = null;
        try {
          a.get_accName(0);
          int n = Math.Min(a.accChildCount, 20), got;
          if (n < 1) break;
          var c = new object[n];
          if (AccessibleChildren(a, 0, n, c, out got) >= 0) for (int i = 0; i < got && o == null; i++) o = c[i] as Accessibility.IAccessible;
        } catch { }
      }
    }
  }
  static IntPtr Aside() {
    IntPtr h = DiscordWindow();
    if (IsIconic(h)) throw new Exception("discord-hidden");
    return h;
  }
  // Lists the controls and says nothing about their meaning: lib/discord-ui.js decides which one to press.
  static readonly List<AutomationElement> controls = new List<AutomationElement>();
  static int stamp = 0;
  static string Flat(object o) { return Q(((o as string) ?? "").Replace('\n', ' ')); }
  public static string Controls(bool wake) {
    IntPtr h = Aside();
    if (wake) Wake(h);
    controls.Clear();
    stamp++;
    var want = new CacheRequest();
    foreach (var p in new[] { AutomationElement.NameProperty, AutomationElement.ClassNameProperty, AutomationElement.AutomationIdProperty, AutomationElement.ControlTypeProperty,
      AutomationElement.BoundingRectangleProperty, AutomationElement.IsEnabledProperty, SelectionItemPattern.IsSelectedProperty }) want.Add(p);
    var o = new POINT();
    ClientToScreen(h, ref o);
    var b = new StringBuilder("{\"stamp\":").Append(stamp).Append(",\"controls\":[");
    using (want.Activate())
      foreach (AutomationElement e in AutomationElement.FromHandle(h).FindAll(TreeScope.Descendants, new OrCondition(
        new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Button),
        new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.TabItem),
        new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.RadioButton),
        new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.MenuItem)))) {
        var r = e.Cached.BoundingRectangle;
        if (r.IsEmpty) continue;
        var t = e.Cached.ControlType;
        object on = e.GetCachedPropertyValue(SelectionItemPattern.IsSelectedProperty);
        b.Append(controls.Count > 0 ? "," : "").Append("{\"n\":").Append(controls.Count)
         .Append(",\"kind\":\"").Append(t == ControlType.Button ? "button" : t == ControlType.MenuItem ? "menu" : "tab")
         .Append("\",\"name\":").Append(Flat(e.Cached.Name)).Append(",\"class\":").Append(Flat(e.Cached.ClassName)).Append(",\"id\":").Append(Flat(e.Cached.AutomationId))
         .Append(",\"x\":").Append((int)r.X - o.X).Append(",\"y\":").Append((int)r.Y - o.Y).Append(",\"w\":").Append((int)r.Width).Append(",\"h\":").Append((int)r.Height)
         .Append(",\"enabled\":").Append(e.Cached.IsEnabled ? "true" : "false").Append(",\"selected\":").Append(on is bool && (bool)on ? "true" : "false").Append('}');
        controls.Add(e);
      }
    b.Append("],\"windows\":[");
    bool first = true;
    EnumWindows(delegate(IntPtr w, IntPtr p) {
      if (!IsWindowVisible(w) || IsIconic(w)) return true;
      var t = new StringBuilder(512);
      if (GetWindowText(w, t, 512) == 0) return true;
      b.Append(first ? "" : ",").Append("{\"title\":").Append(Flat(t.ToString())).Append(",\"handle\":").Append(w.ToInt64()).Append('}');
      first = false;
      return true;
    }, IntPtr.Zero);
    return b.Append("]}").ToString();
  }
  // Only from the list that was read last, or something else could be pressed than what was meant.
  public static bool PressControl(int from, int n) {
    if (from != stamp || n < 0 || n >= controls.Count) return false;
    Press(Aside(), controls[n]);
    return true;
  }
  public static bool ClickAt(int x, int y) { Click(Aside(), x, y); return true; }
  // For finishing by hand: Discord in its usual place and in front.
  public static void ShowDiscord() {
    IntPtr h = DiscordWindow();
    if (moved == h || Away(h)) PickClose();
    if (IsIconic(h)) ShowWindow(h, 9);
    keybd_event(0, 0, 0, UIntPtr.Zero);
    keybd_event(0, 0, 2, UIntPtr.Zero);
    SetForegroundWindow(h);
  }
  static void Click(IntPtr h, int x, int y) {
    IntPtr at = Pair(x, y);
    PostMessage(h, 0x200, IntPtr.Zero, at);
    PostMessage(h, 0x201, (IntPtr)1, at);
    PostMessage(h, 0x202, IntPtr.Zero, at);
  }
  static void Press(IntPtr h, AutomationElement e) {
    object how;
    if (e.TryGetCurrentPattern(InvokePattern.Pattern, out how)) { ((InvokePattern)how).Invoke(); return; }
    if (e.TryGetCurrentPattern(SelectionItemPattern.Pattern, out how)) { ((SelectionItemPattern)how).Select(); return; }
    if (e.TryGetCurrentPattern(TogglePattern.Pattern, out how)) { ((TogglePattern)how).Toggle(); return; }
    var r = e.Cached.BoundingRectangle;
    var o = new POINT();
    ClientToScreen(h, ref o);
    Click(h, (int)(r.X + r.Width / 2) - o.X, (int)(r.Y + r.Height / 2) - o.Y);
  }
  static List<RECT> Screens() {
    var all = new List<RECT>();
    EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, delegate(IntPtr m, IntPtr dc, ref RECT r, IntPtr p) { all.Add(r); return true; }, IntPtr.Zero);
    return all;
  }
  public static int ScreenCount() { SetThreadDpiAwarenessContext((IntPtr)(-4)); return Screens().Count; }
  // A small picture of a window, or of the n-th screen.
  public static string Look(long window, int screen) {
    SetThreadDpiAwarenessContext((IntPtr)(-4));
    IntPtr h = (IntPtr)window;
    RECT r;
    if (window == 0) { var all = Screens(); if (screen < 0 || screen >= all.Count) throw new Exception("no-picture"); r = all[screen]; }
    else if (IsIconic(h) || IsHungAppWindow(h) || !GetClientRect(h, out r)) throw new Exception("no-picture");
    int fw = r.R - r.L, fh = r.B - r.T;
    if (fw < 20 || fh < 20) throw new Exception("no-picture");
    using (var full = new Bitmap(fw, fh, PixelFormat.Format24bppRgb)) {
      using (var g = Graphics.FromImage(full)) {
        if (window == 0) g.CopyFromScreen(r.L, r.T, 0, 0, full.Size);
        else {
          IntPtr dc = g.GetHdc();
          bool ok = PrintWindow(h, dc, 3);
          g.ReleaseHdc(dc);
          if (!ok) throw new Exception("no-picture");
        }
      }
      int bright = Brightest(full);
      if (bright < 4) throw new Exception("no-picture");
      double k = Math.Min(1, Math.Min(560.0 / fw, 400.0 / fh));
      int w = Math.Max(1, (int)(fw * k)), t = Math.Max(1, (int)(fh * k));
      using (var b = new Bitmap(w, t, PixelFormat.Format24bppRgb))
      using (var ms = new MemoryStream()) {
        using (var g = Graphics.FromImage(b))
        using (var look = new ImageAttributes()) {
          // On an HDR screen Windows hands the picture over darker than it looks.
          float up = 250f / Math.Max(60, bright);
          if (up > 1.15f) look.SetColorMatrix(new ColorMatrix(new[] {
            new[] { up, 0f, 0f, 0f, 0f }, new[] { 0f, up, 0f, 0f, 0f }, new[] { 0f, 0f, up, 0f, 0f }, new[] { 0f, 0f, 0f, 1f, 0f }, new[] { 0f, 0f, 0f, 0f, 1f } }));
          g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBilinear;
          g.DrawImage(full, new Rectangle(0, 0, w, t), 0, 0, fw, fh, GraphicsUnit.Pixel, look);
        }
        b.Save(ms, ImageFormat.Jpeg);
        return Convert.ToBase64String(ms.ToArray());
      }
    }
  }
  static int Brightest(Bitmap b) {
    var d = b.LockBits(new Rectangle(0, 0, b.Width, b.Height), ImageLockMode.ReadOnly, PixelFormat.Format24bppRgb);
    try {
      var row = new byte[b.Width * 3];
      var count = new int[256];
      for (int y = 0; y < b.Height; y += 3) {
        Marshal.Copy((IntPtr)(d.Scan0.ToInt64() + (long)y * d.Stride), row, 0, row.Length);
        for (int x = 0; x + 2 < row.Length; x += 6) count[Math.Min(row[x], Math.Min(row[x + 1], row[x + 2]))]++;
      }
      int seen = 0, v = 255;
      while (v > 0 && (seen += count[v]) < 12) v--;
      return v;
    } finally { b.UnlockBits(d); }
  }
  static IntPtr Pair(int x, int y) { return (IntPtr)((y << 16) | (x & 0xFFFF)); }

  static Dictionary<uint, long> lastTimes = new Dictionary<uint, long>();
  static long lastStamp = 0;
  class Usage { public string Name; public double Cpu; public long Mem; public int Count; }
  // Apps by CPU share and memory since the previous call; processes of one program are added up.
  public static string Top() {
    var times = new Dictionary<uint, long>();
    var sum = new Dictionary<string, Usage>();
    long now = Stopwatch.GetTimestamp();
    double span = (now - lastStamp) / (double)Stopwatch.Frequency * 1e7 * Environment.ProcessorCount;
    foreach (var p in Process.GetProcesses()) {
      using (p) {
        uint pid = (uint)p.Id;
        if (pid == 0) continue;
        string path = "", name = p.ProcessName;
        long used = 0;
        IntPtr h = OpenProcess(0x1000, false, pid);
        if (h != IntPtr.Zero) {
          try {
            long c, e, k, u;
            if (GetProcessTimes(h, out c, out e, out k, out u)) times[pid] = used = k + u;
            var b = new StringBuilder(1024); uint n = 1024;
            if (QueryFullProcessImageName(h, 0, b, ref n)) path = b.ToString();
          } finally { CloseHandle(h); }
        }
        if (path != "") name = TitleOf(path);
        Usage x;
        if (!sum.TryGetValue(name, out x)) sum[name] = x = new Usage { Name = name };
        long before;
        if (lastStamp != 0 && lastTimes.TryGetValue(pid, out before) && used > before) x.Cpu += 100.0 * (used - before) / span;
        try { x.Mem += p.WorkingSet64; } catch { }
        x.Count++;
      }
    }
    lastTimes = times; lastStamp = now;
    var list = new List<Usage>(sum.Values);
    list.Sort(delegate(Usage a, Usage b) { return (b.Cpu * 4e7 + b.Mem).CompareTo(a.Cpu * 4e7 + a.Mem); });
    var o = new StringBuilder("[");
    for (int i = 0; i < list.Count && i < 8; i++) {
      if (i > 0) o.Append(',');
      o.Append("{\"name\":").Append(Q(list[i].Name)).Append(",\"cpu\":").Append(N(list[i].Cpu))
       .Append(",\"mem\":").Append(N(list[i].Mem / 1073741824.0)).Append('}');
    }
    return o.Append(']').ToString();
  }

  // Bytes received and sent by the adapters that lead to the internet.
  public static string Net() {
    long rx = 0, tx = 0;
    foreach (var n in NetworkInterface.GetAllNetworkInterfaces()) {
      if (n.OperationalStatus != OperationalStatus.Up || n.NetworkInterfaceType == NetworkInterfaceType.Loopback) continue;
      try {
        if (n.GetIPProperties().GatewayAddresses.Count == 0) continue;
        var s = n.GetIPStatistics(); rx += s.BytesReceived; tx += s.BytesSent;
      } catch { }
    }
    return "[" + rx.ToString(CultureInfo.InvariantCulture) + "," + tx.ToString(CultureInfo.InvariantCulture) + "]";
  }
  public static string Drives() {
    var o = new StringBuilder("[");
    foreach (var d in DriveInfo.GetDrives()) {
      try {
        if (d.DriveType != DriveType.Fixed || !d.IsReady || d.TotalSize == 0 || d.DriveFormat == "FAT32") continue; // FAT32 = cloud drives
        if (o.Length > 1) o.Append(',');
        o.Append("{\"name\":").Append(Q(d.Name.TrimEnd('\\'))).Append(",\"label\":").Append(Q(d.VolumeLabel))
         .Append(",\"free\":").Append(N(d.TotalFreeSpace / 1073741824.0)).Append(",\"total\":").Append(N(d.TotalSize / 1073741824.0)).Append('}');
      } catch { }
    }
    return o.Append(']').ToString();
  }

  // ----- Mixer -----
  class Session { public bool Active; public string Path; public ISimpleAudioVolume Vol; public IAudioMeterInformation Meter; }
  static List<Session> sessions = new List<Session>();
  static string outputs = "[]";
  static DateTime scanned = DateTime.MinValue;
  static IAudioMeterInformation master;

  static string DeviceName(IMMDevice d) {
    IPropertyStore st;
    if (d.OpenPropertyStore(0, out st) != 0) return "";
    var key = new PROPERTYKEY(); key.fmtid = new Guid("a45c254e-df1c-4efd-8020-67d146a850e0"); key.pid = 14;
    PROPVARIANT v;
    if (st.GetValue(ref key, out v) != 0) return "";
    string s = v.vt == 31 ? Marshal.PtrToStringUni(v.p) : "";
    PropVariantClear(ref v);
    return s;
  }

  // Only the outputs, without the programs that play: this is read every second.
  static readonly Dictionary<string, string> names = new Dictionary<string, string>();
  public static string Outputs() {
    var e = (IMMDeviceEnumerator)(new MMDeviceEnumeratorCom());
    IMMDevice d; string now = "";
    if (e.GetDefaultAudioEndpoint(0, 0, out d) == 0 && d != null) d.GetId(out now);
    IMMDeviceCollection all;
    if (e.EnumAudioEndpoints(0, 1, out all) != 0) return "[]";
    var o = new StringBuilder("[");
    uint n; all.GetCount(out n);
    for (uint i = 0; i < n; i++) {
      if (all.Item(i, out d) != 0) continue;
      string id, name;
      d.GetId(out id);
      if (!names.TryGetValue(id, out name)) names[id] = name = DeviceName(d);
      if (o.Length > 1) o.Append(',');
      o.Append("{\"id\":").Append(Q(id)).Append(",\"name\":").Append(Q(name)).Append(",\"current\":").Append(id == now ? "true" : "false").Append('}');
    }
    return o.Append(']').ToString();
  }

  static void Scan() {
    scanned = DateTime.UtcNow;
    var found = new List<Session>();
    var o = new StringBuilder("[");
    var e = (IMMDeviceEnumerator)(new MMDeviceEnumeratorCom());
    IMMDevice def; string defId = "";
    master = null;
    if (e.GetDefaultAudioEndpoint(0, 0, out def) == 0 && def != null) {
      def.GetId(out defId);
      var mid = typeof(IAudioMeterInformation).GUID; object mo;
      if (def.Activate(ref mid, 23, IntPtr.Zero, out mo) == 0) master = (IAudioMeterInformation)mo;
    }
    IMMDeviceCollection all;
    if (e.EnumAudioEndpoints(0, 1, out all) == 0) {
      uint n; all.GetCount(out n);
      for (uint i = 0; i < n; i++) {
        IMMDevice d; if (all.Item(i, out d) != 0) continue;
        string id; d.GetId(out id);
        if (o.Length > 1) o.Append(',');
        o.Append("{\"id\":").Append(Q(id)).Append(",\"name\":").Append(Q(DeviceName(d)))
         .Append(",\"current\":").Append(id == defId ? "true" : "false").Append('}');
        var iid = typeof(IAudioSessionManager2).GUID; object mo;
        if (d.Activate(ref iid, 23, IntPtr.Zero, out mo) != 0) continue;
        IAudioSessionEnumerator se; if (((IAudioSessionManager2)mo).GetSessionEnumerator(out se) != 0) continue;
        int c; se.GetCount(out c);
        for (int j = 0; j < c; j++) {
          object so; if (se.GetSession(j, out so) != 0) continue;
          var ctl = so as IAudioSessionControl2;
          if (ctl == null) continue;
          int state; ctl.GetState(out state);
          if (state == 2) continue;
          uint pid; ctl.GetProcessId(out pid);
          string path = ctl.IsSystemSoundsSession() == 0 ? "system" : PathOf(pid);
          if (path == "") continue;
          found.Add(new Session { Active = state == 1, Path = path, Vol = (ISimpleAudioVolume)so, Meter = so as IAudioMeterInformation });
        }
      }
    }
    sessions = found;
    outputs = o.Append(']').ToString();
  }

  public static string Mixer() {
    if ((DateTime.UtcNow - scanned).TotalSeconds > 1.5) Scan();
    var order = new List<string>();
    var vol = new Dictionary<string, float>(); var peak = new Dictionary<string, float>(); var muted = new Dictionary<string, bool>(); var live = new HashSet<string>();
    foreach (var s in sessions) {
      float v = 0, p = 0; int m = 0;
      if (s.Vol.GetMasterVolume(out v) != 0) continue;
      if (s.Active) live.Add(s.Path);
      s.Vol.GetMute(out m);
      if (s.Meter != null) s.Meter.GetPeakValue(out p);
      if (!vol.ContainsKey(s.Path)) { order.Add(s.Path); vol[s.Path] = v; peak[s.Path] = p; muted[s.Path] = m != 0; }
      else { vol[s.Path] = Math.Max(vol[s.Path], v); peak[s.Path] = Math.Max(peak[s.Path], p); muted[s.Path] &= m != 0; }
    }
    float mp = 0; if (master != null) master.GetPeakValue(out mp);
    var o = new StringBuilder("{\"peak\":").Append(N(mp)).Append(",\"outputs\":").Append(outputs).Append(",\"apps\":[");
    for (int i = 0; i < order.Count; i++) {
      string k = order[i];
      if (i > 0) o.Append(',');
      o.Append("{\"path\":").Append(Q(k)).Append(",\"name\":").Append(Q(k == "system" ? "" : TitleOf(k)))
       .Append(",\"volume\":").Append((int)Math.Round(vol[k] * 100)).Append(",\"muted\":").Append(muted[k] ? "true" : "false")
       .Append(",\"active\":").Append(live.Contains(k) ? "true" : "false").Append(",\"peak\":").Append(N(peak[k])).Append('}');
    }
    return o.Append("]}").ToString();
  }
  public static void SetApp(string path, int volume, int mute) {
    var g = Guid.Empty;
    foreach (var s in sessions) {
      if (s.Path != path) continue;
      if (volume >= 0) { s.Vol.SetMasterVolume(Math.Min(100, volume) / 100f, ref g); if (volume > 0) s.Vol.SetMute(0, ref g); }
      if (mute >= 0) s.Vol.SetMute(mute, ref g);
    }
  }
  public static void SetOutput(string id) {
    var p = (IPolicyConfig)(new PolicyConfigCom());
    for (int role = 0; role < 3; role++) if (p.SetDefaultEndpoint(id, role) != 0) throw new Exception("output-failed");
    scanned = DateTime.MinValue;
  }

  // ----- Pointer and typing -----
  public static void Move(int dx, int dy) { if (dx != 0 || dy != 0) mouse_event(1, dx, dy, 0, UIntPtr.Zero); }
  public static void Wheel(int v, int h) {
    if (v != 0) mouse_event(0x800, 0, 0, v, UIntPtr.Zero);
    if (h != 0) mouse_event(0x1000, 0, 0, h, UIntPtr.Zero);
  }
  // button: 0 left, 1 middle, 2 right; what: 1 press, 2 release, 3 click
  public static void Button(int button, int what) {
    uint down = button == 2 ? 8u : button == 1 ? 0x20u : 2u;
    if ((what & 1) != 0) mouse_event(down, 0, 0, 0, UIntPtr.Zero);
    if ((what & 2) != 0) mouse_event(down * 2, 0, 0, 0, UIntPtr.Zero);
  }
  public static void Type(string text) {
    foreach (char c in text) {
      if (c == '\r') continue;
      if (c == '\n') { Keys(new int[] { 0x0D }); continue; }
      var i = new KEYINPUT[2];
      i[0].type = i[1].type = 1;
      i[0].ki.scan = i[1].ki.scan = c;
      i[0].ki.flags = 4; i[1].ki.flags = 6;
      if (SendInput(2, i, Marshal.SizeOf(typeof(KEYINPUT))) == 0) throw new Exception("type-blocked");
      System.Threading.Thread.Sleep(2);
    }
  }
  public static void ScreenOff() { PostMessage((IntPtr)0xFFFF, 0x112, (IntPtr)0xF170, (IntPtr)2); }
  public static void Sleep() { SetSuspendState(false, false, false); }

  // An app without a large icon gets its small one drawn into an empty frame: then only the small one is worth showing.
  static bool Framed(Bitmap b) {
    int n = b.Width, edge = n / 24, from = n * 22 / 100, step = Math.Max(1, n / 64);
    if (n < 64 || b.Height != n) return false;
    for (int y = edge; y < n - edge; y += step)
      for (int x = edge; x < n - edge; x += step)
        if ((x < from || x >= n - from || y < from || y >= n - from) && b.GetPixel(x, y).A > 8) return false;
    return true;
  }
  public static string Icon(string path, int size) {
    var iid = typeof(IShellItemImageFactory).GUID;
    IShellItemImageFactory f;
    int hr = SHCreateItemFromParsingName(path, IntPtr.Zero, ref iid, out f);
    if (hr != 0) throw new Exception("icon-item " + hr.ToString("X"));
    IntPtr h;
    var s = new SIZE(); s.cx = size; s.cy = size;
    hr = f.GetImage(s, 0x4, out h); // SIIGBF_ICONONLY
    if (hr != 0) throw new Exception("icon-image " + hr.ToString("X"));
    try {
      using (var raw = Image.FromHbitmap(h)) {
        var r = new Rectangle(0, 0, raw.Width, raw.Height);
        var data = raw.LockBits(r, ImageLockMode.ReadOnly, raw.PixelFormat);
        try {
          bool argb = Image.GetPixelFormatSize(raw.PixelFormat) == 32;
          using (var bmp = new Bitmap(raw.Width, raw.Height, data.Stride,
                   argb ? PixelFormat.Format32bppPArgb : raw.PixelFormat, data.Scan0))
          using (var ms = new MemoryStream()) {
            if (size > 48 && argb && Framed(bmp)) return Icon(path, 48);
            bmp.Save(ms, ImageFormat.Png);
            return Convert.ToBase64String(ms.ToArray());
          }
        } finally { raw.UnlockBits(data); }
      }
    } finally { DeleteObject(h); }
  }
}
'@

# --- Now playing (Windows media session) ---
$media = $null
$asTask = $null
try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $asTask = @([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and
    $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
  $asStream = @([System.IO.WindowsRuntimeStreamExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsStream' -and $_.GetParameters().Count -eq 1 })[0]
  $null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
  $null = [Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime]
} catch { $asTask = $null }

function Wait-Async($op, [type]$type) {
  $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op))
  if (-not $t.Wait(1500)) { return $null }
  return $t.Result
}

$script:artKey = ''
$script:artTries = 0

function Get-Media {
  if (-not $asTask) { return $null }
  try {
    if (-not $script:media) {
      $script:media = Wait-Async ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
    }
    $s = $script:media.GetCurrentSession()
    if (-not $s) { return $null }
    $p = Wait-Async ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
    if (-not $p -or -not $p.Title) { return $null }
    $key = "$($p.Title)|$($p.Artist)"
    $info = $s.GetPlaybackInfo()
    $out = @{
      title = [string]$p.Title; artist = [string]$p.Artist; key = $key
      playing = ([string]$info.PlaybackStatus -eq 'Playing')
    }
    try {
      $t = $s.GetTimelineProperties()
      $len = ($t.EndTime - $t.StartTime).TotalSeconds
      if ($len -gt 1 -and $len -lt 86400) {
        $pos = ($t.Position - $t.StartTime).TotalSeconds
        # Players report the position only now and then, so count the time since.
        if ($out.playing) { $pos += ([DateTimeOffset]::Now - $t.LastUpdatedTime).TotalSeconds }
        $out.length = [Math]::Round($len, 1)
        $out.position = [Math]::Round([Math]::Max(0, [Math]::Min($len, $pos)), 1)
        $out.seek = [bool]$info.Controls.IsPlaybackPositionEnabled
      }
    } catch { }
    if ($script:artKey -ne $key) { $script:artKey = $key; $script:artTries = 0 }
    # The cover often arrives a moment after the title, so try a few times.
    if ($script:artTries -lt 5) {
      $script:artTries++
      if ($p.Thumbnail) {
        $st = Wait-Async ($p.Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
        if ($st) {
          # PowerShell cannot pick this overload for a WinRT object, so call it through reflection.
          $net = $asStream.Invoke($null, @($st))
          try {
            if ($net.Length -gt 0 -and $net.Length -lt 4000000) {
              $ms = New-Object System.IO.MemoryStream
              $net.CopyTo($ms)
              $out.art = [Convert]::ToBase64String($ms.ToArray())
            }
          } finally { $net.Dispose() }
        }
      }
    }
    return $out
  } catch { $script:media = $null; return $null }
}

function Set-Position([double]$seconds) {
  if (-not $script:media) { throw 'no-media' }
  $s = $script:media.GetCurrentSession()
  if (-not $s) { throw 'no-media' }
  $ticks = [long](($s.GetTimelineProperties().StartTime.TotalSeconds + $seconds) * 1e7)
  if (-not (Wait-Async ($s.TryChangePlaybackPositionAsync($ticks)) ([bool]))) { throw 'no-seek' }
}

# --- Notifications in the Windows action centre ---
$script:listener = $null
$script:noticed = New-Object 'System.Collections.Generic.HashSet[uint32]'
function Get-Notices([bool]$all) {
  if (-not $asTask) { return @{ access = $false; ids = @(); fresh = @() } }
  if (-not $script:listener) {
    $null = [Windows.UI.Notifications.Management.UserNotificationListener, Windows.UI.Notifications.Management, ContentType = WindowsRuntime]
    $null = [Windows.UI.Notifications.UserNotification, Windows.UI.Notifications, ContentType = WindowsRuntime]
    $script:listener = [Windows.UI.Notifications.Management.UserNotificationListener]::Current
    if ([string]$script:listener.GetAccessStatus() -eq 'Unspecified') {
      $null = Wait-Async ($script:listener.RequestAccessAsync()) ([Windows.UI.Notifications.Management.UserNotificationListenerAccessStatus])
    }
  }
  if ([string]$script:listener.GetAccessStatus() -ne 'Allowed') { return @{ access = $false; ids = @(); fresh = @() } }
  if ($all) { $script:noticed.Clear() }
  $list = Wait-Async ($script:listener.GetNotificationsAsync([Windows.UI.Notifications.NotificationKinds]::Toast)) ([System.Collections.Generic.IReadOnlyList[Windows.UI.Notifications.UserNotification]])
  if ($null -eq $list) { throw 'notices-timeout' }
  $ids = New-Object System.Collections.ArrayList
  $fresh = New-Object System.Collections.ArrayList
  foreach ($n in $list) {
    $null = $ids.Add($n.Id)
    # Reading a notification is slow, so each one is read only once.
    if (-not $script:noticed.Add($n.Id)) { continue }
    $name = ''; $app = ''
    try { $app = [string]$n.AppInfo.AppUserModelId; $name = [string]$n.AppInfo.DisplayInfo.DisplayName } catch { }
    $texts = @()
    try {
      $b = $n.Notification.Visual.GetBinding('ToastGeneric')
      if ($b) { $texts = @($b.GetTextElements() | ForEach-Object { [string]$_.Text } | Where-Object { $_.Trim() }) }
    } catch { }
    $null = $fresh.Add(@{ id = $n.Id; app = $app; name = $name; texts = $texts; at = $n.CreationTime.ToUnixTimeMilliseconds() })
  }
  return @{ access = $true; ids = $ids; fresh = $fresh }
}

$script:installed = $null
function Invoke-Request($r) {
  switch ($r.cmd) {
    'state' {
      return @{
        volume = [Deck]::Volume(0); muted = [Deck]::Muted(0)
        mic = [Deck]::Muted(1); net = [Deck]::Net(); media = (Get-Media); outputs = [Deck]::Outputs()
      }
    }
    'volume' { [Deck]::SetVolume([int]$r.value); return $true }
    'mute'   { [Deck]::SetMuted(0, ([Deck]::Muted(0) -eq 0)); return $true }
    'mic'    { [Deck]::SetMuted(1, ([Deck]::Muted(1) -eq 0)); return $true }
    'keys'   { [Deck]::Keys([int[]]@($r.vks)); return $true }
    'mixer'  { return [Deck]::Mixer() }
    'appvol' { [Deck]::SetApp([string]$r.path, [int]$r.volume, [int]$r.mute); return $true }
    'output' { [Deck]::SetOutput([string]$r.device); return $true }
    'mouse'  {
      if ($r.dx -or $r.dy) { [Deck]::Move([int]$r.dx, [int]$r.dy) }
      if ($r.wheel -or $r.hwheel) { [Deck]::Wheel([int]$r.wheel, [int]$r.hwheel) }
      if ($r.what) { [Deck]::Button([int]$r.button, [int]$r.what) }
      return $true
    }
    'type'   { [Deck]::Type([string]$r.text); return $true }
    'seek'   { Set-Position ([double]$r.position); return $true }
    'top'    { return [Deck]::Top() }
    'drives' { return [Deck]::Drives() }
    'windows' { return [Deck]::Windows() }
    'front'   { return [Deck]::Front([long]$r.handle) }
    'close'   { return [Deck]::Close([long[]]@($r.handles)) }
    'target'  {
      if (-not $script:installed) { $script:installed = (New-Object -ComObject Shell.Application).NameSpace('shell:AppsFolder') }
      $a = $script:installed.ParseName([string]$r.appId)
      if (-not $a) { return @{ path = ''; args = '' } }
      return @{ path = [string]$a.ExtendedProperty('System.Link.TargetParsingPath'); args = [string]$a.ExtendedProperty('System.Link.Arguments') }
    }
    'pickopen'  { [Deck]::PickOpen(); return $true }
    'pickclose' { [Deck]::PickClose(); return $true }
    'controls'    { return [Deck]::Controls([bool]$r.wake) }
    'press'       { return [Deck]::PressControl([int]$r.stamp, [int]$r.n) }
    'clickat'     { return [Deck]::ClickAt([int]$r.x, [int]$r.y) }
    'discordshow' { [Deck]::ShowDiscord(); return $true }
    'screens'    { return [Deck]::ScreenCount() }
    'look'       { return [Deck]::Look([long]$r.window, [int]$r.screen) }
    'chime'     { [System.Media.SystemSounds]::Exclamation.Play(); return $true }
    'screenoff' { [Deck]::ScreenOff(); return $true }
    'sleep'  { [Deck]::Sleep(); return $true }
    'power'  { $null = [Diagnostics.Process]::Start((Join-Path $env:SystemRoot 'System32\shutdown.exe'), [string]$r.flags); return $true }
    'fileicon' { return [Deck]::Icon([string]$r.path, 128) }
    'notices' { return (Get-Notices ([bool]$r.all)) }
    'steam'  { return [string](Get-ItemProperty 'HKCU:\Software\Valve\Steam' -ErrorAction SilentlyContinue).SteamPath }
    'lock'   { [Deck]::Lock(); return $true }
    'open'   { $null = [Diagnostics.Process]::Start([string]$r.target); return $true }
    'app'    { $null = [Diagnostics.Process]::Start('explorer.exe', '"shell:AppsFolder\' + [string]$r.appId + '"'); return $true }
    'icon'   { return [Deck]::Icon('shell:AppsFolder\' + [string]$r.appId, 256) }
    'apps'   { return ,@(Get-StartApps | ForEach-Object { @{ name = [string]$_.Name; id = [string]$_.AppID } }) }
    default  { throw 'unknown-command' }
  }
}

while ($null -ne ($line = $reader.ReadLine())) {
  if (-not $line.Trim()) { continue }
  $id = $null
  try {
    $req = $line | ConvertFrom-Json
    $id = $req.id
    $reply = @{ id = $id; ok = $true; data = (Invoke-Request $req) }
  } catch {
    $e = $_.Exception
    while ($e.InnerException) { $e = $e.InnerException }
    $reply = @{ id = $id; ok = $false; error = [string]$e.Message }
  }
  $writer.WriteLine(($reply | ConvertTo-Json -Depth 6 -Compress))
}
