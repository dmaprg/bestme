import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { PDFParse } from 'pdf-parse'
import rpc from 'vscode-jsonrpc/node.js'

const data = await mkdtemp(join(tmpdir(), 'bestme-smoke-'))
const output = join(data, 'exported.pdf')
let desktop
const server = createServer(async (req, res) => {
  res.setHeader('content-type', 'application/json')
  if (req.url === '/v1/models') return res.end(JSON.stringify({ data: [{ id: 'fixture' }] }))
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const request = JSON.parse(Buffer.concat(chunks).toString())
  const input = JSON.parse(request.messages[1].content)
  let response = { summary: 'Engineer with Kubernetes experience.' }
  if (input.jobSources) {
    const source = input.jobSources.find(({ text }) => text.includes('Kubernetes required.'))
    response = { requirements: [{ sourceId: source.id, quote: 'Kubernetes required.', label: 'Kubernetes', priority: 'required', category: 'skill' }] }
  } else if (input.resumeSources) {
    assert(!JSON.stringify(input).includes('smoke@example.com'), 'Matching should not send contact details.')
    const source = input.resumeSources.find(({ text }) => text.includes('Kubernetes'))
    response = { decisions: [{ requirementId: 'requirement-1', status: 'met', evidence: [{ sourceId: source.id, quote: 'Kubernetes' }] }] }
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
      summary: 'Engineer with Kubernetes experience.', skills: ['Kubernetes'], experience: [], education: [],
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
  assert(await page.evaluate(() => window.bestme.saveTemplateSample('modern')))
  const sample = await page.evaluate(() => window.bestme.importResume())
  assert.equal(sample.language, 'zh')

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
  const provider = page.getByLabel('Active provider')
  await provider.selectOption('copilot')
  await page.getByRole('button', { name: 'Open Copilot sign-in terminal', exact: true }).waitFor()
  await provider.selectOption('local')
  await page.getByRole('button', { name: 'New profile', exact: true }).click()
  await page.getByLabel('Profile name').fill('Smoke local connection')
  await page.getByLabel('API base URL').fill(`http://127.0.0.1:${server.address().port}/v1`)
  await page.getByRole('button', { name: 'Save & list models', exact: true }).click()
  await page.getByLabel('Discovered models').selectOption('fixture')
  await page.getByRole('button', { name: 'Save settings', exact: true }).click()
  await page.getByText('Settings saved on this device.', { exact: true }).waitFor()
  assert.equal(await page.evaluate(async () => (await window.bestme.checkBraveSearch()).state), 'not-configured')
  await desktop.close()
  desktop = undefined
  page = await start()
  assert.equal(await page.evaluate(async () => (await window.bestme.listResumes())[0]?.resume.title), 'Native build smoke')
  assert.equal(await page.evaluate(async () => (await window.bestme.listSearches())[0]?.scope), 'monitored-only')
  const profile = await page.evaluate(async () => {
    const { aiProfiles } = await window.bestme.getSettings()
    return aiProfiles.profiles.find(({ id }) => id === aiProfiles.selected.local)
  })
  assert.equal(profile.name, 'Smoke local connection')
  assert.equal(profile.model, 'fixture')
  console.log(`BestMe ${process.platform}/${process.arch} smoke passed: launch, AI and Brave status, matching, PDF round trip, bundled sample, Job Monitor and restart persistence.`)
} finally {
  await desktop?.close().catch(() => undefined)
  server.closeAllConnections()
  await new Promise(resolve => server.close(resolve))
  await rm(data, { force: true, recursive: true, maxRetries: 5 })
}
