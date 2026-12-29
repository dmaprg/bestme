import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

if (process.platform !== 'win32' || process.env.CI) process.exit(0)
const actions = {
  close: String.raw`
    $root = [regex]::Escape((Join-Path $PWD 'release\'))
    $pattern = '^' + $root + '(?:(?:CurrentVersion|\d+\.\d+\.\d+)\\)?(?:win-unpacked\\)?BestMe\.exe$'
    $builds = Get-Process | Where-Object { $_.ProcessName -eq 'BestMe' -and $_.Path -match $pattern }
    foreach ($build in $builds) {
      if (!$build.HasExited -and $build.MainWindowHandle -ne 0) {
        Write-Host "Closing $($build.Path) ($($build.Id))"
        [void]$build.CloseMainWindow()
        [void]$build.WaitForExit(3000)
      }
    }
    # Closing the window can leave the tray process running.
    foreach ($build in $builds) {
      if (!$build.HasExited) {
        Stop-Process -Id $build.Id -Force
        if (!$build.WaitForExit(10000)) { throw "BestMe is still running: $($build.Id)" }
      }
    }`,
  shortcut: String.raw`
    $exe = (Get-Item -LiteralPath 'release\CurrentVersion\win-unpacked\BestMe.exe').FullName
    $path = Join-Path ([Environment]::GetFolderPath('DesktopDirectory')) 'BestMe.lnk'
    $shell = New-Object -ComObject WScript.Shell
    $link = $shell.CreateShortcut($path)
    $link.TargetPath = $exe
    $link.Arguments = ''
    $link.WorkingDirectory = Split-Path -Parent $exe
    $link.IconLocation = "$exe,0"
    $link.Save()
    if ($shell.CreateShortcut($path).TargetPath -ne $exe) { throw "Shortcut verification failed: $path" }
    Write-Host "$path -> $exe"`
}
const action = process.argv[2]
if (!Object.hasOwn(actions, action)) throw new Error('Expected close or shortcut.')
execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `$ErrorActionPreference = 'Stop';${actions[action]}`], {
  cwd: fileURLToPath(new URL('..', import.meta.url)), stdio: 'inherit'
})
