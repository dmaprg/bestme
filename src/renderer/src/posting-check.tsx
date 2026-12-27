import { useState, type FormEvent } from 'react'
import type { Job } from '../../core/jobs'
import { advertisedPay } from '../../core/market-data'
import type { VerificationInput, VerificationResult } from '../../core/verification'
import type { BestMeApi } from '../../shared/api'
import { useLanguage } from './i18n'

const verdict = {
  verified: 'Verified official posting', possible: 'Possible match',
  stale: 'Stale — deadline passed', unverified: 'Unverified'
}
const coverage = { off: 'Web search off', checked: 'Web search complete', incomplete: 'Web search incomplete' }

export function PostingDetails({ job }: { job: Job }) {
  const { t, language } = useLanguage()
  const salary = advertisedPay(job)
  return <small>{[job.company, job.location || t('Location not listed'), job.workMode, job.employmentType,
    salary ? `${salary.currency} ${salary.min.toLocaleString(language)}–${salary.max.toLocaleString(language)} / ${t(salary.unit)}` : t('Pay not listed'),
    job.requisitionId && `${t('Requisition ID')}: ${job.requisitionId}`,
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
  async function check(event: FormEvent) {
    event.preventDefault()
    setBusy(true); setError(''); setResult(undefined)
    try { setResult(await api.verifyPosting(input)) }
    catch (error) { setError(String(error)) }
    finally { setBusy(false) }
  }
  return <section className="panel stack">
    <div><h2>{t('Official posting check')}</h2>
      <p className="muted">{t('Enter a URL or paste the company and title or requisition ID. Restricted sites are not read. A match does not prove hiring intent.')}</p></div>
    <form className="form-section" onSubmit={check}>
      {field('url', 'Job posting URL', 2048)}
      <div><button type="button" disabled={busy} onClick={async () => {
        setBusy(true); setError('')
        try {
          const job = await api.readJobClipboard()
          setInput({ url: job.url, company: job.company?.slice(0, 150), title: job.title.slice(0, 200), location: job.location?.slice(0, 150) })
          setDescription(job.description); setResult(undefined)
        } catch { setError(t('Invalid job data on the clipboard.')) }
        finally { setBusy(false) }
      }}>{t('Paste job')}</button></div>
      {description && <details><summary>{t('Job description')} · {t('Unverified')}</summary>
        <textarea readOnly rows={6} value={description} /></details>}
      <div className="fields">
        {field('company', 'Company', 150)}{field('title', 'Job title', 200)}
        {field('location', 'Location', 150)}{field('requisitionId', 'Requisition ID', 100)}
      </div>
      <small className="muted">{t('Checks enabled employer boards. With a Brave key, job details are also used for web search.')}</small>
      <div><button className="primary" type="submit" disabled={busy || !ready}>{busy ? t('Checking…') : t('Check posting')}</button></div>
    </form>
    {error && <div role="alert" className="error">{error}</div>}
    {result && <div role="status" className="stack">
      <div className="row-between"><strong>{t(verdict[result.status])}</strong>
        <small>{new Date(result.checkedAt).toLocaleString(language)}</small></div>
      {result.unreadable && <small>{t('URL unreadable. Only pasted details can be checked.')}</small>}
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
