import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, nativeImage, Notification, session, shell, Tray } from 'electron'
import { randomUUID } from 'node:crypto'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { z } from 'zod'
import { jobSchema, manualJobSchema, parseClipboardJob, type Job } from '../core/jobs'
import { pdfTemplateSchema, resumeSchema, resumeTemplates } from '../core/resume'
import { revisionSchema } from '../core/resumeRevision'
import { extractTemplate } from './resume/pdfTemplate'
import { answersFromResume, personalProfileSchema, searchInputSchema, settingsInputSchema } from '../core/settings'
import { channel, type BestMeApi, type MatchSession } from '../shared/api'
import { AiService } from './ai'
import { openCopilotLogin } from './ai/copilot'
import { Store } from './database'
import { defaultSources, sourceSchema } from './jobs'
import { importPublicJob } from './jobs/discovery'
import { browsePosting } from './jobs/browser'
import { renderPosting } from './jobs/render'
import { fetchPublic } from './jobs/http'
import { verifyPosting } from './jobs/verification'
import { Preferences } from './preferences'
import { exportResume, exportWord, importResume, resumePdf } from './resume'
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

function installMenu() {
  const mac = process.platform === 'darwin'
  const menu = Menu.buildFromTemplate([
    ...(mac ? [{ role: 'appMenu' as const }] : []),
    { label: 'File', submenu: [
      { id: 'about-bestme', label: 'About', click: () => {
        window?.webContents.send('bestme:about', app.getVersion())
      } },
      { type: 'separator' },
      { role: mac ? 'close' : 'quit' }
    ] },
    { role: 'editMenu' }, { role: 'viewMenu' }, { role: 'windowMenu' }, { role: 'help' }
  ])
  Menu.setApplicationMenu(menu)
}

