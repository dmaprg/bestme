import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { PDFParse } from 'pdf-parse'
import rpc from 'vscode-jsonrpc/node.js'

const data = await mkdtemp(join(tmpdir(), 'bestme-smoke-'))
const output = join(data, 'exported.pdf')
let extraPromptUsed = false
let desktop
const server = createServer(async (req, res) => {
  res.setHeader('content-type', 'application/json')
  if (req.url === '/v1/models') return res.end(JSON.stringify({ data: [{ id: 'fixture' }] }))
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const request = JSON.parse(Buffer.concat(chunks).toString())
  assert(!JSON.stringify(request).includes('data:image/'), 'AI requests must not include resume photos.')
  const input = JSON.parse(request.messages[1].content)
  if (input.gaps) {
    assert(!JSON.stringify(input).includes('Example University'), 'Skill selection must not include the resume.')
    return res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ skills: [{ name: 'Rust', index: 0 }, { name: 'Rust services', index: 0 }] }) } }] }))
  }
  if (input.requirement) {
    assert(!JSON.stringify(input).includes('Example University'), 'Learning searches must not include the resume.')
    return res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(input.candidates
      ? { picks: [{ index: 0, reason: 'Covers the basics clearly.' }] } : { topic: 'Rust', pages: [] }) } }] }))
  }
  if (input.rules) {
    return res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ conflicts: [
      { rule: 11, instruction: 'List the oldest job first.', reason: 'The order differs.' }, { rule: 4, instruction: 'Round numbers up.', reason: 'This would change facts.' }] }) } }] }))
  }
  let response = { summary: 'Engineer with Kubernetes experience.' }
  if (input.fields && input.section) {
    const system = request.messages[0].content
    assert(!JSON.stringify(input).includes('Studio Test'))
    if (system.includes('selected goals')) {
      assert(!system.includes('Remove repetition'))
      assert(system.includes('Precise action verbs'))
    }
    const field = input.fields.find(field => field.text.includes('Writting'))
    assert(field)
    response = { changes: [{ index: field.index, text: 'Writing software.' }] }
  }
  if (input.lines) {
    const text = input.lines.join('\n')
    assert(!/555-0123|Jane\.Ma|JaneMa|JANE MA/.test(text), 'Import analysis must hide contact details.')
    assert.match(text, /L1: \[NAME\]/)
    response = { name: '', title: 'Build Engineer', location: 'Seattle WA', summary: [], skills: ['Python'], education: [], other: [],
      experience: [{ role: 'Engineer - DevOps', company: text.includes('Baxter') ? 'Baxter' : 'Invented', location: 'Bellevue, WA',
        startDate: 'Aug 2023', endDate: 'Present', highlights: [[6, 7]] }] }
  }
  if (input.title === 'Platform Engineer' && !input.evidence) response = { skills: ['Python', 'PostgreSQL', 'Jenkins', 'python'] }
  if (input.title === 'Platform Engineer' && input.evidence) response = { summary: 'Seeking a platform engineering role.' }
  if (input.confirmations) {
    assert.equal(input.confirmations[0].answer, 'I deployed Kubernetes.')
    if (request.messages[0].content.includes('USER INSTRUCTIONS')) {
      extraPromptUsed = true
      assert.match(request.messages[0].content, /Follow "List the oldest job first\." instead/)
      assert.match(request.messages[0].content, /Ignore "Round numbers up\."/)
    }
    assert.equal(input.match.supported[0].requirement, 'Kubernetes required.')
    response = { plan: ['Moved Kubernetes to the top.'], technologies: ['Kubernetes'], draft: { title: 'Engineer', summary: 'Engineer with Kubernetes experience.',
      skills: ['Kubernetes'], experience: [], education: [] } }
  } else if (typeof input.jobSources === 'string') {
    await new Promise(resolve => setTimeout(resolve, 400))
    assert.match(request.messages[0].content, /BCP 47: fr/)
    assert(!input.resumeSources.includes('smoke@example.com'))
    const rating = score => ({ score, reason: '岗位证据' })
    response = {
      employerNeeds: 'Platform engineer', candidateProfile: 'Engineer', eligibility: '待确认',
      ats: '技能表命中 Kubernetes', priorities: ['补充应用场景'],
      ratings: { experience: rating(100), technology: rating(83), impact: rating(71), writing: rating(92), recruiter: rating(66) },
      questions: ['Have you deployed Kubernetes?']
    }
  } else if (input.jobSources) {
    const source = input.jobSources.find(({ text }) => text.includes('Kubernetes required.'))
    response = { requirements: [{ sourceId: source.id, quote: 'Kubernetes required.', label: 'Kubernetes', priority: 'required', category: 'skill' }] }
    const rust = input.jobSources.find(({ text }) => text.includes('Rust required.'))
    if (rust) response.requirements.push({ sourceId: rust.id, quote: 'Rust required.', label: 'Rust', priority: 'required', category: 'skill' })
  } else if (input.resumeSources) {
    assert(!JSON.stringify(input).includes('smoke@example.com'), 'Matching should not send contact details.')
    const source = input.resumeSources.find(({ text }) => text.includes('Kubernetes'))
    response = { decisions: [{ requirementId: 'requirement-1', status: 'met', evidence: [{ sourceId: source.id, quote: 'Kubernetes' }] }] }
    if (input.requirements.length > 1) response.decisions.push({ requirementId: 'requirement-2', status: 'missing', evidence: [] })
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
  await page.locator('.sidebar img.brand-mark').evaluate(img => img.decode())
  return page
}

