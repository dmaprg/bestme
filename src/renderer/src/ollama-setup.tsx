import { useEffect, useRef, useState } from 'react'
import { localAiBusy, localModels, type LocalAiStatus, type LocalModel } from '../../core/ollama'
import type { BestMeApi } from '../../shared/api'

export function OllamaSetup({ api, model, onPrepared }: {
  api: BestMeApi
  model: string
  onPrepared: (model: LocalModel) => void
}) {
  const [status, setStatus] = useState<LocalAiStatus>()
  const [operation, setOperation] = useState<LocalModel>()
  const [active, setActive] = useState<LocalModel>()
  const [error, setError] = useState('')
  const mounted = useRef(false)
  const revision = useRef(0)
  useEffect(() => {
    mounted.current = true
    let active = true
    let pending = false
    async function refresh() {
      if (pending) return
      pending = true
      const current = revision.current
      try {
        const result = await api.getLocalAiStatus()
        if (active && current === revision.current) setStatus(result)
      } catch {
        // A later poll can recover if the app is busy starting.
      } finally { pending = false }
    }
    void refresh()
    const timer = window.setInterval(() => void refresh(), 1200)
    return () => { mounted.current = false; active = false; window.clearInterval(timer) }
  }, [api])

  async function prepare(id: LocalModel) {
    revision.current++
    setOperation(id); setError(''); setActive(undefined)
    try {
      const result = await api.prepareLocalModel(id)
      if (!mounted.current) return
      revision.current++
      setStatus(result)
      setActive(id)
      onPrepared(id)
    } catch (error) {
      if (mounted.current) setError(error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': Error: /, '') : String(error))
    } finally { if (mounted.current) setOperation(undefined) }
  }

  const busy = Boolean(operation || (status && localAiBusy(status)))
  return <section className="inset form-section ollama-setup" aria-label="Ollama model setup">
    <h3>Download and run with Ollama</h3>
    <p className="hint">No terminal is needed. BestMe reuses Ollama if running, or sets up the local runtime and selected model. Downloads can take several minutes and require free disk space for both Ollama and the model.</p>
    <div className="ollama-models">
      {localModels.map(item => {
        const installed = status?.installed.includes(item.id)
        const inProgress = busy && (operation ?? status?.model) === item.id
        return <div key={item.id} className="ollama-model">
          <div><strong>{item.id}</strong> <small>{item.size}{installed ? ' · Downloaded' : ''}</small>
            <p className="hint">{item.description}</p></div>
          <button type="button" disabled={busy} aria-label={`${installed ? 'Use' : 'Download and run'} ${item.id}`}
            onClick={() => void prepare(item.id)}>
            {inProgress ? 'Setting up…' : installed ? (active === item.id && model === item.id ? 'Selected' : 'Use model') : 'Download & run'}
          </button>
        </div>
      })}
    </div>
    <p role={error || status?.phase === 'error' ? 'alert' : 'status'} className={error || status?.phase === 'error' ? 'error' : 'hint'}>
      {error || (active && model === active ? `${active} is ready. Save settings to use it in BestMe.` : status?.detail ?? 'Checking Ollama…')}
    </p>
    {busy && <progress aria-label="Ollama download progress" max={1} value={status && localAiBusy(status) ? status.progress : undefined} />}
  </section>
}
