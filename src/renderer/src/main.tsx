import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import interfaceIcon from '../../../resources/BestMe-interface.png'
import type { Job } from '../../core/jobs'
import type { MatchResult } from '../../core/matching'
import type { BestMeApi } from '../../shared/api'
import { InsightsScreen } from './features/insights'
import { MatchingScreen } from './features/matching'
import { ResumeScreen } from './features/resume'
import { SearchScreen } from './search'
import { SettingsScreen } from './settings'
import './styles.css'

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
type Page = (typeof navigation)[number]['id']

function App() {
  const [page, setPage] = useState<Page>('resume')
  const [review, setReview] = useState<{ job: Job; match?: MatchResult; resumeVersionId?: string }>()
  const [aiName, setAiName] = useState('Local workspace')
  const api = window.bestme
  const view = navigation.find(item => item.id === page)!
  useEffect(() => {
    api.getSettings().then(({ ai }) => setAiName(ai.provider === 'local' ? 'Local workspace' : `${ai.provider} · configured`))
      .catch(() => undefined)
  }, [api, page])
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
  return <div className="app-shell">
    <aside className="sidebar">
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
      <div className="sidebar-footer">
        <span className="status-dot" />
        <div>{aiName}<small>Resume and history stored on this device</small></div>
      </div>
    </aside>
    <main className="workspace">
      <header className="workspace-header">
        <div className="overline"><span />{view.kicker}</div>
        <div className="heading-row"><h1>{view.title}</h1><span className="header-chip">PRIVATE BY DEFAULT</span></div>
        <p>{view.subtitle}</p>
      </header>
      {page === 'resume' && <ResumeScreen api={api} />}
      {page === 'match' && <MatchingScreen api={api} initialJob={review?.job} initialMatch={review?.match}
        initialResumeVersionId={review?.resumeVersionId} />}
      {page === 'search' && <SearchScreen api={api} onReview={(job, match, resumeVersionId) => {
        setReview({ job, match, resumeVersionId }); setPage('match')
      }} />}
      {page === 'insights' && <InsightsScreen api={api} />}
      {page === 'settings' && <SettingsScreen api={api} />}
    </main>
  </div>
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
