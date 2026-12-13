import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { careerShortcuts, jobSearchLinks, type BoardSource, type Job } from '../../core/jobs'
import type { MatchResult } from '../../core/matching'
import type { ResumeVersion } from '../../core/resume'
import { defaultSearchScope, type SavedSearch, type SearchInput } from '../../core/settings'
import type { BestMeApi } from '../../shared/api'
import type { ArchiveEntry } from '../../main/database'

const blank: SearchInput = { query: '', mode: 'keywords', scope: defaultSearchScope, country: 'both', location: '',
  resumeVersionId: '', hours: 24, threshold: 75, enabled: true }
const date = (value: string) => new Date(value).toLocaleString()
const scopeLabels = {
  'any-company': 'Any company (Web + enabled company boards)',
  'monitored-only': 'Only monitored companies'
}

function PlatformLinks({ search }: { search: Pick<SearchInput, 'query' | 'location' | 'country'> }) {
  const links = jobSearchLinks(search)
  return <div className="actions">{links.map(({ region, linkedin, indeed }) =>
    <span className="actions" key={region}><a href={linkedin}>LinkedIn {region}</a><a href={indeed}>Indeed {region}</a></span>
  )}{links.some(link => link.shortened) && <small className="muted">Long query shortened for browser links only.</small>}</div>
}

