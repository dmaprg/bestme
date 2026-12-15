import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { PDFParse } from 'pdf-parse'
import JSZip from 'jszip'
import rpc from 'vscode-jsonrpc/node.js'

const data = await mkdtemp(join(tmpdir(), 'bestme-smoke-'))
const output = join(data, 'exported.pdf')
let desktop
const server = createServer(async (req, res) => {
  res.setHeader('content-type', 'application/json')
  if (req.url === '/v1/models') return res.end(JSON.stringify({ data: [{ id: 'fixture' }, { id: 'fixture-two' }] }))
  if (req.method === 'GET') return res.writeHead(404).end('{}')
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const request = JSON.parse(Buffer.concat(chunks).toString())
  const input = JSON.parse(request.messages[1].content)
  let response = { summary: 'Souhaite contribuer à des plateformes fiables.' }
  if (input.jobSources) {
    const source = input.jobSources.find(({ text }) => text.includes('Kubernetes required.'))
    response = { requirements: [{ sourceId: source.id, quote: 'Kubernetes required.', label: 'Kubernetes', priority: 'required', category: 'skill' }] }
  } else if (input.resumeSources) {
    assert(!JSON.stringify(input).includes('smoke@example.com'), 'Matching should not send contact details.')
    const source = input.resumeSources.find(({ text }) => text.includes('Kubernetes'))
    response = { decisions: [{ requirementId: 'requirement-1', status: 'met', evidence: [{ sourceId: source.id, quote: 'Kubernetes' }] }] }
  } else {
    assert.deepEqual(input, { title: 'Native build smoke', language: 'French' })
    if (request.messages[0].content.includes('Suggest 3–8 concise skills')) response = { skills: ['Automatisation', 'Kubernetes'] }
  }
  res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(response) } }] }))
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))

async function start() {
  const executablePath = process.env.BESTME_EXECUTABLE && resolve(process.env.BESTME_EXECUTABLE)
  desktop = await electron.launch({
    ...(executablePath ? { executablePath } : {}),
    args: [...(executablePath ? [] : ['.']), `--user-data-dir=${data}`],
    timeout: 45_000
  })
  const userData = await desktop.evaluate(({ app }) => app.getPath('userData'))
  assert.equal(resolve(userData), resolve(data), 'Test must not modify the real BestMe profile')
  const page = await desktop.firstWindow({ timeout: 45_000 })
  await page.getByRole('heading', { name: 'Resume studio' }).waitFor()
  assert.equal(await desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getTitle()), 'BestMe   [PRIVATE BY DEFAULT]')
  const headingSize = await page.getByRole('heading', { name: 'Resume studio' }).evaluate(node => parseFloat(getComputedStyle(node).fontSize))
  assert(headingSize >= 21 && headingSize <= 35)
  await page.locator('.sidebar img.brand-mark').evaluate(img => img.decode())
  assert.match(await page.locator('.sidebar img.brand-mark').getAttribute('src'), /BestMe-interface/)
  return page
}

async function clickMenu(id) {
  await desktop.evaluate(({ BrowserWindow, Menu }, menuId) => {
    const item = Menu.getApplicationMenu().getMenuItemById(menuId)
    if (!item) throw new Error(`Missing menu item: ${menuId}`)
    item.click(item, BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0])
  }, id)
}

async function menuChecked(id) {
  return desktop.evaluate(({ Menu }, menuId) => Menu.getApplicationMenu().getMenuItemById(menuId).checked, id)
}

