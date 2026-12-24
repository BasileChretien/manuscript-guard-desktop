# Names a file in the window Windows shows the app's person for saving one, and presses Save. It
# prints the name the window proposed.
#
# Where Windows hides the endings of files, as it does unless a person asks for them, the window shows
# the name it proposes without its ending and keeps the whole of it. It saves under that one unless
# the name was edited, and a text that is set is no edit. So this replaces what is selected, as typing
# does, and presses Save once the name has stayed.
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
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern IntPtr SendMessage(IntPtr window, uint what, IntPtr wide, StringBuilder text);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern IntPtr SendMessage(IntPtr window, uint what, IntPtr wide, IntPtr given);
    [DllImport("user32.dll")]
    static extern bool PostMessage(IntPtr window, uint what, IntPtr wide, IntPtr given);

    static bool Is(IntPtr window, string name) {
        var said = new StringBuilder(64);
        GetClassName(window, said, 64);
        return said.ToString() == name && IsWindowVisible(window);
    }

    static IntPtr dialog, edit;

    /// Whether the window is there, with its field for the name.
    public static bool Find(int[] apps) {
        dialog = edit = IntPtr.Zero;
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
        return edit != IntPtr.Zero;
    }

    public static string Name() {
        var said = new StringBuilder(1024);
        SendMessage(edit, 0x000D, (IntPtr)said.Capacity, said); // WM_GETTEXT
        return said.ToString();
    }

    public static void SetName(string path) {
        SendMessage(edit, 0x00B1, IntPtr.Zero, (IntPtr)(-1)); // EM_SETSEL, all of it
        SendMessage(edit, 0x00C2, (IntPtr)1, path); // EM_REPLACESEL
    }

    public static void Save() {
        PostMessage(dialog, 0x0111, (IntPtr)1, IntPtr.Zero); // WM_COMMAND, its Save button
    }
}
'@

$end = (Get-Date).AddSeconds(30)
while ((Get-Date) -lt $end) {
    $apps = @(Get-Process -Name manuscript-guard-desktop | ForEach-Object Id)
    if ([Windows]::Find($apps) -and [Windows]::Name()) {
        if ([Windows]::Name() -eq $Path) {
            [Windows]::Save()
            exit 0
        }
        [Windows]::Name()
        [Windows]::SetName($Path)
    }
    Start-Sleep -Milliseconds 500
}
throw 'no window for saving a file took the name'
