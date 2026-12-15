import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdir, rename, rm, stat } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

export const windowsOutputDir = 'pc-vLatest'

export async function retrySharingViolation(action) {
  for (let attempt = 0; ; attempt++) {
    try { return await action() } catch (error) {
      if (attempt === 7 || !['EBUSY', 'EPERM', 'EACCES'].includes(error.code)) throw error
      await delay(50 * 2 ** attempt)
    }
  }
}

export function runPowerShell(command, variables) {
  const powershell = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  const script = `$ProgressPreference = 'SilentlyContinue'\n${command}`
  return execFileSync(powershell, ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], {
    env: { ...process.env, ...variables }, windowsHide: true, encoding: 'utf8'
  })
}

export async function latestShortcutTarget(release) {
  const shortcut = join(resolve(release), 'BestMe-Latest.lnk')
  try { await stat(shortcut) } catch (error) {
    if (error.code === 'ENOENT') return undefined
    throw error
  }
  const target = runPowerShell(`
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$shell = New-Object -ComObject WScript.Shell
$shell.CreateShortcut($env:BESTME_LINK_PATH).TargetPath
`, { BESTME_LINK_PATH: shortcut }).trim()
  if (!target || !(await stat(target)).isFile()) throw new Error('BestMe-Latest does not point to an existing executable.')
  return target
}

export async function updateLatestShortcut(executable, release) {
  const target = resolve(executable)
  const folder = resolve(release)
  const name = relative(folder, target)
  if (!name || name === '..' || name.startsWith(`..${sep}`) || isAbsolute(name)
      || basename(target) !== 'BestMe.exe' || basename(dirname(target)) !== 'win-unpacked'
      || !(await stat(target)).isFile()) throw new Error('BestMe-Latest requires win-unpacked/BestMe.exe inside release.')
  await mkdir(folder, { recursive: true })
  const shortcut = join(folder, 'BestMe-Latest.lnk')
  const staged = join(folder, `.BestMe-Latest-${randomUUID()}.lnk`)
  const command = `
$ErrorActionPreference = 'Stop'
$shell = New-Object -ComObject WScript.Shell
$link = $shell.CreateShortcut($env:BESTME_LINK_PATH)
$link.TargetPath = $env:BESTME_LINK_TARGET
$link.WorkingDirectory = [IO.Path]::GetDirectoryName($env:BESTME_LINK_TARGET)
$link.Description = 'BestMe - latest build (fast launch)'
$link.Save()
if ($shell.CreateShortcut($env:BESTME_LINK_PATH).TargetPath -ne $env:BESTME_LINK_TARGET) {
  throw 'The saved shortcut does not resolve to the requested executable.'
}`
  try {
    runPowerShell(command, { BESTME_LINK_PATH: staged, BESTME_LINK_TARGET: target })
    // Explorer or antivirus can briefly reopen newly generated Windows
    // shortcuts. Leave the existing shortcut in place until the rename works.
    await retrySharingViolation(() => rename(staged, shortcut))
  } catch (error) {
    await retrySharingViolation(() => rm(staged, { force: true })).catch(() => undefined)
    throw error
  }
  console.log(`BestMe-Latest shortcut: ${shortcut} -> ${target}`)
  return shortcut
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const project = fileURLToPath(new URL('../', import.meta.url))
  const release = join(project, 'release')
  await updateLatestShortcut(process.argv[2] ?? join(release, windowsOutputDir, 'win-unpacked', 'BestMe.exe'), release)
}
