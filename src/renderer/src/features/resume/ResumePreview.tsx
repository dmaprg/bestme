import { useEffect, useRef, useState } from 'react'
import type { PDFDocumentLoadingTask, RenderTask } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { Resume } from '../../../../core/resume'
import { useLanguage } from '../../i18n'

export function ResumePreview({ resume, print }: { resume: Resume; print: (resume: Resume) => Promise<Uint8Array> }) {
  const { t } = useLanguage()
  const panel = useRef<HTMLDivElement>(null)
  const pages = useRef<HTMLDivElement>(null)
  const drag = useRef<{ offset: number; frame: number } | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  function endDrag() {
    if (drag.current) cancelAnimationFrame(drag.current.frame)
    drag.current = null
  }
  useEffect(() => endDrag, [])

  useEffect(() => {
    const container = pages.current!
    let disposed = false
    let task: PDFDocumentLoadingTask | undefined
    let observer: IntersectionObserver | undefined
    const renders = new Set<RenderTask>()
    setLoading(true)
    setError('')
    function fail(reason: unknown) {
      if (!disposed) { setError(String(reason)); setLoading(false) }
    }
    async function preview() {
      const [pdfjs, data] = await Promise.all([import('pdfjs-dist'), print(resume)])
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
          await render.promise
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
        container.append(sheet, footer)
        observer.observe(sheet)
      }
      setLoading(false)
    }
    const timer = window.setTimeout(() => void preview().catch(fail), 120)
    return () => {
      disposed = true
      window.clearTimeout(timer)
      observer?.disconnect()
      for (const render of renders) render.cancel()
      void task?.destroy()
      container.replaceChildren()
    }
  }, [print, resume])

  function resize(height: number) {
    const element = panel.current!
    const previous = element.offsetHeight
    element.style.height = `${Math.max(240, height)}px`
    const bounds = element.getBoundingClientRect()
    if (element.offsetHeight > previous && bounds.top > 8) {
      window.scrollBy(0, Math.min(bounds.top - 8, Math.max(0, bounds.bottom + 56 - window.innerHeight)))
    }
  }

  return <div className="preview-frame">
    <div ref={panel} className="resume-preview" role="region" aria-label={t('Resume template preview')} tabIndex={0}>
      {loading && <p role="status">{t('Loading…')}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <div ref={pages} />
    </div>
    <button type="button" className="preview-grip" aria-label={t('Resize preview')} title={t('Resize preview')}
      onPointerDown={event => {
        event.currentTarget.setPointerCapture(event.pointerId)
        drag.current = { offset: event.pageY - panel.current!.offsetHeight, frame: 0 }
      }}
      onPointerMove={event => {
        if (!drag.current) return
        cancelAnimationFrame(drag.current.frame)
        const y = event.clientY
        function follow() {
          if (!drag.current) return
          const top = window.scrollY
          resize(y + top - drag.current.offset)
          if (window.scrollY > top && y >= window.innerHeight - 60) {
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
  </div>
}
