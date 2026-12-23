# Windows helper for the deck server. Reads one JSON request per line on stdin,
# writes one JSON reply per line on stdout. Keep this file ASCII-only (PowerShell 5.1).
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$utf8 = New-Object System.Text.UTF8Encoding($false)
$reader = New-Object System.IO.StreamReader([Console]::OpenStandardInput(), $utf8)
$writer = New-Object System.IO.StreamWriter([Console]::OpenStandardOutput(), $utf8)
$writer.AutoFlush = $true

Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;

[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
class MMDeviceEnumeratorCom { }

[ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator {
  [PreserveSig] int EnumAudioEndpoints(int flow, int mask, out IntPtr devices);
  [PreserveSig] int GetDefaultAudioEndpoint(int flow, int role, out IMMDevice device);
}

[ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice {
  [PreserveSig] int Activate(ref Guid iid, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o);
}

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
  public static int Muted(int flow) {
    var v = Endpoint(flow, flow == 1 ? 2 : 0);
    if (v == null) return -1;
    int m; v.GetMute(out m);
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
    var v = Endpoint(flow, flow == 1 ? 2 : 0);
    if (v == null) throw new Exception(flow == 1 ? "no-mic" : "no-speaker");
    v.SetMute(muted ? 1 : 0, ref g);
    // Chat apps may use the "communications" mic, games the default one: keep both in step.
    if (flow == 1) { var w = Endpoint(1, 0); if (w != null) w.SetMute(muted ? 1 : 0, ref g); }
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
    $out = @{
      title = [string]$p.Title; artist = [string]$p.Artist; key = $key
      playing = ([string]$s.GetPlaybackInfo().PlaybackStatus -eq 'Playing')
    }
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

function Invoke-Request($r) {
  switch ($r.cmd) {
    'state' {
      return @{
        volume = [Deck]::Volume(0); muted = [Deck]::Muted(0)
        mic = [Deck]::Muted(1); media = (Get-Media)
      }
    }
    'volume' { [Deck]::SetVolume([int]$r.value); return $true }
    'mute'   { [Deck]::SetMuted(0, ([Deck]::Muted(0) -eq 0)); return $true }
    'mic'    { [Deck]::SetMuted(1, ([Deck]::Muted(1) -eq 0)); return $true }
    'keys'   { [Deck]::Keys([int[]]@($r.vks)); return $true }
    'lock'   { [Deck]::Lock(); return $true }
    'open'   { $null = [Diagnostics.Process]::Start([string]$r.target); return $true }
    'app'    { $null = [Diagnostics.Process]::Start('explorer.exe', '"shell:AppsFolder\' + [string]$r.appId + '"'); return $true }
    'icon'   { return [Deck]::Icon('shell:AppsFolder\' + [string]$r.appId, 128) }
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
