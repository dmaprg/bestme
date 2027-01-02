import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useLanguage } from '../../i18n'
import type { LearningGap, LearningPlan, LearningRequest, SkillSelection } from '../../../../core/jobs'
import type { ManualMatchResult } from '../../../../shared/api'
import type { BestMeApi } from '../../../../shared/api'
import { safeUrl } from './learning'
import { ProgressStars } from './ProgressStars'
import { useCollapse } from './Collapse'
import './learn.css'

export type LearningGoals = { id: string; title: string; gaps: LearningGap[] }
type Mode = LearningRequest['mode']
type State = 'loading' | { error: string } | LearningPlan

export function learningGoals(result: ManualMatchResult, title: string): LearningGoals {
  const gaps = new Map<string, LearningGap>()
  for (const item of 'items' in result ? result.items : []) {
    if (item.status === 'met') continue
    const requirement = item.requirement.trim()
    const quote = item.jobEvidence.quote
    if (requirement) gaps.set(`${requirement} ${quote}`.toLowerCase(), { requirement, quote, category: item.category })
  }
  return { id: crypto.randomUUID(), title, gaps: [...gaps.values()] }
}

function searchLinks(mode: Mode, skill: string, city: string) {
  const query = (text: string) => encodeURIComponent(text.replace(/\s+/g, ' ').trim().slice(0, 150))
  return mode === 'resources' ? [
    ['YouTube', `https://www.youtube.com/results?search_query=${query(`${skill} tutorial`)}`],
    ['Coursera', `https://www.coursera.org/search?query=${query(skill)}`],
    ['Google', `https://www.google.com/search?q=${query(`best ${skill} tutorial`)}`]
  ] : [
    ['Google', `https://www.google.com/search?q=${query(`${skill} training course ${city || 'online'}`)}`],
    ['Meetup', `https://www.meetup.com/find/?keywords=${query(skill)}`],
    ['Eventbrite', `https://www.eventbrite.com/d/online/${query(`${skill} training`)}/`]
  ]
}

function Results({ state, mode, skill, city }: { state: State; mode: Mode; skill: string; city: string }) {
  const { t } = useLanguage()
  if (state === 'loading') return <p role="status" className="ai-progress">{t('AI is searching and checking links')}<ProgressStars /></p>
  const plan = 'error' in state ? undefined : state
  const resources = plan?.resources.filter(resource => safeUrl(resource.url)) ?? []
  return <div className="learn-results">
    <strong>{t(mode === 'resources' ? 'Learning resources' : 'Training')}</strong>
    {'error' in state && <p className="error" role="alert">{state.error}</p>}
    {plan && resources.length > 0 && !plan.evaluated && <p>{t('Links checked, but not evaluated by AI.')} {plan.note && t(plan.note)}</p>}
    {resources.length > 0 && <ul>{resources.map(resource => <li key={resource.url}>
      <a href={safeUrl(resource.url)} target="_blank" rel="noopener noreferrer">{resource.title}</a>
      <small>{[resource.provider, t(resource.kind), resource.price === 'unknown' ? t('Price unknown') : t(resource.price),
        resource.sourceDate?.slice(0, 10), resource.popularity].filter(Boolean).join(' · ')}</small>
      {resource.reason && <span dir="auto">{resource.reason}</span>}
      {resource.quality && mode === 'training' && <small>{t(resource.quality)}</small>}
    </li>)}</ul>}
    {plan && !resources.length && <>
      <p>{t(plan.evaluated ? 'AI did not rate any checked page as excellent.' : 'No suitable page could be verified.')} {plan.note && t(plan.note)}</p>
      {mode === 'resources' && <ol>
        <li>{t('Write down one task from this job that uses the skill.')}</li>
        <li>{t('Use any documentation or training you already have to complete a small version of that task.')}</li>
        <li>{t('Record what you built, what you tested, and what you still need to learn.')}</li>
      </ol>}
    </>}
    <small>{t('Search yourself (not evaluated)')}: {searchLinks(mode, plan?.topic ?? skill, city).map(([name, href], index) =>
      <span key={name}>{index > 0 && ' · '}<a href={href} target="_blank" rel="noopener noreferrer">{name}</a></span>)}</small>
  </div>
}

/** A skill can be reduced to its title once it has results. */
function Goal({ whole, heading, results, children }: { whole: boolean; heading: ReactNode; results: ReactNode[]; children: ReactNode }) {
  const section = useCollapse()
  const found = results.some(Boolean)
  return <li className={`${whole ? 'unsplit' : ''}${found ? section.className : ''}`}>
    <div className="section-head">{heading}{found && section.toggle}</div>
    {children}
    {results}
  </li>
}

