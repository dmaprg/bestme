import { lazy, StrictMode, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import interfaceIcon from '../../../resources/BestMe-interface.png'
import type { Job } from '../../core/jobs'
import type { MatchResult } from '../../core/matching'
import { activeAiProfile, providerNames, type AiStatus, type Settings } from '../../core/settings'
import { defaultVisibility, type BestMeApi, type ViewItem } from '../../shared/api'
import { ResumeScreen } from './features/resume'
import './styles.css'

const MatchingScreen = lazy(() => import('./features/matching').then(module => ({ default: module.MatchingScreen })))
const SearchScreen = lazy(() => import('./search').then(module => ({ default: module.SearchScreen })))
const InsightsScreen = lazy(() => import('./features/insights').then(module => ({ default: module.InsightsScreen })))
const SettingsScreen = lazy(() => import('./settings').then(module => ({ default: module.SettingsScreen })))

declare global {
  interface Window { bestme: BestMeApi }
}

const navigation = [
  { id: 'resume', label: 'Resumes', glyph: '▤', kicker: '01 / BUILD', description: 'Build your story', title: 'Resume studio', subtitle: 'Create a resume from scratch or refine what you already have.' },
  { id: 'match', label: 'Match a role', glyph: '◎', kicker: '02 / IMPROVE', description: 'Know where you stand', title: 'Role matching', subtitle: 'Compare your resume with a real posting and see the evidence behind the score.' },
  { id: 'search', label: 'Job Monitor', glyph: '⌕', kicker: '03 / DISCOVER', description: 'Find your next move', title: 'Job Monitor', subtitle: 'Set a search, keep a record of what you find, and hear about the roles that fit.' },
  { id: 'insights', label: 'Market insights', glyph: '▥', kicker: '04 / UNDERSTAND', description: 'Read the signals', title: 'Market insights', subtitle: 'Explore hiring, posted pay, and skills across the jobs BestMe has observed.' },
  { id: 'settings', label: 'Settings', glyph: '⚙', kicker: 'PREFERENCES', description: 'Make it yours', title: 'Settings', subtitle: 'Choose your AI provider, search access, and background behavior.' }
] as const
const templatePaneId = 'resume-template-pane'
type Page = (typeof navigation)[number]['id']

function App() {
  const [page, setPage] = useState<Page>('resume')
  const [review, setReview] = useState<{ job: Job; match?: MatchResult; resumeVersionId?: string }>()
  const [settings, setSettings] = useState<Settings>()
  const [settingsError, setSettingsError] = useState('')
  const [visibility, setVisibility] = useState(defaultVisibility)
  const [viewError, setViewError] = useState('')
  const [status, setStatus] = useState<AiStatus>()
  const [checking, setChecking] = useState(false)
  const [changingModel, setChangingModel] = useState(false)
  const [modelError, setModelError] = useState('')
  const pendingCheck = useRef<Promise<AiStatus> | undefined>(undefined)
  const workspace = useRef<HTMLElement>(null)
  const api = window.bestme
  const view = navigation.find(item => item.id === page)!
  const profile = settings && activeAiProfile(settings)
  const refreshAi = useCallback((reset = false): Promise<AiStatus> => {
    if (!reset && pendingCheck.current) return pendingCheck.current
    if (reset) setStatus(undefined)
    setChecking(true)
    const request = api.checkAi().catch(() => ({
      connected: false, models: [], detail: 'Could not check the AI connection. Verify the saved credentials in Settings.'
    }))
    pendingCheck.current = request
    void request.then(result => {
      if (pendingCheck.current !== request) return
      pendingCheck.current = undefined
      setStatus(result); setChecking(false)
    })
    return request
  }, [api])
  const onSaved = useCallback((saved: Settings) => {
    setSettings(saved)
    setModelError('')
    return refreshAi(true)
  }, [refreshAi])
  useEffect(() => {
    let active = true
    let menuUpdated = false
    let idle: number | undefined
    const unsubscribe = api.onViewVisibilityChanged(visible => { menuUpdated = true; setVisibility(visible) })
    void api.getViewVisibility().then(visible => { if (active && !menuUpdated) setVisibility(visible) }).catch(() => undefined)
    void api.getSettings().then(saved => {
      if (!active) return
      setSettings(saved)
      idle = window.requestIdleCallback(() => { if (!pendingCheck.current) void refreshAi() }, { timeout: 500 })
    })
      .catch(() => { if (active) setSettingsError('Unable to load saved settings.') })
    return () => { active = false; unsubscribe(); if (idle !== undefined) window.cancelIdleCallback(idle) }
  }, [api, refreshAi])
  useEffect(() => {
    if (!visibility.statusBar || !profile) return
    const timer = window.setInterval(() => { if (!document.hidden) void refreshAi() }, 180_000)
    return () => window.clearInterval(timer)
  }, [visibility.statusBar, profile?.id, refreshAi])
  function changeVisibility(item: ViewItem, visible: boolean) {
    setViewError('')
    void api.setViewVisibility(item, visible).catch(() => setViewError('Could not update the view. Please try again.'))
  }
  useEffect(() => { workspace.current?.scrollTo(0, 0) }, [page])
  useEffect(() => {
    function handleLink(event: MouseEvent) {
      if (!(event.target instanceof Element)) return
      const link = event.target.closest<HTMLAnchorElement>('a[href]')
      if (!link || link.getAttribute('href')?.startsWith('#') || !/^https?:/.test(link.href)) return
      event.preventDefault()
      void api.openExternal(link.href).catch(() => undefined)
    }
    document.addEventListener('click', handleLink, true)
    return () => document.removeEventListener('click', handleLink, true)
  }, [api])
  async function selectModel(model: string) {
    if (!profile || !model || model === profile.model) return
    setChangingModel(true); setModelError('')
    try { setSettings(await api.selectAiModel({ profileId: profile.id, model })) }
    catch { setModelError('Could not save this model. Try again or open Settings.') }
    finally { setChangingModel(false) }
  }
  const models = status?.models ?? []
  const currentModel = profile?.model ?? ''
  const connectionText = checking ? 'Checking…' : status?.connected ? 'Connected' : status || settingsError ? 'Not connected' : 'Checking…'
  const connectionState = checking ? 'checking' : status?.connected ? 'connected' : status || settingsError ? 'disconnected' : 'checking'
  return <div className={`app-shell${visibility.sidebar ? '' : ' app-shell-sidebar-hidden'}`}>
    <aside className="sidebar" id="workspace-navigation" hidden={!visibility.sidebar}>
      <div className="brand"><img className="brand-mark" src={interfaceIcon} width={41} height={41} alt="" />
        <div><strong>BestMe</strong><small>CAREER WORKSPACE</small></div>
      </div>
      <div className="nav-label">WORKSPACE</div>
      <nav aria-label="Workspace">
        {navigation.map(item => <button key={item.id} className={page === item.id ? 'nav-item selected' : 'nav-item'}
          aria-current={page === item.id ? 'page' : undefined}
          onClick={() => { if (item.id === 'match') setReview(undefined); setPage(item.id) }}>
          <span aria-hidden="true" className="nav-icon">{item.glyph}</span><span>{item.label}</span>
        </button>)}
      </nav>
      <div className="sidebar-footer"><small>Resume and history stored on this device</small></div>
    </aside>
    <main className="workspace" ref={workspace}>
      <header className="workspace-header">
        <div className="workspace-topline">
          <div className="overline"><span />{view.kicker}</div>
          <div className="workspace-pane-actions">
            <button type="button" aria-expanded={visibility.sidebar} aria-controls="workspace-navigation"
              onClick={() => changeVisibility('sidebar', !visibility.sidebar)}>
              {visibility.sidebar ? 'Hide navigation' : 'Show navigation'}
            </button>
            {page === 'resume' && <button type="button" aria-expanded={visibility.templates} aria-controls={templatePaneId}
              onClick={() => changeVisibility('templates', !visibility.templates)}>
              {visibility.templates ? 'Hide template pane' : 'Show template pane'}
            </button>}
          </div>
        </div>
        <h1>{view.title}</h1>
        <p>{view.subtitle}</p>
      </header>
      {viewError && <p className="error" role="alert">{viewError}</p>}
      {page === 'resume' && <ResumeScreen api={api} templatesVisible={visibility.templates} templatePaneId={templatePaneId}
        onTemplatesVisible={visible => changeVisibility('templates', visible)} />}
      <Suspense fallback={<p role="status">Loading workspace…</p>}>
      {page === 'match' && <MatchingScreen api={api} initialJob={review?.job} initialMatch={review?.match}
        initialResumeVersionId={review?.resumeVersionId} />}
      {page === 'search' && <SearchScreen api={api} onReview={(job, match, resumeVersionId) => {
        setReview({ job, match, resumeVersionId }); setPage('match')
      }} />}
      {page === 'insights' && <InsightsScreen api={api} />}
      {page === 'settings' && (settings ? <SettingsScreen api={api} savedSettings={settings} onSaved={onSaved} />
        : <p role={settingsError ? 'alert' : 'status'}>{settingsError || 'Loading settings…'}</p>)}
      </Suspense>
    </main>
    {visibility.statusBar && <footer className="ai-status-bar" aria-label="Status bar">
      <div className="ai-connection-status" role="status" title={status?.detail ?? settingsError}>
        <strong className="ai-connection-name" title={profile ? `${profile.name} · ${providerNames[profile.provider]}` : undefined}>
          {profile?.name ?? 'AI'}
        </strong>
        <span className={`connection-indicator ${connectionState}`}><i aria-hidden="true" />{connectionText}</span>
      </div>
      <label className="status-model">AI model
        <select value={currentModel} disabled={!models.length || checking || changingModel} onChange={event => void selectModel(event.target.value)}>
          {!currentModel && <option value="">{models.length ? 'Select a model' : 'No models available'}</option>}
          {currentModel && !models.includes(currentModel) && <option value={currentModel}>{currentModel}</option>}
          {models.map(model => <option value={model} key={model}>{model}</option>)}
        </select>
      </label>
      <button type="button" disabled={!profile || checking} onClick={() => void refreshAi()}>Check connection</button>
      {modelError && <small className="model-error" role="alert">{modelError}</small>}
    </footer>}
  </div>
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
