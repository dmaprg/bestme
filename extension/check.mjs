// Local browser fixtures only. Browser requests never reach the job boards.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const file = name => fileURLToPath(new URL(name, import.meta.url))
const manifest = JSON.parse(await readFile(file('manifest.json'), 'utf8'))
assert.deepEqual(manifest.optional_host_permissions, ['https://*/*'])
assert(!manifest.host_permissions && !manifest.content_scripts)
assert(manifest.description.length <= 132, 'Chrome limits the description to 132 characters.')
const browser = await chromium.launch(process.env.BROWSER_CHANNEL ? { channel: process.env.BROWSER_CHANNEL } : {})
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(4000)
  page.on('pageerror', error => { throw error })
  let html
  await page.route('**/*', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: html }))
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
      permissions: {
        request: async () => !window.deny,
        contains: async () => !!window.data.automaticHttps,
        remove: async () => true
      },
      scripting: {
        getRegisteredContentScripts: async () => [],
        registerContentScripts: async scripts => { window.registered = scripts },
        unregisterContentScripts: async () => { window.registered = [] },
        async executeScript({ func, args, files }) {
          if (files) return []
          window.executed = true
          return [{ result: await func(...args) }]
        }
      },
      i18n: { getUILanguage: () => 'en' }
    }
    window.change = profile => {
      window.data = { profile, automaticHttps: true }
      listeners.forEach(fn => fn({ profile: { newValue: profile } }, 'local'))
    }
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
    if (!await page.evaluate(() => typeof fields !== 'undefined')) await page.addScriptTag({ path: file('fields.js') })
    if (name === 'popup') {
      await page.addScriptTag({ path: file('content.js') })
      await page.addScriptTag({ path: file('selection.js') })
    }
    await page.addScriptTag({ path: file('languages.js') })
    await page.addScriptTag({ path: file('ui.js') })
  }
  await ui('options')
  assert.equal(await page.isChecked('#enabled'), false)
  assert.equal(await page.inputValue('[name=gender]'), '')
  assert.equal(await page.inputValue('[name=veteran]'), '')
  await page.selectOption('[name=gender]', 'Non-binary')
  await page.selectOption('[name=veteran]', 'I decline to answer')
  const personal = { firstName: 'Pat', lastName: 'Lee', email: 'pat@example.org', phone: '(206) 555-0100',
    city: 'Seattle', state: 'Washington', linkedin: 'https://www.linkedin.com/in/example',
    street: '100 Main St', county: 'King', phoneCode: '+1', postalCode: '98101', suffix: 'Jr.',
    residency: 'U.S. Citizen', age18: 'Yes', authorized: 'Yes', sponsorship: 'No',
    preferredName: 'Patty', school: 'Example University', major: 'Computer Science', degree: "Master's Degree",
    company: '', jobTitle: '' }
  async function pasteProfile(value) {
    await page.locator('#paste-profile').evaluate((input, value) => {
      const clipboardData = new DataTransfer()
      clipboardData.setData('text/plain', 'BestMe-Profile: ' + JSON.stringify(value))
      input.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }))
    }, value)
  }
  await pasteProfile({ ...personal, gender: 'Other' })
  assert.equal(await page.inputValue('[name=firstName]'), '')
  await pasteProfile(personal)
  assert.equal(await page.inputValue('[name=location]'), personal.city)
  assert.equal(await page.inputValue('[name=name]'), 'Pat Lee Jr.')
  assert.equal(await page.inputValue('[name=gender]'), 'Non-binary')
  for (const [key, value] of Object.entries(personal)) {
    if (key !== 'city') assert.equal(await page.inputValue(`[name=${key}]`), value)
  }
  for (const language of ['en', 'es', 'ja', 'ar', 'fr', 'de', 'zh']) {
    await page.selectOption('#language', language)
    assert.equal(await page.getAttribute('html', 'dir'), language === 'ar' ? 'rtl' : 'ltr')
    assert.equal(await page.inputValue('[name=gender]'), 'Non-binary')
    assert.ok(await page.evaluate(() => Object.keys(labels).every(key => !!text(key)) &&
      [...document.querySelectorAll('[data-field], #answers option')].every(node => !!node.textContent)))
  }
  await page.check('#enabled')
  assert.equal(await page.textContent('h1'), '申请表答案')
  await page.click('.primary')
  const data = await page.evaluate(() => window.data)
  assert.equal(data.automaticHttps, true)
  const [automatic] = await page.evaluate(() => window.registered)
  await ui('options', { profile: { ...data.profile, enabled: true } })
  assert.equal(await page.isChecked('#enabled'), false)
  await page.evaluate(() => { window.deny = true })
  await page.check('#enabled')
  await page.click('.primary')
  assert.equal(await page.evaluate(() => window.data.automaticHttps), undefined)
  assert.equal(await page.evaluate(() => window.data.profile.answers.firstName), 'Pat')
  assert.match(await page.textContent('[role=status]'), /Automatic mode is off/)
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
  async function open(url, profile, automaticHttps = true) {
    await page.goto(url)
    await page.evaluate(value => { window.data = value }, { profile, automaticHttps })
    for (const script of automatic.js) await page.addScriptTag({ path: file(script) })
  }
  const greenhouse = 'https://job-boards.greenhouse.io/test/jobs/123'
  await open(greenhouse + '?ref=test#tracking', { ...data.profile, enabled: true }, false)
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
    await page.click('#export .primary')
    await page.waitForSelector('#hint[data-label=copied]')
    const copied = await page.evaluate(() => window.copied)
    assert(copied.startsWith('BestMe-Job: '))
    assert.deepEqual(JSON.parse(copied.slice('BestMe-Job: '.length)),
      { description: job, url: expectedUrl, title: 'Lead Engineer' })
  }
  await ui('popup', data, 'p')
  const link = page.locator('a[href="https://awiser.one"]')
  assert.equal(await link.textContent(), 'Download the Full Functional BestMe app to Get Hired for the Best and most Suitable job Today!')
  assert.deepEqual(await link.locator('strong').allTextContents(), ['BestMe', 'Get Hired', 'Best'])
  const styles = await page.addStyleTag({ path: file('style.css') })
  assert.equal(await link.evaluate(el => getComputedStyle(el).fontSize), '12px')
  assert.equal(await link.locator('strong').first().evaluate(el => getComputedStyle(el).fontSize), '14px')
  assert.equal(await link.locator('strong').first().evaluate(el => getComputedStyle(el).fontStyle), 'normal')
  assert.equal(await page.isVisible('#state'), data.automaticHttps !== true)
  assert.equal(await link.locator('strong').first().evaluate(el => getComputedStyle(el).fontWeight), '400')
  await styles.evaluate(node => node.remove())
  assert.equal(await page.textContent('[data-label=export]'), '提取职位内容到 BestMe App')
  assert.equal(await page.inputValue('#title'), 'Engineer')
  await checkCopy(greenhouse)

  const lever = 'https://jobs.lever.co/test/12345678-abcd-abcd-abcd-123456789abc/apply'
  await open(lever, { enabled: true, answers: { firstName: 'Lee' } })
  assert.equal(await page.inputValue('#first'), 'Lee')
  assert.equal(await page.inputValue('#gender'), '')
  assert.equal(await page.isChecked('#decline'), false)
  await open('https://jobs.lever.co/test/account', data.profile)
  assert.equal(await page.inputValue('#first'), '')
  const original = html
  html = `<form class="application--form"><div class="application-question">
    <div class="application-label">Email<span>✱</span></div><input id="contact"></div>
    <input id="widget" role="combobox" aria-label="Email"><button type="submit">Send</button></form>`
  for (const url of [lever, greenhouse, 'https://employer.example/careers/job/42']) {
    await open(url, data.profile)
    assert.equal(await page.inputValue('#contact'), personal.email, url)
    assert.equal(await page.inputValue('#widget'), '')
    assert.equal(await page.evaluate(() => window.submitted), false)
  }
  html = `<form><label>Email<input name="email"></label></form>
    <form id="job-alert"><input name="first_name"><input type="email"></form>
    <form id="application-form"><input type="password"><input name="first_name"></form>`
  await open('https://employer.example/careers/apply', data.profile)
  assert.ok(await page.locator('input').evaluateAll(nodes => nodes.every(node => node.value === '')))
  html = original

  const indeed = 'https://www.indeed.com/viewjob?jk=123&tracking=drop#intro'
  for (const url of [indeed, 'https://www.linkedin.com/jobs/view/engineer-123/?ref=drop',
    'https://www.glassdoor.com/job-listing/engineer-JV_123.htm?jl=123']) {
    await page.goto(url)
    await ui('popup', data, 'p')
    assert.equal(await page.inputValue('#first'), '')
    assert.equal(await page.inputValue('#title'), '')
    assert.equal(await page.inputValue('#description'), job)
    await checkCopy({ 'www.indeed.com': 'https://www.indeed.com/viewjob?jk=123', 'www.glassdoor.com': url }[new URL(url).hostname] ?? url.split('?')[0])
  }
  for (const url of ['https://www.linkedin.com/in/person', 'https://www.indeed.com/account',
    'https://www.glassdoor.com/profile', 'https://www.indeed.com.example.org/viewjob?jk=123']) {
    await page.goto(url)
    await ui('popup', data, 'p')
    assert.equal(await page.evaluate(() => !!window.executed), false)
    assert.equal(await page.isVisible('#export'), false)
  }
  html = `<h1>Careers</h1><div role="dialog"><h2>Cloud Engineer</h2><div class="job-description"><p>${job}</p>
    <p hidden>private</p><form>private</form></div></div>`
  await page.goto('https://employer.example/careers?tracking=test')
  await ui('popup', data)
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', {
    configurable: true, value: { writeText: async text => { window.copied = text } }
  }))
  await page.click('#extract')
  await page.waitForSelector('#hint[data-label=copied]')
  assert.deepEqual(await page.evaluate(() => JSON.parse(window.copied.slice('BestMe-Job: '.length))),
    { title: 'Cloud Engineer', description: job, url: 'https://employer.example/careers' })
  await page.evaluate(() => {
    const body = document.querySelector('.job-description')
    body.after(body.cloneNode(true))
    window.copied = null
  })
  await page.click('#extract')
  await page.waitForSelector('#hint[data-label=ambiguous]')
  assert.equal(await page.evaluate(() => window.copied), null)
  html = `<div role="dialog">Privacy notice</div><div id="RoleDetails"><h1>Process Engineer</h1>
    <div class="dangerousHtmlContent"><h2>Position Summary</h2><p>${job}</p></div></div>`
  await page.goto('https://careers.walmart.com/us/en/jobs/R-2561862')
  await ui('popup', data)
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', {
    configurable: true, value: { writeText: async () => { throw new Error('Clipboard unavailable') } }
  }))
  await page.click('#extract')
  await page.waitForSelector('#hint[data-label=failed]')
  const fallback = page.locator('#manual-copy')
  assert.match(await fallback.inputValue(), /^BestMe-Job: .*Process Engineer.*Position Summary/)
  assert(await fallback.evaluate(node => node.selectionStart === 0 && node.selectionEnd === node.value.length))
  html = `<div role="dialog">Cookie choices</div><div class="posting-page"><div class="content">
    <div class="section-wrapper accent-section"><div class="posting-headline"><h2>Developer</h2></div></div>
    <div class="section-wrapper"><p><a href="/team">${job}</a></p><a href="/apply"><span>Apply for this job</span></a>
      <a role="button">Share job</a><div class="last-section-apply">Apply now</div></div></div></div>`
  await page.goto('https://jobs.lever.co/example/role')
  await ui('popup', data)
  assert.equal(await page.evaluate(() => extractPosting(location.href)?.description), job)
  html = `<h1 class="careers-detail-hero__title">AI Engineer</h1>
    <section class="careers-listing-details__body">${job}</section>
    <section class="careers-listing-details__body">Required experience</section>`
  await page.goto('https://stripe.com/careers/listing/ai-engineer/8144196?gh_jid=8144196')
  await ui('popup', data)
  assert.equal(await page.evaluate(() => extractPosting(location.href)?.description), `${job}\nRequired experience`)
  html = `<h1>Developer</h1><div class="job-description">${job}</div>`
  await page.goto('https://jobs.nvidia.com/careers/job?pid=893398806259&tracking=discard#top')
  await page.addScriptTag({ path: file('selection.js') })
  assert.equal(await page.evaluate(() => extractPosting(location.href)?.url), 'https://jobs.nvidia.com/careers/job?pid=893398806259')
  html = `<h1>Developer</h1><article>${job}</article><script type="application/ld+json">${JSON.stringify({
    '@graph': [{ '@type': 'JobPosting', title: 'Developer', description: `<p>${job}</p>` }]
  })}</script>`
  await page.goto('https://employer.example/role')
  await ui('popup', data)
  assert.equal(await page.evaluate(() => extractPosting(location.href)?.description), job)
  // Phenom pages publish placeholder job data and list similar jobs with the same title class.
  html = `<h1 class="job-title">Developer</h1><div class="phw-job-description"><p><b>Key Responsibilities</b><br>${job}</p>
    <p><b>Service</b>-to-<b>service</b>, <i>daily</i> <span contenteditable="false">The hiring range is $243,300.00 - $326,200.00 per year.</span></p><div contenteditable="true">Draft note</div></div>
    <span class="job-title">Another job</span><script type="application/ld+json">${JSON.stringify({ '@type': 'JobPosting', title: 'Developer', description: 'To be added',
      hiringOrganization: { name: 'Example Studio' }, jobLocationType: 'TELECOMMUTE', jobLocation: { address: { addressLocality: 'Seattle', addressRegion: 'Washington' } },
      baseSalary: { currency: 'USD', value: { minValue: 120000, maxValue: 150000, unitText: 'YEAR' } } })}</script>`
  await page.goto('https://join.employer.example/global/en/job/1/Developer?codes=INDEED')
  await ui('popup', data)
  assert.deepEqual(await page.evaluate(() => extractPosting(location.href)), { title: 'Developer', description: 'Key Responsibilities\n' + job + '\nService-to-service, daily The hiring range is $243,300.00 - $326,200.00 per year.',
    url: 'https://join.employer.example/global/en/job/1/Developer', company: 'Example Studio', location: 'Seattle, Washington', workMode: 'Remote', payText: 'USD 120,000 - 150,000 / year' })
  html = `<nav>Search jobs</nav><h1>Planner</h1><main><h3>About the role</h3><p>${'Plan the work of a small team. '.repeat(9)}</p><h3>Responsibilities</h3><p>${job}</p><h3>Requirements</h3><p>${'Experience with planning. '.repeat(6)}</p></main>`
  await page.goto('https://employer.example/unknown-layout')
  await ui('popup', data)
  assert.equal(await page.evaluate(() => extractPosting(location.href)), null)
  assert.match(await page.evaluate(() => extractPosting(location.href, 1).description), /^About the role[\s\S]*Requirements/)
