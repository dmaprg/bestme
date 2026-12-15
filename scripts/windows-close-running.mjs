import { fileURLToPath } from 'node:url'
import { runPowerShell } from './windows-latest.mjs'

if (process.platform !== 'win32') throw new Error('Run the Windows build on Windows.')
const release = fileURLToPath(new URL('../release/', import.meta.url))
const output = runPowerShell(`
$ErrorActionPreference = 'Stop'
$release = $env:BESTME_RELEASE
$sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$processes = @(Get-CimInstance Win32_Process -Filter "Name = 'BestMe.exe' OR Name LIKE 'BestMe-%-Windows-x64-portable.exe'")

function Test-ReleasePath($entry) {
  $entry.ExecutablePath -and $entry.ExecutablePath.StartsWith($release, [StringComparison]::OrdinalIgnoreCase)
}

function Get-OwnedProcess($entry) {
  if ((Invoke-CimMethod -InputObject $entry -MethodName GetOwnerSid -ErrorAction SilentlyContinue).Sid -ne $sid) { return }
  $process = Get-Process -Id $entry.ProcessId -ErrorAction SilentlyContinue
  if ($process -and $process.Path -eq $entry.ExecutablePath) { $process }
}

$launchers = @{}
foreach ($entry in $processes) {
  if ($entry.Name -ne 'BestMe.exe' -and (Test-ReleasePath $entry)) {
    $launcher = Get-OwnedProcess $entry
    if ($launcher) { $launchers[[int]$entry.ProcessId] = $launcher }
  }
}

$apps = @()
$appIds = @{}
foreach ($entry in $processes) {
  if ($entry.Name -ne 'BestMe.exe') { continue }
  $fromRelease = (Test-ReleasePath $entry) -and $entry.ExecutablePath.EndsWith('\\win-unpacked\\BestMe.exe', [StringComparison]::OrdinalIgnoreCase)
  $fromPortable = $launchers.ContainsKey([int]$entry.ParentProcessId) -and $entry.ExecutablePath -and
    $entry.ExecutablePath.StartsWith([IO.Path]::GetTempPath(), [StringComparison]::OrdinalIgnoreCase)
  if ($fromRelease -or $fromPortable) {
    $application = Get-OwnedProcess $entry
    if ($application) {
      $apps += $application
      $appIds[[int]$entry.ParentProcessId] = $true
      if (!$application.HasExited) { [void]$application.CloseMainWindow() }
    }
  }
}

function Stop-BestMeProcess($process) {
  if (!$process.HasExited) {
    try { $process.Kill() } catch [InvalidOperationException] { if (!$process.HasExited) { throw } }
    if (!$process.WaitForExit(3000)) { throw "BestMe process $($process.Id) did not exit." }
  }
}

# Stop launchers that have not yet started their app, then allow open windows
# to close normally. Older copies running in the tray have no window to close.
foreach ($launcher in $launchers.Values) {
  if (!$appIds.ContainsKey($launcher.Id)) { Stop-BestMeProcess $launcher }
}
$grace = [Diagnostics.Stopwatch]::StartNew()
foreach ($application in $apps) {
  if (!$application.HasExited) {
    [void]$application.WaitForExit([Math]::Max(0, 3000 - [int]$grace.ElapsedMilliseconds))
    Stop-BestMeProcess $application
  }
}
foreach ($launcher in $launchers.Values) {
  if (!$launcher.HasExited -and !$launcher.WaitForExit(3000)) { Stop-BestMeProcess $launcher }
}
if ($apps.Count -gt 0 -or $launchers.Count -gt 0) { 'Closed running BestMe release processes before building.' }
`, { BESTME_RELEASE: release }).trim()
if (output) console.log(output)
