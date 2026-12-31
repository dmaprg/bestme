import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { PDFDocumentLoadingTask, RenderTask } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { previewField, previewLink, usesPortrait, type Resume } from '../../../../core/resume'
import { useLanguage } from '../../i18n'

export function ResumePreview({ resume, print, onChange, enlarged, onClose }: {
  enlarged: boolean; onClose: () => void
  resume: Resume; print: (resume: Resume) => Promise<Uint8Array>; onChange: (resume: Resume) => void
}) {
  const { t } = useLanguage()
  const frame = useRef<HTMLDialogElement>(null)
  const inlineHeight = useRef('')
  const panel = useRef<HTMLDivElement>(null)
  const pages = useRef<HTMLDivElement>(null)
  const drag = useRef<{ offset: number; frame: number } | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<{ field: ReturnType<typeof previewField>; target: HTMLElement }>()
  const photo = useRef(resume.photo)
  const scroll = useRef(0)
  const layout = JSON.stringify({ ...resume, sourceText: undefined, photo: usesPortrait(resume.template) && !!(resume.name.trim() || resume.photo) })

  // One element serves as the inline preview and as the enlarged window, so pages stay rendered.
  useLayoutEffect(() => {
    const dialog = frame.current!
    const box = panel.current!
    if (enlarged) {
      inlineHeight.current = box.style.height
      box.style.height = ''
      dialog.removeAttribute('open')
      dialog.showModal()
    } else if (!dialog.open) {
      box.style.height = inlineHeight.current
      dialog.setAttribute('open', '')
    }
  }, [enlarged])

  function showPhoto(image: HTMLImageElement) {
    image.hidden = !photo.current
    if (photo.current) image.src = photo.current
    else image.removeAttribute('src')
  }
  useEffect(() => {
    photo.current = resume.photo
    pages.current?.querySelectorAll<HTMLImageElement>('.preview-photo').forEach(showPhoto)
  }, [resume.photo])

  function endDrag() {
    if (drag.current) cancelAnimationFrame(drag.current.frame)
    drag.current = null
  }
  useEffect(() => endDrag, [])

  useEffect(() => {
    const container = pages.current!
    const scroller = panel.current!
    let disposed = false
    let task: PDFDocumentLoadingTask | undefined
    let observer: IntersectionObserver | undefined
    const renders = new Set<RenderTask>()
    setLoading(true)
    setEditing(undefined)
    setError('')
    function fail(reason: unknown) {
      if (!disposed) { setError(String(reason)); setLoading(false) }
    }
    async function preview() {
      const [pdfjs, data] = await Promise.all([import('pdfjs-dist'), print({ ...resume, sourceText: undefined })])
      if (disposed) return
      pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
      task = pdfjs.getDocument({ data, isEvalSupported: false })
      const pdf = await task.promise
      const first = await pdf.getPage(1)
      if (disposed) return
      const { width, height } = first.getViewport({ scale: 1 })
      async function paint(canvas: HTMLCanvasElement) {
        const page = await pdf.getPage(Number(canvas.dataset.page))
        if (disposed) return
        const viewport = page.getViewport({ scale: 2.5 })
        canvas.width = Math.ceil(viewport.width)
        canvas.height = Math.ceil(viewport.height)
        const render = page.render({ canvas, viewport })
        renders.add(render)
        try {
          const [, annotations] = await Promise.all([render.promise, page.getAnnotations()])
          if (disposed) return
          for (const annotation of annotations) {
            if (typeof annotation.url !== 'string' || !annotation.url.startsWith(previewLink)) continue
            const id = annotation.url.slice(previewLink.length)
            const [x1, y1, x2, y2] = viewport.convertToViewportRectangle(annotation.rect)
            const box = id === 'photo' ? document.createElement('img') : document.createElement('span')
            if (box instanceof HTMLImageElement) {
              box.className = 'preview-photo'
              box.alt = ''
              showPhoto(box)
            } else {
              if (!/^\d+$/.test(id)) continue
              box.className = 'preview-field'
              box.dataset.field = id
            }
            Object.assign(box.style, {
              left: `${100 * Math.min(x1, x2) / viewport.width}%`, top: `${100 * Math.min(y1, y2) / viewport.height}%`,
              width: `${100 * Math.abs(x2 - x1) / viewport.width}%`, height: `${100 * Math.abs(y2 - y1) / viewport.height}%`
            })
            canvas.parentElement!.append(box)
          }
          canvas.dataset.ready = 'true'
        } finally {
          renders.delete(render)
          page.cleanup()
        }
      }
      observer = new IntersectionObserver(entries => {
        for (const entry of entries) {
          if (!entry.isIntersecting || disposed) continue
          observer?.unobserve(entry.target)
          void paint(entry.target as HTMLCanvasElement).catch(fail)
        }
      }, { root: panel.current, rootMargin: '400px' })
      for (let index = 1; index <= pdf.numPages; index++) {
        const sheet = document.createElement('canvas')
        sheet.style.aspectRatio = `${width} / ${height}`
        sheet.dataset.page = String(index)
        const footer = document.createElement('div')
        footer.textContent = `${index} / ${pdf.numPages}`
        const wrapper = document.createElement('div')
        wrapper.className = 'preview-sheet'
        wrapper.append(sheet)
        container.append(wrapper, footer)
        observer.observe(sheet)
      }
      scroller.scrollTop = scroll.current
      setLoading(false)
    }
    const timer = window.setTimeout(() => void preview().catch(fail), 0)
    return () => {
      disposed = true
      window.clearTimeout(timer)
      observer?.disconnect()
      for (const render of renders) render.cancel()
      void task?.destroy()
      if (container.childElementCount) scroll.current = scroller.scrollTop
      container.replaceChildren()
    }
  }, [print, layout])

  function resize(height: number) {
    const element = panel.current!
    const previous = element.offsetHeight
    element.style.height = `${Math.max(240, height)}px`
    const bounds = element.getBoundingClientRect()
    if (element.offsetHeight > previous && bounds.top > 8) {
      (enlarged ? frame.current! : window).scrollBy(0, Math.min(bounds.top - 8, Math.max(0, bounds.bottom + 56 - window.innerHeight)))
    }
  }

  const scrolled = () => enlarged ? frame.current!.scrollTop : window.scrollY

  return <dialog ref={frame} className="preview-frame" aria-label={enlarged ? t('Resume template preview') : undefined}
    onClose={onClose} onCancel={event => { if (editing) event.preventDefault() }}>
    {enlarged && <div className="zoom-controls">
      <strong>{t('Resume template preview')}</strong>
      <button type="button" onClick={() => frame.current!.close()}>{t('Close')}</button>
    </div>}
    <small>{t('Double-click text to edit. Click outside to apply, Esc to cancel.')} {t('Go to previous steps for Full Edit and AI Modification')}</small>
    <div ref={panel} className="resume-preview" role="region" aria-label={t('Resume template preview')} tabIndex={0}>
      {loading && <p role="status">{t('Loading…')}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <div ref={pages} data-template={resume.template} onDoubleClick={event => {
        const target = event.target
        if (!(target instanceof HTMLElement) || !target.dataset.field || event.currentTarget.closest('fieldset:disabled')) return
        setEditing({ field: previewField(resume, Number(target.dataset.field)), target })
      }} />
      {editing && createPortal(<textarea autoFocus className="preview-edit" aria-label={t('Edit')} dir="auto"
        rows={editing.field.multiline ? 5 : 1} defaultValue={editing.field.value}
        style={{ top: `min(${editing.target.style.top}, 100% - ${editing.field.multiline ? '10em' : '3em'})`,
          left: `min(${editing.target.style.left}, 100% - min(100%, 22em))`,
          width: `max(${editing.target.style.width}, min(100%, 22em))` }}
        onFocus={event => event.currentTarget.select()}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing) return
          if (event.key === 'Escape') {
            event.preventDefault()
            event.currentTarget.value = editing.field.value
            event.currentTarget.blur()
          } else if (event.key === 'Enter' && (!editing.field.multiline || event.ctrlKey || event.metaKey)) {
            event.preventDefault()
            event.currentTarget.blur()
          }
        }}
        onBlur={event => {
          const text = editing.field.multiline ? event.currentTarget.value : event.currentTarget.value.replace(/\s*\n\s*/g, ' ')
          if (text !== editing.field.value) onChange(editing.field.apply(text))
          setEditing(undefined)
        }}
      />, editing.target.parentElement!)}
    </div>
    <button type="button" className="preview-grip" aria-label={t('Resize preview')} title={t('Resize preview')}
      onPointerDown={event => {
        event.currentTarget.setPointerCapture(event.pointerId)
        drag.current = { offset: event.clientY + scrolled() - panel.current!.offsetHeight, frame: 0 }
      }}
      onPointerMove={event => {
        if (!drag.current) return
        cancelAnimationFrame(drag.current.frame)
        const y = event.clientY
        function follow() {
          if (!drag.current) return
          const top = scrolled()
          resize(y + top - drag.current.offset)
          if (scrolled() > top && y >= window.innerHeight - 60) {
            drag.current.frame = requestAnimationFrame(follow)
          }
        }
        follow()
      }}
      onLostPointerCapture={endDrag}
      onKeyDown={event => {
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
        event.preventDefault()
        resize(panel.current!.offsetHeight + (event.key === 'ArrowDown' ? 48 : -48))
      }}>═</button>
  </dialog>
}