async function checkAbout() {
  const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
  const quotes = []
  for (let count = 0; count < 2; count++) {
    await clickMenu('about-bestme')
    // The dialog deliberately has JavaScript disabled, so inspect it through
    // Electron rather than relying on Playwright's injected renderer world.
    const url = await desktop.evaluate(async ({ BrowserWindow }) => {
      const about = BrowserWindow.getAllWindows().find(w => w.getTitle() === 'About BestMe')
      if (!about) throw new Error('About window did not open')
      const deadline = Date.now() + 10_000
      while (!about.isDestroyed() && (!about.isVisible() || !about.webContents.getURL() || about.webContents.isLoading())) {
        if (Date.now() >= deadline) {
          throw new Error(`About did not finish loading (visible=${about.isVisible()}, loading=${about.webContents.isLoading()})`)
        }
        await new Promise(resolve => setTimeout(resolve, 50))
      }
      if (about.isDestroyed()) throw new Error('About closed before loading')
      const url = about.webContents.getURL()
      await new Promise(resolve => {
        about.once('closed', resolve)
        about.close()
      })
      return url
    })
    const html = Buffer.from(url.split(',')[1], 'base64').toString('utf8')
    assert(html.includes('<h1>BestMe</h1>'))
    assert(html.includes(`Version ${version}`))
    assert.match(html, /<img src="data:image\/png;base64,[A-Za-z0-9+/=]+"/)
    const quote = html.match(/<blockquote lang="zh-CN">([^<]+)<\/blockquote>/)?.[1]
    assert.match(quote, /\p{Script=Han}/u)
    quotes.push(quote)
  }
  assert.notEqual(quotes[0], quotes[1])
}

