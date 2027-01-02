import { useEffect, useState } from 'react'
import type { HistoryRow } from '../../../../shared/api'
import { useLanguage } from '../../i18n'
import { useCollapse } from './Collapse'

function localDay(iso: string) {
  const date = new Date(iso)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

const shortDate = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' })

export function History({ rows, open, busy, remove }: {
  rows: HistoryRow[]; open: (id: string) => void; busy: boolean; remove: (ids: string[]) => Promise<void>
}) {
  const { t } = useLanguage()
  const [range, setRange] = useState(false)
  const section = useCollapse()
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  useEffect(() => {
    setSelected([])
    if (rows.length <= 10) setRange(false)
  }, [rows])
  const showRange = rows.length > 10 && range
  const invalid = showRange && start && end && start > end
  const visible = showRange ? rows.filter(row => {
    const day = localDay(row.savedAt)
    return (!start || day >= start) && (!end || day <= end)
  }) : rows.slice(0, 10)
  const checked = visible.filter(row => selected.includes(row.id)).map(row => row.id)
  return <section className={`panel stack match-history${section.className}`}>
    <div className="row-between section-head">
      <div className="actions">
        <h2>{t('Match history')} <span className="pill">{rows.length}</span></h2>
        <button type="button" disabled={busy || !checked.length} onClick={() => void remove(checked)}>
          {t('Delete')}{checked.length > 0 && ` (${checked.length})`}
        </button>
      </div>
      <div className="actions">{rows.length > 10 && <>
        <button type="button" aria-pressed={!range} disabled={!range} onClick={() => { setSelected([]); setRange(false) }}>{t('Latest 10')}</button>
        <button type="button" aria-pressed={range} disabled={range} onClick={() => { setSelected([]); setRange(true) }}>{t('Date range')}</button>
      </>}{section.toggle}</div>
    </div>
    {showRange && <div className="fields">
      <label>{t('Start date')}<input type="date" value={start} max={end} onChange={e => { setSelected([]); setStart(e.target.value) }} /></label>
      <label>{t('End date')}<input type="date" value={end} min={start} onChange={e => { setSelected([]); setEnd(e.target.value) }} /></label>
    </div>}
    {invalid ? <p role="alert" className="error">{t('End date must not precede start date.')}</p>
      : visible.length === 0 && <p>{t('No saved matches in this view.')}</p>}
    {visible.map(row => <div key={row.id} className="list-row">
      <div className="row-between">
        <label className="check">
          <input type="checkbox" disabled={busy} checked={selected.includes(row.id)}
            onChange={event => setSelected(event.target.checked ? [...selected, row.id] : selected.filter(id => id !== row.id))} />
          <span><strong>{row.title === 'Pasted position' ? t(row.title) : row.title}</strong>
            {row.company && row.company !== 'Unknown' && <>{' · '}<strong className="company-name">{row.company}</strong></>}
            {[row.location, row.pay, shortDate(row.savedAt)].filter(Boolean).map(text => ` · ${text}`).join('')}
          </span>
        </label>
        <div className="actions">
          {row.score !== null && <span className="pill">{row.score}%</span>}
          <button type="button" disabled={busy} onClick={() => open(row.id)}>{t('View match')}</button>
        </div>
      </div>
    </div>)}
  </section>
}
