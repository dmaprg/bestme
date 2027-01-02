import { useState, type FormEvent } from 'react'
import type { Job } from '../../core/jobs'
import { advertisedPay } from '../../core/market-data'
import type { VerificationInput, VerificationResult } from '../../core/verification'
import type { BestMeApi } from '../../shared/api'
import './posting-check.css'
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
/** Keeps whole entries of a long list of places and drops repeated parts, such as "CA,US, US". */
function shortPlace(text = '') {
  const places = [...new Set(text.split(';').map(place => [...new Set(place.split(',').map(part => part.trim()).filter(Boolean))].join(', ')))]
  let result = ''
  for (const place of places) if (place && result.length + place.length + 2 <= 150) result += (result && '; ') + place
  return result || places[0]?.slice(0, 150)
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
    try {
      const checked = await api.verifyPosting({ ...input, description: description || undefined }, browserLabels(t, visible ? 'visible' : 'hidden'), visible)
      setResult(checked)
      const official = checked.evidence.find(item => item.status === 'verified')?.job
      if (checked.status === 'verified' && official) setInput({ url: input.url,
        company: (official.company || checked.details.company)?.slice(0, 150), title: (official.title || checked.details.title)?.slice(0, 250),
        location: shortPlace(official.location) || checked.details.location, requisitionId: (official.requisitionId || checked.details.requisitionId)?.slice(0, 100) })
    }
    catch (error) { setError(String(error)) }
    finally { setBusy(false) }
  }
  return <section className="panel stack">
    <div><div className="posting-check-heading"><h2>{t('Official posting check')}</h2>
      <button type="button" disabled={busy} onClick={async () => {
        setBusy(true); setError('')
        try {
          const job = await api.readJobClipboard()
          setInput({ url: job.url, company: job.company?.slice(0, 150), title: job.title, location: job.location?.slice(0, 150) })
          setDescription(job.description); setResult(undefined)
        } catch { setError(t('Invalid job data on the clipboard.')) }
        finally { setBusy(false) }
      }}>{t('Paste job')}</button></div>
      <p className="muted">{t('Verified means the employer’s own site or hiring board shows this job and does not mark it as closed. It does not prove that the employer is actively hiring.')}</p></div>
    <form className="form-section" onSubmit={check}>
      <div className="posting-check-url">
        {field('url', 'Job posting URL', 2048)}
        <button className="primary" type="submit" disabled={busy || !ready}>{busy ? t('Checking…') : t('Check posting')}</button>
      </div>
      <small className="muted">{t('Check the employer’s hiring boards to confirm the job really exists. Brave key required (Settings / Search and background); job details can also be used to search the employer’s website.')}</small>
      {description && <details><summary>{t('Job description')}</summary>
        <textarea readOnly rows={6} value={description} /></details>}
      <div className="fields">
        {field('company', 'Company', 150)}{field('title', 'Job title', 250)}
        {field('location', 'Location', 150)}{field('requisitionId', 'Job ID', 100)}
      </div>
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
