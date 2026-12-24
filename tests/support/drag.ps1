# Drags a file over the app's window with the mouse, holds it there for a while, and drops it. It prints
# what the window did with it.
#
# It takes the pointer from whoever is at the computer, so it runs on GitHub's alone.
param([Parameter(Mandatory)][string]$Path, [int]$Hold = 3000)

$ErrorActionPreference = 'Stop'
if (-not $env:CI) { throw 'This moves the pointer. It is for a computer nobody works at.' }

Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing -TypeDefinition @'
using System;
using System.Collections.Specialized;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

public static class Hand {
    [StructLayout(LayoutKind.Sequential)] struct Edges { public int Left, Top, Right, Bottom; }
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr window, out Edges edges);
    [DllImport("user32.dll")]
    static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y, int w, int h, uint how);
    [DllImport("user32.dll")]
    static extern void mouse_event(uint what, int x, int y, int data, UIntPtr more);
    const uint Down = 2, Up = 4, KeepPlaceAndSize = 3;

    public static string Drag(IntPtr window, string path, int hold) {
        SetProcessDPIAware();
        // Above every other window, and then no longer held there.
        foreach (var after in new[] { -1, -2 })
            SetWindowPos(window, new IntPtr(after), 0, 0, 0, 0, KeepPlaceAndSize);
        Edges edges;
        GetWindowRect(window, out edges);
        var seen = Rectangle.FromLTRB(edges.Left, edges.Top, edges.Right, edges.Bottom);
        seen.Intersect(Screen.PrimaryScreen.Bounds);
        var to = new Point(seen.X + seen.Width / 2, seen.Y + seen.Height / 2);
        var from = new Point(20, 20);
        var said = "nothing was dragged";
        // What the file is taken from: a small square in the corner of the screen.
        var square = new Form {
            FormBorderStyle = FormBorderStyle.None,
            StartPosition = FormStartPosition.Manual,
            Bounds = new Rectangle(0, 0, 40, 40),
            ShowInTaskbar = false,
            TopMost = true,
        };
        square.Shown += (sender, given) => {
            Cursor.Position = from;
            mouse_event(Down, 0, 0, 0, UIntPtr.Zero);
        };
        square.MouseDown += (sender, given) => {
            new Thread(() => {
                for (var step = 1; step <= 20; step++) {
                    Cursor.Position = new Point(
                        from.X + (to.X - from.X) * step / 20, from.Y + (to.Y - from.Y) * step / 20);
                    Thread.Sleep(30);
                }
                Thread.Sleep(hold);
                mouse_event(Up, 0, 0, 0, UIntPtr.Zero);
            }).Start();
            var files = new DataObject();
            files.SetFileDropList(new StringCollection { path });
            said = square.DoDragDrop(files, DragDropEffects.Copy).ToString();
            square.Close();
        };
        Application.Run(square);
        return said;
    }
}
'@

$app = Get-Process | Where-Object MainWindowTitle -EQ 'Manuscript Guard' | Select-Object -First 1
if (-not $app) { throw 'The app has no window.' }
[Hand]::Drag($app.MainWindowHandle, $Path, $Hold)
