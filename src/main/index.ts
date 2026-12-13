import { app, BrowserWindow, ipcMain, Menu, nativeImage, Notification, session, shell, Tray } from 'electron'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { z } from 'zod'
import { jobSchema, type Job } from '../core/jobs'
import { resumeSchema } from '../core/resume'
import { searchInputSchema, settingsInputSchema } from '../core/settings'
import { channel, type BestMeApi } from '../shared/api'
import { AiService } from './ai'
import { openCopilotLogin } from './ai/copilot'
import { nowISO, Store } from './database'
import { defaultSources, findLearning, importJob, sourceSchema } from './jobs'
import { fetchPublic } from './jobs/http'
import { extraLearning } from './jobs/learning-extra'
import { Preferences } from './preferences'
import { exportResume, importResume, saveTemplateSample } from './resume'
import { Workflows } from './workflows'

app.setName('BestMe')
if (process.platform === 'win32') app.setAppUserModelId('com.bestme.desktop')

const rendererFile = join(import.meta.dirname, '../renderer/index.html')
const devUrl = !app.isPackaged ? process.env.ELECTRON_RENDERER_URL : undefined
let window: BrowserWindow | null = null
let tray: Tray | null = null
let quitting = false
let workflows: Workflows | undefined
const ai = new AiService()

function isRenderer(url: string) {
  try {
    const current = new URL(url)
    if (devUrl) return current.origin === new URL(devUrl).origin && current.pathname === '/'
    current.hash = ''
    return current.href === pathToFileURL(rendererFile).href
  } catch { return false }
}

function appIconPath() {
  return app.isPackaged
    ? join(process.resourcesPath, 'icon.png')
    : join(app.getAppPath(), 'resources', 'icon.png')
}

function createWindow(preferences: Preferences) {
  if (window) {
    window.show()
    window.focus()
    return
  }
  const instance = new BrowserWindow({
    width: 1300, height: 900, minWidth: 760, minHeight: 590, show: false,
    title: 'BestMe', backgroundColor: '#f5f4ed',
    icon: appIconPath(),
    webPreferences: { preload: join(import.meta.dirname, '../preload/index.cjs'),
      sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false }
  })
  window = instance
  instance.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  instance.webContents.on('will-navigate', event => event.preventDefault())
  instance.webContents.on('will-attach-webview', event => event.preventDefault())
  instance.on('ready-to-show', () => instance.show())
  instance.on('close', event => {
    if (!quitting && preferences.get().keepRunning && tray) {
      event.preventDefault()
      instance.hide()
    }
  })
  instance.on('closed', () => { if (window === instance) window = null })
  void (devUrl ? instance.loadURL(devUrl) : instance.loadFile(rendererFile)).catch(() => {
    if (!instance.isDestroyed()) instance.destroy()
  })
}

function trayIcon() {
  const image = nativeImage.createFromPath(appIconPath())
  return image.resize({ width: 20, height: 20 })
}

function organizeTray(preferences: Preferences) {
  if (!preferences.get().keepRunning) {
    tray?.destroy()
    tray = null
  } else if (!tray) {
    try {
      const icon = trayIcon()
      if (icon.isEmpty()) return
      tray = new Tray(icon)
      tray.setToolTip('BestMe · scheduled job searches')
      tray.setContextMenu(Menu.buildFromTemplate([
        { label: 'Open BestMe', click: () => createWindow(preferences) },
        { label: 'Check scheduled searches', click: () => { void workflows?.tick().catch(() => undefined) } },
        { type: 'separator' }, { label: 'Quit BestMe', click: () => app.quit() }
      ]))
      tray.on('click', () => createWindow(preferences))
    } catch { /* Tray availability is platform-dependent. Closing the window will exit. */ }
  }
}

