import { useState } from 'react'
import type { HistoryRow } from '../../../../shared/api'
import { useLanguage } from '../../i18n'

function localDay(iso: string) {
  const date = new Date(iso)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

export function History({ rows, open, busy }: { rows: HistoryRow[]; open: (id: string) => void; busy: boolean }) {
  const { t, language } = useLanguage()
  const [range, setRange] = useState(false)
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const invalid = range && start && end && start > end
  const visible = range ? rows.filter(row => {
    const day = localDay(row.savedAt)
    return (!start || day >= start) && (!end || day <= end)
  }) : rows.slice(0, 10)
  return <section className="panel stack match-history">
    <div className="row-between">
      <h2>{t('Match history')} <span className="pill">{rows.length}</span></h2>
      {rows.length > 10 && <div className="actions">
        <button type="button" aria-pressed={!range} disabled={!range} onClick={() => setRange(false)}>{t('Latest 10')}</button>
        <button type="button" aria-pressed={range} disabled={range} onClick={() => setRange(true)}>{t('Date range')}</button>
      </div>}
    </div>
    {range && <div className="fields">
      <label>{t('Start date')}<input type="date" value={start} max={end} onChange={e => setStart(e.target.value)} /></label>
      <label>{t('End date')}<input type="date" value={end} min={start} onChange={e => setEnd(e.target.value)} /></label>
    </div>}
    {invalid ? <p role="alert" className="error">{t('End date must not precede start date.')}</p>
      : visible.length === 0 && <p>{t('No saved matches in this view.')}</p>}
    {visible.map(row => <div key={row.id} className="list-row">
      <div className="row-between">
        <div><strong>{row.title === 'Pasted position' ? t(row.title) : row.title}</strong>
          {' · '}{[row.company === 'Unknown' ? '' : row.company, row.location, new Date(row.savedAt).toLocaleString(language)].filter(Boolean).join(' · ')}
        </div>
        <div className="actions">
          {row.score !== null && <span className="pill">{row.score}%</span>}
          <button type="button" disabled={busy} onClick={() => open(row.id)}>{t('View match')}</button>
        </div>
      </div>
    </div>)}
  </section>
}
