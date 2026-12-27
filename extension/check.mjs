// Local browser fixtures only. Browser requests never reach the job boards.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const file = name => fileURLToPath(new URL(name, import.meta.url))
const manifest = JSON.parse(await readFile(file('manifest.json'), 'utf8'))
const browser = await chromium.launch(process.env.BROWSER_CHANNEL ? { channel: process.env.BROWSER_CHANNEL } : {})
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(4000)
  page.on('pageerror', error => { throw error })
  let html
  await page.route('**/*', route => route.fulfill({ contentType: 'text/html', body: html }))
  await page.addInitScript(() => {
    const listeners = []
    window.chrome = {
      storage: {
        local: {
          async get() { return window.data },
          async set(value) { Object.assign(window.data, value) },
          async remove(key) { delete window.data[key] }
        },
        onChanged: { addListener(fn) { listeners.push(fn) } }
      },
      tabs: { query: async () => [{ id: 1, url: location.href }] },
      scripting: {
        async executeScript({ func, args }) {
          window.executed = true
          return [{ result: func(...args) }]
        }
      },
      i18n: { getUILanguage: () => 'en' }
    }
    window.change = profile => listeners.forEach(fn => fn({ profile: { newValue: profile } }, 'local'))
    window.submitted = false
    document.addEventListener('submit', event => {
      event.preventDefault()
      window.submitted = true
    })
  })
  async function ui(name, data = {}, selector) {
    if (name === 'options') await page.goto('about:blank')
    await page.evaluate(value => { window.data = value }, data)
    const markup = await readFile(file(`${name}.html`), 'utf8')
    await page.evaluate(({ markup, selector }) => {
      const body = new DOMParser().parseFromString(markup, 'text/html').body
      document.body.append(...body.childNodes)
      if (selector) getSelection().selectAllChildren(document.querySelector(selector))
    }, { markup: markup.replace(/<script.*|<link.*/g, ''), selector })
    await page.addScriptTag({ path: file(name === 'options' ? 'fields.js' : 'selection.js') })
    await page.addScriptTag({ path: file('ui.js') })
  }
  await ui('options')
  assert.equal(await page.isChecked('#enabled'), false)
  assert.equal(await page.inputValue('[name=gender]'), '')
  assert.equal(await page.inputValue('[name=veteran]'), '')
  await page.fill('[name=firstName]', 'Pat')
  await page.fill('[name=gender]', 'Non-binary')
  await page.fill('[name=veteran]', 'I decline to answer')
  await page.fill('[name=email]', 'pat@example.org')
  await page.check('#enabled')
  await page.click('#language')
  assert.equal(await page.textContent('h1'), '申请表答案')
  await page.click('.primary')
  const data = await page.evaluate(() => window.data)
  assert.equal(data.profile.enabled, true)
  await ui('options', data)
  page.once('dialog', dialog => dialog.accept())
  await page.click('#clear')
  assert.equal(await page.inputValue('[name=gender]'), '')
  assert.equal(await page.isChecked('#enabled'), false)
  assert.equal(await page.evaluate(() => window.data.profile), undefined)

  const job = 'Build useful software with a small collaborative team.'
  html = `<h1>Engineer</h1><p>${job}</p>
    <form id="application-form">
      <label>First Name *<input id="first"></label>
      <label>Email<input id="email" value="existing@example.org"></label>
      <label>Gender<select id="gender"><option value="">Choose</option>
        <option value="other">Other</option><option value="nb">Non-binary</option></select></label>
      <fieldset><legend>Veteran status</legend>
        <label><input type="radio" name="veteran" id="no">No</label>
        <label><input type="radio" name="veteran" id="decline">I decline to answer</label>
      </fieldset>
      <label>Email<input class="skip" name="otp"></label>
      <label>Email<input class="skip" readonly></label>
      <label>Email<input class="skip" type="hidden"></label>
      <label style="opacity:0">Email<input class="skip"></label>
      <label hidden>Email<input class="skip"></label>
      <label>Emergency contact email<input class="skip"></label>
      <label>Veteran status<select class="skip"><option value="">Choose</option><option>No</option></select></label>
      <button>Submit</button>
    </form><form><label>Email<input class="skip"></label></form>`
  async function open(url, profile) {
    await page.goto(url)
    await page.evaluate(value => { window.data = { profile: value } }, profile)
    for (const script of manifest.content_scripts[0].js) await page.addScriptTag({ path: file(script) })
  }
  const greenhouse = 'https://job-boards.greenhouse.io/test/jobs/123'
  await open(greenhouse + '?ref=test#tracking', { ...data.profile, enabled: false })
  assert.equal(await page.inputValue('#first'), '')
  await page.evaluate(profile => window.change(profile), data.profile)
  assert.equal(await page.inputValue('#first'), 'Pat')
  assert.equal(await page.inputValue('#email'), 'existing@example.org')
  assert.equal(await page.inputValue('#gender'), 'nb')
  assert.equal(await page.isChecked('#decline'), true)
  assert.equal(await page.isChecked('#no'), false)
  assert.ok(await page.locator('.skip').evaluateAll(nodes => nodes.every(node => node.value === '')))
  await page.fill('#first', '')
  await page.evaluate(() => {
    document.querySelector('form').insertAdjacentHTML('beforeend', '<label>Email<input id="late"></label>')
  })
  await page.waitForFunction(() => document.querySelector('#late').value === 'pat@example.org')
  assert.equal(await page.inputValue('#first'), '')
  assert.equal(await page.evaluate(() => window.submitted), false)

  async function checkCopy(expectedUrl) {
    await page.fill('#title', 'Lead Engineer')
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', {
      configurable: true, value: { writeText: async text => { window.copied = text } }
    }))
    await page.click('.primary')
    await page.waitForSelector('#hint[data-label=copied]')
    const copied = await page.evaluate(() => window.copied)
    assert(copied.startsWith('BestMe-Job: '))
    assert.deepEqual(JSON.parse(copied.slice('BestMe-Job: '.length)),
      { description: job, url: expectedUrl, title: 'Lead Engineer' })
  }
  await ui('popup', data, 'p')
  assert.equal(await page.textContent('[data-label=export]'), '保存职位以导入 BestMe')
  assert.equal(await page.inputValue('#title'), 'Engineer')
  await checkCopy(greenhouse)

  const lever = 'https://jobs.lever.co/test/12345678-abcd-abcd-abcd-123456789abc/apply'
  await open(lever, { enabled: true, answers: { firstName: 'Lee' } })
  assert.equal(await page.inputValue('#first'), 'Lee')
  assert.equal(await page.inputValue('#gender'), '')
  assert.equal(await page.isChecked('#decline'), false)
  await open('https://jobs.lever.co/test/account', data.profile)
  assert.equal(await page.inputValue('#first'), '')

  const indeed = 'https://www.indeed.com/viewjob?jk=123&tracking=drop#intro'
  for (const url of [indeed, 'https://www.linkedin.com/jobs/view/engineer-123/?ref=drop',
    'https://www.glassdoor.com/job-listing/engineer-JV_123.htm?jl=123']) {
    await page.goto(url)
    await ui('popup', data, 'p')
    assert.equal(await page.inputValue('#first'), '')
    assert.equal(await page.inputValue('#title'), '')
    assert.equal(await page.inputValue('#description'), job)
    await checkCopy(url.split('?')[0])
  }
  for (const url of ['https://www.linkedin.com/in/person', 'https://www.indeed.com/account',
    'https://www.glassdoor.com/profile', 'https://www.indeed.com.example.org/viewjob?jk=123']) {
    await page.goto(url)
    await ui('popup', data, 'p')
    assert.equal(await page.evaluate(() => !!window.executed), false)
    assert.equal(await page.isVisible('#export'), false)
  }
  html = `<form>${job}</form><p style="opacity:0">${job}</p><div contenteditable>${job}</div><b>short</b>`
  for (const selector of ['form', 'p', 'div', 'b', null]) {
    await page.goto('about:blank')
    await page.goto(indeed)
    await ui('popup', data, selector)
    assert.equal(await page.evaluate(() => window.executed), true)
    assert.equal(await page.isVisible('#export'), false)
  }
  console.log('BestMe extension: local options, autofill, exclusions, selection and clipboard checks passed.')
} finally {
  await browser.close()
}