async function checkBundledCopilot(cli) {
  const home = join(data, 'copilot-smoke')
  const env = Object.fromEntries(Object.entries(process.env)
    .filter(([name]) => !/^(?:GITHUB_|GH_|COPILOT_)/i.test(name)))
  Object.assign(env, { COPILOT_HOME: home, GH_CONFIG_DIR: home, COPILOT_ALLOW_PROCESS_SPAWN: 'false' })
  const flow = process.platform === 'win32' ? '--web-flow' : '--device-code'
  assert.match(execFileSync(cli, ['--no-auto-update', 'login', flow, '--help'], {
    encoding: 'utf8', env, timeout: 10_000, windowsHide: true
  }), new RegExp(flow))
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
  const cards = page.locator('.template-card')
  assert.equal(await cards.count(), 18)
  const names = (await cards.allInnerTexts()).map(name => name.replace('✓', '').trim())
  assert(names.includes('Classic'))
  assert.deepEqual(names.slice(names.indexOf('Mosaic'), names.indexOf('Muse') + 1), ['Mosaic', 'Modern', 'Muse'])
  const level = () => desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.getZoomLevel())
  const initialWidth = await page.evaluate(() => innerWidth)
  await page.keyboard.press('Control+Shift+Equal')
  await page.waitForFunction(width => innerWidth < width, initialWidth, { timeout: 4000 })
  assert((await level()) > 0)
  await page.keyboard.press('Control+Minus')
  await page.waitForFunction(width => innerWidth === width, initialWidth, { timeout: 4000 })
  assert(Math.abs(await level()) < 0.01)
  for (let i = 0; i < 4; i++) await page.keyboard.press('Control+Equal')
  await page.waitForFunction(() => document.documentElement.scrollWidth > innerWidth, null, { timeout: 4000 })
  await page.keyboard.press('Control+0')
  await page.waitForFunction(width => innerWidth === width, initialWidth, { timeout: 4000 })
  assert.equal(await desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getTitle()),
    `BestMe [Private By Default - v${await desktop.evaluate(({ app }) => app.getVersion())}]`)
  const photos = cards.locator('img.portrait')
  assert.equal(await photos.count(), 6)
  assert.equal(names[0], 'Atlas')
  assert.equal(new Set(await photos.evaluateAll(images => images.map(img => img.src))).size, 6)
  assert.deepEqual(await cards.nth(names.indexOf('Relay')).locator('img.portrait').evaluate(img => {
    const style = getComputedStyle(img)
    return [style.width === style.height, style.borderRadius]
  }), [true, '12px'])
  await photos.evaluateAll(images => Promise.all(images.map(img => img.decode())))
  assert(await page.locator('.studio-greeting').innerText())
  const version = await desktop.evaluate(({ app, Menu }) => {
    const file = Menu.getApplicationMenu().items.find(item => item.label === 'File')
    const about = file.submenu.getMenuItemById('about-bestme')
    about.click()
    return app.getVersion()
  })
  const aboutBox = page.getByRole('dialog', { name: 'About BestMe' })
  assert.equal(await aboutBox.locator('strong').innerText(), await page.locator('.studio-greeting').innerText())
  assert((await aboutBox.innerText()).includes(`Version ${version}`))
  const manifest = JSON.parse(await readFile('package.json', 'utf8'))
  assert.equal(version, manifest.version)
  assert.equal(await aboutBox.locator('time').getAttribute('datetime'), manifest.releasedAt)
  const stamp = await aboutBox.locator('time').evaluate(node => ({
    text: node.parentElement.innerText,
    ratio: parseFloat(getComputedStyle(node).fontSize) / parseFloat(getComputedStyle(node.parentElement).fontSize)
  }))
  assert.equal(stamp.ratio, 0.5)
  assert(stamp.text.startsWith(`Version ${version} [`))
  assert.match(stamp.text, /\[\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}:\d{2}\]$/)
  assert((await readFile(`docs/releases/v${version}.md`, 'utf8')).includes(manifest.releasedAt))
  await aboutBox.getByRole('button', { name: 'OK' }).click()
  async function checkPane() {
    await page.waitForFunction(() => {
      const pane = document.getElementById('template-gallery').getBoundingClientRect()
      const top = Math.max(0, document.querySelector('.resume-studio').getBoundingClientRect().top)
      return Math.abs(pane.bottom - document.querySelector('.ai-bar').getBoundingClientRect().top) < 2 &&
        Math.abs(pane.top - top) < 2
    }, null, { timeout: 4000 })
  }
  await checkPane()
  const originalSize = await desktop.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows()[0]
    const size = win.getSize()
    win.setSize(size[0], 620)
    return size
  })
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await page.waitForFunction(() => scrollY > 0)
  await checkPane()
  await desktop.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0].setSize(...size), originalSize)
  await checkPane()
  await page.evaluate(() => window.scrollTo(0, 0))
  await checkPane()
  const sheet = cards.first().locator('.template-sheet')
  const before = await sheet.boundingBox()
  const divider = await page.getByRole('separator', { name: 'Resize templates' }).boundingBox()
  await page.mouse.move(divider.x + 8, divider.y + 40)
  await page.mouse.down()
  await page.mouse.move(divider.x - 62, divider.y + 40, { steps: 5 })
  await page.mouse.up()
  assert((await sheet.boundingBox()).width > before.width + 50)
  for (const direction of ['ArrowLeft', 'ArrowRight']) {
    const handle = page.getByRole('separator', { name: 'Resize templates' })
    for (let i = 0; i < 17; i++) await handle.press(direction)
    const sizes = await page.locator('.template-paper').evaluateAll(papers => papers.map(paper => {
      const sheet = paper.querySelector('.template-sheet').getBoundingClientRect()
      return [paper.clientWidth, paper.clientHeight, sheet.width, sheet.height]
    }))
    assert(sizes.every(([w,h,sw,sh]) => Math.abs(w-sw) < 2 && h > 50 && Math.abs(h-sh) < 2), JSON.stringify(sizes))
    assert(sizes.every(([w,h]) => Math.abs(h - w * 22/17) < 2), JSON.stringify(sizes))
    assert(await cards.locator('.resume-document').evaluateAll(docs =>
      docs.every(doc => doc.getBoundingClientRect().height <= doc.getRootNode().host.getBoundingClientRect().height + 1)))
  }
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  const upload = page.locator('.form-section input[type=file]')
  await page.getByRole('button', { name: 'Upload photo' }).waitFor()
  await page.waitForFunction(() => !document.querySelector('.form-section input[type=file]').disabled)
  await upload.setInputFiles(['folio', 'mosaic', 'relay'].map(id => join('resources', 'templates', `${id}.jpg`)))
  await page.getByRole('img', { name: 'Resume photo 3' }).waitFor()
  const photoLayout = await page.locator('.photo-library').evaluate(node => {
    const photo = node.querySelector('.photo-choice').getBoundingClientRect()
    const [upload, remove] = [...node.querySelectorAll('.photo-controls button')].map(btn => btn.getBoundingClientRect())
    return upload.bottom < remove.top && Math.abs(photo.bottom - remove.bottom) < 2
  })
  assert(photoLayout, 'Photo actions stack alongside the bottom of the photo row')
  assert(await page.getByRole('button', { name: 'Upload photo' }).isDisabled())
  const userPhoto = await page.getByRole('img', { name: 'Resume photo 1' }).getAttribute('src')
  assert.match(userPhoto, /^data:image\/jpeg;base64,/)
  const removePhoto = page.getByRole('button', { name: 'Remove photo' })
  assert.equal(await removePhoto.count(), 1)
  assert(await removePhoto.isDisabled())
  await page.getByRole('button', { name: 'Resume photo 2' }).click()
  assert(await removePhoto.isEnabled())
  await removePhoto.click()
  await page.getByRole('img', { name: 'Resume photo 3' }).waitFor({ state: 'detached' })
  assert(await removePhoto.isDisabled())
  await upload.setInputFiles(join('resources', 'templates', 'mosaic.jpg'))
  await page.getByRole('img', { name: 'Resume photo 3' }).waitFor()
  await page.getByRole('combobox', { name: 'Paper size' }).selectOption('B5')
  assert.equal(await page.getByRole('combobox', { name: 'Paper layout' }).inputValue(), 'Normal')
  await page.getByRole('combobox', { name: 'Paper layout' }).selectOption('Narrow')
  await page.getByLabel('Remove repetition').uncheck()
  await page.getByRole('button', { name: 'Save settings', exact: true }).first().click()
  await page.getByText('Settings saved on this device.', { exact: true }).waitFor()
  await page.getByRole('button', { name: 'Resumes', exact: true }).click()
  const fullName = page.getByLabel('Full name')
  await fullName.fill('Studio Test')
  assert.equal(await page.locator('.resume-editor input[type=file]').count(), 0)
  await cards.last().click()
  const zoom = page.getByRole('dialog', { name: 'Template preview' })
  assert.equal(await cards.last().getAttribute('aria-pressed'), 'true')
  assert(await zoom.isHidden())
  await cards.last().dblclick()
  await zoom.waitFor()
  assert(await zoom.evaluate(node => {
    const bar = node.querySelector('.zoom-controls')
    return bar.offsetLeft === 0 && getComputedStyle(bar).backgroundColor === getComputedStyle(node).backgroundColor
  }))
  assert.equal(await cards.last().getAttribute('aria-pressed'), 'true')
  assert((await zoom.locator('.template-paper').boundingBox()).width > (await cards.last().boundingBox()).width)
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('.template-panel h2 span').innerText(), 'Summit ✓')
  assert.equal(await fullName.inputValue(), 'Studio Test')
  assert(await page.locator('.template-scroll').evaluate(node => node.scrollTop > 0))
  for (const [label, selector] of [['Navigation', '.sidebar'], ['Templates', '#template-gallery']]) {
    await page.getByRole('button', { name: `Hide ${label}` }).click()
    assert(await page.locator(selector).isHidden())
    await page.getByRole('button', { name: `Show ${label}` }).click()
    assert(await page.locator(selector).isVisible())
  }
  await page.locator('.resume-steps').getByRole('button', { name: /Preview/ }).click()
  const picker = page.locator('.resume-editor select')
  assert(await picker.evaluate(node => node.getBoundingClientRect().left >= node.previousElementSibling.getBoundingClientRect().right))
  assert.equal(await picker.inputValue(), 'summit')
  const sheets = page.locator('.resume-preview canvas')
  const ready = page.locator('.resume-preview canvas[data-ready=true]').first()
  async function previewPixels() {
    await ready.waitFor({ timeout: 10000 })
    return ready.evaluate(canvas => canvas.toDataURL().length)
  }
  await previewPixels()
  assert(await ready.evaluate(canvas => Math.abs(canvas.width / canvas.height - 176 / 250) < .005))
  await cards.first().click()
  const noPortrait = await previewPixels()
  const portrait = page.locator('.resume-preview .preview-photo').first()
  const canvas = await ready.elementHandle()
  const previews = new Set()
  for (const index of [3, 2, 1]) {
    const choice = page.getByRole('button', { name: `Resume photo ${index}` })
    await choice.click()
    assert.equal(await choice.getAttribute('aria-pressed'), 'true')
    await portrait.waitFor({ timeout: 5000 })
    assert(await canvas.evaluate(node => node.isConnected))
    assert.equal(await portrait.getAttribute('src'), await choice.locator('img').getAttribute('src'))
    previews.add(await portrait.evaluate(async image => {
      await image.decode()
      if (image.width < 30 || Math.abs(image.width - image.height) > 2) throw Error(`Portrait: ${image.width}x${image.height}`)
      return image.src
    }))
  }
  assert.equal(previews.size, 3)
  await page.getByRole('button', { name: 'Remove photo' }).click()
  assert(await portrait.isHidden())
  assert.equal(await previewPixels(), noPortrait)
  await page.locator('.resume-steps').getByRole('button', { name: /Profile/ }).click()
  await page.getByLabel('Professional summary').fill('A line of evidence about the work delivered.\n'.repeat(110))
  await page.locator('.resume-steps').getByRole('button', { name: /Preview/ }).click()
  await previewPixels()
  assert(await sheets.count() >= 2)
  const secondPage = page.locator('.preview-sheet').nth(1)
  await secondPage.scrollIntoViewIfNeeded()
  const line = secondPage.locator('.preview-field').first()
  await line.dblclick({ timeout: 6000 })
  const inline = page.locator('.preview-edit')
  assert.equal(await inline.evaluate(el => getComputedStyle(el).resize), 'both')
  assert.match(await inline.inputValue(), /A line of evidence/)
  await inline.fill('Cancelled')
  await inline.press('Escape')
  await line.dblclick()
  assert.match(await inline.inputValue(), /A line of evidence/)
  await inline.fill('Revised summary & delivery.')
  await inline.blur()
  await page.waitForFunction(() => document.querySelectorAll('.resume-preview canvas').length === 1)
  await page.locator('.resume-steps').getByRole('button', { name: /Profile/ }).click()
  assert.equal(await page.getByLabel('Professional summary').inputValue(), 'Revised summary & delivery.')
  await page.locator('.resume-steps').getByRole('button', { name: /Preview/ }).click()
  await previewPixels()
  const grip = page.getByRole('button', { name: 'Resize preview' })
  await grip.evaluate(node => node.scrollIntoView({ block: 'center' }))
  const bounds = await grip.boundingBox()
  const previewHeight = () => page.locator('.resume-preview').evaluate(node => node.offsetHeight)
  const originalHeight = await previewHeight()
  await page.mouse.move(bounds.x + 20, bounds.y + 6)
  await page.mouse.down()
  await page.mouse.move(bounds.x + 20, Math.min(bounds.y + 86, await page.evaluate(() => innerHeight - 34)), { steps: 5 })
  await page.mouse.up()
  assert(await previewHeight() > originalHeight + 50, JSON.stringify({ bounds, originalHeight, height: await previewHeight() }))
  const preview = page.locator('dialog.preview-frame')
  const inlineWidth = (await sheets.first().boundingBox()).width
  await page.getByRole('button', { name: 'Enlarge', exact: true }).click()
  assert(await preview.evaluate(node => node.matches(':modal')))
  assert((await sheets.first().boundingBox()).width > inlineWidth)
  const enlargedHeight = await previewHeight()
  await grip.press('ArrowDown')
  assert(await previewHeight() > enlargedHeight)
  await previewPixels()
  const headline = page.locator('.preview-field').first()
  await headline.dblclick()
  await inline.press('Escape')
  assert(await preview.evaluate(node => node.matches(':modal')), 'Cancelling an edit must keep the enlarged preview open.')
  await headline.dblclick()
  await inline.fill('Enlarged Edit')
  await inline.blur()
  await previewPixels()
  if (process.env.BESTME_SHOTS) await page.screenshot({ path: process.env.BESTME_SHOTS + '-enlarged.png' })
  await preview.getByRole('button', { name: 'Close' }).click()
  await page.waitForFunction(() => { const node = document.querySelector('dialog.preview-frame'); return node?.open && !node.matches(':modal') }, null, { timeout: 5000 })
  assert(Math.abs((await sheets.first().boundingBox()).width - inlineWidth) < 2)
  await page.locator('.resume-steps').getByRole('button', { name: /Profile/ }).click()
  assert.equal(await page.getByLabel('Full name').inputValue(), 'Enlarged Edit')
  await page.locator('.resume-steps').getByRole('button', { name: /Preview/ }).click()
  await previewPixels()
  await picker.selectOption('harbor')
  assert.equal(await page.locator('.template-panel h2 span').innerText(), 'Harbor ✓')
  assert.equal(await cards.filter({ hasText: 'Harbor' }).getAttribute('aria-pressed'), 'true')
  await page.getByRole('button', { name: 'Export Word' }).waitFor()
  await page.reload()
  await page.getByRole('heading', { name: 'Resume studio' }).waitFor()
  const appRoot = await desktop.evaluate(({ app }) => app.isPackaged
    ? `${process.resourcesPath}/app.asar.unpacked`
    : app.getAppPath())
  const cli = join(appRoot, 'node_modules', '@github', `copilot-${process.platform}-${process.arch}`,
    process.platform === 'win32' ? 'copilot.exe' : 'copilot')
  await checkBundledCopilot(cli)
  const result = await page.evaluate(async ({ port, photo }) => {
    const api = window.bestme
    await api.saveSettings({ keepRunning: false, matchLanguage: 'fr', ai: { provider: 'local', endpoint: `http://127.0.0.1:${port}/v1`,
      model: 'fixture', cloudManual: false, cloudBackground: false } })
    const resume = {
      title: 'Native build smoke', name: 'Alex Example', email: 'smoke@example.com', phone: '', location: '',
      summary: 'Engineer with Kubernetes experience.', skills: ['Kubernetes'], experience: [],
      education: [{ degree: 'BS', major: 'Computer Science', school: 'Example University', location: 'Seattle, WA',
        startDate: '2012', endDate: '2016', details: [] }],
      other: 'Special Technical Highlights\nBuilt monitoring tools.',
      language: 'en', template: 'classic', photo
    }
    const saved = await api.saveResume({ resume })
    const match = await api.match({ resumeVersionId: saved.id, title: 'Platform engineer',
      description: 'Requirements\nKubernetes required.', deepReview: false })
    const archive = await api.listArchive()
    return { connected: (await api.checkAi()).connected, saved, match, archive }
  }, { port: server.address().port, photo: userPhoto })
  assert(result.connected)
  assert.equal(result.match.result.score, 100)
  assert.equal(result.archive.length, 0)
  await page.getByLabel('Resume title or headline').fill('Platform Engineer')
  await page.getByRole('button', { name: 'Suggest a summary draft' }).click()
  await page.waitForFunction(() => [...document.querySelectorAll('textarea')].some(el => el.value === 'Seeking a platform engineering role.'))
  const skillInput = page.locator('#skill-entry')
  await skillInput.fill('Python')
  await skillInput.press('Space')
  await page.getByRole('button', { name: 'Suggest Skills' }).click()
  await page.getByRole('button', { name: 'Remove Jenkins' }).waitFor()
  const colors = await page.locator('.skill-tag').evaluateAll(tags => tags.map(tag => getComputedStyle(tag).color))
  assert.equal(colors.length, 3)
  assert.equal(new Set(colors).size, 3)
  await page.getByRole('button', { name: 'Remove Jenkins' }).click()
  assert.equal(await page.locator('.skill-tag').count(), 2)
  for (const [section, label] of [['Profile', 'Professional summary'], ['Experience', 'Highlights (one per line)'], ['Education', 'Details (one per line)']]) {
    await page.locator('.resume-steps').getByRole('button', { name: new RegExp(section) }).click()
    if (section !== 'Profile') await page.getByRole('button', { name: `Add ${section.toLowerCase()}`, exact: true }).click()
    const field = page.locator('.resume-editor').getByLabel(label)
    if (section !== 'Profile') {
      const dates = page.locator('.resume-editor').getByLabel('End date')
      assert((await dates.boundingBox()).y < (await field.boundingBox()).y)
    }
    if (section === 'Education') {
      assert.equal(await field.getAttribute('rows'), '1')
      await page.locator('.resume-editor').getByLabel('Other', { exact: true }).fill('Special Technical Highlights')
    }
    await field.fill('Writting\nsoftware.')
    const review = page.locator('.revision-review')
    await page.getByRole('button', { name: 'AI Grammar Check & Repair' }).click()
    await review.waitFor({ timeout: 5000 })
    assert.equal((await review.locator('del').allTextContents()).join('').trim(), 'Writting')
    assert.equal((await review.locator('ins').allTextContents()).join('').trim(), 'Writing')
    await review.getByRole('button', { name: 'Cancel' }).click({ timeout: 5000 })
    assert.equal(await field.inputValue(), 'Writting\nsoftware.')
    await page.getByRole('button', { name: 'AI optimization' }).click()
    await review.getByRole('button', { name: 'Apply selected edits' }).click({ timeout: 5000 })
    assert.equal(await field.inputValue(), 'Writing software.')
  }
  await page.locator('.resume-steps').getByRole('button', { name: /Profile/ }).click()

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
  assert.equal(imported.education[0]?.major, 'Computer Science', JSON.stringify(imported.education))
  assert.equal(imported.education[0]?.location, 'Seattle, WA')
  assert.match(imported.other, /Built monitoring tools\./)
  const pasted = 'JANE MA\nBuild Engineer\nSeattle WA | (206) 555-0123 | Jane.Ma@example.org | www.linkedin.com/in/JaneMa\nExperience\n' +
    'Engineer - DevOps | Baxter Bellevue, WA | Aug 2023 - Present\nBuilt tools\nFor teams.\nSkills\nPython'
  for (const text of [pasted, pasted.replace('Baxter', 'Acme')]) {
    const accept = dialog => void dialog.accept()
    page.on('dialog', accept)
    await page.getByRole('button', { name: 'Paste resume text' }).click()
    await page.getByLabel('Plain text to import').fill(text)
    await page.getByRole('button', { name: 'Start new draft from text' }).click()
    await page.getByText(text === pasted ? /Fields checked by AI/ : /local rules were applied.*not in the resume/).waitFor({ timeout: 5000 })
    page.off('dialog', accept)
    assert.equal(await page.getByLabel('Full name').inputValue(), 'JANE MA')
    assert.equal(await page.locator('.resume-editor').getByLabel('Location').inputValue(), 'Seattle WA')
    await page.locator('.resume-steps').getByRole('button', { name: /Experience/ }).click()
    assert.equal(await page.locator('.resume-editor').getByLabel('Company').inputValue(), text === pasted ? 'Baxter' : 'Acme')
    if (text === pasted) assert.equal(await page.locator('.resume-editor').getByLabel('Highlights').inputValue(), 'Built tools For teams.')
    await page.locator('.resume-steps').getByRole('button', { name: /Profile/ }).click()
  }
  const beforeTitle = await page.getByLabel('Resume title or headline').inputValue()
  await page.getByRole('button', { name: 'Import PDF template' }).click()
  const naming = page.getByRole('dialog', { name: 'Template name' })
  assert.equal(await naming.getByRole('textbox').inputValue(), 'exported')
  await naming.getByRole('button', { name: 'Save' }).click()
  await cards.filter({ hasText: 'exported' }).dblclick()
  await zoom.getByRole('button', { name: 'Rename' }).click()
  await naming.getByRole('textbox').fill('My layout')
  await naming.getByRole('button', { name: 'Save' }).click()
  await zoom.getByText('My layout').waitFor()
  await page.keyboard.press('Escape')
  await cards.filter({ hasText: 'My layout' }).click()
  assert.equal(await page.getByLabel('Resume title or headline').inputValue(), beforeTitle)
  assert.equal(await page.locator('.template-panel h2 span').innerText(), 'My layout ✓')
  const stored = await page.evaluate(() => window.bestme.listPdfTemplates())
  assert.equal(stored.length, 1)
  assert(!JSON.stringify(stored).includes('Alex Example'))
  await desktop.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath })
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [filePath] })
  }, join(data, 'editable.docx'))
  assert(await page.evaluate(resume => window.bestme.exportWord(resume), result.saved.resume))
  assert.equal((await page.evaluate(() => window.bestme.importResume())).name, 'Alex Example')
  await page.locator('.ai-bar [data-connected=true]').waitFor()
  assert((await page.locator('.ai-bar').innerText()).includes('fixture'))

  await desktop.evaluate(({ clipboard }) => {
    let value = 'BestMe-Job: ' + JSON.stringify({ title: 'Embedded job', company: 'Example',
      url: 'https://jobs.nvidia.com/careers/job?pid=893398806259', description: 'Manage the platform infrastructure.' })
    clipboard.writeText = async text => { value = text }
    clipboard.readText = async () => value
  })
  for (const [label, heading] of [
    ['Match a role', 'Role matching'], ['Learn to Improve', 'Learn to Improve'], ['Job Monitor', 'Job Monitor'],
    ['Market insights', 'Market insights'], ['Settings', 'Settings']
  ]) {
    await page.getByRole('button', { name: label, exact: true }).click()
    await page.getByRole('heading', { name: heading, exact: true, level: 1 }).waitFor()
    if (label === 'Learn to Improve') {
      const order = await page.locator('nav .nav-item').allInnerTexts()
      assert.equal(order.findIndex(text => text.includes('Learn to Improve')), order.findIndex(text => text.includes('Match a role')) + 1)
      await page.locator('.workspace').getByRole('button', { name: 'Match a role' }).click()
      await page.getByRole('button', { name: 'New match' }).click()
      await page.getByLabel('Job source').selectOption('paste')
      await page.getByLabel('Job title (optional)').fill('Platform role')
      await page.getByLabel('Job description', { exact: true }).fill('Requirements\nKubernetes required.\nRust required.')
      await page.getByRole('button', { name: 'Evaluate match' }).click()
      await page.locator('.evidence-group.missing').getByRole('button', { name: 'Improve with learning and practice' }).waitFor()
      const placed = await page.locator('.evidence-group.missing .matching-result').evaluate(item => {
        const text = document.createTreeWalker(item.querySelector('.matching-evidence'), NodeFilter.SHOW_TEXT).nextNode()
        const original = text.data
        text.data = 'Experience with infrastructure as code and containerized deployment of automation services. '.repeat(5)
        const head = item.querySelector('.evidence-head').getBoundingClientRect()
        const weight = item.querySelector('.evidence-head > strong').getBoundingClientRect()
        const toggle = item.querySelector('.evidence-head > button').getBoundingClientRect()
        const result = { top: weight.top - head.top, gap: toggle.left - weight.right, end: head.right - toggle.right, lines: head.height }
        text.data = original
        return result
      })
      assert.ok(placed.lines > 30 && placed.top < 12 && placed.gap < 20 && placed.end < 2, JSON.stringify(placed))
      for (const selector of ['.evidence-group.met .matching-result', '.evidence-group.missing .matching-result', '.evidence-group.missing', '.evidence-group.met']) {
        const part = page.locator(selector)
        const before = (await part.boundingBox()).height
        await part.getByRole('button', { name: 'Collapse' }).first().click()
        assert.ok((await part.boundingBox()).height < before, selector)
        await part.getByRole('button', { name: 'Expand' }).first().click()
      }
      if (process.env.BESTME_SHOTS) await page.locator('.evidence-report').screenshot({ path: process.env.BESTME_SHOTS + '-evidence.png' })
      await page.locator('.evidence-group.missing').getByRole('button', { name: 'Improve with learning and practice' }).click()
      await page.getByRole('heading', { name: 'Learn to Improve', level: 1 }).waitFor()
      const goal = page.locator('.learn-goals input[type=checkbox]')
      assert.deepEqual(await goal.evaluateAll(boxes => boxes.map(box => box.checked)), [true, true, false])
      const original = page.locator('.learn-goals .unsplit')
      assert.match(await original.innerText(), /^Rust required\. \[Not split\]/)
      assert.equal(await original.locator('strong').evaluate(node => getComputedStyle(node).color), 'rgb(179, 38, 30)')
      await goal.nth(0).uncheck()
      await goal.nth(1).uncheck()
      const training = page.getByRole('button', { name: 'Comprehensive training' })
      assert.equal(await training.isDisabled(), true)
      await goal.nth(2).check()
      assert.equal(await page.getByRole('button', { name: 'Find Learning resources' }).isDisabled(), true)
      await training.click()
      await original.locator('.learn-results').waitFor({ timeout: 20000 })
      assert.equal(await page.locator('.learn-results').count(), 1)
      if (process.env.BESTME_SHOTS) await page.screenshot({ path: process.env.BESTME_SHOTS + '-learn.png', fullPage: true })
      await goal.nth(2).uncheck()
      await goal.nth(0).check()
      await page.getByLabel('Select all').check()
      await page.getByRole('button', { name: 'Find Learning resources' }).click()
      await page.locator('.learn-results a[href="https://doc.rust-lang.org/book/"]').waitFor({ timeout: 10000 })
      const studied = page.locator('.learn-goals > li').first()
      assert.match(await studied.locator('.learn-results').innerText(), /Covers the basics clearly/)
      await studied.getByRole('button', { name: 'Collapse' }).click()
      assert.equal(await studied.locator('.learn-results').isVisible(), false)
      assert((await studied.boundingBox()).height < 60)
      await studied.getByRole('button', { name: 'Expand' }).click()
      await page.getByRole('button', { name: 'Market insights', exact: true }).click()
      await page.getByRole('button', { name: 'Learn to Improve', exact: true }).click()
      assert.equal(await page.locator('.learn-results').first().isVisible(), true)
      await page.getByRole('button', { name: 'Match a role', exact: true }).click()
      await page.getByText('AI Evaluation Completed').waitFor()
      await page.getByRole('button', { name: 'New match' }).click()
      await page.getByRole('dialog').getByRole('button', { name: 'Discard' }).click()
      await page.getByText('AI Evaluation Completed').waitFor({ state: 'detached' })
    }
    if (label === 'Match a role') {
      await desktop.evaluate(({ app, session }) => {
        app.setPath('home', app.getPath('userData'))
        const site = session.fromPartition('persist:job-browser')
        site.protocol.handle('https', request => {
          const { hostname, pathname } = new URL(request.url)
          const body = pathname === '/jobs/view/4507331929/' ? ['Orbit Electric', 'Principal Engineer', 'Kirkland, WA · 2 days ago · 17 people clicked apply', 'Apply', 'About the job', 'Requirements', 'Design motor control software for electric boats and test it on the water.', 'More jobs', 'Altana', 'Brooklyn, NY'].map((line, index) => index ? `<p>${line}</p>` : `<a href="/company/orbit/">${line}</a>`).join('')
            : hostname === 'careers.orbitelectric.com' ? '<h1>Motor engineer</h1><div class="job-description"><p>Orbit Electric builds motors. At Orbit Electric you design motor control software.</p></div>'
            : hostname === 'www.linkedin.com'
            ? `<h1 class="top-card-layout__title">Site engineer</h1><a class="topcard__org-name-link">Sample Works</a><span class="topcard__flavor--bullet">Seattle, WA</span>
              <div class="description__text"><div class="show-more-less-html__markup"><p>Requirements</p><p>Kubernetes required.</p></div></div>`
            : pathname.startsWith('/profile/') ? '<button onclick="window.open(&quot;https://auth.example.com/popup&quot;, &quot;login&quot;, &quot;width=500,height=500&quot;)">Continue with email</button>'
            : pathname === '/popup' ? '<h1>One login</h1><script>setTimeout(() => window.close(), 1200)</script>'
            : pathname.startsWith('/Job/') ? `<h1 id="search-title">2,991 jobs</h1><a data-test="job-title" id="job-title-42" href="/job-listing/pilot-JV_1.htm?jl=42">Pilot engineer</a><a data-test="job-title" id="job-title-43" href="/job-listing/other-JV_2.htm?jl=43">Other</a>
              <header data-test="job-details-header"><h4>Sky Works</h4><h1 id="jd-job-title-42">Pilot engineer</h1><div data-test="location">Tacoma, WA</div><div data-test="detailSalary">$62K - $141K (Employer provided)</div></header>
              <div class="JobDetails_jobDescription__x"><p><b>Key Responsibilities</b><br>Fly and maintain test drones.</p></div>`
            : pathname === '/roles/8' ? `<header><img alt="Our people"><h1></h1><nav>Search jobs</nav></header><h1>Release engineer</h1><div id="app"><section><h3>About the role</h3><p>${'You will own our release tooling. '.repeat(9)}</p>
              <h3>Responsibilities</h3><p>Run Jenkins and Kubernetes.</p><h3>Qualifications</h3><p>${'Experience with build systems. '.repeat(6)}</p></section></div><footer>Cookie settings</footer>`
            : hostname === 'careers.example.com' ? '<h1>Shift lead</h1><main>Runs the evening shift for a small team.</main>'
              : '<h1>Additional verification required</h1>'
          return new Response(`<!doctype html><title>Job</title>${body}`, { headers: { 'content-type': 'text/html; charset=utf-8' } })
        })
      })
      const closeBrowser = async () => {
        for (let i = 0; i < 40; i++) {
          if (await desktop.evaluate(({ BrowserWindow }) => {
            const child = BrowserWindow.getAllWindows().find(win => win.getParentWindow())
            child?.close()
            return !!child
          })) return
          await new Promise(resolve => setTimeout(resolve, 100))
        }
        throw new Error('The job browser did not open.')
      }
      await page.getByLabel('Job posting URL').fill('https://www.indeed.com/?vjk=123abc')
      await page.getByRole('button', { name: 'Import job', exact: true }).click()
      await page.getByText(/only after a sign-in or a human check/).waitFor({ timeout: 15000 })
      assert.equal(await desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length), 1)
      await page.getByRole('button', { name: 'Open in BestMe browser' }).click()
      await closeBrowser()
      await page.getByText(/No job was imported/).waitFor()
      assert.equal(await page.getByRole('link', { name: 'Open original' }).getAttribute('href'), 'https://www.indeed.com/viewjob?jk=123abc')
      await page.getByLabel('Job posting URL').fill('https://www.glassdoor.com/Overview/Working-at-Example.htm')
      await page.getByRole('button', { name: 'Import job', exact: true }).click()
      await page.getByText(/company overview, not a job/).waitFor()
      await page.getByLabel('Job posting URL').fill('https://www.linkedin.com/jobs/search/?currentJobId=123')
      await page.getByRole('button', { name: 'Import job', exact: true }).click()
      assert.match(await page.locator('.match-form .ai-progress').innerText(), /^Importing from URL/)
      await new Promise(resolve => setTimeout(resolve, 700))
      await page.locator('.match-form .ai-progress', { hasText: /^Importing from URL \.{2,}$/ }).waitFor({ timeout: 5000 })
      assert.equal(await desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter(win => win.isVisible()).length), 1, 'Importing must not show another window.')
      await page.locator('.posting-title', { hasText: 'Site engineer' }).waitFor({ timeout: 15000 })
      const facts = page.locator('.posting-facts')
      assert.equal(await facts.innerText(), 'Sample Works · Location: Seattle, WA · Salary range: NA')
      assert.deepEqual(await facts.evaluate(node => [getComputedStyle(node).color, getComputedStyle(node).fontWeight, !node.closest('.match-form')]), ['rgb(0, 0, 0)', '400', true])
      assert.deepEqual(await page.locator('.posting-facts .company-name').evaluate(node => [getComputedStyle(node).color, getComputedStyle(node).fontWeight, getComputedStyle(node).fontSize]), ['rgb(23, 107, 67)', '700', '14px'])
      assert.deepEqual(await page.locator('.posting-facts span > strong').allInnerTexts(), ['Location:', 'Salary range:'])
      const sectionTitle = page.locator('.job-section-title')
      assert.deepEqual(await sectionTitle.allInnerTexts(), ['Requirements'])
      const look = selector => page.locator(selector).first().evaluate(node => [getComputedStyle(node).fontSize, getComputedStyle(node).color, node.getBoundingClientRect().top])
      const [titleLook, factsLook, place, pay] = [await look('.job-section-title'), await look('.posting-facts'), await look('.posting-place'), await look('.posting-pay')]
      assert.equal(titleLook[0], factsLook[0])
      assert.deepEqual([place[1], pay[1]], ['rgb(92, 51, 23)', 'rgb(7, 91, 196)'])
      const rows = [await look('.job-details h2'), await look('.posting-title'), factsLook].map(item => item[2])
      assert(rows[0] + 15 < rows[1] && rows[1] + 10 < rows[2], JSON.stringify(rows))
      assert.equal(await page.getByLabel('Job posting URL').inputValue(), 'https://www.linkedin.com/jobs/view/123/')
      assert.equal(await desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length), 1)
      await page.getByLabel('Job posting URL').fill('https://www.linkedin.com/jobs/view/4507331929/?trk=x')
      await page.getByRole('button', { name: 'Import job', exact: true }).click()
      await page.locator('.posting-title', { hasText: 'Principal Engineer' }).waitFor({ timeout: 15000 })
      assert.equal(await facts.innerText(), 'Orbit Electric · Location: Kirkland, WA · Salary range: NA')
      assert.match(await page.locator('.matching-description').first().innerText(), /^Requirements\s+Design motor control[^\n]*\n?$/)
      assert.equal(await page.locator('.match-form .ai-progress').count(), 0)
      await page.getByLabel('Job posting URL').fill('https://careers.example.com/roles/8')
      await page.getByRole('button', { name: 'Import job', exact: true }).click()
      await page.locator('.posting-title', { hasText: 'Release engineer' }).waitFor({ timeout: 40000 })
      assert.match(await page.locator('.matching-description').first().innerText(), /^About the role[\s\S]*Run Jenkins and Kubernetes/)
      const importButton = page.getByRole('button', { name: 'Import job', exact: true })
      const jobWindow = async test => {
        for (let i = 0; i < 60; i++) {
          const found = desktop.windows().find(win => test(win.url()))
          if (found) return found
          await new Promise(resolve => setTimeout(resolve, 100))
        }
        throw new Error('The expected job browser page did not open.')
      }
      await page.getByLabel('Job posting URL').fill('https://www.glassdoor.com/Job/devops-jobs-SRCH_KO0,6.htm')
      await importButton.click()
      await page.getByText(/list of jobs, not a single job/).waitFor()
      await page.getByRole('button', { name: 'Open in BestMe browser' }).click()
      await jobWindow(url => url.includes('/Job/'))
      await new Promise(resolve => setTimeout(resolve, 2500))
      await (await jobWindow(url => url.startsWith('data:'))).locator('a[href="bestme:import"]').click()
      await page.locator('.posting-title', { hasText: 'Pilot engineer' }).waitFor({ timeout: 10000 })
      assert.equal(await facts.innerText(), 'Sky Works · Location: Tacoma, WA · Salary range: $62K - $141K (Employer provided)')
      assert.deepEqual(await sectionTitle.allInnerTexts(), ['Key Responsibilities'])
      assert.equal(await page.getByLabel('Job posting URL').inputValue(), 'https://www.glassdoor.com/job-listing/pilot-JV_1.htm?jl=42')
      // A sign-in popup opens in its own window and closes itself. Back must still work afterwards.
      await desktop.evaluate(() => { globalThis.failures = []; process.on('uncaughtExceptionMonitor', error => globalThis.failures.push(String(error))) })
      await page.getByRole('button', { name: 'Glassdoor', exact: true }).click()
      const login = await jobWindow(url => url.includes('/profile/'))
      await login.getByRole('button', { name: 'Continue with email' }).click()
      await jobWindow(url => url.endsWith('/popup'))
      await new Promise(resolve => setTimeout(resolve, 2200))
      assert(!desktop.windows().some(win => win.url().endsWith('/popup')))
      assert.equal(await login.getByRole('button', { name: 'Continue with email' }).count(), 1, 'The sign-in page must stay open.')
      const signInBar = await jobWindow(url => url.startsWith('data:'))
      // Playwright waits forever after a cancelled navigation, so send real mouse input instead.
      const spots = []
      for (const name of ['back', 'import']) spots.push(await signInBar.locator(`a[href="bestme:${name}"]`).boundingBox())
      for (const box of spots) {
        await desktop.evaluate(({ BrowserWindow }, { x, y }) => {
          const { webContents } = BrowserWindow.getAllWindows().find(win => win.getParentWindow())
          for (const type of ['mouseDown', 'mouseUp']) webContents.sendInputEvent({ type, x, y, button: 'left', clickCount: 1 })
        }, { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) })
        await new Promise(resolve => setTimeout(resolve, 800))
      }
      assert.equal(await desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length), 1, 'Done must close the sign-in window.')
      await page.waitForFunction(() => [...document.querySelectorAll('button')].some(node => node.textContent === 'Import job'))
      assert.deepEqual(await desktop.evaluate(() => globalThis.failures), [])
      // An unfamiliar page is imported only after an explicit click in the browser window.
      const opened = page.evaluate(() => window.bestme.browseJob('https://careers.example.com/roles/7',
        { hint: 'Hint', import: 'Import this page', back: 'Back', clear: 'Clear', failed: 'Failed' }, 'visible'))
      await new Promise(resolve => setTimeout(resolve, 3500))
      const bar = desktop.windows().find(win => win.url().startsWith('data:'))
      await bar.locator('a[href="bestme:import"]').click()
      assert.deepEqual(await opened, { page: 'https://careers.example.com/roles/7',
        job: { title: 'Shift lead', description: 'Runs the evening shift for a small team.', url: 'https://careers.example.com/roles/7' } })
      await page.getByLabel('Job source').selectOption('paste')
      await page.getByLabel('Job description', { exact: true }).fill('Requirements\nKubernetes required.')
      await page.getByRole('button', { name: 'Evaluate match' }).click()
      const progress = page.locator('.match-form .ai-progress')
      await progress.waitFor({ timeout: 3000 })
      assert.match(await progress.textContent(), /^AI Evaluating (?:★{0,9}✩)?$/)
      assert.equal(await progress.evaluate(node => getComputedStyle(node).color), 'rgb(0, 0, 128)')
      await page.locator('.matching-breakdown tfoot').getByText('79.1%', { exact: true }).waitFor()
      assert.equal(await page.locator('.matching-breakdown tbody tr').count(), 5)
      const sizes = await page.evaluate(() => ['.match-review h3 + p', '.matching-breakdown th', '.matching-breakdown td']
        .map(selector => getComputedStyle(document.querySelector(selector)).fontSize))
      assert.deepEqual(sizes, ['13px', '13px', '13px'])
      const gaps = await page.locator('.match-review h3').evaluateAll(headings => headings.map(node => ({
        gap: node.nextElementSibling.getBoundingClientRect().top - node.getBoundingClientRect().bottom,
        lineHeight: parseFloat(getComputedStyle(node.nextElementSibling).lineHeight)
      })))
      assert(gaps.length >= 10 && gaps.every(({ gap, lineHeight }) => gap > 0 && gap <= lineHeight), JSON.stringify(gaps))
      assert.equal(await page.locator('.evidence-group').count(), 2)
      const panels = ['.job-details', '.match-review', '.match-answers', '.evidence-report', '.match-history']
      if (process.env.BESTME_SHOTS) await page.screenshot({ path: process.env.BESTME_SHOTS + '-match.png', fullPage: true })
      for (const selector of panels) {
        const section = page.locator(selector)
        const before = (await section.boundingBox()).height
        await section.getByRole('button', { name: 'Collapse' }).first().click()
        const small = (await section.boundingBox()).height
        assert(small < 110 && small < before, `${selector}: ${before} -> ${small}`)
        await section.getByRole('button', { name: 'Expand' }).first().click()
        assert(Math.abs((await section.boundingBox()).height - before) < 2)
      }
      const layout = await page.evaluate(() => {
        const style = selector => getComputedStyle(document.querySelector(selector))
        return {
          sizes: ['.match-form label', '.match-history', '.evidence-report'].map(s => style(s).fontSize),
          colors: ['.match-form', '.match-history', '.evidence-group.met', '.evidence-group.missing'].map(s => style(s).backgroundColor)
        }
      })
      assert.equal(new Set(layout.sizes).size, 1)
      assert.equal(new Set(layout.colors).size, 4)
      assert.equal(await page.getByText('AI Evaluating').count(), 0)
      assert.equal(await progress.innerText(), 'AI Evaluation Completed')
      assert.equal(await page.getByLabel('Resume draft').count(), 0)
      await page.getByLabel('Have you deployed Kubernetes?').fill('I deployed Kubernetes.')
      await page.getByRole('button', { name: 'Market insights', exact: true }).click()
      await page.getByRole('button', { name: 'Match a role', exact: true }).click()
      await page.getByRole('button', { name: 'Generate resume', exact: true }).click()
      assert.match(await page.getByLabel('Resume draft').inputValue(), /Engineer with Kubernetes experience/)
      assert.deepEqual(await page.evaluate(() => window.bestme.matchHistory()), [])
      await writeFile(join(data, 'my prompt.txt'), 'List the oldest job first. Round numbers up. Use short sentences.')
      await page.evaluate(async path => {
        const settings = await window.bestme.getSettings()
        await window.bestme.saveSettings({ ...settings, extraPrompt: `"${path}"` })
      }, join(data, 'my prompt.txt'))
      await page.getByRole('button', { name: 'Regenerate resume' }).click()
      const conflictDialog = page.locator('.prompt-conflicts')
      await conflictDialog.getByText('This would change facts.').waitFor()
      if (process.env.BESTME_SHOTS) await conflictDialog.screenshot({ path: process.env.BESTME_SHOTS + '-conflicts.png' })
      assert.equal(await conflictDialog.locator('input').count(), 2)
      assert.equal(await conflictDialog.getByRole('button', { name: 'Continue' }).isDisabled(), true)
      await conflictDialog.getByLabel('Your file').check()
      await conflictDialog.getByRole('button', { name: 'Continue' }).click()
      await page.getByRole('button', { name: 'Regenerate resume' }).waitFor()
      await page.waitForFunction(() => [...document.querySelectorAll('button')].some(node => node.textContent === 'Regenerate resume' && !node.disabled))
      assert.equal(extraPromptUsed, true)
      await page.locator('.revision-notes li', { hasText: 'Moved Kubernetes to the top.' }).waitFor()
      await page.getByRole('button', { name: 'Open in Resumes' }).click()
      await page.getByRole('dialog').getByText('Save the current match first?').waitFor()
      await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
      await page.getByRole('button', { name: 'New match' }).click()
      await page.getByRole('dialog').getByRole('button', { name: 'Save match' }).click()
      await page.getByRole('button', { name: 'View match' }).click()
      assert.match(await page.getByLabel('Resume draft').inputValue(), /Engineer with Kubernetes experience/)
      await page.getByRole('button', { name: 'Open in Resumes' }).click()
      const dialog = page.getByRole('dialog')
      await dialog.getByRole('button', { name: 'Discard' }).click()
      await page.getByLabel('Full name').fill('Pending draft')
      await page.getByRole('button', { name: 'Match a role', exact: true }).click()
      await page.getByRole('button', { name: 'Open in Resumes' }).click()
      await dialog.getByRole('button', { name: 'Cancel' }).click()
      assert.equal(await page.getByLabel('Full name').inputValue(), 'Pending draft')
      await page.getByRole('button', { name: 'Match a role', exact: true }).click()
      await page.getByRole('button', { name: 'Open in Resumes' }).click()
      await dialog.getByRole('button', { name: 'Save new version' }).click()
      await dialog.waitFor({ state: 'detached' })
      assert.equal(await page.getByLabel('Full name').inputValue(), '')
      const pending = await page.evaluate(async () => (await window.bestme.listResumes()).find(row => row.resume.name === 'Pending draft'))
      assert.equal(pending.resume.title, 'Engineer')
      await page.evaluate(id => window.bestme.deleteResumeVersion(id), pending.id)
      await page.getByRole('button', { name: 'Match a role', exact: true }).click()
      await page.getByRole('button', { name: 'New match' }).click()
      assert.equal(await page.locator('.match-form input[type=file], .match-form input[type=checkbox]').count(), 0)
      await page.getByLabel('Job posting URL').evaluate(input => {
        const clipboardData = new DataTransfer()
        clipboardData.setData('text/plain', 'BestMe-Job: ' + JSON.stringify({ title: 'Cloud operations',
          url: 'https://www.linkedin.com/jobs/view/123/', description: 'Requirements\nKubernetes required.' }))
        input.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }))
      })
      await page.getByText('Cloud operations', { exact: true }).waitFor()
      await page.getByRole('button', { name: 'Evaluate match' }).click()
      await page.locator('.matching-breakdown').waitFor()
      await page.getByRole('button', { name: 'New match' }).click()
      await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
      await page.locator('.matching-breakdown').waitFor()
      await page.getByRole('button', { name: 'New match' }).click()
      await page.getByRole('dialog').getByRole('button', { name: 'Discard' }).click()
      assert.equal(await page.getByLabel('Job posting URL').inputValue(), '')
      await page.getByRole('button', { name: 'Paste job', exact: true }).click()
      await page.locator('.posting-title', { hasText: 'Embedded job' }).waitFor()
      assert.equal(await page.getByLabel('Job posting URL').inputValue(), 'https://jobs.nvidia.com/careers/job?pid=893398806259')
      await page.getByRole('button', { name: 'New match' }).click()
      assert.equal((await page.evaluate(() => window.bestme.matchHistory())).length, 1)
      await desktop.evaluate(({ ipcMain }) => {
        ipcMain.removeHandler('bestme:importJob')
        ipcMain.handle('bestme:importJob', () => ({
          id: 'fixture', source: 'web', title: 'Platform engineer', company: 'Example', location: 'Toronto',
          description: 'Requirements\nKubernetes required.', url: 'https://careers.example.com/jobs/123',
          salary: { min: 80, max: 120, currency: 'CAD', unit: 'hour' }
        }))
      })
      await page.getByLabel('Job source').selectOption('url')
      await page.getByLabel('Job posting URL').fill('https://careers.example.com/jobs/123')
      await page.getByRole('button', { name: 'Import job', exact: true }).click()
      await page.getByRole('button', { name: 'Edit', exact: true }).click()
      await page.getByLabel('Job title', { exact: true }).fill('Senior platform engineer')
      await page.getByLabel('Minimum pay').fill('130')
      await page.getByRole('button', { name: 'Save', exact: true }).click()
      await page.getByText(/Check the job title/).waitFor()
      await page.getByLabel('Minimum pay').fill('90')
      await page.getByRole('button', { name: 'Save', exact: true }).click()
      await page.getByText(/CAD 90–120/).waitFor()
      assert.equal(await page.getByText('Manual copy').count(), 0)
      await page.getByRole('button', { name: 'Evaluate match' }).click()
      await page.locator('.matching-breakdown').waitFor()
      await page.getByRole('button', { name: 'Save match', exact: true }).first().click()
      await page.getByRole('button', { name: 'Match saved' }).waitFor()
      const history = await page.evaluate(() => window.bestme.matchHistory())
      assert(history.some(entry => entry.title === 'Senior platform engineer' && entry.score === 79.1))
      const entry = page.locator('.match-history .list-row', { hasText: 'Senior platform engineer' })
      const day = new Date().toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' })
      assert.equal(await entry.locator('.company-name').evaluate(node => getComputedStyle(node).fontWeight), '700')
      assert.equal((await entry.locator('label').innerText()).trim(), `Senior platform engineer · Example · Toronto · CAD 90–120 / hour · ${day}`)
      assert.equal(await entry.locator('.company-name').evaluate(node => getComputedStyle(node).color), 'rgb(23, 107, 67)')
      await page.getByRole('button', { name: 'New match' }).click()
      await page.evaluate(async resumeVersionId => {
        const api = window.bestme
        for (let n = 0; n < 9; n++) {
          const match = await api.match({ resumeVersionId, title: `History ${n}`,
            description: 'Requirements\nKubernetes required.', deepReview: false })
          await api.saveMatch(match.id, [])
        }
      }, result.saved.id)
      await page.getByRole('button', { name: 'Market insights', exact: true }).click()
      await page.getByRole('button', { name: 'Match a role', exact: true }).click()
      await page.getByRole('button', { name: 'Date range' }).click()
      const today = new Date()
      const localDate = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
      await page.getByLabel('Start date', { exact: true }).fill(localDate)
      await page.getByLabel('End date', { exact: true }).fill(localDate)
      assert.equal(await page.locator('.match-history .list-row').count(), 11)
      await page.getByRole('button', { name: 'Latest 10' }).click()
      assert.equal(await page.locator('.match-history .list-row').count(), 10)
      const historyPanel = page.locator('.match-history')
      const boxes = historyPanel.getByRole('checkbox')
      await boxes.nth(0).check()
      await boxes.nth(1).check()
      page.once('dialog', dialog => dialog.dismiss())
      await historyPanel.getByRole('button', { name: 'Delete (2)' }).click()
      assert.equal((await page.evaluate(() => window.bestme.matchHistory())).length, 11)
      page.once('dialog', dialog => dialog.accept())
      await historyPanel.getByRole('button', { name: 'Delete (2)' }).click()
      await historyPanel.getByRole('button', { name: 'Date range' }).waitFor({ state: 'detached' })
      assert.equal(await boxes.count(), 9)
      assert.equal(await historyPanel.locator('input:checked').count(), 0)
    }
    if (label === 'Job Monitor') {
      await page.getByRole('button', { name: 'Paste job', exact: true }).click()
      await page.locator('input[value="Embedded job"]').waitFor()
      {
        const panel = page.locator('.panel', { has: page.getByRole('heading', { name: 'Official posting check' }) })
        await panel.getByLabel('Job posting URL').fill('https://careers.orbitelectric.com/jobs/motor-engineer')
        for (const label of ['Company', 'Job title', 'Location', 'Job ID']) assert.equal(await panel.getByLabel(label, { exact: true }).count(), 1)
        await panel.getByLabel('Job title', { exact: true }).fill('')
        await panel.getByRole('button', { name: 'Check posting' }).click()
        await panel.getByText('Verified official posting').first().waitFor({ timeout: 40000 })
        assert.equal(await panel.getByText(/own site\. The name matches/).count(), 1)
        assert.deepEqual(await Promise.all(['Company', 'Job title'].map(label => panel.getByLabel(label, { exact: true }).inputValue())), ['Orbit Electric', 'Motor engineer'])
        const spots = await Promise.all([panel.locator('h2'), panel.getByRole('button', { name: 'Paste job' }), panel.getByLabel('Job posting URL'), panel.getByRole('button', { name: 'Check posting' }), panel.getByLabel('Job ID')].map(node => node.boundingBox()))
        const [heading, pasteButton, address, checkButton, jobId] = spots
        assert(Math.abs(heading.x + heading.width + 22 - pasteButton.x) < 2 && Math.abs(heading.y + heading.height / 2 - pasteButton.y - pasteButton.height / 2) < 3, JSON.stringify(spots))
        assert(Math.abs(address.x + address.width + 8 - checkButton.x) < 2 && Math.abs(jobId.x + jobId.width - checkButton.x - checkButton.width - 8) < 2, JSON.stringify(spots))
        if (process.env.BESTME_SHOTS) await page.screenshot({ path: process.env.BESTME_SHOTS + '-monitor.png', fullPage: true })
      }
      const scope = page.getByLabel('Companies to search')
      assert.equal(await scope.inputValue(), 'any-company')
      await page.getByText('Manage company job sources (Enabled: 4)', { exact: true }).waitFor()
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
  const personalProfile = { firstName: 'Pat', lastName: 'Lee', email: 'pat@example.org', phone: '(360) 555-0100', phoneCode: '+1',
    city: 'Seattle', state: 'Washington', linkedin: 'https://www.linkedin.com/in/example', preferredName: 'Patty',
    race: 'Asian (Not Hispanic or Latino)', disability: 'I do not want to answer' }
  for (const [key, label] of Object.entries({ firstName: 'Legal first name', lastName: 'Legal last name', preferredName: 'Preferred first name', email: 'Email', phone: 'Phone',
    city: 'City', state: 'State / Province', linkedin: 'LinkedIn profile URL' })) {
    await page.getByLabel(label, { exact: true }).fill(key === 'phone' ? '3605550100' : personalProfile[key])
  }
  await page.getByRole('combobox', { name: 'Race' }).selectOption(personalProfile.race)
  await page.getByRole('combobox', { name: 'Disability status' }).selectOption(personalProfile.disability)
  assert.equal(await page.locator('.profile-fields').getByText(/employer|School|Major|Degree|work country/).count(), 0)
  await page.getByRole('button', { name: 'Copy profile for extension' }).click()
  const copiedProfile = await desktop.evaluate(({ clipboard }) => clipboard.readText())
  assert(copiedProfile.startsWith('BestMe-Profile: '))
  const { company, jobTitle, school, major, degree, ...copied } = JSON.parse(copiedProfile.slice('BestMe-Profile: '.length))
  assert.deepEqual(copied, personalProfile)
  const newest = await page.evaluate(async () => [...await window.bestme.listResumes()].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.version - a.version)[0].resume)
  assert.equal(company || '', newest.experience[0]?.company ?? '')
  assert.equal(jobTitle || '', newest.experience[0]?.role ?? '')
  assert.equal(!!school, newest.education.some(entry => entry.school))
  const layout = await page.locator('.profile-fields').evaluate(panel => {
    const inputs = [...panel.querySelectorAll('input, select')]
    const widths = Object.fromEntries(inputs.map(input => [input.closest('label').dataset.field || input.type, input.clientWidth]))
    const rows = new Set(inputs.map(input => Math.round(input.getBoundingClientRect().bottom)))
    const fits = (selector, text, space = 0) => {
      const element = panel.querySelector(selector)
      const ctx = document.createElement('canvas').getContext('2d')
      ctx.font = getComputedStyle(element).font
      return Math.floor(element.clientWidth - 20 - space - ctx.measureText(text).width)
    }
    const spare = [
      fits('[data-field=email] input', 'engineer.sample@example.com'),
      fits('.profile-phone input:not([pattern])', '(360) 555-0100'),
      fits('[data-field=veteran] select', 'I am not a protected veteran', 22)
    ]
    const authorized = panel.querySelector('[data-field=authorized]')
    const line = document.createRange()
    line.selectNodeContents(authorized.firstChild)
    const heading = panel.parentElement.querySelector('.profile-heading')
    const copyOffset = Math.abs(heading.querySelector('button').getBoundingClientRect().top - heading.querySelector('h2').getBoundingClientRect().top)
    const lines = line.getClientRects().length
    line.selectNodeContents(panel.querySelector('[data-field=sponsorship]').firstChild)
    const second = panel.querySelector('[data-field=email]').getBoundingClientRect()
    const bounds = inputs.map(input => input.getBoundingClientRect()).filter(rect => Math.abs(rect.bottom - second.bottom) < 2).sort((a, b) => a.left - b.left)
    const gap = panel.getBoundingClientRect().right - Math.max(...bounds.map(rect => rect.right))
    const gaps = bounds.slice(1).map((rect, i) => rect.left - bounds[i].right)
    return { width: panel.clientWidth, rows: rows.size, widths, spare, lines, sponsorship: line.getClientRects().length, gap, gaps, copyOffset }
  })
  assert(layout.rows <= (layout.width >= 970 ? 4 : 5), JSON.stringify(layout))
  assert(layout.spare.every(px => px >= 0), JSON.stringify(layout))
  assert.equal(layout.lines, 1, JSON.stringify(layout))
  assert.equal(layout.sponsorship, 1, JSON.stringify(layout))
  if (layout.width >= 970 && layout.width < 990) {
    assert(layout.gap < 2 && layout.copyOffset < 10 && layout.widths.sponsorship >= 164, JSON.stringify(layout))
    assert(Math.max(...layout.gaps) - Math.min(...layout.gaps) < 1, JSON.stringify(layout))
  }
  assert(layout.widths.linkedin < (layout.width - 190) * 0.4)
  const profileRows = () => page.locator('.profile-fields').evaluate(panel => {
    const rows = new Map()
    for (const input of panel.querySelectorAll('input, select')) {
      const rect = input.getBoundingClientRect()
      const row = Math.round(rect.bottom)
      rows.set(row, [...rows.get(row) || [], [rect.left, input.closest('label').dataset.field || 'phone']])
    }
    return [...rows].sort((a, b) => a[0] - b[0]).map(([, items]) => items.sort((a, b) => a[0] - b[0]).map(item => item[1]))
  })
  const narrow = await profileRows()
  assert.deepEqual(narrow[0].slice(0, 3), ['firstName', 'lastName', 'preferredName'])
  assert(narrow.some(row => row[0] === 'email'), JSON.stringify(narrow))
  const normalSize = await desktop.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows()[0]
    const size = win.getSize()
    win.setMinimumSize(400, 400)
    win.setBounds({ x: 0, y: 0, width: 1600, height: size[1] })
    return size
  })
  await page.waitForFunction(() => innerWidth > 1500, null, { timeout: 5000 })
  const wide = await profileRows()
  assert.deepEqual(wide.slice(0, 3), [
    ['firstName', 'lastName', 'preferredName', 'street', 'city', 'county', 'state', 'postalCode'],
    ['email', 'phone', 'phone', 'suffix', 'residency', 'age18', 'gender', 'race'],
    ['authorized', 'sponsorship', 'veteran', 'disability', 'linkedin']
  ])
  assert.equal(wide.length, 3)
  if (process.env.BESTME_SHOTS) await page.locator('.profile-panel').screenshot({ path: process.env.BESTME_SHOTS + '-wide.png' })
  await desktop.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0].setSize(...size), normalSize)
  await page.waitForFunction(() => innerWidth < 1400, null, { timeout: 5000 })
  if (process.env.BESTME_SHOTS) await page.locator('.profile-panel').screenshot({ path: process.env.BESTME_SHOTS + '-default.png' })
  if (process.env.BESTME_SHOTS) await page.locator('.panel', { has: page.locator('.resume-elements') }).screenshot({ path: process.env.BESTME_SHOTS + '-elements.png' })
  await page.getByRole('combobox', { name: 'Generated Resume language' }).selectOption('ja')
  await page.getByRole('combobox', { name: 'Match analysis language' }).selectOption('es')
  await page.evaluate(() => {
    window.aiRefreshes = 0
    window.addEventListener('bestme:settings-changed', () => window.aiRefreshes++)
  })
  await page.getByText('Unsaved changes', { exact: true }).waitFor()
  const leaveSettings = page.getByRole('button', { name: 'Market insights', exact: true })
  await leaveSettings.click()
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
  assert.equal(await page.getByLabel('Legal first name').inputValue(), 'Pat')
  await leaveSettings.click()
  await page.getByRole('dialog').getByRole('button', { name: 'Save settings' }).click()
  await page.getByRole('heading', { name: 'Market insights', level: 1 }).waitFor()
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByLabel('Legal first name').fill('Discarded')
  await leaveSettings.click()
  await page.getByRole('dialog').getByRole('button', { name: 'Discard' }).click()
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  assert.equal(await page.getByLabel('Legal first name').inputValue(), 'Pat')
  assert.equal(await page.evaluate(() => window.aiRefreshes), 0)
  const provider = page.getByLabel('Active provider')
  await provider.selectOption('copilot')
  const noteSizes = await page.locator('.provider-note, .settings-steps, .settings-notes .hint, .settings-notes > small.muted').evaluateAll(
    nodes => nodes.map(node => getComputedStyle(node).fontSize))
  assert.equal(new Set(noteSizes).size, 1, JSON.stringify(noteSizes))
  const paper = await page.getByLabel('Paper size').boundingBox()
  const goals = await page.locator('.optimization-options').boundingBox()
  assert(goals.x > paper.x && goals.y < paper.y + paper.height, JSON.stringify({ paper, goals }))
  await page.getByRole('button', { name: 'Open Copilot sign-in terminal', exact: true }).waitFor()
  await provider.selectOption('local')
  await page.getByRole('button', { name: 'New profile', exact: true }).click()
  await page.getByLabel('Profile name').fill('Smoke local connection')
  await page.getByLabel('API base URL').fill(`http://127.0.0.1:${server.address().port}/v1`)
  await page.getByRole('button', { name: 'Save & list models', exact: true }).click()
  await page.getByLabel('Discovered models').selectOption('fixture')
  await page.getByRole('button', { name: 'Save settings', exact: true }).first().click()
  await page.getByText('Settings saved on this device.', { exact: true }).waitFor()
  assert.equal(await page.evaluate(async () => (await window.bestme.checkBraveSearch()).state), 'not-configured')
  await desktop.close()
  desktop = undefined
  page = await start()
  assert.deepEqual(await page.evaluate(async () => (await window.bestme.getSettings()).personalProfile), personalProfile)
  assert.equal(await page.evaluate(async () => (await window.bestme.getSettings()).resumeLanguage), 'ja')
  assert.equal(await page.evaluate(async () => (await window.bestme.getSettings()).matchLanguage), 'es')
  assert.equal(await page.evaluate(async () => (await window.bestme.getSettings()).paperSize), 'B5')
  assert.equal(await page.evaluate(async () => (await window.bestme.getSettings()).pageLayout), 'Narrow')
  assert.equal(await page.evaluate(async () => (await window.bestme.getSettings()).optimization.includes('Remove repetition')), false)
  assert.equal(await page.evaluate(async () => (await window.bestme.listResumes())[0]?.resume.title), 'Native build smoke')
  assert.equal(await page.evaluate(async () => (await window.bestme.listSearches())[0]?.scope), 'monitored-only')
  const profile = await page.evaluate(async () => {
    const { aiProfiles } = await window.bestme.getSettings()
    return aiProfiles.profiles.find(({ id }) => id === aiProfiles.selected.local)
  })
  assert.equal(profile.name, 'Smoke local connection')
  assert.equal(profile.model, 'fixture')
  assert.equal((await page.evaluate(() => window.bestme.listPhotos()))[0], userPhoto)
  assert.equal((await page.evaluate(() => window.bestme.listResumes()))[0].resume.photo, userPhoto)
  assert.equal((await page.evaluate(() => window.bestme.matchHistory())).length, 9)
  await page.locator('.template-card').filter({ hasText: 'My layout' }).click()
  await page.getByRole('button', { name: 'Save new version' }).click()
  await page.locator('option:checked').filter({ hasText: 'v2' }).waitFor({ state: 'attached' })
  await page.getByRole('button', { name: 'Rename', exact: true }).click()
  assert.equal(await page.getByLabel('Version name').inputValue(), 'v2')
  await page.getByLabel('Version name').fill('Interview')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.locator('option:checked').filter({ hasText: 'Interview' }).waitFor({ state: 'attached' })
  const renamed = await page.evaluate(async () => (await window.bestme.listResumes()).find(v => v.version === 2))
  assert.equal(renamed.resume.title, 'Native build smoke')
  assert.equal(renamed.resume.other, 'Special Technical Highlights\nBuilt monitoring tools.')
  assert.equal(renamed.displayName, 'Interview')
  assert.equal(renamed.resume.pdfLayout.id, stored[0].layout.id)
  page.once('dialog', dialog => dialog.accept())
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await page.locator('option:checked').filter({ hasText: 'v1' }).waitFor({ state: 'attached' })
  assert.equal((await page.evaluate(() => window.bestme.listResumes())).length, 1)
  page.once('dialog', async dialog => {
    assert.match(dialog.message(), /last version/)
    assert.match(dialog.message(), /linked searches/)
    await dialog.dismiss()
  })
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  assert.equal(await page.evaluate(async () => (await window.bestme.listSearches()).length), 1)
  page.once('dialog', dialog => dialog.accept())
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await page.waitForFunction(() => !document.querySelector('.resume-screen optgroup'))
  assert.equal(await page.getByLabel('Resume title or headline').inputValue(), '')
  assert.deepEqual(await page.evaluate(() => window.bestme.listResumes()), [])
  assert.deepEqual(await page.evaluate(() => window.bestme.listSearches()), [])
  for (const lang of ['zh', 'es', 'ja', 'ar', 'fr', 'de', 'en']) {
    await page.locator('.nav-item').last().click()
    await page.locator('#settings-form select').filter({ has: page.locator('option[value="ar"]') }).first().selectOption(lang)
    await page.locator('.nav-item').first().click()
    await page.locator(`[lang="${lang}"] .studio-greeting strong`).waitFor()
    assert.equal(await page.locator('.workspace').evaluate(el => getComputedStyle(el).direction), lang === 'ar' ? 'rtl' : 'ltr')
  }
  console.log(`BestMe ${process.platform}/${process.arch} smoke passed: launch, AI and Brave status, matching, PDF and Word round trip, versions, languages, zoom, Job Monitor and restart persistence.`)
} finally {
  await desktop?.close().catch(() => undefined)
  server.closeAllConnections()
  await new Promise(resolve => server.close(resolve))
  await rm(data, { force: true, recursive: true, maxRetries: 5 })
}
