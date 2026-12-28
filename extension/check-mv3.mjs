// Real extension pages, storage and isolated-world injection. Headless openPopup
// does not grant activeTab or answer browser permission prompts. Give only the
// intercepted .example fixture to a disposable test copy, never the shipped build.
import assert from 'node:assert/strict'
import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const source = name => fileURLToPath(new URL(name, import.meta.url))
const root = resolve(`.bestme-mv3-${process.pid}`)
const extension = resolve(root, 'extension')
const origin = 'https://employer.example'
const manifest = JSON.parse(await readFile(source('manifest.json'), 'utf8'))
assert(!manifest.host_permissions && !manifest.content_scripts)
await mkdir(root)
let context
try {
  await mkdir(extension)
  for (const name of ['popup.html', 'options.html', 'style.css', 'ui.js', 'languages.js', 'background.js',
    'selection.js', 'fields.js', 'content.js', 'automatic.js', ...Object.values(manifest.icons)]) {
    await copyFile(source(name), resolve(extension, name))
  }
  manifest.host_permissions = [origin + '/*']
  await writeFile(resolve(extension, 'manifest.json'), JSON.stringify(manifest))
  context = await chromium.launchPersistentContext(resolve(root, 'profile'), {
    channel: process.env.BROWSER_CHANNEL || 'chromium', headless: true,
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`]
  })
  context.setDefaultTimeout(5000)
  const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker')
  const settings = context.pages()[0]
  await settings.goto(new URL('options.html', worker.url()).href)
  await settings.fill('[name=firstName]', 'Pat')
  await settings.selectOption('#language', 'de')
  await settings.click('.primary')
  await settings.waitForFunction(() => document.querySelector('[role=status]').textContent)
  const tab = await context.newPage()
  await tab.route('**/*', route => route.fulfill({ contentType: 'text/html', body: `
    <form id="job-application"><label>First Name *<input id="first"></label>
      <label>Unknown<input id="other" autocomplete="given-name"></label>
      <button type="submit">Submit application</button></form>
    <script>document.addEventListener('submit', e => { e.preventDefault(); window.submitted = true })</script>` }))
  await tab.goto(origin + '/careers/apply')
  await tab.bringToFront()
  assert.equal(await tab.inputValue('#first'), '')
  await settings.evaluate(() => chrome.action.openPopup())
  await settings.waitForFunction(() => chrome.extension.getViews({ type: 'popup' })[0]?.document.querySelector('#fill:enabled'))
  await settings.evaluate(() => {
    const popup = chrome.extension.getViews({ type: 'popup' })[0]
    if (popup.document.documentElement.lang !== 'de') throw Error('Language was not persisted')
    popup.document.querySelector('#fill').click()
  })
  const filled = () => tab.waitForFunction(() => document.querySelector('#first').value === 'Pat')
  await filled()
  assert.equal(await tab.inputValue('#other'), '')
  assert.equal(await tab.evaluate(() => !!window.submitted), false)
  await settings.evaluate(async () => {
    chrome.extension.getViews({ type: 'popup' })[0]?.close()
    // Simulate the post-grant state, scoped to the local test host.
    await chrome.scripting.registerContentScripts([{ ...script, matches: chrome.runtime.getManifest().host_permissions }])
    await chrome.storage.local.set({ automaticHttps: true })
  })
  await tab.reload()
  await filled()
  assert.equal(await tab.inputValue('#other'), '')
  assert.equal(await tab.evaluate(() => !!window.submitted), false)
  await settings.click('.primary')
  await settings.waitForFunction(async () => !(await chrome.scripting.getRegisteredContentScripts()).length)
  await tab.reload()
  assert.equal(await tab.inputValue('#first'), '')
  console.log('BestMe MV3: real Edge/Chromium options, popup, manual and registered isolated-world fill passed.')
} finally {
  await context?.close()
  await rm(root, { recursive: true, force: true, maxRetries: 5 })
}
