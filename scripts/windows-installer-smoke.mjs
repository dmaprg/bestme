import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

assert.equal(process.platform, 'win32', 'Run the NSIS installer test on Windows.')
for (const hive of ['HKCU', 'HKLM']) {
  const key = `${hive}\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall`
  const found = spawnSync('reg.exe', ['query', key, '/s', '/f', 'BestMe', '/d', '/e'], { encoding: 'utf8' })
  assert(found.status !== 0, 'An installed BestMe was found; use a clean Windows profile for the installer test.')
}

const filename = (await readdir('release')).find(name => /^BestMe-.+-Windows-x64\.exe$/.test(name))
assert(filename, 'Build the Windows x64 installer first.')
const installer = resolve('release', filename)
const target = await mkdtemp(join(tmpdir(), 'bestme-installer-smoke-'))
let cleanupOk = false
try {
  execFileSync(installer, ['/S', `/D=${target}`], { stdio: 'inherit', windowsVerbatimArguments: true })
  execFileSync(process.execPath, ['scripts/desktop-smoke.mjs'], {
    stdio: 'inherit', env: { ...process.env, BESTME_EXECUTABLE: join(target, 'BestMe.exe') }
  })
} finally {
  const uninstaller = (await readdir(target)).find(name => /^Uninstall.*\.exe$/i.test(name))
  if (uninstaller) {
    execFileSync(join(target, uninstaller), ['/S', `_?=${target}`], { stdio: 'inherit', windowsVerbatimArguments: true })
    cleanupOk = true
  }
  if (cleanupOk || !uninstaller) await rm(target, { force: true, recursive: true, maxRetries: 5 })
}
