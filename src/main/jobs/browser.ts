import { BrowserWindow, session, WebContentsView } from 'electron'
import selection from '../../../extension/selection.js?raw'
import { clipboardJob, type ClipboardJob } from '../../core/jobs'
import type { BrowserLabels } from '../../shared/api'
import { publicUrl } from './http'

export const browserPartition = 'persist:job-browser'
const barHeight = 62
const escape = (text: string) => text.replace(/[&<>"]/g, char => `&#${char.charCodeAt(0)};`)

// An explicit import also accepts selected text, then the main text of an unfamiliar page.
const readPage = `(() => {
  const visible = node => node.checkVisibility({ opacityProperty: true, visibilityProperty: true })
  const heading = () => ([...document.querySelectorAll('h1')].find(visible)?.innerText || document.title).trim().slice(0, 250)
  const selected = readSelection(location.href, true)
  if (selected) return { ...selected, title: selected.title || heading() }
  const job = extractPosting(location.href)
  if (job) return job
  if ([...document.querySelectorAll('input[type=password]')].some(visible)) return null
  const areas = [...document.querySelectorAll('main, article, [role=main]')].filter(visible)
  const text = (areas.sort((a, b) => b.innerText.length - a.innerText.length)[0] || document.body).innerText.trim()
  return { title: heading(), description: text.slice(0, 60000), url: location.origin + location.pathname }
})()`

type Imported = { job: ClipboardJob; page: string }

/**
 * Opens a posting in a normal, visible browser window for sites that need a sign-in or a human check.
 * The user completes those steps. BestMe reads the page only once a job posting is shown, or on request.
 */
export function browsePosting(parent: BrowserWindow, input: string, labels: BrowserLabels): Promise<Imported | null> {
  const start = publicUrl(input)
  start.protocol = 'https:'
  const store = session.fromPartition(browserPartition)
  store.setPermissionRequestHandler((_contents, _permission, respond) => respond(false))
  store.setPermissionCheckHandler(() => false)
  store.removeAllListeners('will-download')
  store.on('will-download', event => event.preventDefault())

  const [width, height] = parent.getContentSize()
  const frame = new BrowserWindow({
    parent, width: Math.max(900, width - 60), height: Math.max(640, height - 40), show: false, title: 'BestMe',
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false }
  })
  frame.removeMenu()
  frame.on('page-title-updated', event => event.preventDefault())
  const view = new WebContentsView({
    webPreferences: { session: store, sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false }
  })
  const page = view.webContents
  frame.contentView.addChildView(view)
  const resize = () => {
    const [w, h] = frame.getContentSize()
    view.setBounds({ x: 0, y: barHeight, width: w, height: Math.max(0, h - barHeight) })
  }
  resize()
  frame.on('resize', resize)

  let failed = false
  const drawBar = () => {
    if (frame.isDestroyed()) return
    const site = /^https?:/.test(page.getURL()) ? new URL(page.getURL()).origin : start.origin
    void frame.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(`<!doctype html><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>
body { margin: 0; height: ${barHeight}px; box-sizing: border-box; padding: 0 12px; display: flex; align-items: center; gap: 12px; font: 13px system-ui; background: #f5f4ed; color: #1f382c; overflow: hidden }
a { flex: none; padding: 7px 11px; border: 1px solid #aab7a9; border-radius: 7px; color: inherit; text-decoration: none; background: white }
a.main { background: #075bc4; border-color: #075bc4; color: white; font-weight: 600 }
div { flex: 1; min-width: 0 }
b { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
</style>
<a href="bestme:back">${escape(labels.back)}</a>
<div dir="auto"><b dir="ltr">${escape(site)}</b>${escape(failed ? labels.failed : labels.hint)}</div>
<a class="main" href="bestme:import">${escape(labels.import)}</a>
<a href="bestme:clear">${escape(labels.clear)}</a>`)).catch(() => undefined)
  }
  page.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) void page.loadURL(url).catch(() => undefined)
    return { action: 'deny' }
  })
  page.on('will-navigate', event => { if (!/^https?:/i.test(event.url)) event.preventDefault() })
  page.on('did-navigate', () => { failed = false; drawBar() })
  page.on('did-fail-load', (_event, code, _text, _url, mainFrame) => {
    // -3 is a navigation replaced by another one.
    if (mainFrame && code !== -3) { failed = true; drawBar() }
  })
  frame.once('ready-to-show', () => frame.show())
  drawBar()
  void page.loadURL(start.href).catch(() => undefined)

  return new Promise(resolve => {
    let result: Imported | null = null
    let previous = ''
    let reading = false
    const opened = new Set<string>()
    const read = async (code: string): Promise<unknown> => {
      const from = page.getURL()
      const value: unknown = await page.executeJavaScriptInIsolatedWorld(1001, [{ code: `${selection}\n;${code}` }])
      return from === page.getURL() ? value : null
    }
    async function attempt(requested: boolean) {
      if (reading || page.isDestroyed() || !page.getURL().startsWith('https://')) return
      reading = true
      try {
        const value = await read(requested ? readPage : 'extractPosting(location.href)')
        const embedded = value && typeof value === 'object' && 'frameUrl' in value && typeof value.frameUrl === 'string' ? value.frameUrl : undefined
        if (embedded && !opened.has(embedded)) {
          opened.add(embedded)
          void page.loadURL(publicUrl(embedded).href).catch(() => undefined)
          return
        }
        const job = clipboardJob.safeParse(value)
        if (!job.success) return
        // Automatic import waits until the posting has stopped changing.
        if (!requested && previous !== job.data.description) {
          previous = job.data.description
          return
        }
        result = { job: job.data, page: page.getURL() }
        frame.close()
      } catch { /* The page navigated or closed while it was being read. */ } finally { reading = false }
    }
    const timer = setInterval(() => { void attempt(false) }, 900)
    frame.webContents.on('will-navigate', event => {
      event.preventDefault()
      if (event.url === 'bestme:import') void attempt(true)
      else if (event.url === 'bestme:back' && page.navigationHistory.canGoBack()) page.navigationHistory.goBack()
      else if (event.url === 'bestme:clear') void store.clearStorageData().then(() => { if (!page.isDestroyed()) page.reload() })
    })
    frame.on('closed', () => {
      clearInterval(timer)
      if (!page.isDestroyed()) page.close()
      resolve(result)
    })
  })
}
