# Manual fallback for Windows. Prefer Settings > Open Copilot sign-in terminal.
[CmdletBinding()]
param(
  [string] $ResourcesPath,
  [string] $AppDataPath = (Join-Path $env:APPDATA 'BestMe')
)

$ErrorActionPreference = 'Stop'
$architecture = [System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString().ToLowerInvariant()
$root = if ($ResourcesPath) {
  # BestMe's current portable Windows release is x64, including under emulation.
  $architecture = 'x64'
  Join-Path $ResourcesPath 'app.asar.unpacked'
} else {
  Join-Path $PSScriptRoot '..'
}
$binary = Join-Path $root "node_modules\@github\copilot-win32-$architecture\copilot.exe"
if (!(Test-Path -LiteralPath $binary -PathType Leaf)) {
  throw 'Bundled Copilot CLI not found. In a checkout, run npm ci. With -ResourcesPath, use the running BestMe app resources folder.'
}
$binary = (Resolve-Path -LiteralPath $binary).ProviderPath
$homePath = Join-Path $AppDataPath 'copilot'
$workPath = Join-Path $AppDataPath 'copilot-work'
[void][System.IO.Directory]::CreateDirectory($homePath)
[void][System.IO.Directory]::CreateDirectory($workPath)

# Scope Copilot variables to this command and restore the caller's environment afterwards.
$variablePattern = '^(COPILOT_|GITHUB_|GH_|OTEL_|BASH_ENV$|ENV$|NODE_OPTIONS$)'
$original = @(Get-ChildItem Env: | Where-Object Name -Match $variablePattern)
$exitCode = 1
Push-Location -LiteralPath $workPath
try {
  foreach ($item in $original) { [Environment]::SetEnvironmentVariable($item.Name, $null, 'Process') }
  $env:COPILOT_HOME = (Resolve-Path -LiteralPath $homePath).ProviderPath
  $env:GH_CONFIG_DIR = Join-Path $env:COPILOT_HOME 'gh'
  $env:COPILOT_AUTO_UPDATE = 'false'
  $env:COPILOT_DISABLE_LOGIN_SHELL_ENV = 'true'
  $env:COPILOT_PLUGIN_DIR_ONLY = 'true'
  & $binary '--no-auto-update' 'login' '--device-code'
  $exitCode = $LASTEXITCODE
} finally {
  Pop-Location
  foreach ($item in @(Get-ChildItem Env: | Where-Object Name -Match $variablePattern)) {
    [Environment]::SetEnvironmentVariable($item.Name, $null, 'Process')
  }
  foreach ($item in $original) { [Environment]::SetEnvironmentVariable($item.Name, $item.Value, 'Process') }
}
if ($exitCode -ne 0) { throw "Copilot sign-in did not finish (exit code $exitCode)." }
Write-Host 'Return to BestMe and use Save & list models.'
