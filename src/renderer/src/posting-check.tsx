import { useState, type FormEvent } from 'react'
import type { Job } from '../../core/jobs'
import { advertisedPay } from '../../core/market-data'
import type { VerificationInput, VerificationResult } from '../../core/verification'
import type { BestMeApi } from '../../shared/api'
import { browserLabels } from './features/matching/browserLabels'
import { useLanguage } from './i18n'

const verdict = {
  verified: 'Verified official posting', possible: 'Possible match',
  stale: 'Closed or expired', unverified: 'Unverified'
}
const reasons: Record<VerificationResult['reason'], string> = {
  'own-site': 'The job is open on the employer’s own site. The name matches the address shown below; make sure it is the employer you know.',
  found: 'The same job is open on the employer’s site or hiring board.',
  closed: 'The posting is marked as closed or expired.',
  removed: 'The page no longer exists.',
  differs: 'The page now shows different text from the job you pasted.',
  similar: 'A similar job was found at the employer, but not enough details match.',
  'not-found': 'This job was not found on the employer’s site or hiring boards.',
  'no-details': 'Enter the company and job title, or a URL that BestMe can read.'
}
const coverage = { off: 'Web search off', checked: 'Web search complete', incomplete: 'Web search incomplete' }

export function PostingDetails({ job }: { job: Job }) {
  const { t, language } = useLanguage()
  const salary = advertisedPay(job)
  return <small>{[job.company, job.location || t('Location not listed'), job.workMode, job.employmentType,
    salary ? `${salary.currency} ${salary.min.toLocaleString(language)}–${salary.max.toLocaleString(language)} / ${t(salary.unit)}` : t('Pay not listed'),
    job.requisitionId && `${t('Job ID')}: ${job.requisitionId}`,
    job.postedAt && `${t('Posted')}: ${job.postedAt.slice(0, 10)}`,
    job.validThrough && `${t('Deadline')}: ${job.validThrough.slice(0, 10)}`
  ].filter(Boolean).join(' · ')}</small>
}

export function PostingCheck({ api }: { api: BestMeApi }) {
  const { t, language } = useLanguage()
  const [input, setInput] = useState<VerificationInput>({})
  const [description, setDescription] = useState('')
  const [result, setResult] = useState<VerificationResult>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const ready = input.url?.trim() || (input.company?.trim() && (input.title?.trim() || input.requisitionId?.trim()))
  function field(key: keyof VerificationInput, label: string, maxLength: number) {
    return <label>{t(label)}<input type={key === 'url' ? 'url' : 'text'} value={input[key] || ''} disabled={busy}
      maxLength={maxLength} onChange={event => {
        setInput({ ...input, [key]: event.target.value }); setResult(undefined); setError(''); setDescription('')
      }} /></label>
  }
  async function check(event?: FormEvent) {
    event?.preventDefault()
    const visible = !event
    setBusy(true); setError(''); setResult(undefined)
    try { setResult(await api.verifyPosting({ ...input, description: description || undefined }, browserLabels(t, visible ? 'visible' : 'hidden'), visible)) }
    catch (error) { setError(String(error)) }
    finally { setBusy(false) }
  }
  return <section className="panel stack">
    <div><h2>{t('Official posting check')}</h2>
      <p className="muted">{t('Verified means the employer’s own site or hiring board shows this job and does not mark it as closed. It does not prove that the employer is actively hiring.')}</p></div>
    <form className="form-section" onSubmit={check}>
      {field('url', 'Job posting URL', 2048)}
      <div><button type="button" disabled={busy} onClick={async () => {
        setBusy(true); setError('')
        try {
          const job = await api.readJobClipboard()
          setInput({ url: job.url, company: job.company?.slice(0, 150), title: job.title, location: job.location?.slice(0, 150) })
          setDescription(job.description); setResult(undefined)
        } catch { setError(t('Invalid job data on the clipboard.')) }
        finally { setBusy(false) }
      }}>{t('Paste job')}</button></div>
      {description && <details><summary>{t('Job description')}</summary>
        <textarea readOnly rows={6} value={description} /></details>}
      <div className="fields">
        {field('company', 'Company', 150)}{field('title', 'Job title', 250)}
        {field('location', 'Location', 150)}{field('requisitionId', 'Job ID', 100)}
      </div>
      <small className="muted">{t('Reads the URL, then looks for the same job on the employer’s hiring boards. With a Brave key, job details are also used to search the web.')}</small>
      <div><button className="primary" type="submit" disabled={busy || !ready}>{busy ? t('Checking…') : t('Check posting')}</button></div>
    </form>
    {error && <div role="alert" className="error">{error}</div>}
    {result && <div role="status" className="stack">
      <div className="row-between"><strong>{t(verdict[result.status])}</strong>
        <small>{new Date(result.checkedAt).toLocaleString(language)}</small></div>
      <div>{t(reasons[result.reason])}</div>
      {result.unreadable && <div className="actions">
        <small>{t(result.needsUser ? 'This site shows the job only after a sign-in or a human check. Complete it once in BestMe’s browser; the check then continues.'
          : 'The URL could not be read, so only the details below were checked.')}</small>
        <button type="button" disabled={busy} onClick={() => void check()}>{t('Open in BestMe browser')}</button>
      </div>}
      {result.status === 'unverified' && result.web === 'off' && result.reason !== 'no-details' &&
        <small>{t('Add a Brave Search key in Settings to search more employer sites.')}</small>}
      <small>{[result.details.company, result.details.title, result.details.location, result.details.requisitionId].filter(Boolean).join(' · ')}</small>
      <small className="muted">{t('Boards read')}: {result.boardsRead} · {t(coverage[result.web])}</small>
      {result.evidence.map(({ job, status, matched }) => <article className="list-row" key={job.id}>
        <div className="row-between"><a href={job.url}>{job.title} · {new URL(job.url).hostname}</a>
          <span className="pill">{t(verdict[status])}</span></div>
        <PostingDetails job={job} />
        <small>{t('Matching fields')}: {matched.map(t).join(' · ')}</small>
      </article>)}
    </div>}
  </section>
}
