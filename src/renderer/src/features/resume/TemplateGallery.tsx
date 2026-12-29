import { memo, useLayoutEffect, useRef, useState } from 'react'
import atlas from '../../../../../resources/templates/atlas.jpg'
import folio from '../../../../../resources/templates/folio.jpg'
import mosaic from '../../../../../resources/templates/mosaic.jpg'
import ledger from '../../../../../resources/templates/ledger.jpg'
import muse from '../../../../../resources/templates/muse.jpg'
import relay from '../../../../../resources/templates/relay.jpg'
import { renderResumePreview, usesPortrait, type TemplateChoice, type PdfTemplate } from '../../../../core/resume'
import { templateSample } from '../../../../core/templateSamples'
import { useLanguage } from '../../i18n'

const portraits = { atlas, folio, ledger, mosaic, muse, relay }

const Sample = memo(function Sample({ base: id, layout }: Pick<TemplateChoice, 'base' | 'layout'>) {
  // Scale once after layout: CSS zoom rounds text and borders differently at each pane width.
  return <span className="template-paper" aria-hidden="true" style={{ position: 'relative' }}>
    <span className="template-sheet" style={{
      position: 'absolute', inset: 0, width: '8.5in', height: '11in', zoom: 1,
      transformOrigin: 'top left', transform: 'scale(calc(100cqw / 8.5in))'
    }} ref={node => {
      if (node && !node.shadowRoot) {
        const photo = usesPortrait(id) ? portraits[id] : undefined
        const root = node.attachShadow({ mode: 'open' })
        root.innerHTML = renderResumePreview({ ...templateSample(id), pdfLayout: layout }, photo)
        const doc = root.querySelector<HTMLElement>('.resume-document')!
        // Scale the fixed Letter canvas once, independently of the pane's zoom.
        const ratio = node.clientHeight / doc.offsetHeight
        if (ratio < 1) {
          doc.style.transformOrigin = 'top center'
          doc.style.transform = `scale(${ratio})`
        }
      }
    }} />
  </span>
})

type Props = {
  visible: boolean
  selected: string
  templates: TemplateChoice[]
  onImport(): Promise<PdfTemplate | null>
  onSave(item: PdfTemplate): Promise<void>
  disabled: boolean
  onSelect: (id: string) => void
}

