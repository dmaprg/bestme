import { useLanguage } from '../../i18n'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { Job, LearningResource } from '../../../../core/jobs'
import type { MatchItem, MatchResult } from '../../../../core/matching'
import type { ResumeVersion } from '../../../../core/resume'
import { lookupLearning, safeUrl, type LearningState } from './learning'
import './matching.css'

type Props = {
  api: {
    listResumes(): Promise<ResumeVersion[]>
    importJob(url: string): Promise<Job>
    match(input: { resumeVersionId: string; job?: Job; description?: string; title?: string }): Promise<MatchResult>
    findLearning(skill: string, trainingCity?: string): Promise<LearningResource[]>
  }
  initialJob?: Job
  initialMatch?: MatchResult
  initialResumeVersionId?: string
}

const statusLabels = {
  met: 'Supported',
  missing: 'Not evidenced',
  contradicted: 'Conflicting evidence'
} as const

function message(error: unknown, fallback: string) {
  return error instanceof Error && error.message.trim() ? error.message : fallback
}

function displayDate(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.valueOf()) ? value : date.toLocaleDateString(undefined,
    /^\d{4}-\d{2}-\d{2}$/u.test(value) ? { timeZone: 'UTC' } : undefined)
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

export function MatchingScreen({ api, initialJob, initialMatch, initialResumeVersionId }: Props) {
  const { t, language } = useLanguage()
  const canImportInitial = Boolean(initialJob?.url && safeUrl(initialJob.url))
  const [resumes, setResumes] = useState<ResumeVersion[]>([])
  const [resumeVersionId, setResumeVersionId] = useState(initialResumeVersionId ?? '')
  const [resumeError, setResumeError] = useState('')
  const [loadingResumes, setLoadingResumes] = useState(true)
  const [resumeAttempt, setResumeAttempt] = useState(0)
  const [mode, setMode] = useState<'url' | 'paste'>(canImportInitial ? 'url' : 'paste')
  const [url, setUrl] = useState(initialJob?.url ?? '')
  const [job, setJob] = useState(initialJob)
  const [title, setTitle] = useState(canImportInitial ? '' : initialJob?.title ?? '')
  const [description, setDescription] = useState(canImportInitial ? '' : initialJob?.description ?? '')
  const [importing, setImporting] = useState(false)
  const [importError, setImportError] = useState('')
  const [matching, setMatching] = useState(false)
  const [matchError, setMatchError] = useState('')
  const [result, setResult] = useState(initialMatch)
  const [learning, setLearning] = useState<Record<string, LearningState>>({})
  const context = useRef(0)

  useEffect(() => {
    let active = true
    setLoadingResumes(true)
    setResumeError('')
    void (async () => {
      try {
        const latest = [...await api.listResumes()].sort((a, b) =>
          b.createdAt.localeCompare(a.createdAt) || b.version - a.version)
        if (!active) return
        setResumes(latest)
        setResumeVersionId((current) => latest.some((version) => version.id === current) ? current : latest[0]?.id ?? '')
      } catch (error) {
        if (!active) return
        setResumes([])
        setResumeVersionId('')
        setResumeError(message(error, t("Could not load resume versions.")))
      } finally {
        if (active) setLoadingResumes(false)
      }
    })()
    return () => { active = false }
  }, [api, resumeAttempt])

  useEffect(() => {
    context.current += 1
    setJob(initialJob)
    setUrl(initialJob?.url ?? '')
    setMode(canImportInitial ? 'url' : 'paste')
    if (initialJob && !canImportInitial) {
      setTitle(initialJob.title)
      setDescription(initialJob.description)
    }
    setResult(initialMatch)
    if (initialResumeVersionId) setResumeVersionId(initialResumeVersionId)
    setImporting(false)
    setMatching(false)
    setImportError('')
    setMatchError('')
    setLearning({})
    return () => { context.current += 1 }
  }, [canImportInitial, initialJob, initialMatch, initialResumeVersionId])

  const importPosting = async () => {
    setImportError('')
    const link = safeUrl(url.trim())
    if (!link) {
      setImportError(t("Enter a valid http or https job posting URL, or paste the description."))
      return
    }
    const requestContext = context.current
    setImporting(true)
    try {
      const imported = await api.importJob(link)
      if (requestContext === context.current) setJob(imported)
    } catch (error) {
      if (requestContext === context.current) {
        setImportError(`${message(error, t("Could not import that posting."))} ${t('You can paste the description instead.')}`)
      }
    } finally {
      if (requestContext === context.current) setImporting(false)
    }
  }

  const runMatch = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (matching || importing) return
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
    setResult(undefined)
    setLearning({})
    try {
      const output = await api.match(mode === 'url'
        ? { resumeVersionId, job }
        : { resumeVersionId, description: description.trim(), title: title.trim() || undefined })
      if (requestContext === context.current) setResult(output)
    } catch (error) {
      if (requestContext === context.current) setMatchError(message(error, t("Could not evaluate this match.")))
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

  const busy = loadingResumes || importing || matching
  const hasJob = mode === 'url' ? Boolean(job) : Boolean(description.trim())

  return <section className="stack matching-screen" lang={language} dir={language === 'ar' ? 'rtl' : 'ltr'} aria-label={t("Resume matching")}>
    <form className="panel stack" onSubmit={(event) => void runMatch(event)} noValidate>
      <div>
        <h2>{t("Resume match")}</h2>
        <p>{t("Compare a saved resume version with a job posting and see the evidence behind the score.")}</p>
      </div>
      <div className="fields">
        <label>
          {t("Resume version")}
          <select value={resumeVersionId} onChange={(event) => setResumeVersionId(event.target.value)}
            disabled={busy || resumes.length === 0}>
            {resumes.length === 0 && <option value="">{loadingResumes ? t("Loading…") : t("No saved versions")}</option>}
            {resumes.map((version) => <option value={version.id} key={version.id}>
              {version.displayName || version.resume.title.trim() || t("Untitled resume")} · v{version.version} · {displayDate(version.createdAt)}
            </option>)}
          </select>
        </label>
        <label>
          {t("Job source")}
          <select value={mode} disabled={importing || matching}
            onChange={(event) => setMode(event.target.value === 'url' ? 'url' : 'paste')}>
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
        <div className="fields">
          <label>
            {t("Job posting URL")}
            <input type="url" value={url} placeholder="https://…" disabled={importing || matching}
              onChange={(event) => {
                const next = event.target.value
                setUrl(next)
                setImportError('')
                setJob(undefined)
              }} />
          </label>
        </div>
        <div className="actions">
          <button type="button" disabled={importing || matching || !url.trim()} onClick={() => void importPosting()}>
            {importing ? t("Importing…") : t("Import job")}
          </button>
        </div>
        {importError && <p className="error" role="alert">{importError}</p>}
        {job && <details>
          <summary>{[job.title, job.company, job.location].filter(Boolean).join(' · ')}</summary>
          <p className="matching-description">{job.description}</p>
        </details>}
      </div> : <div className="stack">
        <label>
          {t("Job title (optional)")}
          <input value={title} onChange={(event) => setTitle(event.target.value)} disabled={matching} />
        </label>
        <label>
          {t("Job description")}
          <textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={8}
            disabled={matching} />
        </label>
      </div>}
      <div className="actions">
        <button className="primary" type="submit" disabled={busy || !resumeVersionId || !hasJob}>
          {matching ? t("Evaluating…") : t("Evaluate match")}
        </button>
        {matching && <span role="status">{t("Extracting requirements and checking resume evidence…")}</span>}
      </div>
      {matchError && <p className="error" role="alert">{matchError}</p>}
    </form>

    {result && <section className="panel stack" aria-label={t("Match results")}>
      <div className="matching-heading">
        <div>
          <h2>{t("Match results")}</h2>
          <p className="matching-meta">{t("Scoring rule:")} {result.ruleVersion}. {t('Required criteria carry more weight.')}</p>
        </div>
        {result.items.length > 0 && <strong className="matching-score" aria-label={t('Match score {score} out of 100').replace('{score}', String(result.score))}>
          {result.score}<span> / 100</span>
        </strong>}
      </div>
      {result.items.length === 0 ? <p>{t("No verifiable requirements were found in this job description.")}</p>
        : <ol className="matching-results">
          {result.items.map((item) => {
            const suggestion = item.suggestion
            return <li key={item.id} className="matching-result stack">
              <div className="matching-heading">
                <h3>{t(statusLabels[item.status])}</h3>
                <span className="matching-meta">
                  {item.priority === 'required' ? t("Required") : t("Preferred")} · {item.earnedWeight}/{item.weight} {t('weight')}
                </span>
              </div>
              <Evidence evidence={item.jobEvidence} />
              <p>{item.reason}</p>
              {item.resumeEvidence.map((evidence) => <Evidence key={`${evidence.path}-${evidence.quote}`} evidence={evidence} />)}
              {suggestion && <div className="stack">
                <p><strong>{suggestion.kind === 'learning' ? t("Learning") : t("Presentation")}:</strong> {suggestion.text}</p>
                {suggestion.kind === 'learning' && <Learning state={learning[item.id]} skill={suggestion.skill}
                  search={city => void findLearning(item.id, suggestion.skill, city)} />}
              </div>}
            </li>
          })}
        </ol>}
    </section>}
  </section>
}
