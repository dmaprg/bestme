import { BrowserWindow, session, WebContentsView } from 'electron'
import selection from '../../../extension/selection.js?raw'
import { clipboardJob } from '../../core/jobs'
import type { BrowseMode, BrowseResult, BrowserLabels } from '../../shared/api'
import { publicUrl } from './http'

export const browserPartition = 'persist:job-browser'
const barHeight = 62
const escape = (text: string) => text.replace(/[&<>"]/g, char => `&#${char.charCodeAt(0)};`)

// The main text of an unfamiliar page. Strict accepts it only when it reads like one job posting.
const pageHelpers = `
  const visible = node => node.checkVisibility({ opacityProperty: true, visibilityProperty: true })
  const heading = () => ([...document.querySelectorAll('h1')].find(node => visible(node) && node.innerText.trim())?.innerText || document.title.split(' | ')[0]).trim().slice(0, 250)
  function pageText(strict) {
    if ([...document.querySelectorAll('input[type=password]')].some(visible)) return null
    const areas = [...document.querySelectorAll('main, article, [role=main]')].filter(visible)
    let root = areas.sort((a, b) => b.innerText.length - a.innerText.length)[0] || document.body
    for (let next = root; next; next = [...root.children].find(node => node instanceof HTMLElement && visible(node) && node.innerText.length > root.innerText.length * .85)) root = next
    let text = root.innerText
    for (const extra of root.querySelectorAll('nav, footer, aside, form, header nav')) if (extra.innerText?.trim()) text = text.replace(extra.innerText, '')
    text = text.replace(/\\n{3,}/g, '\\n\\n').trim().slice(0, 60000)
    const signs = [/responsibilit|what you.{0,3}ll do|duties/i, /qualification|requirement|who you are|what you.{0,3}ll (need|bring)/i, /experience/i, /about (the|this) (role|job|position|team)|job (description|summary)|overview/i,
      /salary|compensation|pay range|benefits/i, /职责|岗位/, /要求|资格/]
    if (strict && (text.length < 400 || signs.filter(sign => sign.test(text)).length < 3)) return null
    return { title: heading(), description: text, url: location.origin + location.pathname }
  }`

// An explicit import also accepts selected text.
const readPage = `(() => {${pageHelpers}
  const selected = readSelection(location.href, true)
  if (selected) return { ...selected, title: selected.title || heading() }
  const job = extractPosting(location.href)
  if (job) return job
  return pageText(false)
})()`

// Whether the site is waiting for the user, checked only after no posting was found.
const needsUser = `(() => {${pageHelpers}
  return location.hostname.startsWith('secure.') || location.hostname.startsWith('login.') ||
    location.pathname.split('/').some(part => /^(authwall|log-?in|sign-?in|uas|auth|checkpoint|challenge)$/i.test(part)) ||
    [...document.querySelectorAll('input[type=password]')].some(visible) ||
    /just a moment|verify (that )?you are (a )?human|additional verification|security (check|verification)|captcha|access denied/i.test(document.title + ' ' + document.body.innerText.slice(0, 600))
})()`
const strictPage = `(() => {${pageHelpers}
  return pageText(true)
})()`

/**
 * Opens one posting, chosen by the user, in BestMe's own browser profile.
 * hidden: no window; reports when the site wants a sign-in or a human check instead of working around it.
 * visible: the user completes those steps and the job is read once it is shown, or on request.
 * signin: only lets the user sign in ahead of time. Nothing is read.
 */
export function browsePosting(parent: BrowserWindow, input: string, labels: BrowserLabels, mode: BrowseMode): Promise<BrowseResult> {
  const hidden = mode === 'hidden'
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
    webPreferences: { session: store, sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false,
      backgroundThrottling: false }
  })
  const page = view.webContents
  page.setAudioMuted(hidden)
  frame.contentView.addChildView(view)
  const resize = () => {
    const [w, h] = frame.getContentSize()
    view.setBounds({ x: 0, y: barHeight, width: w, height: Math.max(0, h - barHeight) })
  }
  resize()
  frame.on('resize', resize)

  let failed = false
  const drawBar = () => {
    if (hidden || frame.isDestroyed()) return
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
    if (!hidden && /^https?:/i.test(url)) void page.loadURL(url).catch(() => undefined)
    return { action: 'deny' }
  })
  page.on('will-navigate', event => { if (!/^https?:/i.test(event.url)) event.preventDefault() })
  let arrived = Date.now()
  const started = arrived
  page.on('did-navigate', () => { failed = false; arrived = Date.now(); drawBar() })
  page.on('did-fail-load', (_event, code, _text, _url, mainFrame) => {
    // -3 is a navigation replaced by another one.
    if (mainFrame && code !== -3) { failed = true; drawBar() }
  })
  if (!hidden) frame.once('ready-to-show', () => frame.show())
  drawBar()
  void page.loadURL(start.href).catch(() => undefined)

  return new Promise(resolve => {
    let result: BrowseResult = { reason: 'closed' }
    let previous = ''
    let reading = false
    const opened = new Set<string>()
    const read = async (code: string): Promise<unknown> => {
      const from = page.getURL()
      const value: unknown = await page.executeJavaScriptInIsolatedWorld(1001, [{ code: `${selection}\n;${code}` }])
      return from === page.getURL() ? value : null
    }
    const finish = (value: BrowseResult) => {
      result = value
      if (!frame.isDestroyed()) frame.close()
    }
    async function attempt(requested: boolean) {
      if (reading || page.isDestroyed()) return
      if (hidden && (failed || Date.now() - started > 25_000)) return finish({ reason: 'unreadable' })
      if (!page.getURL().startsWith('https://')) return
      reading = true
      try {
        const value = await read(requested ? readPage : 'extractPosting(location.href)')
        const embedded = value && typeof value === 'object' && 'frameUrl' in value && typeof value.frameUrl === 'string' ? value.frameUrl : undefined
        if (embedded && !opened.has(embedded)) {
          opened.add(embedded)
          void page.loadURL(publicUrl(embedded).href).catch(() => undefined)
          return
        }
        let job = clipboardJob.safeParse(value)
        const settled = Date.now() - arrived
        if (!job.success && hidden && settled > 3000) {
          if (await read(needsUser) === true) return finish({ reason: 'signin' })
          // These sites have their own layouts, so other text there is not the posting.
          if (settled > 6000 && !/(^|\.)(linkedin|indeed|glassdoor)\./i.test(new URL(page.getURL()).hostname)) job = clipboardJob.safeParse(await read(strictPage))
        }
        if (!job.success) return
        // Automatic import waits until the posting has stopped changing.
        if (!requested && previous !== job.data.description) {
          previous = job.data.description
          return
        }
        finish({ job: job.data, page: page.getURL() })
      } catch { /* The page navigated or closed while it was being read. */ } finally { reading = false }
    }
    const timer = mode === 'signin' ? undefined : setInterval(() => { void attempt(false) }, 900)
    frame.webContents.on('will-navigate', event => {
      event.preventDefault()
      if (event.url === 'bestme:import') void (mode === 'signin' ? finish({ reason: 'closed' }) : attempt(true))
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
