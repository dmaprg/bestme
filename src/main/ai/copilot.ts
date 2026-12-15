import { app } from 'electron'
import { spawn } from 'node:child_process'
import { constants } from 'node:fs'
import { access, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export const copilotSignInRequired = 'No Copilot CLI sign-in was found. Run “copilot login” for your desktop user or use “Open Copilot sign-in terminal”, then recheck.'
export const copilotUnavailable = 'Could not start the bundled GitHub Copilot CLI. Verify the BestMe build includes the CLI for this platform.'
export const copilotLoginArgs = ['--no-auto-update', 'login', '--device-code'] as const

export function copilotPath(): string {
  return join(app.isPackaged ? join(process.resourcesPath, 'app.asar.unpacked') : app.getAppPath(),
    'node_modules', '@github', `copilot-${process.platform}-${process.arch}`,
    process.platform === 'win32' ? 'copilot.exe' : 'copilot')
}

export function copilotEnvironment(base: NodeJS.ProcessEnv, home: string, generation = false, reuseCliLogin = false): NodeJS.ProcessEnv {
  const env = Object.fromEntries(Object.entries(base).filter(([name]) =>
    !/^(?:COPILOT_|GITHUB_|GH_|OTEL_|BASH_ENV$|ENV$|NODE_OPTIONS$)/i.test(name)))
  return {
    ...env, ...(reuseCliLogin ? {} : { COPILOT_HOME: home }), GH_CONFIG_DIR: join(home, 'gh'), COPILOT_AUTO_UPDATE: 'false',
    COPILOT_DISABLE_LOGIN_SHELL_ENV: 'true', COPILOT_PLUGIN_DIR_ONLY: 'true',
    ...(generation ? { COPILOT_ALLOW_PROCESS_SPAWN: 'false' } : {})
  }
}

export async function copilotDirectories() {
  const root = app.getPath('userData')
  const home = join(root, 'copilot')
  const cwd = join(root, 'copilot-work')
  await Promise.all([mkdir(home, { recursive: true, mode: 0o700 }), mkdir(cwd, { recursive: true, mode: 0o700 })])
  return { home, cwd }
}

const encodePowerShell = (script: string) => Buffer.from(script, 'utf16le').toString('base64')
const powershellPath = (value: string) => `[Text.Encoding]::Unicode.GetString([Convert]::FromBase64String('${encodePowerShell(value)}'))`

export function copilotPowerShellCommand(binary: string): string {
  const script = `$ErrorActionPreference = 'Stop'
$binary = ${powershellPath(binary)}
try {
  Write-Host 'BestMe GitHub Copilot sign-in'
  & $binary ${copilotLoginArgs.map(arg => `'${arg}'`).join(' ')}
  if ($LASTEXITCODE -eq 0) { Write-Host 'Return to BestMe and check the connection.' }
  else { Write-Host 'Sign-in did not finish. You can reopen this terminal from BestMe.' }
} catch { Write-Host 'Could not run the bundled Copilot CLI.' }
[void](Read-Host 'Press Enter to close')`
  return encodePowerShell(script)
}

const shellLiteral = (text: string) => `'${text.replace(/'/g, "'\\''")}'`

async function launch(command: string, args: string[], options: { cwd: string; env: NodeJS.ProcessEnv }) {
  await new Promise<void>((resolve, reject) => {
    const child = spawn(command, args, { ...options, shell: false, windowsHide: true, stdio: 'ignore' })
    child.once('error', reject)
    child.once('exit', code => code === 0 ? resolve() : reject(new Error('Terminal did not open.')))
  })
}

// Only the app's bundled binary, fixed arguments and app-owned paths reach the terminal.
export async function openCopilotLogin(): Promise<void> {
  if (process.platform !== 'win32' && process.platform !== 'darwin') {
    throw new Error('BestMe opens a Copilot sign-in terminal on Windows and macOS only.')
  }
  const binary = copilotPath()
  await access(binary, constants.X_OK).catch(() => { throw new Error(copilotUnavailable) })
  const { home, cwd } = await copilotDirectories()
  const env = copilotEnvironment(process.env, home)
  if (process.platform === 'win32') {
    const powershell = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
    const child = copilotPowerShellCommand(binary)
    // Start-Process opens a *new console* without inheriting Electron's redirected
    // stdio. The hidden launcher exits while the interactive sign-in continues.
    const launcher = encodePowerShell(`$ErrorActionPreference = 'Stop'
$powershell = ${powershellPath(powershell)}
Start-Process -FilePath $powershell -ArgumentList '-NoLogo', '-NoProfile', '-EncodedCommand', '${child}'`)
    await launch(powershell, ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', launcher],
      { cwd, env }).catch(() => { throw new Error('Could not open the Windows PowerShell sign-in window.') })
    return
  }
  const folder = await mkdtemp(join(tmpdir(), 'bestme-copilot-'))
  const script = join(folder, 'BestMe-Copilot.command')
  // Terminal.app may start a login shell before running .command. Start Copilot
  // with a clean environment instead of inheriting arbitrary shell profile variables.
  const vars = Object.entries(copilotEnvironment({}, home)).map(([key, value]) => shellLiteral(`${key}=${value}`))
  const command = `#!/bin/sh
trap '/bin/rm -f -- "$0"; /bin/rmdir -- "\${0%/*}"' EXIT
cd ${shellLiteral(cwd)} || exit 1
printf '%s\\n' 'BestMe GitHub Copilot sign-in'
if /usr/bin/env -i HOME="$HOME" USER="$USER" LOGNAME="$LOGNAME" TMPDIR="\${TMPDIR:-/tmp}" PATH=/usr/bin:/bin:/usr/sbin:/sbin ${vars.join(' ')} ${[binary, ...copilotLoginArgs].map(shellLiteral).join(' ')}; then
  printf '%s\\n' 'Return to BestMe and check the connection.'
else
  printf '%s\\n' 'Sign-in did not finish. You can reopen this terminal from BestMe.'
fi
printf '%s' 'Press Enter to finish… '
read -r ignored
`
  try {
    await writeFile(script, command, { flag: 'wx', mode: 0o700 })
    await launch('/usr/bin/open', ['-a', 'Terminal', script], { cwd, env })
  } catch {
    await rm(folder, { recursive: true, force: true }).catch(() => undefined)
    throw new Error('Could not open the macOS Terminal sign-in window.')
  }
}
