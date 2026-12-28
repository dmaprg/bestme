import { useLanguage } from '../../i18n'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { jobPrefix, manualJobSchema, parseClipboardJob, type ClipboardJob, type Job, type LearningResource } from '../../../../core/jobs'
import type { MatchItem } from '../../../../core/matching'
import type { BestMeApi, HistoryRow, ManualMatchResult, MatchSession } from '../../../../shared/api'
import { History } from './History'
import { parseResumeText, withProfile, type Resume, type ResumeVersion } from '../../../../core/resume'
import { lookupLearning, safeUrl, type LearningState } from './learning'
import './matching.css'

type Props = {
  api: Pick<BestMeApi, 'getSettings' | 'readJobClipboard' | 'listResumes' | 'importJob' | 'match' | 'findLearning' | 'saveMatch' | 'draftMatch' | 'openMatch' | 'matchHistory' | 'deleteMatches'>
  onTransfer?: (resume: Resume) => void
  active?: boolean
  initialJob?: Job
  initialMatch?: ManualMatchResult
  initialResumeVersionId?: string
}

const statusLabels = {
  met: 'Supported',
  missing: 'Not evidenced',
  contradicted: 'Conflicting evidence'
} as const

function message(error: unknown, fallback: string) {
  return error instanceof Error && error.message.trim()
    ? error.message.replace(/^Error invoking remote method '[^']+': Error: /, '') : fallback
}

function displayDate(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.valueOf()) ? value : date.toLocaleDateString(undefined,
    /^\d{4}-\d{2}-\d{2}$/u.test(value) ? { timeZone: 'UTC' } : undefined)
}