export function TemplateGallery({ visible, selected, disabled, templates, onSelect, onImport, onSave }: Props) {
  const { t, language } = useLanguage()
  const direction = language === 'ar' ? -1 : 1
  const [width, setWidth] = useState(34)
  const [previewId, setPreview] = useState<string>()
  const preview = templates.find(item => item.id === previewId)
  const [editing, setEditing] = useState<PdfTemplate>()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  async function manage(item?: PdfTemplate) {
    setPending(true)
    setError('')
    try {
      if (item) {
        await onSave(item)
        setEditing(undefined)
      } else {
        const imported = await onImport()
        if (imported) setEditing(imported)
      }
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : String(reason)
      setError(message.replace(/^Error invoking remote method '[^']+': Error: /, ''))
    } finally {
      setPending(false)
    }
  }
  function select(id: string) {
    setPreview(undefined)
    onSelect(id)
  }
  const drag = useRef({ x: 0, width: 0, total: 1 })
  const gallery = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const pane = gallery.current
    const studio = pane?.parentElement
    if (!visible || !pane || !studio) return
    const fit = () => {
      const top = Math.max(0, studio.getBoundingClientRect().top)
      pane.style.setProperty('--gallery-top', `${top}px`)
    }
    fit()
    const observer = new ResizeObserver(fit)
    const header = studio.previousElementSibling
    if (header) observer.observe(header)
    window.addEventListener('scroll', fit, { passive: true })
    window.addEventListener('resize', fit)
    return () => {
      observer.disconnect()
      window.removeEventListener('scroll', fit)
      window.removeEventListener('resize', fit)
    }
  }, [visible])
  const resize = (value: number) => setWidth(Math.max(24, Math.min(56, value)))
  return <aside ref={gallery} id="template-gallery" aria-label="Resume templates" hidden={!visible} style={{ width: `${width}%` }}>
    <div className="template-divider" role="separator" aria-label="Resize templates" aria-orientation="vertical"
      aria-valuemin={24} aria-valuemax={56} aria-valuenow={Math.round(width)} tabIndex={0}
      onPointerDown={event => {
        const handle = event.currentTarget
        const pane = handle.parentElement!
        const total = pane.parentElement!.getBoundingClientRect().width
        drag.current = { x: event.clientX, width: pane.getBoundingClientRect().width, total }
        handle.setPointerCapture(event.pointerId)
      }}
      onPointerMove={event => {
        if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
        const start = drag.current
        resize(100 * (start.width + direction * (start.x - event.clientX)) / start.total)
      }}
      onKeyDown={event => {
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault()
          resize(width + direction * (event.key === 'ArrowLeft' ? 2 : -2))
        }
      }} />
    <div className="template-panel">
      <h2>{t('Templates')} <small>{t('[ Double click to Enlarge, Click to Apply ]')}</small>
        <span aria-live="polite">{templates.find(item => item.id === selected)?.label} ✓</span></h2>
      <button type="button" className="template-import" disabled={disabled || pending}
        onClick={() => void manage()}>{t('Import PDF template')}</button>
      {error && !editing && <p role="alert">{t(error)}</p>}
      <div className="template-scroll">
        {visible && templates.map(({ id, label, base, layout }) =>
          <button key={id} className="template-card" type="button" aria-pressed={selected === id}
            title={t('Click to apply · Double-click to enlarge')}
            disabled={disabled} onClick={() => select(id)} onDoubleClick={() => setPreview(id)}
            aria-keyshortcuts="Shift+Enter" onKeyDown={event => {
              if (event.shiftKey && event.key === 'Enter') {
                event.preventDefault()
                setPreview(id)
              }
            }}>
            <Sample base={base} layout={layout} />
            <span>{label}{selected === id && <span aria-hidden="true"> ✓</span>}</span>
          </button>
        )}
      </div>
    </div>
    {preview && <dialog className="studio-dialog template-zoom" aria-label="Template preview"
      ref={node => { if (node && !node.open) node.showModal() }} onClose={() => setPreview(undefined)}>
      <div className="zoom-controls">
        <strong>{preview.label}</strong>
        {preview.layout && <button type="button" onClick={() => {
          setError('')
          setEditing({ label: preview.label, layout: preview.layout! })
        }}>{t('Rename')}</button>}
        <button type="button" disabled={disabled} onClick={() => select(preview.id)}>{t('Apply template')}</button>
        <button type="button" onClick={() => setPreview(undefined)}>{t('Close')}</button>
      </div>
      <div className="zoom-page" onDoubleClick={() => { if (!disabled) select(preview.id) }}>
        <Sample base={preview.base} layout={preview.layout} />
      </div>
    </dialog>}
    {editing && <dialog className="studio-dialog template-naming" aria-label={t('Template name')}
      ref={node => { if (node && !node.open) node.showModal() }}
      onCancel={event => { if (pending) event.preventDefault() }}
      onClose={() => { setEditing(undefined); setError('') }}>
      <form onSubmit={event => {
        event.preventDefault()
        if (!pending && editing.label.trim()) void manage(editing)
      }}>
        <label>{t('Template name')}
          <input value={editing.label} disabled={pending} maxLength={255}
            onChange={event => setEditing({ ...editing, label: event.target.value })} />
        </label>
        {error && <p role="alert">{t(error)}</p>}
        <div className="actions">
          <button type="submit" disabled={pending || !editing.label.trim()}>{t('Save')}</button>
          <button type="button" disabled={pending} onClick={() => { setEditing(undefined); setError('') }}>{t('Cancel')}</button>
        </div>
      </form>
    </dialog>}
  </aside>
}