function createWindow(preferences: Preferences) {
  if (window) {
    window.show()
    window.focus()
    return
  }
  const instance = new BrowserWindow({
    width: 1300, height: 900, minWidth: 760, minHeight: 590, show: false,
    title: `BestMe [Private By Default - v${app.getVersion()}]`, backgroundColor: '#f5f4ed',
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
  handle('copyProfile', async input => {
    const profile = personalProfileSchema.parse(input)
    const latest = [...store.listResumes()].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.version - a.version)[0]
    const text = 'BestMe-Profile: ' + JSON.stringify({ ...profile, ...(latest && answersFromResume(latest.resume)) })
    await clipboard.writeText(text)
    if (await clipboard.readText() !== text) throw new Error('Could not copy profile.')
  })
  handle('readJobClipboard', async () => parseClipboardJob(await clipboard.readText()))
  handle('saveSettings', input => {
    const previous = prefs.get()
    const changes = settingsInputSchema.parse(input)
    const result = prefs.save(changes)
    const selected = result.aiProfiles?.selected[result.ai.provider]
    const connectionChanged = previous.ai.provider !== result.ai.provider || previous.ai.endpoint !== result.ai.endpoint
      || previous.ai.model !== result.ai.model || previous.aiProfiles?.selected[previous.ai.provider] !== selected
      || changes.apiKey !== undefined || (selected && changes.apiKeyUpdates?.[selected] !== undefined)
    if (connectionChanged) window?.webContents.send('bestme:settings-changed')
    organizeTray(prefs)
    if (connectionChanged || previous.ai.cloudBackground !== result.ai.cloudBackground || changes.searchKey !== undefined) {
      void workflow.tick().catch(() => undefined)
    }
    return result
  })
  handle('checkAi', () => {
    const { ai: config } = prefs.get()
    return ai.status(config, config.provider === 'local' || config.provider === 'copilot' ? undefined : prefs.key(config.provider))
  })
  handle('openCopilotLogin', () => openCopilotLogin())
  handle('checkBraveSearch', () => prefs.checkBraveSearch())
  handle('listResumes', () => store.listResumes())
  const photos = resumeSchema.shape.photo.unwrap().array().max(3)
  handle('listPhotos', () => photos.parse(store.preference('resumePhotos', [])))
  handle('savePhotos', input => {
    const value = photos.parse(input)
    store.setPreference('resumePhotos', value)
    return value
  })
  const listTemplates = () => pdfTemplateSchema.array().parse(store.preference('pdfTemplates', []))
  handle('listPdfTemplates', listTemplates)
  handle('importPdfTemplate', async () => {
    const choice = await dialog.showOpenDialog(window!, {
      properties: ['openFile'], filters: [{ name: 'PDF', extensions: ['pdf'] }]
    })
    if (choice.canceled || !choice.filePaths[0]) return null
    return extractTemplate(choice.filePaths[0])
  })
  handle('savePdfTemplate', input => {
    const item = pdfTemplateSchema.parse(input)
    const others = listTemplates().filter(other => other.layout.id !== item.layout.id)
    if ([...resumeTemplates, ...others].some(other => other.label.toLowerCase() === item.label.toLowerCase())) {
      throw new Error('This template name is already in use.')
    }
    const updated = [...others, item]
    store.setPreference('pdfTemplates', updated)
    return updated
  })
  handle('saveResume', input => {
    const value = z.object({ resumeId: identifier.optional(), resume: resumeSchema }).parse(input)
    return store.saveResume(value.resume, value.resumeId)
  })
  handle('importResume', () => importResume())
  handle('analyzeImport', text => workflow.analyzeImport(z.string().trim().min(1).max(80_000).parse(text)))
  handle('previewResume', input => resumePdf(resumeSchema.parse(input), prefs.get().paperSize, true, prefs.get().pageLayout))
  const importedTemplate = (id?: string) => id ? listTemplates().find(item => item.layout.id === id)?.label : undefined
  handle('exportResume', input => {
    const resume = resumeSchema.parse(input)
    return exportResume(resume, prefs.get().paperSize, prefs.get().pageLayout, importedTemplate(resume.pdfLayout?.id))
  })
  handle('exportWord', input => {
    const resume = resumeSchema.parse(input)
    return exportWord(resume, prefs.get().paperSize, prefs.get().pageLayout, importedTemplate(resume.pdfLayout?.id))
  })
  handle('renameResumeVersion', (id, name) => store.renameResumeVersion(identifier.parse(id), z.string().trim().min(1).max(100).parse(name)))
  handle('deleteResumeVersion', (id, searches) => store.deleteResumeVersion(identifier.parse(id), z.array(identifier).optional().parse(searches)))
  handle('suggestResume', input => workflow.suggest(resumeSchema.parse(input)))
  handle('reviseResume', input => workflow.reviseResume(revisionSchema.parse(input)))
  handle('suggestSkills', (title, language) => workflow.suggestSkills(
    z.string().trim().min(1).max(500).parse(title), resumeSchema.shape.language.parse(language)))
  handle('choosePromptFile', async () => {
    const choice = await dialog.showOpenDialog(window!, {
      properties: ['openFile'], filters: [{ name: 'Text', extensions: ['txt', 'md'] }, { name: '*', extensions: ['*'] }]
    })
    return choice.canceled ? null : choice.filePaths[0] ?? null
  })
  const browserLabels = z.object({
    hint: z.string().max(400), import: z.string().max(100), back: z.string().max(100), clear: z.string().max(100), failed: z.string().max(400)
  })
  handle('verifyPosting', (input, labels, visible) => {
    const text = browserLabels.parse(labels)
    return verifyPosting(fetchPublic, input, store.sources(defaultSources), prefs.key('search'),
      (url, user) => browsePosting(window!, url, text, user && visible === true ? 'visible' : 'hidden'))
  })
  handle('importJob', url => importPublicJob(fetchPublic, z.string().trim().min(1).max(2048).parse(url),
    false, undefined, renderPosting))
  handle('browseJob', (url, labels, mode) => browsePosting(window!, z.string().trim().min(1).max(2048).parse(url), browserLabels.parse(labels), z.enum(['hidden', 'visible', 'choose', 'signin']).parse(mode)))
  let currentMatch: MatchSession | undefined
  function activeMatch(id: string, answers: string[]) {
    if (!currentMatch || currentMatch.id !== identifier.parse(id)) throw new Error('Reopen the match before continuing.')
    const count = currentMatch.result.review?.questions.length ?? 0
    return { ...currentMatch, answers: z.array(z.string().max(2000)).length(count).parse(answers) }
  }
  handle('matchHistory', () => store.matchHistory())
  handle('deleteMatches', ids => {
    store.deleteMatches(identifier.array().min(1).parse(ids))
    return store.matchHistory()
  })
  handle('openMatch', id => {
    currentMatch = store.openMatch(identifier.parse(id))
    return currentMatch
  })
  handle('saveMatch', (id, answers) => {
    const match = activeMatch(id, answers)
    if (match.answers.some((answer, i) => answer !== currentMatch?.answers[i])) {
      delete match.draft
      delete match.generated
      delete match.notes
    }
    store.saveMatch(match)
    currentMatch = match
    return store.matchHistory()
  })
  handle('draftMatch', async (id, answers, choices) => {
    const match = activeMatch(id, answers)
    const output = await workflow.draft(match, match.answers, {
      // The portable program unpacks itself elsewhere, so use the folder the user started it from.
      base: process.env.PORTABLE_EXECUTABLE_DIR ?? dirname(app.getPath('exe')),
      choices: z.record(z.string().max(10), z.enum(['mine', 'builtin'])).optional().parse(choices)
    })
    if (currentMatch?.id !== match.id) throw new Error('The active match changed.')
    if ('conflicts' in output) return output
    currentMatch = { ...match, ...output }
    return output
  })
  handle('match', async input => {
    const value = z.object({ resumeVersionId: identifier, job: z.union([jobSchema, manualJobSchema]).optional(),
      description: z.string().trim().min(20).max(60_000).optional(), title: z.string().trim().max(250).optional(),
      deepReview: z.boolean().default(true), language: z.enum(['en','zh','es','ja','ar','fr','de']).default('en')
    }).refine(request => Boolean(request.job || request.description), 'Enter a job URL or paste the job description.').parse(input)
    const pasted = value.description ?? ''
    const job: Job = value.job ? { ...value.job, official: false } : {
      id: randomUUID(),
      title: value.title || 'Pasted position', company: 'Unknown', location: '',
      description: pasted, url: '', source: 'manual'
    }
    const language = prefs.get().matchLanguage ?? value.language
    const result = value.deepReview
      ? await workflow.review(value.resumeVersionId, job, join(app.getPath('home'), 'BestMe', 'prompts', 'resume-match.txt'), language)
      : await workflow.match(value.resumeVersionId, job, 'manual')
    currentMatch = { id: randomUUID(), resumeVersionId: value.resumeVersionId, job, result, language,
      answers: 'review' in result && result.review ? result.review.questions.map(() => '') : [] }
    return currentMatch
  })
  handle('selectSkills', input => workflow.selectSkills(z.object({
    title: z.string().trim().max(500), gaps: z.array(z.object({
      requirement: z.string().trim().min(1).max(4000), quote: z.string().max(8000), category: z.string().max(50)
    })).min(1).max(200)
  }).parse(input)))
  handle('planLearning', input => workflow.planLearning(z.object({
    requirement: z.string().trim().min(1).transform(text => text.slice(0, 1000)), mode: z.enum(['resources', 'training']),
    whole: z.boolean().optional(),
    context: z.string().trim().transform(text => text.slice(0, 600)).optional(),
    city: z.string().trim().max(100).optional(), language: resumeSchema.shape.language
  }).parse(input)))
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
    installMenu()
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