function manualSource(value: string) {
  const link = safeUrl(value)
  if (!link) return
  const url = new URL(link)
  if (url.port) return
  if (/(^|\.)glassdoor\.(com|ca)$/i.test(url.hostname)) {
    return { site: 'Glassdoor', link, overview: /^\/Overview\//i.test(url.pathname) }
  }
  if (/(^|\.)linkedin\.com$/i.test(url.hostname)) {
    const id = /^\/jobs\/view\/(?:[^/]*-)?(\d+)\/?$/i.exec(url.pathname)?.[1]
    return { site: 'LinkedIn', link: id ? `https://www.linkedin.com/jobs/view/${id}/` : link }
  }
  const key = url.searchParams.get('jk')
  if (!/^(?:www\.|ca\.)?indeed\.(?:com|ca)$/i.test(url.hostname) || url.pathname !== '/viewjob'
    || !key || !/^[a-z0-9_-]{1,64}$/i.test(key)) return
  return { site: 'Indeed', link: `https://${url.hostname}/viewjob?jk=${key}` }
}

function Learning({ state, skill, search }: { state?: LearningState; skill: string; search: (city?: string) => void }) {
  const { t } = useLanguage()
  const [city, setCity] = useState('')
  return <div className="stack matching-learning">
    <label>{t("City for in-person training (optional)")}
      <input value={city} maxLength={100} placeholder={t("e.g. Toronto")} onChange={event => setCity(event.target.value)} />
    </label>
    <div className="actions">
      <button type="button" disabled={state?.status === 'loading'} onClick={() => search(city.trim() || undefined)}>
        {state?.status === 'loading' ? t("Finding resources…") : state ? t("Search again") : t("Find learning resources")}
      </button>
    </div>
    {state?.status === 'offline' && <div role="status">
      <p>{t("Online resources are unavailable. You can still start a practice plan for “")}{skill}”:</p>
      <ol>
        <li>{t("Write down one task from this job that uses the skill.")}</li>
        <li>{t("Use any documentation or training you already have to complete a small version of that task.")}</li>
        <li>{t("Record what you built, what you tested, and what you still need to learn.")}</li>
      </ol>
    </div>}
    {state?.status === 'ready' && <ul className="matching-learning-list" aria-label={t("Learning resources")}>
      {state.resources.map((resource, index) => {
        const href = safeUrl(resource.url)
        return <li key={`${resource.url}-${index}`}>
          <a href={href} target="_blank" rel="noopener noreferrer">{resource.title}</a>
          <div className="matching-meta">
            {[resource.provider, resource.kind, resource.price === 'unknown' ? t("Price unknown") : resource.price,
              resource.verification === 'curated' ? t("Curated") : t("Live check"),
              resource.checkedAt && `${t('Checked')} ${displayDate(resource.checkedAt)}`,
              resource.language !== 'unknown' && resource.language,
              resource.popularity].filter(Boolean).join(' · ')}
          </div>
          {resource.reason && <p>{resource.reason}</p>}
          {resource.quality && <small className="matching-meta">{resource.quality}</small>}
        </li>
      })}
    </ul>}
  </div>
}

function Evidence({ evidence }: { evidence: MatchItem['jobEvidence'] }) {
  const { t } = useLanguage()
  return <figure className="matching-evidence">
    <blockquote>{evidence.quote}</blockquote>
    <figcaption className="matching-meta">
      {evidence.origin === 'job' ? t("Job posting") : t("Resume")} · {evidence.path}
    </figcaption>
  </figure>
}

const ratingLabels = {
  experience: 'Relevant experience', technology: 'Technical and professional skills', impact: 'Delivery and outcomes',
  writing: 'English and professional writing', recruiter: 'Recruiter impression and profile fit'
}

function Review({ review }: { review: NonNullable<ManualMatchResult['review']> }) {
  const { t } = useLanguage()
  return <section className="panel stack match-review">
    <div className="matching-heading">
      <h2>{t('Overall resume fit')}</h2>
      <strong className="matching-score">{review.total}%</strong>
    </div>
    <p className="matching-meta">{t('Weighted fit is not a pass probability and does not override mandatory requirements.')}</p>
    <h3>{t('Mandatory requirements')}</h3>
    <p className="matching-description" dir="auto">{review.eligibility}</p>
    <table className="matching-breakdown">
      <thead><tr>{['Criterion', 'Raw score', 'Weight', 'Points'].map(key => <th key={key} scope="col">{t(key)}</th>)}</tr></thead>
      <tbody>{review.breakdown.map(item => <tr key={item.key}>
        <th scope="row">{t(ratingLabels[item.key])}</th><td>{item.score}/100</td><td>{item.weight}%</td><td>{item.points}</td>
      </tr>)}</tbody>
      <tfoot><tr><th scope="row" colSpan={2}>{t('Overall resume fit')}</th><td>100%</td><td>{review.total}%</td></tr></tfoot>
    </table>
    <h3>{t('Priority improvements')}</h3>
    <ol dir="auto">{review.priorities.map((action, index) => <li key={index}>{action}</li>)}</ol>
    <h3>{t('Target role profile')}</h3>
    <p className="matching-description" dir="auto">{review.employerNeeds}</p>
    <h3>{t('Candidate profile vs. role')}</h3>
    <p className="matching-description" dir="auto">{review.candidateProfile}</p>
    <h3>{t('ATS screening (not scored separately)')}</h3>
    <p className="matching-description" dir="auto">{review.ats}</p>
    {review.breakdown.map(rating => <div key={rating.key}>
      <h3>{t(ratingLabels[rating.key])} · <bdi dir="ltr">{rating.score} × {rating.weight}% = {rating.points}</bdi></h3>
      <p className="matching-description" dir="auto">{rating.reason}</p>
    </div>)}
    <p className="matching-meta">{t('Review prompt')}: <bdi>{review.promptPath}</bdi></p>
  </section>
}

function JobEditor({ job, onSave, cancel }: { job: Job; onSave: (job: Job) => void; cancel: () => void }) {
  const { t } = useLanguage()
  const [error, setError] = useState('')
  const fields = [
    ['title', 'Job title'], ['company', 'Company'], ['location', 'Location'],
    ['employmentType', 'Employment type'], ['workMode', 'Work mode']
  ] as const
  return <fieldset className="stack">
    <legend>{t('Edit as a manual copy')}</legend>
    <div className="fields">
      {fields.map(([key, label]) => <label key={key}>{t(label)}
        <input name={key} defaultValue={job[key]} />
      </label>)}
    </div>
    {job.salary && <div className="fields">
      <label>{t('Minimum pay')}<input type="number" min="0" step="any" name="min" defaultValue={job.salary.min} /></label>
      <label>{t('Maximum pay')}<input type="number" min="0" step="any" name="max" defaultValue={job.salary.max} /></label>
      <label>{t('Currency')}<select name="currency" defaultValue={job.salary.currency}><option>USD</option><option>CAD</option></select></label>
      <label>{t('Pay period')}<select name="unit" defaultValue={job.salary.unit}>
        <option value="year">{t('year')}</option><option value="hour">{t('hour')}</option>
      </select></label>
    </div>}
    <label>{t('Job description')}<textarea rows={12} name="description" defaultValue={job.description} /></label>
    {error && <p role="alert" className="error">{error}</p>}
    <div className="actions">
      <button type="button" onClick={event => {
        const data = new FormData(event.currentTarget.form!)
        const text = (key: string) => String(data.get(key) ?? '').trim()
        const copy = manualJobSchema.safeParse({
          id: 'edited', source: 'manual', url: '', title: text('title'), company: text('company'),
          description: text('description'), location: text('location'), employmentType: text('employmentType'),
          workMode: text('workMode'), salary: job.salary && {
            min: Number.parseFloat(text('min')), max: Number.parseFloat(text('max')), currency: text('currency'), unit: text('unit')
          }
        })
        if (!copy.success) return setError(t('Check the job title, company, description and pay range.'))
        onSave(copy.data)
      }}>{t('Save')}</button>
      <button type="button" onClick={cancel}>{t('Cancel')}</button>
    </div>
  </fieldset>
}

export function MatchingScreen({ api, onTransfer, active = true, initialJob, initialMatch, initialResumeVersionId }: Props) {
  const { t, language } = useLanguage()
  function aiError(detail: string) {
    if (detail.includes('HTTP 503')) return t('AI unavailable (HTTP 503). Retry later or select another model.')
    if (detail.startsWith('Unverified technologies: ')) {
      return `${t('Unverified technologies')}: ${detail.slice('Unverified technologies: '.length)}`
    }
    if (detail.startsWith('Empty review prompt: ')) return `${t('Review prompt')}: ${detail.slice('Empty review prompt: '.length)} — ${t('Empty file')}`
    return t(detail)
  }
  const canImportInitial = Boolean(initialJob?.url && safeUrl(initialJob.url))
  const [resumes, setResumes] = useState<ResumeVersion[]>([])
  const [resumeVersionId, setResumeVersionId] = useState(initialResumeVersionId ?? '')
  const [resumeError, setResumeError] = useState('')
  const [loadingResumes, setLoadingResumes] = useState(true)
  const [resumeAttempt, setResumeAttempt] = useState(0)
  const [mode, setMode] = useState<'url' | 'paste'>(!initialJob || canImportInitial ? 'url' : 'paste')
  const [url, setUrl] = useState(initialJob?.url ?? '')
  const manual = manualSource(url)
  const [job, setJob] = useState(initialJob)
  const [editing, setEditing] = useState(false)
  const [title, setTitle] = useState(canImportInitial ? '' : initialJob?.title ?? '')
  const [description, setDescription] = useState(canImportInitial ? '' : initialJob?.description ?? '')
  const [importing, setImporting] = useState(false)
  const [importError, setImportError] = useState('')
  const [matching, setMatching] = useState(false)
  const [matchError, setMatchError] = useState('')
  const [result, setResult] = useState(initialMatch)
  const [session, setSession] = useState<MatchSession>()
  const [history, setHistory] = useState<HistoryRow[]>([])
  const [dirty, setDirty] = useState(false)
  const [operation, setOperation] = useState<'save' | 'open' | 'draft' | 'delete'>()
  const [pending, setPending] = useState<() => void>()
  const [actionError, setActionError] = useState('')
  const [historyError, setHistoryError] = useState('')
  const [learning, setLearning] = useState<Record<string, LearningState>>({})
  const context = useRef(0)

  useEffect(() => {
    if (!active) return
    let live = true
    setLoadingResumes(true)
    setResumeError('')
    setHistoryError('')
    void api.matchHistory().then(rows => { if (live) setHistory(rows) },
      error => { if (live) setHistoryError(message(error, t('Could not load the job archive.'))) })
    void (async () => {
      try {
        const latest = [...await api.listResumes()].sort((a, b) =>
          b.createdAt.localeCompare(a.createdAt) || b.version - a.version)
        if (!live) return
        setResumes(latest)
        setResumeVersionId((current) => current || latest[0]?.id || '')
      } catch (error) {
        if (!live) return
        setResumes([])
        setResumeVersionId('')
        setResumeError(message(error, t("Could not load resume versions.")))
      } finally {
        if (live) setLoadingResumes(false)
      }
    })()
    return () => { live = false }
  }, [api, resumeAttempt, active])

  function reset(nextJob?: Job, match?: ManualMatchResult, version?: string) {
    context.current += 1
    const link = nextJob?.url && safeUrl(nextJob.url)
    setJob(nextJob)
    setEditing(false)
    setUrl(link || '')
    setMode(!nextJob || link ? 'url' : 'paste')
    setTitle(link || nextJob?.title === 'Pasted position' ? '' : nextJob?.title ?? '')
    setDescription(link ? '' : nextJob?.description ?? '')
    setResult(match)
    setSession(undefined)
    setDirty(false)
    setActionError('')
    setLearning({})
    if (version) setResumeVersionId(version)
    setImporting(false)
    setMatching(false)
    setImportError('')
    setMatchError('')
  }

  function beforeReplace(action: () => void) {
    if (dirty) setPending(() => action)
    else action()
  }

  useEffect(() => {
    if (initialJob) beforeReplace(() => reset(initialJob, initialMatch, initialResumeVersionId))
  }, [initialJob, initialMatch, initialResumeVersionId])

  async function save(next?: () => void) {
    if (!session) return
    setOperation('save')
    setActionError('')
    try {
      setHistory(await api.saveMatch(session.id, session.answers))
      setDirty(false)
      setPending(undefined)
      next?.()
    } catch (error) {
      setActionError(message(error, t('Could not save match.')))
    } finally { setOperation(undefined) }
  }

  async function openHistory(id: string) {
    setOperation('open')
    setActionError('')
    try {
      const saved = await api.openMatch(id)
      reset(saved.job, saved.result, saved.resumeVersionId)
      setSession(saved)
      window.scrollTo(0, 0)
    } catch (error) {
      setActionError(message(error, t('Could not load the job archive.')))
    } finally { setOperation(undefined) }
  }

  async function draft() {
    if (!session) return
    setActionError('')
    setOperation('draft')
    try {
      const output = await api.draftMatch(session.id, session.answers)
      setSession({ ...session, ...output })
      setDirty(true)
    } catch (error) {
      setActionError(aiError(message(error, t('Could not generate a draft.'))))
    } finally { setOperation(undefined) }
  }

  async function openInResumes() {
    if (!session?.draft || !onTransfer) return
    setOperation('open'); setActionError('')
    try {
      const content = session.generated ?? parseResumeText(session.draft)
      const resume = withProfile(content, (await api.getSettings()).personalProfile)
      beforeReplace(() => onTransfer(resume))
    } catch (error) { setActionError(String(error)) }
    finally { setOperation(undefined) }
  }

  async function deleteHistory(ids: string[]) {
    if (!window.confirm(t('Delete selected matches? This cannot be undone.'))) return
    setHistoryError('')
    setOperation('delete')
    try {
      setHistory(await api.deleteMatches(ids))
      if (session && ids.includes(session.id) && !dirty) reset()
    } catch (error) {
      setHistoryError(message(error, t('Could not delete matches.')))
    } finally { setOperation(undefined) }
  }

  const importPosting = async () => {
    setImportError('')
    const link = safeUrl(url.trim())
    if (!link) {
      setImportError(t("Enter a valid http or https job posting URL, or paste the description."))
      return
    }
    const requestContext = context.current
    setImporting(true)
    setResult(undefined)
    setSession(undefined)
    setJob(undefined)
    try {
      if (manual) {
        setImportError(manual.overview
          ? t('This is a company overview, not a job. Choose a specific role on the employer’s careers site.')
          : manual.site === 'Indeed'
            ? t('Indeed requires manual import in BestMe. Use the employer’s public job URL or open the posting and paste its description.')
            : t('BestMe cannot import from {site} directly. Use the employer’s job URL or open the posting and paste the description.').replace('{site}', manual.site))
        return
      }
      const imported = await api.importJob(link)
      if (requestContext === context.current) setJob(imported)
    } catch (error) {
      if (requestContext === context.current) {
        setImportError(message(error, t("Could not import that posting.")))
      }
    } finally {
      if (requestContext === context.current) setImporting(false)
    }
  }

  const runMatch = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (matching || importing || editing) return
    setMatchError('')
    if (!resumeVersionId) {
      setMatchError(t("Choose a saved resume version first."))
      return
    }
    if (mode === 'url' ? !job : !description.trim()) {
      setMatchError(mode === 'url' ? t("Import a job posting first.") : t("Paste a job description first."))
      return
    }

    const requestContext = ++context.current
    setMatching(true)
    setLearning({})
    try {
      const output = await api.match(mode === 'url'
        ? { resumeVersionId, job, language }
        : { resumeVersionId, description: description.trim(), title: title.trim() || undefined, language })
      if (requestContext === context.current) {
        setResult(output.result)
        setSession(output)
        setDirty(true)
        setActionError('')
      }
    } catch (error) {
      if (requestContext === context.current) setMatchError(aiError(message(error, t("Could not evaluate this match."))))
    } finally {
      if (requestContext === context.current) setMatching(false)
    }
  }

  const findLearning = async (itemId: string, skill: string, city?: string) => {
    const requestContext = context.current
    setLearning((current) => ({ ...current, [itemId]: { status: 'loading' } }))
    const next = await lookupLearning(skill, (query) => api.findLearning(query, city))
    if (requestContext === context.current) setLearning((current) => ({ ...current, [itemId]: next }))
  }

  const busy = loadingResumes || importing || matching || editing || !!operation
  const locked = dirty || matching || importing || !!operation
  const hasResume = resumes.some(version => version.id === resumeVersionId)
  const hasJob = mode === 'url' ? Boolean(job) : Boolean(description.trim())
  function acceptJob(data: ClipboardJob) {
    beforeReplace(() => {
      reset({ ...data, id: crypto.randomUUID(), source: 'manual',
        company: data.company || 'Unknown', location: data.location || '' })
      window.scrollTo(0, 0)
    })
  }
  useEffect(() => {
    if (!active || busy || pending) return
    function paste(event: ClipboardEvent) {
      const text = event.clipboardData?.getData('text/plain')
      if (event.defaultPrevented || !text?.startsWith(jobPrefix)) return
      event.preventDefault()
      try { acceptJob(parseClipboardJob(text)) }
      catch { setMatchError(t('Invalid job data on the clipboard.')) }
    }
    window.addEventListener('paste', paste)
    return () => window.removeEventListener('paste', paste)
  }, [active, busy, pending, dirty, language])

  const evaluate = <button className="primary" type="submit" disabled={busy || dirty || !hasResume || !hasJob}>
    {matching ? t("Evaluating…") : t("Evaluate match")}
  </button>

  return <section className="stack matching-screen" lang={language} dir={language === 'ar' ? 'rtl' : 'ltr'} aria-label={t("Resume matching")}>
    {pending && <dialog className="studio-dialog" ref={node => { if (node && !node.open) node.showModal() }}
      onCancel={() => setPending(undefined)}>
      <h2>{t('Save the current match first?')}</h2>
      {actionError && <p role="alert" className="error">{actionError}</p>}
      <div className="actions">
        <button type="button" className="primary" disabled={!!operation} onClick={() => void save(pending)}>{t('Save match')}</button>
        <button type="button" disabled={!!operation} onClick={() => { setPending(undefined); pending() }}>{t('Discard')}</button>
        <button type="button" disabled={!!operation} onClick={() => setPending(undefined)}>{t('Cancel')}</button>
      </div>
    </dialog>}
    <form className="panel stack match-form" onSubmit={(event) => {
      if (locked || !hasResume) event.preventDefault()
      else void runMatch(event)
    }} noValidate>
      <div className="actions">
        <h2>{t("Resume match")}</h2>
        <small>{t("Compare a saved resume version with a job posting and see the evidence behind the score.")}</small>
      </div>
      <div className="actions">
        <button type="button" disabled={busy} onClick={() => beforeReplace(() => reset())}>{t('New match')}</button>
        <button type="button" disabled={busy} onClick={async () => {
          setImporting(true)
          try { acceptJob(await api.readJobClipboard()) }
          catch { setMatchError(t('Invalid job data on the clipboard.')) }
          finally { setImporting(false) }
        }}>{t('Paste job')}</button>
        {session && <button type="button" className="primary" disabled={busy || !dirty} onClick={() => void save()}>
          {t(dirty ? 'Save match' : 'Match saved')}
        </button>}
      </div>
      <div className="fields">
        <label>
          {t("Resume version")}
          <select value={resumeVersionId} onChange={(event) => { setResumeVersionId(event.target.value); setResult(undefined); setSession(undefined) }}
            disabled={busy || dirty || resumes.length === 0}>
            {!hasResume && resumeVersionId && <option value={resumeVersionId} disabled>{t('Resume version unavailable')}</option>}
            {resumes.length === 0 && <option value="">{loadingResumes ? t("Loading…") : t("No saved versions")}</option>}
            {resumes.map((version) => <option value={version.id} key={version.id}>
              {version.displayName || version.resume.title.trim() || t("Untitled resume")} · v{version.version} · {displayDate(version.createdAt)}
            </option>)}
          </select>
        </label>
        <label>
          {t("Job source")}
          <select value={mode} disabled={locked || editing}
            onChange={(event) => {
              setMode(event.target.value === 'url' ? 'url' : 'paste')
              setImportError('')
              setResult(undefined)
              setSession(undefined)
            }}>
            <option value="paste">{t("Paste job description")}</option>
            <option value="url">{t("Import from URL")}</option>
          </select>
        </label>
      </div>
      {resumeError && <div className="actions">
        <p className="error" role="alert">{resumeError}</p>
        <button type="button" onClick={() => setResumeAttempt((count) => count + 1)}>{t("Retry resume list")}</button>
      </div>}
      {!loadingResumes && !resumeError && resumes.length === 0 && <p>{t("Save a resume version to start matching.")}</p>}

      {mode === 'url' ? <div className="stack">
        <div className="actions match-entry">
          <label>
            {t("Job posting URL")}
            <input type="url" value={url} placeholder="https://…" disabled={locked || editing}
              onChange={(event) => {
                const next = event.target.value
                setUrl(next)
                setResult(undefined)
                setSession(undefined)
                setImportError('')
                setJob(undefined)
              }} />
          </label>
          <button type="button" disabled={locked || editing || !url.trim()} onClick={() => void importPosting()}>
            {importing ? t("Importing…") : t("Import job")}
          </button>
          {evaluate}
        </div>
        {importError && <div className="actions">
          <p className="error" role="alert">{importError}</p>
          {manual && <a href={manual.link} target="_blank" rel="noopener noreferrer">{t('Open original')}</a>}
          <button type="button" disabled={busy} onClick={() => setMode('paste')}>{t("Paste job description")}</button>
        </div>}
        {job && editing && <JobEditor job={job} cancel={() => setEditing(false)} onSave={copy => {
          setJob(copy)
          setEditing(false)
          setResult(undefined)
          setSession(undefined)
        }} />}
        {job && !editing && <details open>
          <summary>{[job.title, job.company !== 'Unknown' && job.company, job.location].filter(Boolean).join(' · ')}</summary>
          <p className="matching-meta">{[job.employmentType, job.workMode,
            job.salary && `${job.salary.currency} ${job.salary.min.toLocaleString()}–${job.salary.max.toLocaleString()} / ${t(job.salary.unit)}`,
            job.source === 'manual' && t('Manual copy')].filter(Boolean).join(' · ')}</p>
          <div className="actions">
            {safeUrl(job.url || url) && <a href={job.url || url} target="_blank" rel="noopener noreferrer">{t("Open original")}</a>}
            <button type="button" disabled={busy || dirty} onClick={() => setEditing(true)}>{t("Edit")}</button>
          </div>
          <p className="matching-description">{job.description}</p>
        </details>}
      </div> : <div className="stack">
        <div className="actions match-entry">
          <label>
            {t("Job title (optional)")}
            <input value={title} maxLength={250} onChange={(event) => { setTitle(event.target.value); setResult(undefined); setSession(undefined) }} disabled={locked} />
          </label>
          {evaluate}
        </div>
        <label>
          {t("Job description")}
          <textarea value={description} maxLength={60000} onChange={(event) => { setDescription(event.target.value); setResult(undefined); setSession(undefined) }} rows={8}
            disabled={locked} />
        </label>
      </div>}
      {matching && <span role="status">{t("Extracting requirements and checking resume evidence…")}</span>}
      {matchError && <p className="error" role="alert">{matchError}</p>}
    </form>

    {result?.review && <Review review={result.review} />}
    {session && result?.review && <section className="panel stack">
      <h2>{t('Missing skills and experience')}</h2>
      <p>{t('Optional: add only verified facts. Answers go to your selected AI when you generate the draft. Your original score and resume stay unchanged.')}</p>
      {result.review.questions.map((question, index) => <label key={index} dir="auto">{question}
        <textarea dir="auto" value={session.answers[index]} disabled={busy} rows={2} maxLength={2000} onChange={event => {
          const answers = [...session.answers]
          answers[index] = event.target.value
          setSession({ ...session, answers, draft: undefined, generated: undefined })
          setDirty(true)
        }} />
      </label>)}
      <div className="actions">
        <button type="button" className="primary" disabled={busy || !hasResume} onClick={() => void draft()}>
          {t(operation === 'draft' ? 'Generating…' : session.draft ? 'Regenerate resume' : 'Generate resume')}
        </button>
        {session.draft && onTransfer && <button type="button" className="primary" disabled={busy}
          onClick={() => void openInResumes()}>{t('Open in Resumes')}</button>}
        {dirty && <button type="button" disabled={busy} onClick={() => void save()}>{t('Save match')}</button>}
      </div>
      {session.draft && <label>{t('Resume draft')}
        <textarea readOnly lang={session.generated?.language ?? 'en'} dir="auto" rows={18} value={session.draft} />
      </label>}
    </section>}
    {actionError && !pending && <p role="alert" className="error">{actionError}</p>}
    {result && 'reviewError' in result && result.reviewError && <p className="error" role="alert">
      {t('Only the evidence check is available.')} {aiError(result.reviewError)}</p>}
    {result && 'evidenceError' in result && <p className="error" role="alert">
      {t('Evidence check unavailable.')} {aiError(result.evidenceError)}</p>}
    {result && 'items' in result && <section className="panel stack evidence-report" aria-label={t("Match results")}>
      <div className="matching-heading">
        <div>
          <h2>{t("Match results")}</h2>
          {(result.review || result.reviewError) && <small>{t("Evidence score (separate from AI review)")}</small>}
          <p className="matching-meta">{t("Scoring rule:")} {result.ruleVersion}. {t('Required criteria carry more weight.')}</p>
        </div>
        {result.items.length > 0 && <strong className="matching-score" aria-label={t('Match score {score} out of 100').replace('{score}', String(result.score))}>
          {result.score}<span> / 100</span>
        </strong>}
      </div>
      {result.items.length === 0 ? <p>{t("No verifiable requirements were found in this job description.")}</p>
        : (['met', 'missing'] as const).map(group => {
          const items = result.items.filter(item => (item.status === 'met') === (group === 'met'))
          return <section className={`evidence-group ${group}`} key={group}>
            <div className="actions">
              <h3>{t(statusLabels[group])} ({items.length})</h3>
              {group === 'missing' && <small>{t('Missing evidence does not mean you lack the qualification.')}</small>}
            </div>
            <ol className="matching-results">
          {items.map((item) => {
            const suggestion = item.suggestion
            return <li key={item.id} className="matching-result stack">
              <div className="matching-heading">
                <Evidence evidence={item.jobEvidence} />
                <strong>
                  {item.status === 'contradicted' && <span className="error">{t(statusLabels.contradicted)} · </span>}
                  {item.priority === 'required' ? t("Required") : t("Preferred")} · {item.earnedWeight}/{item.weight} {t('weight')}
                </strong>
              </div>
              {item.resumeEvidence.map((evidence) => <Evidence key={`${evidence.path}-${evidence.quote}`} evidence={evidence} />)}
              {suggestion && <div className="stack">
                <p><strong>{suggestion.kind === 'learning' ? t("Learning") : t("Presentation")}:</strong> {t(
                  suggestion.kind === 'learning' ? 'If {skill} is a genuine gap, try a tutorial and a practice project.'
                    : item.status === 'met' ? 'Highlight your cited experience with {skill}.'
                      : 'If you meet {skill}, add a specific, truthful example.'
                ).replace('{skill}', () => suggestion.kind === 'learning' ? suggestion.skill : item.requirement)}</p>
                {suggestion.kind === 'learning' && <Learning state={learning[item.id]} skill={suggestion.skill}
                  search={city => void findLearning(item.id, suggestion.skill, city)} />}
              </div>}
            </li>
          })}
            </ol>
          </section>
        })}
    </section>}
    {historyError && <p className="error" role="alert">{historyError}</p>}
    <History rows={history} busy={busy} remove={deleteHistory} open={id => beforeReplace(() => void openHistory(id))} />
  </section>
}
