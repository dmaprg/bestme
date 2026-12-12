import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { PDFParse } from 'pdf-parse'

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
  return page
}

try {
  let page = await start()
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
    ['Match a role', 'Role matching'], ['Job watch', 'Job watch'],
    ['Market insights', 'Market insights'], ['Settings', 'Settings']
  ]) {
    await page.getByRole('button', { name: label, exact: true }).click()
    await page.getByRole('heading', { name: heading, exact: true, level: 1 }).waitFor()
  }
  await desktop.close()
  desktop = undefined
  page = await start()
  assert.equal(await page.evaluate(async () => (await window.bestme.listResumes())[0]?.resume.title), 'Native build smoke')
  console.log(`BestMe ${process.platform}/${process.arch} smoke passed: launch, AI status, matching, PDF round trip, bundled sample, navigation, restart persistence.`)
} finally {
  await desktop?.close().catch(() => undefined)
  server.closeAllConnections()
  await new Promise(resolve => server.close(resolve))
  await rm(data, { force: true, recursive: true, maxRetries: 5 })
}
