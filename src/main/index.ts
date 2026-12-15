import { app, BrowserWindow, ipcMain, Menu, nativeImage, Notification, session, shell, Tray } from 'electron'
import type { MenuItemConstructorOptions } from 'electron'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { z } from 'zod'
import { jobSchema, type Job } from '../core/jobs'
import { localModelSchema } from '../core/ollama'
import { resumeSchema, resumeSuggestionSchema, templateKeySchema, templateSampleSchema } from '../core/resume'
import { templateNameSchema } from '../core/resume-designs'
import { isManagedLocal, modelSelectionSchema, searchInputSchema, settingsInputSchema } from '../core/settings'
import { channel, viewItems, viewVisibilityEvent, type BestMeApi, type ViewItem, type ViewVisibility } from '../shared/api'
import { showAbout } from './about'
import { AiService } from './ai'
import { openCopilotLogin } from './ai/copilot'
import { OllamaRuntime } from './ai/ollama'
import { nowISO, Store } from './database'
import { defaultSources, findLearning, importJob, sourceSchema } from './jobs'
import { fetchPublic } from './jobs/http'
import { extraLearning } from './jobs/learning-extra'
import { Preferences } from './preferences'
import { exportResume, importResume, importTemplate, saveTemplateSample } from './resume'
import { addTemplate, deleteTemplate, listTemplates } from './resume/template-catalog'
import { Workflows } from './workflows'

app.setName('BestMe')
if (process.platform === 'win32') app.setAppUserModelId('com.bestme.desktop')

const rendererFile = join(import.meta.dirname, '../renderer/index.html')
const devUrl = !app.isPackaged ? process.env.ELECTRON_RENDERER_URL : undefined
let window: BrowserWindow | null = null
let tray: Tray | null = null
let quitting = false
let workflows: Workflows | undefined
let ollama: OllamaRuntime | undefined
const ai = new AiService()
const viewMenuItems: Record<ViewItem, { id: string; label: string }> = {
  sidebar: { id: 'navigation-pane', label: 'Navigation Pane' },
  templates: { id: 'template-pane', label: 'Resume Template Pane' },
  statusBar: { id: 'status-bar', label: 'Status Bar' }
}

function getViewVisibility(store: Store): ViewVisibility {
  return {
    sidebar: store.preference('view:sidebar', true),
    templates: store.preference('view:templates', true),
    statusBar: store.preference('view:statusBar', true)
  }
}

function setViewVisibility(store: Store, item: ViewItem, visible: boolean) {
  store.setPreference(`view:${item}`, visible)
  const menuItem = Menu.getApplicationMenu()?.getMenuItemById(viewMenuItems[item].id)
  if (menuItem) menuItem.checked = visible
  if (window && !window.isDestroyed()) window.webContents.send(viewVisibilityEvent, getViewVisibility(store))
}

