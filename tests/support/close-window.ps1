# Closes an app's window as a click on its cross does. `taskkill` asks every window of the process,
# and one of them is the hidden window through which Tauri's event loop gets its messages. Where that
# one is asked first, Windows destroys it, and the app stays open with nothing left to close it.
# (https://github.com/tauri-apps/tao/issues/1467, fixed after tao 0.38.0.)
#
# It takes seconds to start, so it says when it is ready, and closes the window once it is told to.
param([Parameter(Mandatory)][int]$Id)
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class Windows {
  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  static extern IntPtr FindWindowExW(IntPtr parent, IntPtr after, string kind, string title);
  [DllImport("user32.dll")]
  static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
  [DllImport("user32.dll")]
  static extern bool PostMessageW(IntPtr window, uint message, IntPtr what, IntPtr where);
  const uint WM_SYSCOMMAND = 0x112;
  static readonly IntPtr SC_CLOSE = (IntPtr)0xF060;
  public static bool Close(uint id) {
    for (var one = IntPtr.Zero; (one = FindWindowExW(IntPtr.Zero, one, "Tauri Window", null)) != IntPtr.Zero;) {
      uint process;
      GetWindowThreadProcessId(one, out process);
      if (process == id) return PostMessageW(one, WM_SYSCOMMAND, SC_CLOSE, IntPtr.Zero);
    }
    return false;
  }
}
'@
'ready'
[void][Console]::In.ReadLine()
if (-not [Windows]::Close($Id)) { throw "process $Id has no window to close" }