async function checkBundledCopilot(cli) {
  const home = join(data, 'copilot-smoke')
  const env = Object.fromEntries(Object.entries(process.env)
    .filter(([name]) => !/^(?:GITHUB_|GH_|COPILOT_)/i.test(name)))
  Object.assign(env, { COPILOT_HOME: home, GH_CONFIG_DIR: home, COPILOT_ALLOW_PROCESS_SPAWN: 'false' })
  assert.match(execFileSync(cli, ['--no-auto-update', 'login', '--device-code', '--help'], {
    encoding: 'utf8', env, timeout: 10_000, windowsHide: true
  }), /--device-code/)
  const child = spawn(cli, ['--headless', '--stdio', '--no-auto-login', '--no-auto-update', '--log-level', 'error',
    '--disable-builtin-mcps', '--no-custom-instructions', '--no-remote-export'],
  { cwd: data, env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
  let diagnostics = ''
  child.stderr.setEncoding('utf8').on('data', chunk => { diagnostics = (diagnostics + chunk).slice(-2000) })
  const stopped = new Promise((resolve, reject) => {
    child.once('close', resolve)
    child.once('error', reject)
  })
  const connection = rpc.createMessageConnection(new rpc.StreamMessageReader(child.stdout), new rpc.StreamMessageWriter(child.stdin))
  const timeout = setTimeout(() => child.kill(), 15_000)
  try {
    connection.listen()
    const reply = await Promise.race([connection.sendRequest('ping', {}), stopped.then(() => null)])
    // @github/copilot-sdk 0.1.32 accepts protocol 2 or 3. No login or model request is needed.
    assert([2, 3].includes(reply?.protocolVersion), `Unsupported Copilot CLI protocol: ${reply?.protocolVersion ?? 'no reply'}. ${diagnostics}`)
  } finally {
    clearTimeout(timeout)
    connection.dispose()
    child.kill()
    await stopped
  }
}

try {
  let page = await start()
  const appRoot = await desktop.evaluate(({ app }) => app.isPackaged
    ? `${process.resourcesPath}/app.asar.unpacked`
    : app.getAppPath())
  const cli = join(appRoot, 'node_modules', '@github', `copilot-${process.platform}-${process.arch}`,
    process.platform === 'win32' ? 'copilot.exe' : 'copilot')
  await checkBundledCopilot(cli)
  const result = await page.evaluate(async ({ port }) => {
    const api = window.bestme
    await api.saveSettings({ keepRunning: false, ai: { provider: 'local', endpoint: `http://127.0.0.1:${port}/v1`,
      model: 'fixture', cloudManual: false, cloudBackground: false } })
    const resume = {
      title: 'Native build smoke', name: 'Alex Example', email: 'smoke@example.com', phone: '', location: '',
      summary: 'Engineer with Kubernetes experience.', skills: ['Kubernetes'], experience: [],
      education: [{ degree: 'BS', school: 'Cedar State', location: '', startDate: '', endDate: '', details: [] }],
      language: 'en', template: 'classic'
    }
    const saved = await api.saveResume({ resume })
    const match = await api.match({ resumeVersionId: saved.id, title: 'Platform engineer',
      description: 'Requirements\nKubernetes required.' })
    const archive = await api.listArchive()
    return { connected: (await api.checkAi()).connected, saved, match, archive }
  }, { port: server.address().port })
  assert(result.connected)
  assert.equal(result.match.score, 100)
  assert.equal(result.archive.length, 1)
  assert.equal(result.archive[0].score, 100)

  await desktop.evaluate(({ dialog }, output) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: output })
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [output] })
  }, output)
  assert(await page.evaluate(resume => window.bestme.exportResume(resume), result.saved.resume))
  const parsed = new PDFParse({ data: new Uint8Array(await readFile(output)) })
  try { assert.match((await parsed.getText()).text, /Alex Example/) } finally { await parsed.destroy() }
  const imported = await page.evaluate(() => window.bestme.importResume())
  assert.equal(imported.name, 'Alex Example')
  assert(imported.skills.includes('Kubernetes'))
  assert(await page.evaluate(resume => window.bestme.exportResume({ ...resume, template: 'canopy',
    experience: Array.from({ length: 28 }, (_, index) => ({
      role: `Position ${index + 1}`, company: 'Native fixture', location: '', startDate: '2021', endDate: '2022',
      highlights: [`Complete experience marker ${index + 1}.`]
    })) }), result.saved.resume))
  const multiPage = new PDFParse({ data: new Uint8Array(await readFile(output)) })
  try {
    const text = await multiPage.getText()
    assert(text.total > 1)
    assert.match(text.text, /Complete experience marker 28\./)
  } finally { await multiPage.destroy() }
  assert(await page.evaluate(() => window.bestme.saveTemplateSample('modern')))
  const sample = await page.evaluate(() => window.bestme.importResume())
  assert.equal(sample.language, 'zh')

  // Reload the editor after the setup inserted a saved resume directly through IPC.
  await page.getByRole('button', { name: 'Match a role', exact: true }).click()
  await page.getByRole('button', { name: 'Resumes', exact: true }).click()
  await page.waitForFunction(() => Array.from(document.querySelectorAll('.resume-field input')).some(input => input.value === 'Alex Example'))
  const gallery = page.getByRole('region', { name: 'Template gallery' })
  const chooseTemplate = page.getByRole('button', { name: 'Choose template', exact: true })
  const navigationPane = page.getByRole('navigation', { name: 'Workspace', exact: true })
  assert.equal(await page.getByRole('button', { name: '1. Profile', exact: true }).getAttribute('aria-current'), 'step')
  await gallery.getByRole('radio', { name: 'Summit', exact: true }).waitFor()
  assert.equal(await gallery.getByRole('radio').count(), 12)
  assert(!(await gallery.innerText()).includes('Dark blue masthead'))
  const bodySize = await page.getByText('Start from scratch or import a resume, then edit, preview, and export a PDF.').evaluate(node => getComputedStyle(node).fontSize)
  const templateHeading = await page.getByRole('heading', { name: 'Resume templates' }).evaluate(node => {
    const { fontSize, fontWeight } = getComputedStyle(node)
    return { fontSize, fontWeight }
  })
  assert.equal(templateHeading.fontSize, bodySize)
  assert(Number(templateHeading.fontWeight) >= 700)
  assert.equal(await gallery.getByRole('radio', { name: 'Summit', exact: true })
    .evaluate(node => getComputedStyle(node.closest('label')).lineHeight), '11px')
  await page.locator('.workspace-pane-actions').getByRole('button', { name: 'Hide template pane', exact: true }).click()
  await gallery.waitFor({ state: 'hidden' })
  assert.equal(await chooseTemplate.getAttribute('aria-expanded'), 'false')
  assert.equal(await menuChecked('template-pane'), false)
  await chooseTemplate.click()
  await gallery.waitFor()
  assert.equal(await menuChecked('template-pane'), true)
  await clickMenu('template-pane')
  await gallery.waitFor({ state: 'hidden' })
  await clickMenu('template-pane')
  await gallery.waitFor()
  await page.getByRole('button', { name: 'Hide navigation', exact: true }).click()
  await navigationPane.waitFor({ state: 'hidden' })
  assert.equal(await menuChecked('navigation-pane'), false)
  await page.getByRole('button', { name: 'Show navigation', exact: true }).click()
  await navigationPane.waitFor()
  assert.equal(await menuChecked('navigation-pane'), true)
  await clickMenu('navigation-pane')
  await navigationPane.waitFor({ state: 'hidden' })
  await clickMenu('navigation-pane')
  await navigationPane.waitFor()
  await checkAbout()
  assert(await gallery.evaluate(node => node.scrollHeight > node.clientHeight))
  const classic = gallery.getByRole('button', { name: 'Preview Summit', exact: true })
  const half = await classic.boundingBox()
  await classic.click()
  assert((await classic.boundingBox()).height > half.height * 1.8)
  assert(!(await gallery.getByRole('radio', { name: 'Summit', exact: true }).isChecked()), 'Expanding a thumbnail does not change the selected template.')
  await classic.click()
  const thumbnail = classic.locator('.template-thumbnail-paper')
  const before = await thumbnail.boundingBox()
  const divider = await page.getByRole('separator', { name: 'Resize template pane' }).boundingBox()
  await page.mouse.move(divider.x + divider.width / 2, divider.y + 35)
  await page.mouse.down()
  await page.mouse.move(divider.x - 100, divider.y + 35, { steps: 4 })
  await page.mouse.up()
  const after = await thumbnail.boundingBox()
  assert(after.width > before.width + 70, 'Dragging the separator enlarges the actual thumbnail, not just its card.')
  await page.getByRole('separator', { name: 'Resize template pane' }).press('ArrowRight')
  assert((await thumbnail.boundingBox()).width < after.width)
  const folio = gallery.getByRole('radio', { name: 'Folio', exact: true })
  await folio.check()
  assert(await folio.isChecked())
  assert.match(await page.getByLabel('Saved resume versions').locator('option:checked').innerText(), /Native build smoke \[模板: Folio\]/)
  assert.equal(await page.getByLabel('Full name').inputValue(), 'Alex Example')
  const languages = page.getByLabel('Resume language')
  assert.deepEqual(await languages.locator('option').evaluateAll(options => options.map(option => option.value)),
    ['en', 'zh', 'ja', 'ar', 'fr', 'de'])
  await languages.selectOption('fr')
  const headline = page.getByLabel('Resume title or headline')
  await headline.fill('')
  assert(await page.getByRole('button', { name: 'Suggest skills', exact: true }).isDisabled())
  assert(await page.getByRole('button', { name: 'Suggest a summary draft', exact: true }).isDisabled())
  await headline.fill('Native build smoke')
  await page.getByRole('button', { name: 'Suggest a summary draft', exact: true }).click()
  await page.getByRole('button', { name: 'Use as summary', exact: true }).click()
  assert.equal(await page.getByLabel('Professional summary').inputValue(), 'Souhaite contribuer à des plateformes fiables.')
  await page.getByRole('button', { name: 'Suggest skills', exact: true }).click()
  assert(await page.getByRole('button', { name: 'Add Kubernetes', exact: true }).isDisabled())
  await page.getByRole('button', { name: 'Add Automatisation', exact: true }).click()
  assert.equal(await page.getByLabel('Skills (one per line)').inputValue(), 'Kubernetes\nAutomatisation')
  await page.getByRole('button', { name: '4. Preview', exact: true }).click()
  await page.getByRole('region', { name: 'Resume template preview' }).locator('.folio.resume-document .design-columns').waitFor()
  await page.getByRole('button', { name: 'Export PDF', exact: true }).click()
  await page.getByText('PDF exported.', { exact: true }).waitFor()
  await page.getByRole('button', { name: 'Save new version', exact: true }).click()
  await page.getByText('Saved version 2.', { exact: true }).waitFor()

  const word = new JSZip()
  word.file('word/document.xml', `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
    <w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:color w:val="804060"/></w:rPr>
    <w:t>Private Word fixture</w:t></w:r></w:p></w:body></w:document>`)
  const wordFile = join(data, 'template.docx')
  await writeFile(wordFile, await word.generateAsync({ type: 'nodebuffer' }))
  await desktop.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
  }, wordFile)
  await page.getByRole('button', { name: 'Add template', exact: true }).click()
  await page.getByLabel('Template name', { exact: true }).fill('My Word design')
  await page.getByRole('button', { name: 'Choose PDF or DOCX', exact: true }).click()
  const wordTemplate = gallery.getByRole('radio', { name: 'My Word design', exact: true })
  await wordTemplate.waitFor()
  assert(await wordTemplate.isChecked())
  await page.getByRole('region', { name: 'Resume template preview' }).locator('.custom.header-center.resume-document').waitFor()
  assert(!(await page.getByRole('region', { name: 'Resume template preview' }).innerText()).includes('Private Word fixture'))
  await gallery.getByRole('button', { name: 'Delete My Word design', exact: true }).click()
  await wordTemplate.waitFor({ state: 'detached' })

  await desktop.evaluate(({ app, dialog }) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [`${app.getAppPath()}/resources/templates/editorial-en.pdf`] })
  })
  await page.getByRole('button', { name: 'Add template', exact: true }).click()
  await page.getByLabel('Template name', { exact: true }).fill('My imported design')
  await page.getByRole('button', { name: 'Choose PDF or DOCX', exact: true }).click()
  const importedTemplate = gallery.getByRole('radio', { name: 'My imported design', exact: true })
  await importedTemplate.waitFor()
  assert(await importedTemplate.isChecked())
  await page.getByRole('region', { name: 'Resume template preview' }).locator('.custom.resume-document').waitFor()
  await page.getByRole('button', { name: 'Save new version', exact: true }).click()
  await page.getByText('Saved version 3.', { exact: true }).waitFor()
  await gallery.getByRole('button', { name: 'Delete My imported design', exact: true }).click()
  await importedTemplate.waitFor({ state: 'detached' })
  await gallery.getByRole('button', { name: 'Delete Summit', exact: true }).click()
  await gallery.getByRole('radio', { name: 'Summit', exact: true }).waitFor({ state: 'detached' })
  await page.getByRole('region', { name: 'Resume template preview' }).locator('.custom.resume-document').waitFor()
  await page.getByRole('button', { name: 'Export PDF', exact: true }).click()
  await page.getByText('PDF exported.', { exact: true }).waitFor()

  for (const [label, heading] of [
    ['Match a role', 'Role matching'], ['Job Monitor', 'Job Monitor'],
    ['Market insights', 'Market insights'], ['Settings', 'Settings']
  ]) {
    await page.getByRole('button', { name: label, exact: true }).click()
    await page.getByRole('heading', { name: heading, exact: true, level: 1 }).waitFor()
    if (label === 'Job Monitor') {
      const scope = page.getByLabel('Companies to search')
      assert.equal(await scope.inputValue(), 'any-company')
      await page.getByText('Manage company job sources (4 enabled)', { exact: true }).waitFor()
      assert.deepEqual(await page.evaluate(async () => (await window.bestme.listSources()).map(({ company }) => company)),
        ['Stripe', 'Airbnb', 'Hermeus', 'Glossier'])
      await page.getByLabel('Keywords', { exact: true }).fill('cloud engineer')
      assert.equal(new URL(await page.getByRole('link', { name: 'LinkedIn US', exact: true }).getAttribute('href')).hostname, 'www.linkedin.com')
      assert.equal(new URL(await page.getByRole('link', { name: 'Indeed US', exact: true }).getAttribute('href')).hostname, 'www.indeed.com')
      await scope.selectOption('monitored-only')
      await page.getByLabel('Enable scheduled runs').uncheck()
      await page.getByRole('button', { name: 'Save search', exact: true }).click()
      await page.getByText('Search saved.', { exact: true }).waitFor()
      await page.getByRole('button', { name: 'Edit', exact: true }).click()
      assert.equal(await scope.inputValue(), 'monitored-only')
    }
  }
  const bar = page.getByRole('contentinfo', { name: 'Status bar' })
  await page.getByRole('radio', { name: /^GitHub Copilot/ }).check()
  await page.getByRole('button', { name: 'Open Copilot sign-in terminal', exact: true }).waitFor()
  if (process.env.BESTME_LIVE_COPILOT === '1') {
    assert.equal(await page.getByLabel('Sign-in source').inputValue(), 'auto')
    await page.getByRole('button', { name: 'Save & list models', exact: true }).click()
    await bar.getByText('Connected', { exact: true }).waitFor({ timeout: 60_000 })
    assert.match(await bar.locator('.ai-connection-status').getAttribute('title'), /existing Copilot CLI login/)
    const modelCount = await bar.getByLabel('AI model').locator('option[value]:not([value=""])').count()
    assert(modelCount > 0)
    console.log(`Existing Copilot CLI login recognized; ${modelCount} models listed, no generation sent.`)
  }
  await page.getByRole('radio', { name: /^Local AI/ }).check()
  await page.getByRole('button', { name: 'New profile', exact: true }).click()
  await page.getByLabel('Profile name').fill('Offline local connection')
  await page.getByLabel('API base URL').fill(`http://127.0.0.1:${server.address().port}/offline`)
  await page.getByRole('button', { name: 'Save & list models', exact: true }).click()
  await bar.getByText('Offline local connection', { exact: true }).waitFor()
  await bar.getByText('Not connected', { exact: true }).waitFor()
  assert(await bar.getByLabel('AI model').isDisabled())
  await page.getByRole('button', { name: 'New profile', exact: true }).click()
  await page.getByLabel('Profile name').fill('Smoke local connection')
  await page.getByLabel('API base URL').fill(`http://127.0.0.1:${server.address().port}/v1`)
  await page.getByRole('button', { name: 'Save & list models', exact: true }).click()
  await bar.getByText('Smoke local connection', { exact: true }).waitFor()
  await bar.getByText('Connected', { exact: true }).waitFor()
  await bar.getByLabel('AI model').selectOption('fixture-two')
  await page.waitForFunction(() => document.querySelector('input[placeholder="Choose a model or enter its exact ID"]')?.value === 'fixture-two')
  assert.equal(await page.evaluate(async () => (await window.bestme.checkBraveSearch()).state), 'not-configured')
  await clickMenu('status-bar')
  await clickMenu('template-pane')
  await clickMenu('navigation-pane')
  await bar.waitFor({ state: 'hidden' })
  await desktop.close()
  desktop = undefined
  page = await start()
  assert.deepEqual(await page.evaluate(() => window.bestme.getViewVisibility()), { statusBar: false, sidebar: false, templates: false })
  await page.getByRole('button', { name: 'Show navigation', exact: true }).waitFor()
  await page.getByRole('region', { name: 'Template gallery' }).waitFor({ state: 'hidden' })
  assert.equal(await menuChecked('template-pane'), false)
  await clickMenu('navigation-pane')
  await clickMenu('template-pane')
  await clickMenu('status-bar')
  await page.getByRole('contentinfo', { name: 'Status bar' }).getByText('Connected', { exact: true }).waitFor()
  assert.equal(await page.evaluate(async () => (await window.bestme.listResumes())[0]?.resume.title), 'Native build smoke')
  const savedTemplates = await page.evaluate(async () => ({
    resume: (await window.bestme.listResumes())[0]?.resume,
    catalog: await window.bestme.listTemplates()
  }))
  assert.equal(savedTemplates.resume.template, 'custom')
  assert.equal(savedTemplates.resume.customTemplate.label, 'My imported design')
  assert.equal(savedTemplates.catalog.length, 11)
  assert(!savedTemplates.catalog.some(({ label }) => ['Summit', 'My imported design'].includes(label)))
  assert.equal(await page.getByLabel('Resume language').inputValue(), 'fr')
  assert.equal(await page.evaluate(async () => (await window.bestme.listSearches())[0]?.scope), 'monitored-only')
  const profile = await page.evaluate(async () => {
    const { aiProfiles } = await window.bestme.getSettings()
    return aiProfiles.profiles.find(({ id }) => id === aiProfiles.selected.local)
  })
  assert.equal(profile.name, 'Smoke local connection')
  assert.equal(profile.model, 'fixture-two')
  await checkOllamaSetup(page)
  console.log(`BestMe ${process.platform}/${process.arch} smoke passed: launch, template controls, headline-based AI, languages, matching, PDF round trip, Job Monitor and restart persistence.`)
} finally {
  await desktop?.close().catch(() => undefined)
  server.closeAllConnections()
  await new Promise(resolve => server.close(resolve))
  await rm(data, { force: true, recursive: true, maxRetries: 5 })
}

