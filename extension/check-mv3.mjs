// Real extension pages, storage and isolated-world injection. Headless openPopup
// does not grant activeTab or answer browser permission prompts. Exercise defaults
// first, then simulate a browser grant only in a disposable, intercepted copy.
import assert from 'node:assert/strict'
import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const source = name => fileURLToPath(new URL(name, import.meta.url))
const root = resolve(source(`.bestme-mv3-${process.pid}`))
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
  async function launch(profile) {
    await writeFile(resolve(extension, 'manifest.json'), JSON.stringify(manifest))
    context = await chromium.launchPersistentContext(resolve(root, profile), {
      channel: process.env.BROWSER_CHANNEL || 'chromium', headless: true,
      args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`]
    })
    context.setDefaultTimeout(5000)
    await context.route(/^https?:/, route => route.abort())
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker')
    const settings = context.pages()[0]
    await settings.goto(new URL('options.html', worker.url()).href)
    await settings.waitForSelector('[name=firstName]')
    return settings
  }
  const defaults = await launch('default')
  assert.equal(await defaults.isChecked('#enabled'), false)
  assert.equal(await defaults.evaluate(() => chrome.permissions.contains(access)), false)
  assert.deepEqual(await defaults.evaluate(() => chrome.scripting.getRegisteredContentScripts()), [])
  await defaults.fill('[name=firstName]', 'Pat')
  await defaults.fill('[name=lastName]', 'Lee')
  await defaults.fill('[name=preferredName]', 'Patty')
  await defaults.fill('[name=location]', 'Seattle')
  await defaults.fill('[name=state]', 'Washington')
  await defaults.fill('[name=school]', 'University of Washington')
  await defaults.selectOption('[name=degree]', "Bachelor's Degree")
  await defaults.fill('[name=email]', 'pat@example.invalid')
  await defaults.selectOption('[name=sponsorship]', 'No')
  await defaults.selectOption('#language', 'de')
  await defaults.click('.primary')
  await defaults.waitForFunction(() => document.querySelector('[role=status]').textContent)
  const saved = await defaults.evaluate(() => chrome.storage.local.get(null))
  assert(!saved.automaticHttps)
  await context.close()
  manifest.host_permissions = manifest.optional_host_permissions
  const settings = await launch('granted')
  await settings.evaluate(saved => chrome.storage.local.set(saved), saved)
  await settings.reload()
  const tab = await context.newPage()
  const stripe = 'https://stripe.com/careers/apply/android-engineer-identity/8311069'
  const embed = 'https://job-boards.greenhouse.io/embed/job_app?for=stripe&token=8311069'
  const lever = 'https://jobs.lever.co/hermeus/c9187245-a6b2-415a-ae4c-14aa18bb4207/apply'
  const greenhouse = 'https://job-boards.greenhouse.io/test/jobs/123'
  const workday = 'https://example.wd5.myworkdayjobs.com/en-US/Careers/job/test/apply'
  const generic = origin + '/careers/apply'
  const unknown = '<label>Unknown<input id="other" autocomplete="given-name"></label><button type="submit">Send</button>'
  const contact = '<label for="first_name">First Name*</label><input id="first_name"><label>Email*<input id="email"></label>'
  // Mimics Greenhouse's searchable dropdowns: focus events first, open on a full click, options arrive later.
  const dropdown = (id, label, options) => `<label id="${id}-label" for="${id}">${label}*</label><div class="select__control" id="${id}-box"><span>Select...</span>
    <input id="${id}" role="combobox" aria-autocomplete="list" aria-haspopup="true" aria-expanded="false" aria-labelledby="${id}-label"></div><div id="${id}-menu"></div>
    <script>{
      const input = document.getElementById('${id}'), box = document.getElementById('${id}-box'), menu = document.getElementById('${id}-menu')
      const options = ${JSON.stringify(options)}
      let focused = false
      const show = () => setTimeout(() => {
        if (input.ariaExpanded !== 'true') return
        menu.innerHTML = '<div role="listbox" id="${id}-list"></div>'
        for (const text of options.filter(text => text.toLowerCase().includes(input.value.toLowerCase()))) {
          const option = document.createElement('div')
          option.setAttribute('role', 'option')
          option.textContent = text
          option.onclick = () => { box.querySelector('span').textContent = text; input.value = ''; close() }
          menu.firstChild.append(option)
        }
      }, 200)
      const close = () => { input.ariaExpanded = 'false'; input.removeAttribute('aria-controls'); menu.innerHTML = '' }
      input.addEventListener('focusin', () => { focused = true })
      input.addEventListener('focusout', close)
      box.addEventListener('click', () => {
        if (!focused) return
        input.ariaExpanded = 'true'
        input.setAttribute('aria-controls', '${id}-list')
        show()
      })
      input.addEventListener('input', show)
    }</script>`
  const dropdowns = dropdown('city', 'Location (City)', ['Seattle, Washington, United States', 'Seattle, Washington, United States', 'South Seattle, Washington, United States']) +
    dropdown('school', 'School', ['University of Washington', 'University of Washington Tacoma']) +
    dropdown('degree', 'Degree', ["Associate's Degree", "Bachelor's Degree", "Master's Degree"]) +
    dropdown('visa', 'Will you now or in the future require visa sponsorship?', ['Yes', 'No', 'No, but later'])
  const gh = `<form id="application-form">${contact}${dropdowns}${unknown}</form>`
  const fixtures = new Map([
    [stripe, `<form class="newsletter-signup"><label>Email<input></label></form><iframe src="${embed}"></iframe>`],
    [embed, gh], [greenhouse, gh],
    [lever, `<form id="application-form"><li class="application-question"><label><div class="application-label">Full name<span>✱</span></div>
      <div class="application-field"><input name="name"></div></label></li>
      <li class="application-question"><div class="application-label">Legal First Name✱</div><input id="first_name"></li>
      <li class="application-question"><div class="application-label">Preferred First Name</div><input id="preferred"></li>
      <li class="application-question"><div class="application-label">Email✱</div><input type="email" id="email"></li>
      <li class="application-question"><div class="application-label">Will you now or will you in the future require employment visa sponsorship?✱</div>
      <label><input type="radio" name="cards[1]">Yes</label><label><input type="radio" name="cards[1]" id="no">No</label></li>
      <label>Name<input name="eeo[disabilitySignature]"></label>${unknown}</form>`],
    [workday, `<div data-automation-id="jobApplicationPage"><input data-automation-id="legalNameSection_firstName" id="first_name">
      <input data-automation-id="email" id="email">${unknown}</div>`],
    [generic, `<form><label>First name<input id="given"></label><label>Email address<input id="contact"></label>${unknown}</form>
      <form class="newsletter"><label>Email<input></label></form>`]
  ])
  await tab.route('**/*', route => {
    const body = fixtures.get(route.request().url())
    return body && route.request().method() === 'GET'
      ? route.fulfill({ contentType: 'text/html; charset=utf-8', body })
      : route.abort()
  })
  await tab.addInitScript(() => document.addEventListener('submit', e => { e.preventDefault(); window.submitted = true }))
  const pages = [stripe, lever, generic, greenhouse, workday]
  async function check(url, manual) {
    await tab.goto(url)
    await tab.bringToFront()
    const form = url === stripe ? tab.frame({ url: embed }) : tab
    const first = url === generic ? '#given' : '#first_name'
    if (manual) {
      assert.equal(await form.inputValue(first), '')
      if (url === stripe) {
        await settings.evaluate(() => chrome.action.openPopup())
        await settings.waitForFunction(() => chrome.extension.getViews({ type: 'popup' })[0]?.document.querySelector('#fill:enabled'))
        await settings.evaluate(() => {
          const popup = chrome.extension.getViews({ type: 'popup' })[0]
          if (popup.document.documentElement.lang !== 'de') throw Error('Language was not persisted')
          popup.document.querySelector('#fill').click()
        })
      } else {
        // Repeated openPopup calls can be dismissed by Edge's focus transitions.
        // Load the same extension page in the inactive tab instead.
        await settings.goto(new URL('popup.html', settings.url()).href)
        await settings.waitForSelector('#fill:enabled')
        if (process.env.BESTME_SHOTS && url === generic) {
          await settings.selectOption('#language', 'en')
          await settings.locator('body').screenshot({ path: process.env.BESTME_SHOTS + '-popup.png' })
          await settings.selectOption('#language', 'de')
        }
        await settings.evaluate(() => document.querySelector('#fill').click())
      }
    }
    await form.waitForFunction(selector => document.querySelector(selector).value === 'Pat', first)
    assert.equal(await form.inputValue(url === generic ? '#contact' : '#email'), 'pat@example.invalid')
    assert.equal(await form.inputValue('#other'), '')
    assert.equal(await form.evaluate(() => !!window.submitted), false)
    if (url === lever) {
      assert.equal(await form.inputValue('[name=name]'), 'Pat Lee')
      assert.equal(await form.inputValue('#preferred'), 'Patty')
      assert.equal(await form.isChecked('#no'), true)
      assert.equal(await form.inputValue('[name*=Signature]'), '')
    }
    if (url === stripe || url === greenhouse) {
      const expected = { city: 'Seattle, Washington, United States', school: 'University of Washington', degree: "Bachelor's Degree", visa: 'No' }
      for (const [id, text] of Object.entries(expected)) {
        await form.waitForFunction(([id, text]) => document.querySelector(`#${id}-box span`).textContent === text, [id, text])
      }
      assert.equal(await form.locator('[aria-expanded=true]').count(), 0)
    }
    if (url === stripe || url === generic) assert.equal(await tab.inputValue('[class*=newsletter] input'), '')
    if (manual && url === stripe) {
      await settings.evaluate(() => chrome.extension.getViews({ type: 'popup' })[0]?.close())
      await settings.waitForFunction(() => !chrome.extension.getViews({ type: 'popup' }).length)
    }
    console.log(manual ? 'Manual' : 'Automatic', url)
  }
  for (const url of pages) await check(url, true)
  await settings.goto(new URL('options.html', settings.url()).href)
  await settings.check('#enabled')
  await settings.click('.primary')
  await settings.waitForFunction(async () => (await chrome.scripting.getRegisteredContentScripts()).length === 1)
  for (const url of pages) await check(url, false)
  // A required test grant cannot be released like a real optional permission.
  await settings.evaluate(async () => {
    await chrome.storage.local.remove('automaticHttps')
    await chrome.scripting.unregisterContentScripts()
  })
  await settings.waitForFunction(async () => !(await chrome.scripting.getRegisteredContentScripts()).length)
  await tab.goto(stripe)
  assert.equal(await tab.frame({ url: embed }).inputValue('#first_name'), '')
  console.log('BestMe MV3: real Edge/Chromium options, popup, manual and registered isolated-world fill passed.')
} finally {
  await context?.close()
  await rm(root, { recursive: true, force: true, maxRetries: 5 })
}
