# Says of each process whether it is in a package: "True" or "False" to a line, in the order given.
param([Parameter(Mandatory)][string]$Ids)
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class Package {
  [DllImport("kernel32.dll", SetLastError = true)]
  static extern IntPtr OpenProcess(uint access, bool inherit, uint id);
  [DllImport("kernel32.dll")]
  static extern bool CloseHandle(IntPtr process);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
  static extern int GetPackageFullName(IntPtr process, ref uint length, IntPtr name);
  const uint PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;
  const int ERROR_INSUFFICIENT_BUFFER = 122, APPMODEL_ERROR_NO_PACKAGE = 15700;
  public static bool Has(uint id) {
    var process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, id);
    if (process == IntPtr.Zero) throw new Exception("process " + id + " cannot be asked");
    uint length = 0;
    var said = GetPackageFullName(process, ref length, IntPtr.Zero);
    CloseHandle(process);
    if (said == ERROR_INSUFFICIENT_BUFFER) return true;
    if (said == APPMODEL_ERROR_NO_PACKAGE) return false;
    throw new Exception("process " + id + ": Windows answered " + said);
  }
}
'@
foreach ($id in $Ids.Split(",")) { [Package]::Has([uint32]$id) }