export function SearchScreen({ api, onReview }: {
  api: BestMeApi
  onReview: (job: Job, match?: MatchResult, resumeVersionId?: string) => void
}) {
  const [form, setForm] = useState<SearchInput>(blank)
  const [sources, setSources] = useState<BoardSource[]>([])
  const [sourceKind, setSourceKind] = useState<BoardSource['kind']>('greenhouse')
  const [sourceCountry, setSourceCountry] = useState<BoardSource['country']>('both')
  const [slug, setSlug] = useState('')
  const [company, setCompany] = useState('')
  const [searches, setSearches] = useState<SavedSearch[]>([])
  const [versions, setVersions] = useState<ResumeVersion[]>([])
  const [archive, setArchive] = useState<ArchiveEntry[]>([])
  const [filter, setFilter] = useState('')
  const [onlyScored, setOnlyScored] = useState(false)
  const [page, setPage] = useState(0)
  const [busy, setBusy] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const reload = useCallback(async () => {
    const [saved, entries] = await Promise.all([api.listSearches(), api.listArchive()])
    setSearches(saved); setArchive(entries)
  }, [api])
  useEffect(() => {
    void Promise.all([api.listSources(), api.listResumes(), reload()]).then(([boards, resumes]) => {
      setSources(boards); setVersions(resumes)
      setForm(current => ({ ...current, resumeVersionId: current.resumeVersionId || resumes[0]?.id || '' }))
    }).catch(error => setError(String(error)))
    const timer = setInterval(() => { void reload().catch(() => undefined) }, 15_000)
    return () => clearInterval(timer)
  }, [api, reload])
  const update = (patch: Partial<SearchInput>) => setForm(form => ({ ...form, ...patch }))
  const reset = () => setForm({ ...blank, resumeVersionId: versions[0]?.id ?? '' })
  async function action(label: string, handler: () => Promise<void>, success?: string) {
    setBusy(label); setError(''); setMessage('')
    try { await handler(); await reload(); setMessage(success ?? '') }
    catch (error) { setError(String(error)) } finally { setBusy('') }
  }
  function save(event: FormEvent) {
    event.preventDefault()
    void action('Saving search…', async () => { await api.saveSearch(form); reset() }, 'Search saved.')
  }
  const visible = archive.filter(({ job, score }) => (!onlyScored || score !== undefined)
    && `${job.title} ${job.company} ${job.location}`.toLowerCase().includes(filter.trim().toLowerCase()))
  const currentPage = Math.min(page, Math.max(0, Math.ceil(visible.length / 20) - 1))
  return <div className="stack">
    {error && <div role="alert" className="error">{error}</div>}
    {(busy || message) && <div role="status" className="notice">{busy || message}</div>}
    <section className="panel stack">
      <div><h2>{form.id ? 'Edit saved search' : 'Set up a search'}</h2>
        <p className="muted">Searches run while BestMe is open or in the tray. Jobs are saved even when their scores are low or still pending.</p></div>
      <form className="form-section" onSubmit={save}>
        <label>{form.mode === 'semantic' ? 'Describe the role you want' : 'Keywords'}
          <input required minLength={2} maxLength={400} value={form.query} placeholder="e.g. cloud platform engineer Kubernetes"
            onChange={event => update({ query: event.target.value })} /></label>
        <div className="fields">
          <label>Search mode<select value={form.mode} onChange={event => update({ mode: event.target.value as SearchInput['mode'] })}>
            <option value="keywords">Keywords</option><option value="semantic">Natural language</option>
          </select></label>
          <label>Companies to search<select value={form.scope ?? defaultSearchScope}
            onChange={event => update({ scope: event.target.value as SavedSearch['scope'] })}>
            <option value="any-company">{scopeLabels['any-company']}</option>
            <option value="monitored-only">{scopeLabels['monitored-only']}</option>
          </select></label>
          <label>Country<select value={form.country} onChange={event => update({ country: event.target.value as SearchInput['country'] })}>
            <option value="both">United States &amp; Canada</option><option value="US">United States</option><option value="CA">Canada</option>
          </select></label>
          <label>Location filter<input value={form.location} maxLength={150} onChange={event => update({ location: event.target.value })} placeholder="Any, or e.g. Toronto" /></label>
          <label>Resume version<select required value={form.resumeVersionId} onChange={event => update({ resumeVersionId: event.target.value })}>
            <option value="" disabled>Save a resume first</option>
            {versions.map(version => <option key={version.id} value={version.id}>{version.resume.title} · v{version.version}</option>)}
          </select></label>
          <label>Run every (hours)<input type="number" min={1} max={168} step={1} required value={form.hours || ''} onChange={event => update({ hours: +event.target.value })} /></label>
          <label>Alert at score (%)<input type="number" min={0} max={100} step={1} required value={Number.isFinite(form.threshold) ? form.threshold : ''} onChange={event => update({ threshold: event.target.valueAsNumber })} /></label>
        </div>
        <small className="muted">{form.scope === 'monitored-only'
          ? 'Scheduled and manual runs read only enabled company boards in the selected markets.'
          : 'With a Brave Search API key in Settings, BestMe also looks for public publisher and ATS postings from other companies. Without a key, it uses enabled company boards only.'}</small>
        <label className="check"><input type="checkbox" checked={form.enabled} onChange={event => update({ enabled: event.target.checked })} />Enable scheduled runs</label>
        <div className="actions"><button type="submit" className="primary" disabled={Boolean(busy) || !form.resumeVersionId}>{form.id ? 'Save changes' : 'Save search'}</button>
          {form.id && <button type="button" onClick={reset}>Cancel edit</button>}</div>
      </form>
      <div className="stack">
        <div><h3>Search LinkedIn and Indeed in your browser</h3>
          <p className="muted">These are manual searches, separate from your Job Monitor runs. BestMe does not fetch postings from these platforms. To review a result, open it in your browser, copy the description, then go to Match a role → Paste job description.</p></div>
        {form.query.trim() ? <PlatformLinks search={form} /> : <small className="muted">Enter a query to create region-specific browser links.</small>}
      </div>
    </section>
    <section className="panel">
      <h2>Saved searches</h2>
      {!searches.length && <p className="muted">No saved searches yet.</p>}
      {searches.map(search => <div key={search.id} className="list-row">
        <div className="row-between"><strong>{search.query}</strong><span className="pill">{search.enabled ? 'Scheduled' : 'Paused'} · {search.country}</span></div>
        <small className="muted">{scopeLabels[search.scope]}</small>
        <small className="muted">{search.lastRunAt ? `Last run ${date(search.lastRunAt)}` : 'Not run yet'}{search.enabled ? ` · Next ${date(search.nextRunAt)}` : ''}</small>
        {search.detail && <small>{search.detail}</small>}
        <PlatformLinks search={search} />
        <div className="actions">
          <button type="button" disabled={Boolean(busy)} onClick={() => void action('Fetching and scoring jobs…', () => api.runSearch(search.id), 'Search run finished. See its status and archive below.')}>Run now</button>
          <button type="button" disabled={Boolean(busy)} onClick={() => setForm(search)}>Edit</button>
          <button type="button" disabled={Boolean(busy)} onClick={() => {
            if (window.confirm(`Delete “${search.query}”? Archived jobs will stay.`)) void action('Deleting…', async () => {
              await api.deleteSearch(search.id); if (form.id === search.id) reset()
            }, 'Search deleted.')
          }}>Delete</button>
        </div>
      </div>)}
    </section>
    <details className="panel">
      <summary>Manage company job sources ({sources.filter(source => source.enabled).length} enabled)</summary>
      <p className="muted">Use the slug from a company’s public Greenhouse or Lever board. These are employer ATS feeds, not general job indexes. An official source gives better provenance; it does not guarantee a current vacancy.</p>
      <p className="muted">Career sites to browse manually:</p>
      <div className="actions">{careerShortcuts.map(({ name, url }) => <a key={name} href={url}>{name}</a>)}</div>
      {sources.map(source => <div className="list-row row-between" key={source.id}>
        <label className="check"><input type="checkbox" checked={source.enabled} disabled={Boolean(busy)} onChange={event => {
          const next = sources.map(item => item.id === source.id ? { ...item, enabled: event.target.checked } : item)
          void action('Updating source…', async () => { setSources(await api.saveSources(next)) })
        }} />{source.company} · {source.kind} / {source.slug}</label>
        <button type="button" disabled={Boolean(busy)} onClick={() => void action('Removing source…', async () => {
          setSources(await api.saveSources(sources.filter(item => item.id !== source.id)))
        })}>Remove source</button>
      </div>)}
      <form className="list-row" onSubmit={event => {
        event.preventDefault()
        const id = `${sourceKind}:${slug.trim().toLowerCase()}`
        void action('Adding source…', async () => {
          setSources(await api.saveSources([...sources, { id, kind: sourceKind, slug: slug.trim(), company: company.trim(),
            country: sourceCountry, enabled: true }]))
          setCompany(''); setSlug('')
        })
      }}>
        <div className="fields">
          <label>Company name<input required value={company} onChange={event => setCompany(event.target.value)} /></label>
          <label>Provider<select value={sourceKind} onChange={event => setSourceKind(event.target.value as BoardSource['kind'])}>
            <option value="greenhouse">Greenhouse</option><option value="lever">Lever</option>
          </select></label>
          <label>Board slug<input required pattern="[A-Za-z0-9_-]+" value={slug} onChange={event => setSlug(event.target.value)} /></label>
          <label>Markets<select value={sourceCountry} onChange={event => setSourceCountry(event.target.value as BoardSource['country'])}>
            <option value="both">US and Canada</option><option value="US">US</option><option value="CA">Canada</option>
          </select></label>
        </div>
        <div><button type="submit" disabled={Boolean(busy)}>Add company source</button></div>
      </form>
    </details>
    <section className="panel stack">
      <div className="row-between"><h2>Job archive</h2><span className="pill">{archive.length} saved</span></div>
      <div className="fields">
        <label>Filter by title, company, or location<input value={filter} onChange={event => { setFilter(event.target.value); setPage(0) }} /></label>
        <label className="check"><input type="checkbox" checked={onlyScored} onChange={event => { setOnlyScored(event.target.checked); setPage(0) }} />Only scored jobs</label>
      </div>
      {!visible.length && <p className="muted">{archive.length ? 'No entries match this filter.' : 'No jobs stored yet. Run a saved search or match a job to begin.'}</p>}
      <div>
        {visible.slice(currentPage * 20, currentPage * 20 + 20).map(({ job, observedAt, status, score, match, resumeVersionId, engine }) =>
          <article key={job.id} className="list-row">
            <div className="row-between"><strong>{job.title}</strong><span className="pill">{score === undefined ? 'Unscored' : `${score}/100`}</span></div>
            <small className="muted">{[job.company, job.location, status,
              job.official ? 'Official source' : status === 'unverified' ? 'Unverified manual review' : 'Public publisher (unverified)',
              `Observed ${date(observedAt)}`].filter(Boolean).join(' · ')}</small>
            {engine && <small className="muted">{engine.replace(/@[a-f0-9]{12}$/, '')} · {match?.ruleVersion}</small>}
            <div className="actions"><button type="button" onClick={() => onReview(job, match, resumeVersionId)}>View match</button>
              {job.url && <button type="button" onClick={() => void api.openExternal(job.url).catch(error => setError(String(error)))}>Open original</button>}</div>
          </article>)}
      </div>
      {visible.length > 20 && <div className="actions">
        <button type="button" disabled={!currentPage} onClick={() => setPage(currentPage - 1)}>Previous</button>
        <small>{currentPage + 1} of {Math.ceil(visible.length / 20)}</small>
        <button type="button" disabled={(currentPage + 1) * 20 >= visible.length} onClick={() => setPage(currentPage + 1)}>Next</button>
      </div>}
    </section>
  </div>
}
