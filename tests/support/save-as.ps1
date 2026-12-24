# Names a file in the window Windows shows the app's person for saving one, and presses Save.
param([Parameter(Mandatory)][string]$Path)

$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public static class Windows {
    delegate bool Each(IntPtr window, IntPtr given);
    [DllImport("user32.dll")] static extern bool EnumWindows(Each each, IntPtr given);
    [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr of, Each each, IntPtr given);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")] static extern int GetDlgCtrlID(IntPtr window);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out int id);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern int GetClassName(IntPtr window, StringBuilder name, int length);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern IntPtr SendMessage(IntPtr window, uint what, IntPtr wide, string text);
    [DllImport("user32.dll")]
    static extern bool PostMessage(IntPtr window, uint what, IntPtr wide, IntPtr given);

    static bool Is(IntPtr window, string name) {
        var said = new StringBuilder(64);
        GetClassName(window, said, 64);
        return said.ToString() == name && IsWindowVisible(window);
    }

    /// Whether the window was there, and its name was given.
    public static bool Save(int[] apps, string path) {
        IntPtr dialog = IntPtr.Zero, edit = IntPtr.Zero;
        EnumWindows((one, _) => {
            int id;
            GetWindowThreadProcessId(one, out id);
            if (Array.IndexOf(apps, id) >= 0 && Is(one, "#32770")) dialog = one;
            return true;
        }, IntPtr.Zero);
        if (dialog == IntPtr.Zero) return false;
        EnumChildWindows(dialog, (one, _) => {
            if (GetDlgCtrlID(one) == 1001 && Is(one, "Edit")) edit = one;
            return true;
        }, IntPtr.Zero);
        if (edit == IntPtr.Zero) return false;
        SendMessage(edit, 0x000C, IntPtr.Zero, path); // WM_SETTEXT
        PostMessage(dialog, 0x0111, (IntPtr)1, IntPtr.Zero); // WM_COMMAND, its Save button
        return true;
    }
}
'@

$end = (Get-Date).AddSeconds(30)
while ((Get-Date) -lt $end) {
    $apps = @(Get-Process -Name manuscript-guard-desktop | ForEach-Object Id)
    if ([Windows]::Save($apps, $Path)) { exit 0 }
    Start-Sleep -Milliseconds 250
}
throw 'no window for saving a file was shown'