async function checkOllamaSetup(page) {
  const chosen = 'qwen3-vl:2b-instruct'
  let downloaded = false
  let checkedPayload
  const fixture = createServer(async (req, res) => {
    res.setHeader('content-type', 'application/json')
    if (req.url === '/api/tags') return res.end(JSON.stringify({ models: downloaded ? [{ name: chosen }] : [] }))
    if (req.url === '/v1/models') return res.end(JSON.stringify({ data: downloaded ? [{ id: chosen }] : [] }))
    if (req.url === '/api/pull' && req.method === 'POST') {
      const chunks = []
      for await (const chunk of req) chunks.push(chunk)
      checkedPayload = JSON.parse(Buffer.concat(chunks).toString())
      downloaded = true
      return res.end('{"status":"pulling","digest":"sha256:fixture","total":10,"completed":4}\n{"status":"success"}\n')
    }
    return res.writeHead(404).end('{}')
  })
  try {
    await new Promise((resolve, reject) => {
      fixture.once('error', reject)
      fixture.listen(11434, '127.0.0.1', resolve)
    })
  } catch (error) {
    if (error.code !== 'EADDRINUSE') throw error
    console.log('Skipped Ollama fixture because Ollama’s port is already in use.')
    return
  }
  try {
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    const setup = page.getByRole('region', { name: 'Ollama model setup' })
    await setup.getByRole('button', { name: `Download and run ${chosen}`, exact: true }).waitFor()
    assert.equal(await setup.getByRole('button').count(), 4)
    await setup.getByRole('button', { name: `Download and run ${chosen}`, exact: true }).click()
    await setup.getByText(`${chosen} is ready. Save settings to use it in BestMe.`, { exact: true }).waitFor()
    assert.deepEqual(checkedPayload, { model: chosen, stream: true })
    assert.equal(await page.getByLabel('Text model ID').inputValue(), chosen)
    await page.getByRole('button', { name: 'Save settings', exact: true }).click()
    const footer = page.getByRole('contentinfo', { name: 'Status bar' })
    await footer.getByText('Connected', { exact: true }).waitFor()
    assert.equal(await footer.getByLabel('AI model').inputValue(), chosen)
    assert.equal(await page.evaluate(async () => (await window.bestme.getSettings()).ai.managedLocal), true)
  } finally {
    fixture.closeAllConnections()
    await new Promise(resolve => fixture.close(resolve))
  }
}