function installMenu(store: Store) {
  const mac = process.platform === 'darwin'
  const openAbout = () => {
    const parent = window && !window.isDestroyed() ? window : null
    if (parent && !parent.isVisible()) parent.show()
    showAbout(parent, appIconPath())
  }
  const visibility = getViewVisibility(store)
  const template: MenuItemConstructorOptions[] = [
    ...(mac ? [{ label: app.name, submenu: [
      { label: 'About BestMe', click: openAbout }, { type: 'separator' }, { role: 'services' },
      { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' },
      { type: 'separator' }, { role: 'quit' }
    ] } satisfies MenuItemConstructorOptions] : []),
    { label: 'File', submenu: [
      { id: 'about-bestme', label: 'About', click: openAbout },
      { type: 'separator' }, { role: mac ? 'close' : 'quit' }
    ] },
    { role: 'editMenu' },
    { label: 'View', submenu: [
      ...viewItems.map(key => ({
        ...viewMenuItems[key], type: 'checkbox' as const, checked: visibility[key],
        click: (item: Electron.MenuItem) => setViewVisibility(store, key, item.checked)
      })),
      { type: 'separator' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'togglefullscreen' }
    ] },
    { role: 'windowMenu' }
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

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

function showMainWindow(instance: BrowserWindow) {
  if (instance.isMinimized()) instance.restore()
  instance.show()
  instance.focus()
}

function createWindow(preferences: Preferences) {
  if (window) {
    showMainWindow(window)
    return
  }
  const instance = new BrowserWindow({
    width: 1300, height: 900, minWidth: 760, minHeight: 590, show: false,
    title: 'BestMe   [PRIVATE BY DEFAULT]', backgroundColor: '#f5f4ed',
    icon: appIconPath(),
    webPreferences: { preload: join(import.meta.dirname, '../preload/index.cjs'),
      sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false }
  })
  window = instance
  instance.on('page-title-updated', event => event.preventDefault())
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

function register(store: Store, prefs: Preferences, workflow: Workflows, localAi: OllamaRuntime) {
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
  handle('getViewVisibility', () => getViewVisibility(store))
  handle('setViewVisibility', (item, visible) => setViewVisibility(store, z.enum(viewItems).parse(item), z.boolean().parse(visible)))
  handle('selectAiModel', input => prefs.selectAiModel(modelSelectionSchema.parse(input)))
  handle('saveSettings', input => {
    const result = prefs.save(settingsInputSchema.parse(input))
    organizeTray(prefs)
    void workflow.tick().catch(() => undefined)
    return result
  })
  handle('checkAi', async () => {
    const { ai: config } = prefs.get()
    if (isManagedLocal(config)) {
      try { await localAi.ensureRunning() } catch (error) {
        return { connected: false, models: [], detail: error instanceof Error ? error.message : 'Could not start Ollama.' }
      }
    }
    return ai.status(config, config.provider === 'local' || config.provider === 'copilot' ? undefined : prefs.key(config.provider))
  })
  handle('getLocalAiStatus', () => localAi.status())
  handle('prepareLocalModel', model => localAi.prepare(localModelSchema.parse(model)))
  handle('openCopilotLogin', () => openCopilotLogin())
  handle('checkBraveSearch', () => prefs.checkBraveSearch())
  handle('listResumes', () => store.listResumes())
  handle('saveResume', input => {
    const value = z.object({ resumeId: identifier.optional(), resume: resumeSchema }).parse(input)
    return store.saveResume(value.resume, value.resumeId)
  })
  handle('importResume', () => importResume())
  handle('exportResume', input => exportResume(resumeSchema.parse(input)))
  handle('saveTemplateSample', template => saveTemplateSample(templateSampleSchema.parse(template)))
  handle('listTemplates', () => listTemplates(store))
  handle('importTemplate', async input => {
    const template = await importTemplate(templateNameSchema.parse(input))
    return template ? addTemplate(store, template) : null
  })
  handle('deleteTemplate', id => deleteTemplate(store, templateKeySchema.parse(id)))
  handle('suggestResume', input => workflow.suggest(resumeSuggestionSchema.parse(input)))
  handle('suggestSkills', input => workflow.suggestSkills(resumeSuggestionSchema.parse(input)))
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
  // A repeat launch can arrive before initialization has completed. In that case
  // the initial launch already opens a window; otherwise bring it to the front.
  let preferences: Preferences | undefined
  app.on('second-instance', () => { if (!quitting && preferences) createWindow(preferences) })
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
    ollama = new OllamaRuntime(app.getPath('userData'))
    const prefs = new Preferences(store)
    preferences = prefs
    const workflow = new Workflows(store, prefs, ai, (job, score) => {
      if (!Notification.isSupported()) return
      const note = new Notification({ title: `BestMe · ${score}/100 match`, body: `${job.title} · ${job.company}` })
      note.on('click', () => createWindow(prefs))
      note.show()
    })
    workflows = workflow
    register(store, prefs, workflow, ollama)
    installMenu(store)
    organizeTray(prefs)
    createWindow(prefs)
    app.on('activate', () => createWindow(prefs))
    // Let the first window paint before the first scheduled scan, which may
    // synchronously read and summarize a large local archive.
    const localAi = ollama
    window?.once('ready-to-show', () => {
      if (quitting) return
      if (isManagedLocal(prefs.get().ai)) {
        void localAi.ensureRunning().catch(() => undefined).finally(() => { if (!quitting) workflow.start() })
      } else workflow.start()
    })
  }).catch((error: unknown) => {
    console.error('BestMe failed to start:', error)
    app.exit(1)
  })
}

app.on('window-all-closed', () => { if (!tray) app.quit() })
app.on('before-quit', () => {
  quitting = true
  workflows?.stop()
  ollama?.close()
  void ai.close()
})
