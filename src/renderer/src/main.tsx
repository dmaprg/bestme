import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import interfaceIcon from '../../../resources/BestMe-interface.png'
import appIcon from '../../../resources/icon.png'
import { releasedAt } from '../../../package.json'
import type { Job } from '../../core/jobs'
import type { MatchResult } from '../../core/matching'
import type { BestMeApi } from '../../shared/api'
import { InsightsScreen } from './features/insights'
import { MatchingScreen } from './features/matching'
import { LearnScreen, type LearningGoals } from './features/matching/LearnScreen'
import { ResumeScreen } from './features/resume'
import type { Resume } from '../../core/resume'
import { SearchScreen } from './search'
import { SettingsScreen } from './settings'
import './styles.css'
import { LanguageProvider, useLanguage, type Language } from './i18n'

declare global {
  interface Window { bestme: BestMeApi }
}

const radar = <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
  <path d="M19.8 7.5A9 9 0 1 1 16.5 4.2" /><path d="M15.9 9.8A4.5 4.5 0 1 1 14.2 8.1" /><path d="M12 12 19 5" />
  <circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none" /><circle cx="7.8" cy="7.4" r="1.3" fill="currentColor" stroke="none" />
</svg>
const trend = <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
  <path d="M3 17.5 9 11l4 4 8-8.5" /><path d="M15.5 6H21v5.5" />
</svg>

const navigation = [
  { id: 'resume', label: 'Resumes', glyph: '▤', kicker: '01 / BUILD', description: 'Build your story', title: 'Resume studio', subtitle: 'Create a resume from scratch or refine what you already have.' },
  { id: 'match', label: 'Match a role', glyph: '◎', kicker: '02 / IMPROVE', description: 'Know where you stand', title: 'Role matching', subtitle: 'Match your resume with a real job, extend your ability and capacity to gain your best job' },
  { id: 'learn', label: 'Learn to Improve', glyph: '★', kicker: '03 / LEARN', description: 'Close the gaps', title: 'Learn to Improve', subtitle: 'Turn missing requirements into learning, practice and training.' },
  { id: 'search', label: 'Job Monitor', glyph: radar, kicker: '04 / DISCOVER', description: 'Find your next move', title: 'Job Monitor', subtitle: 'Set a search, keep a record of what you find, and hear about the roles that fit.' },
  { id: 'insights', label: 'Market insights', glyph: trend, kicker: '05 / UNDERSTAND', description: 'Read the signals', title: 'Market insights', subtitle: 'Explore hiring, posted pay, and skills across the jobs BestMe has observed.' },
  { id: 'settings', label: 'Settings', glyph: '⚙', kicker: 'PREFERENCES', description: 'Make it yours', title: 'Settings', subtitle: 'Set up your profile and photos, and choose your AI provider, search access, and background behavior.' }
] as const
type Page = (typeof navigation)[number]['id']

const encouragements: Record<Language, string[]> = {
  zh: [
  '今天我的状态很好，学东西也特别快！',
  '我值得一份能发挥自己长处的工作。',
  '今天写好一段经历，就是向理想的工作迈进一步。',
  '我可以从容地说出自己的优势，也可以坦然地继续学习。',
  '每一次尝试，都让我更清楚自己想去哪里。',
  '我有能力找到适合我的工作，今天就从一件小事开始！'
  ],
  en: ['One small step today brings me closer to the work I want.', 'I can put my strengths into words.', 'I learn something from every attempt.'],
  es: ['Hoy doy un paso hacia el trabajo que quiero.', 'Sé expresar mis fortalezas.', 'Aprendo de cada intento.'],
  ja: ['今日の一歩が理想の仕事につながる。', '自分の強みを自分の言葉で伝えられる。', '挑戦するたびに、新しいことを学べる。'],
  ar: ['كل خطوة اليوم تقرّبني من العمل الذي أريده.', 'أستطيع التعبير عن نقاط قوتي بثقة.', 'أتعلّم من كل محاولة.'],
  fr: ['Chaque petit pas me rapproche du métier que je souhaite exercer.', 'Je sais mettre mes atouts en valeur.', 'Chaque tentative m’apprend quelque chose.'],
  de: ['Jeder kleine Schritt bringt mich meinem Wunschberuf näher.', 'Ich kann meine Stärken klar benennen.', 'Mit jedem Versuch lerne ich dazu.']
}
const draw = Math.random()
const releaseDate = new Date(releasedAt)
const releaseStamp = releaseDate.toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' })
  + ' ' + releaseDate.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' })

function AiBar() {
  const { t } = useLanguage()
  const [name, setName] = useState('')
  const [connected, setConnected] = useState<boolean>()
  const [detail, setDetail] = useState('')
  useEffect(() => {
    let generation = 0
    let timer: number
    async function refresh() {
      const current = ++generation
      window.clearTimeout(timer)
      try {
        const { ai } = await window.bestme.getSettings()
        if (generation !== current) return
        setName([ai.provider, ai.model].filter(Boolean).join(' · '))
        const status = await window.bestme.checkAi()
        if (generation !== current) return
        setConnected(status.connected && status.selectedModelAvailable !== false)
        setDetail(status.detail)
      } catch (error) {
        if (generation !== current) return
        setConnected(false)
        setDetail(String(error))
      } finally {
        if (generation === current) timer = window.setTimeout(refresh, 120000)
      }
    }
    function changed() {
      setConnected(undefined)
      setDetail('')
      void refresh()
    }
    timer = window.setTimeout(refresh, 0)
    window.addEventListener('bestme:settings-changed', changed)
    return () => {
      generation++
      window.clearTimeout(timer)
      window.removeEventListener('bestme:settings-changed', changed)
    }
  }, [])
  return <footer className="ai-bar" role="status" aria-label={t('AI status')} title={detail}>
    <bdi>AI · {name}</bdi>
    <strong data-connected={String(connected)}>● {t(connected === undefined ? 'Checking' : connected ? 'Connected' : 'Disconnected')}</strong>
  </footer>
}

