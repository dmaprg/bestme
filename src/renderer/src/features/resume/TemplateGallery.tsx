import { memo, useCallback, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { renderResumePreview, resumeTemplateSample, type TemplateCard, type TemplateSample } from '../../../../core/resume'

const minWidth = 176
const maxWidth = 440

const TemplateThumbnail = memo(function TemplateThumbnail({ sample }: { sample: TemplateSample }) {
  const attach = useCallback((element: HTMLDivElement | null) => {
    if (!element) return
    if (element.shadowRoot) return
    // Keep the first render small: only render paper near the gallery viewport.
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      observer.disconnect()
      element.attachShadow({ mode: 'open' }).innerHTML = renderResumePreview(resumeTemplateSample(sample), true)
    }, { root: element.closest('.template-scroll'), rootMargin: '100px 0px' })
    observer.observe(element.parentElement!)
    return () => observer.disconnect()
  }, [sample])
  return <div className="template-thumbnail" aria-hidden="true"><div className="template-thumbnail-paper" ref={attach} /></div>
})

export function TemplateGallery({ children, templates, selected, disabled, visible, pane, paneId, onSelect, onImport, onDelete }: {
  children: ReactNode
  templates: TemplateCard[]
  selected: string
  disabled: boolean
  visible: boolean
  pane: RefObject<HTMLElement | null>
  paneId: string
  onSelect: (sample: TemplateSample) => void
  onImport: (label: string) => Promise<boolean>
  onDelete: (template: TemplateCard) => void
}) {
  const [width, setWidth] = useState(240)
  const [expanded, setExpanded] = useState<string>()
  const [showImport, setShowImport] = useState(false)
  const [name, setName] = useState('')
  const layout = useRef<HTMLDivElement>(null)
  const drag = useRef<{ start: number; width: number }>(undefined)
  function resize(value: number) {
    const available = layout.current ? layout.current.clientWidth * .46 : maxWidth
    setWidth(Math.round(Math.min(maxWidth, Math.max(minWidth, available), Math.max(minWidth, value))))
  }
  const style = { '--template-pane-size': `${width}px` } as CSSProperties
  return <div className={`resume-layout${visible ? '' : ' resume-layout-templates-hidden'}`} style={style} ref={layout}>
    <div className="resume-editor-column stack">{children}</div>
    <div className="template-resizer" role="separator" aria-label="Resize template pane" aria-controls={paneId} hidden={!visible}
      tabIndex={0} aria-orientation="vertical" aria-valuemin={minWidth} aria-valuemax={maxWidth} aria-valuenow={width}
      onPointerDown={event => {
        if (event.button !== 0 || !pane.current) return
        drag.current = { start: event.clientX, width: pane.current.getBoundingClientRect().width }
        event.currentTarget.setPointerCapture(event.pointerId)
      }}
      onPointerMove={event => {
        if (drag.current && event.currentTarget.hasPointerCapture(event.pointerId)) {
          resize(drag.current.width + drag.current.start - event.clientX)
        }
      }}
      onLostPointerCapture={() => { drag.current = undefined }}
      onKeyDown={event => {
        const current = pane.current?.getBoundingClientRect().width ?? width
        if (event.key === 'ArrowLeft') resize(current + 24)
        else if (event.key === 'ArrowRight') resize(current - 24)
        else if (event.key === 'Home') resize(minWidth)
        else if (event.key === 'End') resize(maxWidth)
        else return
        event.preventDefault()
      }} />
    <aside className="panel resume-template-pane" id={paneId} ref={pane} hidden={!visible}
      tabIndex={-1} aria-labelledby="resume-template-heading">
      <h2 id="resume-template-heading">Resume templates</h2>
      <button type="button" className="template-import-action" disabled={disabled}
        aria-expanded={showImport} onClick={() => setShowImport(open => !open)}>Add template</button>
      {showImport && <form className="template-import-form" onSubmit={async event => {
        event.preventDefault()
        if (disabled || !name.trim()) return
        if (await onImport(name.trim())) { setShowImport(false); setName('') }
      }}>
        <label>Template name<input autoFocus required maxLength={60} value={name} disabled={disabled}
          onChange={event => setName(event.target.value)} /></label>
        <small>BestMe approximates the layout and uses sample text.</small>
        <button type="submit" className="template-import-action" disabled={disabled || !name.trim()}>Choose PDF or DOCX</button>
      </form>}
      <div className="template-scroll" role="region" aria-label="Template gallery" tabIndex={0}>
        {!templates.length && <p>No templates in the gallery.</p>}
        <div className="template-options" role="radiogroup" aria-labelledby="resume-template-heading">
          {templates.map(template => {
            const { id, label, description, sample } = template
            return (
            <div key={id} className="resume-template-option" data-selected={selected === id} title={description}>
              <div className="resume-template-name-row">
                <label className="resume-template-name">
                  <input type="radio" name="resume-template" checked={selected === id} disabled={disabled}
                    onChange={() => onSelect(sample)} />
                  <span>{label}</span>
                </label>
                <button type="button" className="template-delete" aria-label={`Delete ${label}`}
                  title={`Delete ${label}`} disabled={disabled} onClick={() => onDelete(template)}>×</button>
              </div>
              <button type="button" className="template-preview-toggle" aria-label={`Preview ${label}`}
                aria-expanded={expanded === id} onClick={() => setExpanded(current => current === id ? undefined : id)}>
                {visible && <TemplateThumbnail sample={sample} />}
              </button>
            </div>)
          })}
        </div>
      </div>
    </aside>
  </div>
}
