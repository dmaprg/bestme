import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from 'playwright'

assert.equal(process.platform, 'win32', 'Run the standalone executable test on Windows.')
const executable = resolve(process.argv[2] ?? 'release/CurrentVersion/BestMe.exe')
const profile = await mkdtemp(join(tmpdir(), 'bestme-portable-smoke-'))

// The GUI wrapper does not forward the Electron child's debugger output to
// Playwright. Discover Chromium's loopback endpoint via the disposable profile.
const started = performance.now()
const launcher = spawn(executable, [
  `--user-data-dir=${profile}`, '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0'
], { stdio: 'ignore' })
const exit = new Promise(resolve => {
  launcher.once('exit', code => resolve(code))
  launcher.once('error', error => resolve(error))
})
let browser
try {
  const deadline = Date.now() + 90_000
  let endpoint
  while (Date.now() < deadline) {
    if (launcher.exitCode !== null || !launcher.pid) {
      throw new Error(`The standalone launcher exited before its window was available: ${await exit}`)
    }
    try {
      const [port] = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split(/\r?\n/)
      if (/^\d+$/.test(port)) { endpoint = `http://127.0.0.1:${port}`; break }
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
    await delay(250)
  }
  assert(endpoint, 'The standalone launcher did not start its embedded Electron runtime.')
  browser = await chromium.connectOverCDP(endpoint)
  const [context] = browser.contexts()
  const page = context.pages()[0] ?? await context.waitForEvent('page', { timeout: 30_000 })
  await page.getByRole('heading', { name: 'Resume studio', exact: true }).waitFor()
  console.log(`Launch to Resume studio (temporary profile): ${((performance.now() - started) / 1000).toFixed(2)} s`)
  assert.equal(await page.evaluate(async () => (await window.bestme.getSettings()).ai.provider), 'local')
  await page.getByRole('button', { name: 'Job Monitor', exact: true }).click()
  await page.getByRole('heading', { name: 'Job Monitor', exact: true }).waitFor()
  await page.getByText('Manage company job sources (Enabled: 4)', { exact: true }).waitFor()
  assert.equal(await page.getByLabel('Companies to search').inputValue(), 'any-company')
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('heading', { name: 'Settings', exact: true, level: 1 }).waitFor()
  const session = await browser.newBrowserCDPSession()
  await session.send('Browser.close').catch(error => {
    if (browser.isConnected()) throw error
  })
  const exitCode = await Promise.race([exit, delay(15_000, 'timeout', { ref: false })])
  assert.equal(exitCode, 0, 'Expected the standalone launcher to exit cleanly after closing')
  console.log('The standalone Windows executable started BestMe without installation and exited cleanly.')
} finally {
  await browser?.close().catch(() => undefined)
  if (launcher.pid && launcher.exitCode === null && launcher.signalCode === null) {
    spawnSync('taskkill.exe', ['/pid', String(launcher.pid), '/t', '/f'], { stdio: 'ignore' })
    await exit
  }
  await rm(profile, { force: true, recursive: true, maxRetries: 5 })
}