// Text of a signed-in LinkedIn page, with the surroundings that must not be imported.
  const signedIn = (about = 'About the job', extra = '') => ['Home', 'Jobs', 'Other Role', 'Other Co', 'Bothell, WA · 1 week ago', 'Orbit Electric', 'Principal Engineer', 'Kirkland, WA · 2 days ago · 17 people clicked apply',
    'Responses managed off LinkedIn', '$180K/yr - $220K/yr', 'Hybrid', 'Apply', 'Saved', 'Use AI to assess how you fit', 'Get AI-powered advice on this job and more exclusive features with Premium. Claim Premium free trial',
    'Show match details', 'Tailor my resume', about, 'About the company', 'We build power systems.', 'Responsibilities', job, '… more', extra,
    ...['faster', 'smarter'].flatMap(word => [`Job search ${word} with Premium`, 'See jobs where you’d be a top applicant', 'Message hiring managers with InMail', 'Get personalized cover letter and resume tips', 'A line we have not seen before',
      'Plus! Get insider access to live talks with industry leaders.', 'Yu and millions of other members use Premium', 'Claim Premium free trial', '1-month free trial. Easy to cancel. We’ll remind you 7 days before your trial ends.']),
    'Work with premium brands.', 'About the company', 'Orbit Electric', '16,992 followers', 'Follow', 'Appliances, Electrical, and Electronics Manufacturing',
    '51-200 employees', '360 on LinkedIn', 'Orbit Electric makes motors. … more', 'Show more', 'More jobs', 'Principal Platform Engineer', 'Altana', 'Brooklyn, NY (Hybrid)', 'Promoted'].map(line => `<p>${line}</p>`).join('')
  html = `<title>(2) Principal Engineer | Orbit Electric | LinkedIn</title>${signedIn()}`
  await page.goto('https://www.linkedin.com/jobs/search/?currentJobId=4507331929&trk=drop')
  await page.addScriptTag({ path: file('selection.js') })
  const clean = { title: 'Principal Engineer', description: `About the company\n\nWe build power systems.\n\nResponsibilities\n\n${job}\n\nWork with premium brands.\n\nAbout the company\nOrbit Electric makes motors.`,
    url: 'https://www.linkedin.com/jobs/view/4507331929/', company: 'Orbit Electric', location: 'Kirkland, WA', workMode: 'Hybrid', payText: '$180K/yr - $220K/yr' }
  assert.deepEqual(await page.evaluate(() => extractPosting(location.href)), clean)
  await page.evaluate(() => { document.title = 'Earlier job | Old Co | LinkedIn' })
  assert.equal(await page.evaluate(() => extractPosting(location.href).title), 'Principal Engineer')
  html = signedIn('Something else')
  await page.goto('https://www.linkedin.com/jobs/view/4507331929/')
  await page.addScriptTag({ path: file('selection.js') })
  assert.equal(await page.evaluate(() => extractPosting(location.href, 1)), null)
  assert.deepEqual(await page.evaluate(() => [['https://www.linkedin.com/jobs/search/', '?currentJobId=12&trk=a'], ['https://www.indeed.com/', '?vjk=a1&from=x'], ['https://acme.com/careers', '?utm_source=x&gh_jid=42'],
    ['https://acme.com/job/1', '?codes=INDEED']].map(([url, query]) => postingAddress(url, url + query))),
  ['https://www.linkedin.com/jobs/view/12/', 'https://www.indeed.com/viewjob?jk=a1', 'https://acme.com/careers?gh_jid=42', 'https://acme.com/job/1'])
  html = '<iframe src="https://boards.greenhouse.io/embed/job_app?token=123" loading="lazy"></iframe>'
  await page.goto('https://employer.example/wrapper')
  await ui('popup', data)
  await page.click('#extract')
  await page.waitForSelector('#open-frame:visible')
  assert.equal(await page.getAttribute('#open-frame', 'href'), 'https://boards.greenhouse.io/embed/job_app?token=123')
  html = '<iframe src="https://job-boards.greenhouse.io/embed/job_app?for=stripe&token=8311069"></iframe>'
  await page.route('https://job-boards.greenhouse.io/embed/**', route => route.fulfill({ contentType: 'text/html', body: '<form id="application-form"><input name="email"></form>' }))
  await page.goto('https://stripe.com/careers/apply/android-engineer-identity/8311069')
  await ui('popup', { profile: data.profile })
  await page.evaluate(() => {
    chrome.permissions.request = async request => { window.requested = request; return false }
  })
  await page.click('#fill')
  await page.waitForSelector('#fill-result[data-label=blocked]')
  assert.deepEqual(await page.evaluate(() => window.requested.origins), ['https://job-boards.greenhouse.io/*'])
  assert.equal(await page.frameLocator('iframe').locator('input').inputValue(), '')
  assert.equal(await page.getAttribute('#application-frame', 'href'), 'https://job-boards.greenhouse.io/embed/job_app?for=stripe&token=8311069')
  await page.evaluate(() => { document.querySelector('iframe').hidden = true })
  assert.equal(await page.evaluate(() => applicationFrame(location.href)), null)
  html = `<form>${job}</form><p style="opacity:0">${job}</p><div contenteditable>${job}</div><b>short</b>`
  for (const selector of ['form', 'p', 'div', 'b', null]) {
    await page.goto('about:blank')
    await page.goto(indeed)
    await ui('popup', data, selector)
    assert.equal(await page.evaluate(() => window.executed), true)
    assert.equal(await page.isVisible('#export'), false)
  }
  html = `<div data-automation-id="jobApplicationPage">
    <div data-automation-id="formField-legalNameSection_firstName"><label>First Name *</label><input id="given"></div>
    <input id="last" data-automation-id="legalNameSection_lastName">
    <span id="phone-label">Phone Number</span><input id="phone" aria-labelledby="phone-label">
    <input id="work-city" autocomplete="address-level2">
    <button type="button" aria-label="State" aria-haspopup="listbox" aria-controls="regions" aria-expanded="false"
      onclick="this.setAttribute('aria-expanded','true');document.querySelector('#regions').hidden=false">Select One</button>
    <ul hidden id="regions" role="listbox"><li role="option">Other</li>
      <li role="option" onclick="this.setAttribute('aria-selected','true')">Washington</li></ul>
    <label>LinkedIn Profile URL<input id="social"></label>
    <label>Gender<select id="identity"><option value="">Choose</option><option>Non-binary</option></select></label>
    <input id="existing" aria-label="Email" value="keep@example.org">
    <button type="submit" onclick="window.submitted=true">Submit</button>
    </div>`
  await page.goto('https://example.wd5.myworkdayjobs.com/en-US/Careers/job/test/apply')
  await ui('popup', { profile: { ...data.profile, enabled: false } })
  assert.equal(await page.inputValue('#given'), '')
  await page.click('#fill')
  await page.waitForSelector('#fill-result[data-label=filled]')
  assert.equal(await page.getAttribute('#fill-result', 'data-count'), '7')
  for (const [id, key] of [['given','firstName'], ['last','lastName'], ['phone','phone'], ['work-city','city'], ['social','linkedin']]) {
    assert.equal(await page.inputValue(`#${id}`), personal[key])
  }
  assert.equal(await page.textContent('[aria-selected=true]'), 'Washington')
  assert.equal(await page.inputValue('#existing'), 'keep@example.org')
  assert.equal(await page.inputValue('#identity'), 'Non-binary')
  assert.equal(await page.evaluate(() => window.submitted), false)
  await open('https://example.wd5.myworkdayjobs.com/en-US/Careers/job/test/apply', data.profile)
  assert.equal(await page.inputValue('#given'), personal.firstName)
  assert.equal(await page.inputValue('#last'), personal.lastName)
  assert.equal(await page.getAttribute('[aria-haspopup=listbox]', 'aria-expanded'), 'false')
  assert.equal(await page.evaluate(() => window.submitted), false)
  html = `<form id="job-application"><input name="first_name"><input autocomplete="email">
    <label>Reference email<input id="ref" autocomplete="email"></label></form>
    <form id="newsletter"><label>Email<input id="other"></label></form>`
  await open('https://employer.example/careers/apply', data.profile)
  assert.equal(await page.inputValue('[name=first_name]'), personal.firstName)
  assert.equal(await page.inputValue('#other'), '')
  assert.equal(await page.inputValue('#ref'), '')
  await page.goto('https://employer.example/careers/apply')
  await ui('popup', data)
  await page.click('#fill')
  await page.waitForSelector('#fill-result[data-label=filled]')
  assert.equal(await page.inputValue('[name=first_name]'), personal.firstName)
  assert.equal(await page.inputValue('#other'), '')
  assert.equal(await page.inputValue('#ref'), '')
  assert.equal(await page.evaluate(() => window.submitted), false)
  const apply = 'https://employer.example/careers/apply'
  html = `<form id="application-form">
    <input autocomplete="address-line1"><input autocomplete="postal-code">
    <label>County<input id="county"></label>
    <label>Country Phone Code<select id="code"><option>Select One</option><option>United States (+1)</option></select></label>
    <label>Suffix<select id="suffix"><option value="">Choose</option><option>Jr</option></select></label>
    <label>Residency status<select id="residency"><option value="">Choose</option><option>US Citizen</option></select></label>
    <fieldset><legend>Are you 18 years of age or older?</legend>
      <label><input type="radio" name="age" id="adult">Yes</label><label><input type="radio" name="age">No</label>
    </fieldset>
    <label>Will you now, or in the future, require visa sponsorship?
      <select id="visa"><option value="">Choose</option><option>Yes</option><option value="No">No, I do not require visa sponsorship.</option></select></label>
    <div role="group" aria-label="Are you legally authorized to work in the U.S.?">
      <button type="button" onclick="this.ariaPressed='true'" id="auth">Yes</button><button type="button">No</button>
    </div>
    <fieldset><legend>Are you authorized to work in the United States without sponsorship?</legend>
      <button type="button" onclick="window.submitted=true">Yes</button><button type="button">No</button>
    </fieldset>
    <fieldset><legend>Are you at least 18 years old?</legend><button>Yes</button><button>No</button></fieldset>
    <button type="button" onclick="window.submitted=true">Next</button></form>`
  await page.goto(apply)
  await ui('popup', data)
  await page.click('#fill')
  await page.waitForSelector('#fill-result[data-label=filled]')
  assert.equal(await page.inputValue('[autocomplete=address-line1]'), personal.street)
  assert.equal(await page.inputValue('[autocomplete=postal-code]'), personal.postalCode)
  assert.equal(await page.inputValue('#county'), 'King')
  assert.equal(await page.inputValue('#code'), 'United States (+1)')
  assert.equal(await page.inputValue('#suffix'), 'Jr')
  assert.equal(await page.inputValue('#residency'), 'US Citizen')
  assert.equal(await page.isChecked('#adult'), true)
  assert.equal(await page.inputValue('#visa'), 'No')
  assert.equal(await page.getAttribute('#auth', 'aria-pressed'), 'true')
  assert.equal(await page.evaluate(() => window.submitted), false)

  const country = (us, ca) => `<form id="application-form"><label>Email<input value="keep@example.org"></label>
    <fieldset><legend>Please select the country or countries you anticipate working in for the role in which you are applying. *</legend>
      <label><input type="checkbox" name="where" id="us" ${us}>US</label><label><input type="checkbox" name="where" id="ca" ${ca}>Canada</label></fieldset>
    <label>Please select the country where you currently reside.
      * <select id="home"><option value="">Select...</option><option>UK</option><option>US</option></select></label>
    <label>Are you authorized to work in the location(s) you selected in your previous response?*<select id="allowed"><option value="">Select...</option><option>Yes</option><option>No</option></select></label>
    <label>Will you require Example to sponsor you for a work permit now or in the future for the location(s) you selected in in your previous response? *
      <select id="permit"><option value="">Select...</option><option>Yes</option><option>No</option></select></label>
    <label>Who is your current or previous employer?*<input id="employer"></label>
    <label>What is your current or previous job title?*<input id="role"></label>
    <label>If located in the US, in what city and state do you reside?*<input id="home-city"></label>
    <label><input type="checkbox" id="terms">I agree</label></form>`
  const read = () => page.evaluate(() => ['home', 'allowed', 'permit', 'employer', 'role', 'home-city'].map(id => document.getElementById(id).value))
  async function fillCountry(markup, extra) {
    html = markup
    await page.goto(apply)
    await ui('popup', { profile: { answers: { ...data.profile.answers, ...extra } } })
    await page.click('#fill')
    await page.waitForSelector('#fill-result[data-label=filled]')
    assert.equal(await page.isChecked('#terms'), false)
  }
  await fillCountry(country('', ''), { workCountry: 'United States', company: 'Example Inc.', jobTitle: 'Engineer' })
  assert.deepEqual(await read(), ['US', 'Yes', 'No', 'Example Inc.', 'Engineer', 'Seattle, Washington'])
  assert.equal(await page.isChecked('#us'), true)
  assert.equal(await page.isChecked('#ca'), false)
  assert.equal(await page.isVisible('#fill-needs, #fill-unmatched'), false)
  await fillCountry(country('checked', 'checked'), { company: 'Example Inc.' })
  assert.deepEqual(await read(), ['US', '', '', 'Example Inc.', '', 'Seattle, Washington'])
  assert.match(await page.textContent('#fill-unmatched'), /authorized.*sponsorship/)
  assert.match(await page.textContent('#fill-needs'), /Current or previous job title/)
  await fillCountry(country('', ''), {})
  assert.deepEqual((await read()).slice(1, 3), ['Yes', 'No'])
  assert.match(await page.textContent('#fill-review'), /Country where you plan to work/)
  await page.fill('#needs-fields [name=company]', 'Example Inc.')
  await page.click('#fill-needs button')
  await page.waitForFunction(() => document.querySelector('#employer').value === 'Example Inc.')
  assert.equal(await page.evaluate(() => window.data.profile.answers.company), 'Example Inc.')
  assert.equal(await page.evaluate(() => window.data.profile.answers.firstName), 'Pat')

  // Career sites such as Eightfold: no form element, dropdowns that are not inputs, unlinked labels.
  const choice = (id, label, options, tag = 'div') => `<div><label>${label}</label><div>${tag === 'div'
    ? `<div id="${id}" role="combobox" tabindex="0" aria-expanded="false" aria-haspopup="listbox">Select</div>`
    : `<input id="${id}" role="combobox" readonly aria-expanded="false" aria-haspopup="listbox" placeholder="Select">`}</div></div>
    <script>document.getElementById('${id}').onclick = event => {
      const control = event.currentTarget
      control.ariaExpanded = 'true'
      const list = document.createElement('div')
      list.setAttribute('role', 'listbox')
      for (const text of ${JSON.stringify(options)}) {
        const option = document.createElement('div')
        option.setAttribute('role', 'option')
        option.textContent = text
        option.onclick = () => { control.matches('input') ? control.value = text : control.textContent = text; control.ariaExpanded = 'false'; list.remove() }
        list.append(option)
      }
      document.body.append(list)
    }</script>`
  const career = place => `<input role="combobox" aria-label="Search for location"><div class="position-location">${place}</div>
    <form id="job-alert"><label>Email<input id="alert"></label></form>
    <div><label for="mail">Email*</label><input id="mail"></div><div><label for="given">First Name*</label><input id="given"></div>
    ${choice('work', 'Are you legally authorized to work in the country where this position is located?*', ['Yes', 'No'])}
    ${choice('support', 'Will you require employer support to obtain or maintain authorization to work in that country? e.g. (work permit)*', ['Yes', 'No'], 'input')}
    ${choice('sex', 'What is your gender?*', ['Male', 'Female', 'Non-Binary', 'Decline to answer'])}
    <div><i id="agree" role="checkbox" aria-checked="false" onclick="this.ariaChecked='true'">x</i>
      <span>By selecting the checkbox, you agree to our <a href="/terms">Terms and Conditions</a> and <a href="/privacy">Applicant Privacy Policy</a>.</span></div>
    <div><input type="checkbox" id="news"><span>I agree to marketing messages under the privacy policy</span></div>
    <div><input type="checkbox" id="certify"><span>I certify this is true and agree to the terms</span></div>`
  const chosen = () => page.evaluate(() => [document.querySelector('#work').innerText, document.querySelector('#support').value, document.querySelector('#sex').innerText])
  async function fillCareer(place, acceptTerms) {
    html = career(place)
    await page.goto('https://jobs.nvidia.com/careers/job?pid=893398806259')
    await ui('popup', { profile: data.profile, acceptTerms })
    await page.click('#fill')
    await page.waitForSelector('#fill-result[data-label=filled]')
    assert.equal(await page.inputValue('#mail'), personal.email)
    assert.equal(await page.inputValue('#alert'), '')
    assert.equal(await page.isChecked('#news'), false)
    assert.equal(await page.isChecked('#certify'), false)
  }
  await fillCareer('US, CA, Santa Clara', true)
  assert.deepEqual(await chosen(), ['Yes', 'No', 'Non-Binary'])
  assert.equal(await page.getAttribute('#agree', 'aria-checked'), 'true')
  assert.equal(await page.isVisible('#fill-review'), false)
  await fillCareer('India, Bengaluru', false)
  assert.deepEqual(await chosen(), ['Select', '', 'Non-Binary'])
  assert.equal(await page.getAttribute('#agree', 'aria-checked'), 'false')
  assert.equal(await page.isVisible('#fill-terms'), true)
  await fillCareer('Berlin, DE', false)
  assert.deepEqual(await chosen(), ['Yes', 'No', 'Non-Binary'])
  assert.match(await page.textContent('#fill-review'), /authorized.*sponsorship/)

  const cards = `<form id="application-form"><label>Email<input></label>
    <li class="application-question"><div class="application-label">Are you legally authorized to work for any employer in the United States?*</div>
      <label><input type="radio" name="any" id="any">Yes</label><label><input type="radio" name="any">No</label></li>
    <li class="application-question"><div class="application-label">Will you now or will you in the future require employment visa sponsorship?*</div>
      <label><input type="radio" name="later">Yes</label><label><input type="radio" name="later" id="later">No</label></li>
    <label>Are you Hispanic/Latino?<select id="hispanic"><option value="">Select</option><option>Yes</option><option>No</option></select></label>
    <label>Race<select id="race"><option value="">Select</option><option>White (Not Hispanic or Latino)</option><option>Asian (Not Hispanic or Latino)</option></select></label>
    <label>Disability status<select id="disability"><option value="">Select</option><option>Yes, I have a disability, or have had one in the past</option>
      <option>No, I do not have a disability and have not had one in the past</option></select></label></form>`
  // Phenom-style page: nothing names the form an application, and dropdowns are spans.
  const span = (id, label, options) => `<span id="${id}" role="combobox" tabindex="0" aria-label="${label}" aria-expanded="false" aria-haspopup="listbox">Please select</span>
    <script>document.getElementById('${id}').onclick = event => {
      const control = event.currentTarget
      control.ariaExpanded = 'true'
      const list = document.createElement('ul')
      list.setAttribute('role', 'listbox')
      for (const text of ${JSON.stringify(options)}) {
        const option = document.createElement('li')
        option.setAttribute('role', 'option')
        option.textContent = text
        option.onclick = () => { control.textContent = text; control.ariaExpanded = 'false'; list.remove() }
        list.append(option)
      }
      document.body.append(list)
    }</script>`
  html = `<form><h2>Upload Resume</h2><input type="file"><label>First Name*<input id="given"></label><label>Last Name*<input id="family"></label>
    ${span('region', 'State', ['Oregon', 'Washington'])}${span('ending', 'Suffix', ['Jr', 'Sr'])}<label>Email*<input id="mail"></label>
    <div><p>Information you share is processed under our Privacy Policy and Terms of Use.</p>
      <div><div><input type="checkbox" id="agree"></div><label for="agree"><span>Please check the box to confirm your consent.</span></label></div></div>
    <div><p>We may share data with partners under the Privacy Policy.</p>
      <div><div><input type="checkbox" id="partners"></div><label for="partners">Please check the box to confirm your consent.</label></div></div>
    <button type="submit">Next</button></form><form id="contact-us"><label>Name<input id="who"></label><label>Email<input id="whose"></label></form>`
  await page.goto('https://join.employer.example/global/en/hvhapply?jobSeqNo=1')
  await ui('popup', { profile: data.profile, acceptTerms: true })
  await page.click('#fill')
  await page.waitForSelector('#fill-result[data-label=filled]')
  assert.deepEqual(await page.evaluate(() => ['given', 'family', 'mail', 'who', 'whose'].map(id => document.getElementById(id).value)), ['Pat', 'Lee', personal.email, '', ''])
  assert.deepEqual(await page.evaluate(() => [region.innerText, ending.innerText, agree.checked, partners.checked]), ['Washington', 'Jr', true, false])
  assert.equal(await page.evaluate(() => window.submitted), false)

  // Choosing Yes reveals a second name section whose labels repeat the legal name.
  html = `<form id="application-form"><label>First Name*<input id="legal"></label><label>Last Name*<input id="family"></label><label>Email*<input id="mail"></label>
    ${span('has', 'I have a preferred name', ['Yes', 'No'])}<div id="more"></div></form>
    <script>new MutationObserver(() => { if (has.innerText === 'Yes' && !more.innerHTML) setTimeout(() => { more.innerHTML =
      '<label>First Name*<input id="preferredFirstName"></label><label>Last Name*<input id="preferredLastName"></label><label>Suffix<input id="preferredSuffix"></label>' }, 700) }).observe(has, { childList: true })</script>`
  async function fillPreferred(preferredName, preset) {
    await page.goto(apply)
    if (preset) await page.evaluate(() => legal.addEventListener('change', () => { has.textContent = 'No' }))
    await ui('popup', { profile: { answers: { ...data.profile.answers, preferredName } } })
    await page.click('#fill')
    await page.waitForSelector('#fill-result[data-label=filled]')
    return page.evaluate(() => [has.innerText, ...['legal', 'family', 'preferredFirstName', 'preferredLastName', 'preferredSuffix'].map(id => document.getElementById(id)?.value)])
  }
  assert.deepEqual(await fillPreferred('Patty'), ['Yes', 'Pat', 'Lee', 'Patty', 'Lee', ''])
  assert.deepEqual(await fillPreferred('Patty', true), ['Yes', 'Pat', 'Lee', 'Patty', 'Lee', ''])
  // A form inside its own scroll area, scrolled down. A field placed above it stays untouched.
  const plain = html
  html = `<div id="panel" style="height:120px;overflow:auto;position:relative">${html.replace('</form>', '<label style="position:absolute;top:-900px">Email<input id="trap"></label><div style="height:900px"></div></form>')}</div><script>panel.scrollTop = 600</script>`
  assert.deepEqual(await fillPreferred('Patty'), ['Yes', 'Pat', 'Lee', 'Patty', 'Lee', ''])
  assert.equal(await page.inputValue('#trap'), '')
  html = plain
  assert.deepEqual(await fillPreferred('pat'), ['No', 'Pat', 'Lee', undefined, undefined, undefined])
  assert.deepEqual(await fillPreferred(''), ['Please select', 'Pat', 'Lee', undefined, undefined, undefined])

  const about = { race: 'Asian (Not Hispanic or Latino)', disability: 'No, I do not have a disability and have not had one in the past' }
  await fillCards({ ...about, authorized: '', sponsorship: '' })
  assert.deepEqual(await page.evaluate(() => [any.checked, later.checked, hispanic.value, race.value, disability.value]), [true, true, 'No', about.race, about.disability])
  await fillCards({ residency: '', authorized: 'Yes', sponsorship: 'Yes' })
  assert.deepEqual(await page.evaluate(() => [any.checked, later.checked, race.value]), [false, false, ''])
  assert.match(await page.textContent('#fill-needs'), /Race/)
  async function fillCards(extra) {
    html = cards
    await page.goto(apply)
    await ui('popup', { profile: { answers: { ...data.profile.answers, ...extra } } })
    await page.click('#fill')
    await page.waitForSelector('#fill-result[data-label=filled]')
  }
  async function flow(extra) {
    html = `<form id="application-form"><label>Email<input id="step-email" required></label>${extra}</form>`
    await page.goto(apply)
    await ui('popup', data)
    await page.click('#continue')
    await page.waitForSelector('#fill-result[data-label=started]')
  }
  const done = () => page.waitForFunction(() => !window.bestMeFlow)
  await flow(`<button type="button" onclick="setTimeout(() => this.form.innerHTML =
    '<label>City<input required></label><button type=button>Continue</button>', 350)">Next</button>`)
  await page.evaluate(() => document.querySelector('form').addEventListener('click', event => {
    if (event.target.innerText !== 'Continue') return
    window.city = event.currentTarget.querySelector('input').value
    event.currentTarget.innerHTML = '<button onclick="window.submitted=true">Submit application</button>'
  }))
  await done()
  assert.equal(await page.evaluate(() => window.city), personal.city)
  assert.equal(await page.evaluate(() => window.submitted), false)
  const next = '<button type="button" onclick="window.clicks=(window.clicks||0)+1">Continue</button>'
  for (const extra of ['<button>Next</button>', next + next, next + '<input required>',
    next + '<input type="file">', next + 'I certify', next + 'Consent', next + 'Sign in',
    next + 'Review application', next.replace('Continue', 'Submit application')]) {
    await flow(extra)
    await done()
    assert.equal(await page.evaluate(() => !!(window.clicks || window.submitted)), false, extra)
  }
  await flow(next)
  const stop = await page.locator('body > div').last().boundingBox()
  await page.mouse.click(stop.x + stop.width / 2, stop.y + stop.height / 2)
  await done()
  assert.equal(await page.evaluate(() => window.clicks), undefined)
  await flow(next)
  await page.evaluate(() => {
    document.querySelector('form button').addEventListener('click', event => event.target.form.requestSubmit())
  })
  await done()
  assert.equal(await page.evaluate(() => window.submitted), false)
  await flow(next)
  await page.waitForFunction(() => window.clicks === 1)
  await page.waitForFunction(() => !window.bestMeFlow, null, { timeout: 6000 })
  assert.equal(await page.evaluate(() => window.clicks), 1)
  console.log('BestMe extension: options, automatic and click-only fill, Workday, guarded steps, exclusions and clipboard checks passed.')
} finally {
  await browser.close()
}
