import { useLanguage } from '../../i18n'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { manualJobSchema, type Job, type LearningResource } from '../../../../core/jobs'
import type { MatchItem } from '../../../../core/matching'
import type { BestMeApi, ManualMatchResult } from '../../../../shared/api'
import type { ResumeVersion } from '../../../../core/resume'
import { lookupLearning, safeUrl, type LearningState } from './learning'
import './matching.css'

type Props = {
  api: {
    listResumes(): Promise<ResumeVersion[]>
    importJob(url: string): Promise<Job>
    match: BestMeApi['match']
    findLearning(skill: string, trainingCity?: string): Promise<LearningResource[]>
  }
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

function Review({ review }: { review: NonNullable<ManualMatchResult['review']> }) {
  return <section className="panel stack" lang="zh" dir="ltr">
    <div className="matching-heading">
      <h2>原简历综合匹配度</h2>
      <strong className="matching-score">{review.total}%</strong>
    </div>
    <p className="matching-meta">五项原始分分别乘以权重后相加。此分数不代表初筛通过率，也不能抵消硬性条件冲突。</p>
    <h3>硬性门槛核查</h3>
    <p className="matching-description">{review.eligibility}</p>
    <table className="matching-breakdown">
      <thead><tr><th scope="col">评估项</th><th scope="col">原始分</th><th scope="col">权重</th><th scope="col">加权得分</th></tr></thead>
      <tbody>{review.breakdown.map(item => <tr key={item.key}>
        <th scope="row">{item.label}</th><td>{item.score}/100</td><td>{item.weight}%</td><td>{item.points}</td>
      </tr>)}</tbody>
      <tfoot><tr><th scope="row" colSpan={2}>综合匹配度</th><td>100%</td><td>{review.total}%</td></tr></tfoot>
    </table>
    <h3>优先修改建议</h3>
    <ol>{review.priorities.map((action, index) => <li key={index}>{action}</li>)}</ol>
    <h3>目标岗位画像</h3>
    <p className="matching-description">{review.employerNeeds}</p>
    <h3>简历画像与岗位对照</h3>
    <p className="matching-description">{review.candidateProfile}</p>
    <h3>ATS 初筛诊断（不单独计分）</h3>
    <p className="matching-description">{review.ats}</p>
    {review.breakdown.map(rating => <div key={rating.key}>
      <h3>{rating.label} · {rating.score} × {rating.weight}% = {rating.points} 分</h3>
      <p className="matching-description">{rating.reason}</p>
    </div>)}
    {review.questions.length > 0 && <div>
      <h3>待确认事项</h3>
      <p>如果属实，请在简历中补充具体经历，保存新版本后重新评估。</p>
      <ul>{review.questions.map((question, index) => <li key={index}>{question}</li>)}</ul>
    </div>}
    <h3>英文简历草稿</h3>
    <p>请逐项核实技能与成果，补回联系方式后再投递。草稿不会覆盖原简历，也不会自动保存。</p>
    <textarea readOnly lang="en" rows={18} aria-label="英文简历草稿" value={review.draft} />
    <p className="matching-meta">个性化提示词：{review.promptPath}。保存修改后，下一次深度评估即生效。</p>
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

export function MatchingScreen({ api, initialJob, initialMatch, initialResumeVersionId }: Props) {
  const { t, language } = useLanguage()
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
  const [deepReview, setDeepReview] = useState(true)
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
    setEditing(false)
    setUrl(initialJob?.url ?? '')
    setMode(!initialJob || canImportInitial ? 'url' : 'paste')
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
    setResult(undefined)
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
    setResult(undefined)
    setLearning({})
    try {
      const output = await api.match(mode === 'url'
        ? { resumeVersionId, job, deepReview }
        : { resumeVersionId, description: description.trim(), title: title.trim() || undefined, deepReview })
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

  const busy = loadingResumes || importing || matching || editing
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
          <select value={mode} disabled={importing || matching || editing}
            onChange={(event) => {
              setMode(event.target.value === 'url' ? 'url' : 'paste')
              setImportError('')
              setResult(undefined)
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
        <div className="fields">
          <label>
            {t("Job posting URL")}
            <input type="url" value={url} placeholder="https://…" disabled={importing || matching || editing}
              onChange={(event) => {
                const next = event.target.value
                setUrl(next)
                setResult(undefined)
                setImportError('')
                setJob(undefined)
              }} />
          </label>
        </div>
        <div className="actions">
          <button type="button" disabled={importing || matching || editing || !url.trim()} onClick={() => void importPosting()}>
            {importing ? t("Importing…") : t("Import job")}
          </button>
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
        }} />}
        {job && !editing && <details open>
          <summary>{[job.title, job.company, job.location].filter(Boolean).join(' · ')}</summary>
          <p className="matching-meta">{[job.employmentType, job.workMode,
            job.salary && `${job.salary.currency} ${job.salary.min.toLocaleString()}–${job.salary.max.toLocaleString()} / ${t(job.salary.unit)}`,
            job.source === 'manual' && t('Manual copy')].filter(Boolean).join(' · ')}</p>
          <div className="actions">
            {safeUrl(job.url || url) && <a href={job.url || url} target="_blank" rel="noopener noreferrer">{t("Open original")}</a>}
            <button type="button" disabled={busy} onClick={() => setEditing(true)}>{t("Edit")}</button>
          </div>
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
        <label className="check">
          <input type="checkbox" checked={deepReview} disabled={matching} onChange={event => setDeepReview(event.target.checked)} />
          {t("Chinese review and English draft (extra AI request using the full filtered resume)")}
        </label>
        <button className="primary" type="submit" disabled={busy || !resumeVersionId || !hasJob}>
          {matching ? t("Evaluating…") : t("Evaluate match")}
        </button>
        {matching && <span role="status">{t("Extracting requirements and checking resume evidence…")}</span>}
      </div>
      {matchError && <p className="error" role="alert">{matchError}</p>}
    </form>

    {result?.review && <Review review={result.review} />}
    {result && 'reviewError' in result && result.reviewError && <p className="error" role="alert">{result.reviewError}</p>}
    {result && 'evidenceError' in result && <p className="error" role="alert">{result.evidenceError}</p>}
    {result && 'items' in result && <section className="panel stack" aria-label={t("Match results")}>
      <div className="matching-heading">
        <div>
          <h2>{result.review || result.reviewError ? t("Evidence score (separate from AI review)") : t("Match results")}</h2>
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
