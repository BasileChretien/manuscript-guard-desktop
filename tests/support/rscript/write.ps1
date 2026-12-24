# Writes a line ten times a second for 90 seconds, in the file that the first line of the script it is
# given names, and then that it ended by itself. Before that it writes, beside that file, its own number
# and that of the program that started it.
param([Parameter(Mandatory)][string]$Script)
$ErrorActionPreference = "Stop"
$lines = (Get-Content -LiteralPath $Script -Encoding utf8 -TotalCount 1).Substring(2)
$parent = (Get-CimInstance Win32_Process -Filter "ProcessId = $PID" -Property ParentProcessId).ParentProcessId
[IO.File]::WriteAllText("$lines.ids", "$parent $PID")
for ($n = 1; $n -le 900; $n++) {
  [IO.File]::AppendAllText($lines, "$n`n")
  Start-Sleep -Milliseconds 100
}
[IO.File]::AppendAllText($lines, "ended by itself`n")