export function LearnScreen({ api, active, goals, openMatch }: {
  api: Pick<BestMeApi, 'planLearning' | 'selectSkills' | 'getSettings'>; active: boolean; goals?: LearningGoals; openMatch: () => void
}) {
  const { t, language } = useLanguage()
  const [selection, setSelection] = useState<SkillSelection>()
  const items = [
    ...(selection?.skills ?? []).map(({ name, index }) => ({ id: name, skill: name, quote: goals?.gaps[index]?.quote ?? '', whole: false })),
    // Long requirements are also offered unsplit, for training that covers the overall need.
    ...(selection?.whole ?? []).flatMap(index => goals?.gaps[index] ? [{ id: `whole:${index}`, skill: goals.gaps[index].requirement, quote: '', whole: true }] : [])
  ]
  const [failure, setFailure] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [states, setStates] = useState<Record<string, State>>({})
  const [busy, setBusy] = useState<Mode>()
  const [city, setCity] = useState<string>()
  const run = useRef(0)

  useEffect(() => {
    run.current++
    setSelection(undefined)
    setFailure('')
    setSelected([])
    setStates({})
    setBusy(undefined)
    if (!goals?.gaps.length) return
    let live = true
    api.selectSkills({ title: goals.title, gaps: goals.gaps }).then(next => {
      if (!live) return
      setSelection(next)
      setSelected(next.skills.map(skill => skill.name))
    }, error => { if (live) setFailure(String(error)) })
    return () => { live = false }
  }, [api, goals])
  useEffect(() => {
    if (!active || city !== undefined) return
    api.getSettings().then(({ personalProfile: profile }) =>
      setCity(current => current ?? [profile?.city, profile?.state].filter(Boolean).join(', ')), () => undefined)
  }, [api, active, city])

  async function search(mode: Mode) {
    const current = ++run.current
    const queue = items.filter(item => selected.includes(item.id) && (mode === 'training' || !item.whole))
    const update = (id: string, state: State) => {
      if (current === run.current) setStates(previous => ({ ...previous, [`${mode}:${id}`]: state }))
    }
    setBusy(mode)
    for (const item of queue) update(item.id, 'loading')
    async function worker() {
      for (let item = queue.shift(); item && current === run.current; item = queue.shift()) {
        try {
          update(item.id, await api.planLearning({ requirement: item.skill, context: item.quote || undefined, mode, whole: item.whole || undefined, language, city: mode === 'training' ? city?.trim() || undefined : undefined }))
        } catch (error) {
          update(item.id, { error: String(error instanceof Error ? error.message : error).replace(/^Error invoking remote method '[^']+': (?:\w*Error: )?/, '') })
        }
      }
    }
    await Promise.all([worker(), worker()])
    if (current === run.current) setBusy(undefined)
  }

  if (!goals) return <section className="panel stack">
    <p>{t('Evaluate a match first, then click “Improve with learning and practice” below Not evidenced.')}</p>
    <div className="actions"><button type="button" onClick={openMatch}>{t('Match a role')}</button></div>
  </section>
  return <section className="panel stack learn-screen">
    <div>
      <h2>{t('Skills to improve')} · {goals.title}</h2>
      <small>{t('These requirements were not evidenced in your resume. Clear any that you already have. Only the job title, requirement text and training city are sent to AI and search.')}</small>
    </div>
    {selection && !selection.evaluated && <p>{t('AI was unavailable, so skills were chosen by local rules.')} {selection.note && t(selection.note)}</p>}
    {!goals.gaps.length ? <p>{t('This match has no unsupported requirements.')}</p>
      : failure ? <p className="error" role="alert">{failure}</p>
      : !selection ? <p role="status" className="ai-progress">{t('AI is choosing the skills worth learning')}<ProgressStars /></p>
      : !items.length ? <p>{t('None of the unsupported requirements is a skill you can study.')}</p> : <>
      <div className="actions">
        <label className="check"><input type="checkbox" checked={selected.length === items.length} disabled={!!busy}
          ref={box => { if (box) box.indeterminate = selected.length > 0 && selected.length < items.length }}
          onChange={event => setSelected(event.target.checked ? items.map(item => item.id) : [])} />{t('Select all')}</label>
        <button type="button" className="primary" disabled={!!busy || !items.some(item => !item.whole && selected.includes(item.id))} onClick={() => void search('resources')}>
          {t('Find Learning resources')}</button>
        <button type="button" className="primary" disabled={!!busy || !selected.length} onClick={() => void search('training')}>
          {t('Comprehensive training')}</button>
        <label className="learn-city">{t('City for in-person training (optional)')}
          <input value={city ?? ''} maxLength={100} placeholder={t('e.g. Toronto')} disabled={!!busy} onChange={event => setCity(event.target.value)} /></label>
      </div>
      <ul className="learn-goals">{items.map(item => <Goal key={item.id} whole={item.whole}
        results={(['resources', 'training'] as const).map(mode => states[`${mode}:${item.id}`] &&
          <Results key={mode} state={states[`${mode}:${item.id}`]} mode={mode} skill={item.skill} city={city?.trim() ?? ''} />)}
        heading={<label className="check"><input type="checkbox" checked={selected.includes(item.id)} disabled={!!busy}
          onChange={event => setSelected(event.target.checked ? [...selected, item.id] : selected.filter(id => id !== item.id))} />
          <strong dir="auto">{item.skill}{item.whole && ` ${t('[Not split]')}`}</strong></label>}>
        {item.whole && <small>{t('Original requirement. Select it to search with Comprehensive training only.')}</small>}
        {item.quote && item.quote !== item.skill && <small dir="auto">{item.quote}</small>}
      </Goal>)}</ul>
    </>}
  </section>
}