function App() {
  const { language, t } = useLanguage()
  const greeting = encouragements[language][Math.floor(draw * encouragements[language].length)]
  const [page, setPage] = useState<Page>('resume')
  const [settingsDirty, setSettingsDirty] = useState(false)
  const [destination, setDestination] = useState<Page>()
  const [incoming, setIncoming] = useState<Resume>()
  const [goals, setGoals] = useState<LearningGoals>()
  const [navigationVisible, setNavigationVisible] = useState(true)
  const [templatesVisible, setTemplatesVisible] = useState(true)
  const [review, setReview] = useState<{ job: Job; match?: MatchResult; resumeVersionId?: string }>()
  const [aboutVersion, setAboutVersion] = useState('')
  useEffect(() => {
    function openAbout(event: Event) {
      if (event instanceof CustomEvent && typeof event.detail === 'string') setAboutVersion(event.detail)
    }
    window.addEventListener('bestme:about', openAbout)
    return () => window.removeEventListener('bestme:about', openAbout)
  }, [])
  const api = window.bestme
  const view = navigation.find(item => item.id === page)!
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
  return <div className={navigationVisible ? 'app-shell' : 'app-shell navigation-hidden'}>
    {aboutVersion && <dialog className="studio-dialog about" aria-label="About BestMe"
      ref={node => { if (node && !node.open) node.showModal() }} onClose={() => setAboutVersion('')}>
      <img src={appIcon} width="68" height="68" alt="" />
      <h2>BestMe</h2>
      <div>{t('Version')} {aboutVersion} <time dir="ltr" dateTime={releasedAt}>[{releaseStamp}]</time></div>
      <p><strong>{greeting}</strong></p>
      <form method="dialog"><button className="primary">OK</button></form>
    </dialog>}
    <aside className="sidebar" id="workspace-navigation" hidden={!navigationVisible}>
      <div className="brand"><img className="brand-mark" src={interfaceIcon} width={41} height={41} alt="" />
        <div><strong>BestMe</strong><small>{t('CAREER WORKSPACE')}</small></div>
      </div>
      <div className="nav-label">{t('WORKSPACE')}</div>
      <nav aria-label="Workspace">
        {navigation.map(item => <button key={item.id} className={page === item.id ? 'nav-item selected' : 'nav-item'}
          aria-current={page === item.id ? 'page' : undefined}
          onClick={() => {
            if (item.id === page) return
            if (page === 'settings' && settingsDirty) setDestination(item.id)
            else setPage(item.id)
          }}>
          <span aria-hidden="true" className="nav-icon">{item.glyph}</span><span>{t(item.label)}</span>
        </button>)}
      </nav>
      <div className="sidebar-footer">
        <small>{t('Resume and history stored on this device')}</small>
      </div>
    </aside>
    <main className="workspace">
      <header className="workspace-header">
        <div className="overline"><span />{t(view.kicker)}</div>
        <div className="heading-row">
          <h1>{t(view.title)}</h1>
          {page === 'settings' && <button form="settings-form" type="submit" className="primary">{t('Save settings')}</button>}
          {page === 'resume' && <div className="studio-controls">
            <button type="button" aria-controls="workspace-navigation" aria-expanded={navigationVisible}
              onClick={() => setNavigationVisible(!navigationVisible)}>{t(navigationVisible ? 'Hide Navigation' : 'Show Navigation')}</button>
            <button type="button" aria-controls="template-gallery" aria-expanded={templatesVisible}
              onClick={() => setTemplatesVisible(!templatesVisible)}>{t(templatesVisible ? 'Hide Templates' : 'Show Templates')}</button>
          </div>}
        </div>
        {page === 'resume' ? <p className="studio-greeting"><strong>{greeting}</strong></p> : <p>{page === 'match' ? <strong>{t(view.subtitle)}</strong> : t(view.subtitle)}</p>}
      </header>
      <ResumeScreen api={api} active={page === 'resume'} templatesVisible={page === 'resume' && templatesVisible}
        incoming={incoming} clearIncoming={() => setIncoming(undefined)} />
      <div hidden={page !== 'match'}>
        <MatchingScreen api={api} active={page === 'match'} initialJob={review?.job} initialMatch={review?.match}
          initialResumeVersionId={review?.resumeVersionId} onImprove={next => {
            setGoals(next); setPage('learn'); window.scrollTo(0, 0)
          }} onTransfer={resume => {
            setIncoming(resume); setPage('resume'); window.scrollTo(0, 0)
          }} />
      </div>
      <div hidden={page !== 'learn'}>
        <LearnScreen api={api} active={page === 'learn'} goals={goals} openMatch={() => setPage('match')} />
      </div>
      {page === 'search' && <SearchScreen api={api} onReview={(job, match, resumeVersionId) => {
        setReview({ job, match, resumeVersionId }); setPage('match')
      }} />}
      {page === 'insights' && <InsightsScreen api={api} />}
      {page === 'settings' && <SettingsScreen api={api} onDirtyChange={setSettingsDirty}
        onLeave={destination ? () => {
          setSettingsDirty(false); setPage(destination); setDestination(undefined)
        } : undefined} cancelLeave={() => setDestination(undefined)} />}
    </main>
    <AiBar />
  </div>
}

createRoot(document.getElementById('root')!).render(<StrictMode><LanguageProvider><App /></LanguageProvider></StrictMode>)
