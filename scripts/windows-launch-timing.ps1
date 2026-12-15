[CmdletBinding()]
param([Parameter(Mandatory = $true)][string]$Executable, [int]$TimeoutSeconds = 75)

$ErrorActionPreference = 'Stop'
$path = (Resolve-Path -LiteralPath $Executable).ProviderPath
$profile = Join-Path ([System.IO.Path]::GetTempPath()) "bestme-launch-$([guid]::NewGuid())"
$quotedProfile = '"--user-data-dir=' + $profile + '"'
$process = $null
try {
  $exe = $path
  $launch = @{ ArgumentList = $quotedProfile }
  if ([IO.Path]::GetExtension($path) -eq '.lnk') {
    # Invoke a copy of the real shortcut with a disposable user-data profile.
    # Explorer opens the copy using the same target and working directory.
    $null = New-Item -ItemType Directory -Path $profile
    $testLink = Join-Path $profile 'BestMe-Timing.lnk'
    Copy-Item -LiteralPath $path -Destination $testLink
    $shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut($testLink)
    $exe = (Resolve-Path -LiteralPath $shortcut.TargetPath).ProviderPath
    $shortcut.Arguments = ($shortcut.Arguments + ' ' + $quotedProfile).Trim()
    $shortcut.Save()
    $launch = @{}
    $pathToOpen = $testLink
  } else {
    $pathToOpen = $exe
  }
  $stopwatch = [Diagnostics.Stopwatch]::StartNew()
  $process = Start-Process -FilePath $pathToOpen -PassThru @launch
  do {
    $application = if ([IO.Path]::GetFileName($exe) -eq 'BestMe.exe') { $process } else {
      Get-CimInstance Win32_Process -Filter "Name = 'BestMe.exe' AND ParentProcessId = $($process.Id)" |
        ForEach-Object { Get-Process -Id $_.ProcessId -ErrorAction SilentlyContinue }
    }
    foreach ($candidate in $application) {
      $candidate.Refresh()
      if (!$candidate.HasExited -and $candidate.MainWindowHandle -ne [IntPtr]::Zero) {
        "$([IO.Path]::GetFileName($path)): first visible window in $($stopwatch.Elapsed.TotalSeconds.ToString('0.00')) s"
        if ($candidate.CloseMainWindow()) { [void]$process.WaitForExit(5000) }
        return
      }
    }
    $process.Refresh()
    if ($process.HasExited) { throw "BestMe exited ($($process.ExitCode)) before showing its window." }
    Start-Sleep -Milliseconds 150
  } while ($stopwatch.Elapsed.TotalSeconds -lt $TimeoutSeconds)
  throw 'BestMe did not show a window after one launch.'
} finally {
  if ($process -and !$process.HasExited) {
    # This process was launched with a disposable profile for the test above.
    # Kill only this test process and its descendants, never existing app sessions.
    & (Join-Path $env:SystemRoot 'System32\taskkill.exe') /PID $process.Id /T /F | Out-Null
  }
  if (Test-Path -LiteralPath $profile) {
    for ($attempt = 0; $attempt -lt 6; $attempt++) {
      try { Remove-Item -LiteralPath $profile -Recurse -Force -ErrorAction Stop; break }
      catch { if ($attempt -eq 5) { throw }; Start-Sleep -Milliseconds 250 }
    }
  }
}