function register(store: Store, prefs: Preferences, workflow: Workflows) {
  function handle<K extends keyof BestMeApi>(method: K, handler: (...args: Parameters<BestMeApi[K]>) => unknown) {
    ipcMain.handle(channel(method), (event, ...args: Parameters<BestMeApi[K]>) => {
      if (!window || event.sender !== window.webContents || !event.senderFrame
        || event.senderFrame !== window.webContents.mainFrame || !isRenderer(event.senderFrame.url)) {
        throw new Error('BestMe rejected a request from an untrusted window.')
      }
      return handler(...args)
    })
  }
  const identifier = z.string().uuid()
  handle('getSettings', () => prefs.get())
  handle('saveSettings', input => {
    const result = prefs.save(settingsInputSchema.parse(input))
    organizeTray(prefs)
    void workflow.tick().catch(() => undefined)
    return result
  })
  handle('checkAi', () => {
    const { ai: config } = prefs.get()
    return ai.status(config, config.provider === 'local' || config.provider === 'copilot' ? undefined : prefs.key(config.provider))
  })
  handle('openCopilotLogin', () => openCopilotLogin())
  handle('checkBraveSearch', () => prefs.checkBraveSearch())
  handle('listResumes', () => store.listResumes())
  handle('saveResume', input => {
    const value = z.object({ resumeId: identifier.optional(), resume: resumeSchema }).parse(input)
    return store.saveResume(value.resume, value.resumeId)
  })
  handle('importResume', () => importResume())
  handle('exportResume', input => exportResume(resumeSchema.parse(input)))
  handle('saveTemplateSample', template => saveTemplateSample(z.enum(['classic', 'modern']).parse(template)))
  handle('suggestResume', input => workflow.suggest(resumeSchema.parse(input)))
  handle('importJob', url => importJob(z.string().trim().min(1).max(2048).parse(url)))
  handle('match', input => {
    const pastedJobSchema = jobSchema.extend({ url: z.literal(''), source: z.literal('manual') })
    const value = z.object({ resumeVersionId: identifier, job: z.union([jobSchema, pastedJobSchema]).optional(),
      description: z.string().trim().min(20).max(60_000).optional(), title: z.string().trim().max(250).optional()
    }).refine(request => Boolean(request.job || request.description), 'Enter a job URL or paste the job description.').parse(input)
    const pasted = value.description ?? ''
    const job: Job = value.job ? { ...value.job, official: false } : {
      id: createHash('sha256').update(`${value.title ?? ''}\n${pasted}`).digest('hex'),
      title: value.title || 'Pasted position', company: 'Unknown', location: '',
      description: pasted, url: '', source: 'manual'
    }
    const canonical = store.observe(job, 'manual', nowISO(), 'unverified')
    return workflow.match(value.resumeVersionId, canonical, 'manual')
  })
  handle('findLearning', async (input, city) => {
    const skill = z.string().trim().min(1).max(180).parse(input)
    const location = z.string().trim().max(100).optional().parse(city)
    const key = prefs.key('search')
    const [resources, extra] = await Promise.all([findLearning(skill, key), extraLearning(fetchPublic, skill, key, location)])
    return [...new Map([...extra, ...resources].map(resource => [resource.url, resource])).values()]
  })
  handle('listSources', () => store.sources(defaultSources))
  handle('saveSources', input => {
    const sources = z.array(sourceSchema).max(40).parse(input)
    if (new Set(sources.map(source => source.id)).size !== sources.length) throw new Error('Duplicate job source.')
    store.setPreference('sources', sources)
    return sources
  })
  handle('listSearches', () => store.listSearches())
  handle('saveSearch', input => store.saveSearch(searchInputSchema.parse(input)))
  handle('deleteSearch', id => store.deleteSearch(identifier.parse(id)))
  handle('runSearch', id => workflow.tick(identifier.parse(id)))
  handle('listArchive', () => store.archive())
  handle('getReports', () => store.reports())
  handle('refreshReport', () => workflow.report())
  handle('getGhost', id => workflow.ghost(identifier.parse(id)))
  handle('openExternal', input => {
    const url = new URL(z.string().max(2048).parse(input))
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) {
      throw new Error('Only public web links can be opened.')
    }
    return shell.openExternal(url.href)
  })
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  void app.whenReady().then(() => {
    session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
    session.defaultSession.setPermissionCheckHandler(() => false)
    if (!devUrl) {
      session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
        if (!isRenderer(details.url)) return callback({ responseHeaders: details.responseHeaders })
        callback({ responseHeaders: { ...details.responseHeaders, 'Content-Security-Policy': [
          "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; base-uri 'none'; frame-src 'none'; form-action 'none'"
        ] } })
      })
    }
    const store = new Store(join(app.getPath('userData'), 'bestme.sqlite'))
    const preferences = new Preferences(store)
    const workflow = new Workflows(store, preferences, ai, (job, score) => {
      if (!Notification.isSupported()) return
      const note = new Notification({ title: `BestMe · ${score}/100 match`, body: `${job.title} · ${job.company}` })
      note.on('click', () => createWindow(preferences))
      note.show()
    })
    workflows = workflow
    register(store, preferences, workflow)
    organizeTray(preferences)
    createWindow(preferences)
    app.on('activate', () => createWindow(preferences))
    app.on('second-instance', () => createWindow(preferences))
    workflow.start()
  }).catch((error: unknown) => {
    console.error('BestMe failed to start:', error)
    app.exit(1)
  })
}

app.on('window-all-closed', () => { if (!tray) app.quit() })
app.on('before-quit', () => {
  quitting = true
  workflows?.stop()
  void ai.close()
})
