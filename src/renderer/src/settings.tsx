import { useEffect, useState, type FormEvent } from 'react'
import type { AiStatus, Provider, Settings } from '../../core/settings'
import type { BestMeApi } from '../../shared/api'

const providerChoices: Record<Provider, { label: string; endpoint: string; description: string }> = {
  local: { label: 'Local Ollama / OpenAI-compatible', endpoint: 'http://127.0.0.1:11434/v1', description: 'Start a text model on your machine, for example with Ollama. BestMe connects to the endpoint you specify.' },
  openai: { label: 'OpenAI-compatible API', endpoint: 'https://api.openai.com/v1', description: 'Use your own API key and text model. The provider may charge for usage.' },
  anthropic: { label: 'Anthropic API', endpoint: 'https://api.anthropic.com/v1', description: 'Use an Anthropic API key and a model available on your account.' },
  copilot: { label: 'GitHub Copilot subscription', endpoint: '', description: 'Sign in with the bundled Copilot CLI. Model availability follows your subscription; web-only subscriptions do not provide API access.' }
}

export function SettingsScreen({ api }: { api: BestMeApi }) {
  const [settings, setSettings] = useState<Settings>()
  const [savedProvider, setSavedProvider] = useState<Provider>()
  const [apiKey, setApiKey] = useState<string>()
  const [searchKey, setSearchKey] = useState<string>()
  const [status, setStatus] = useState<AiStatus>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  useEffect(() => {
    api.getSettings().then(value => { setSettings(value); setSavedProvider(value.ai.provider) })
      .catch(error => setError(String(error)))
  }, [api])
  if (!settings) return <p role={error ? 'alert' : 'status'}>{error || 'Loading settings…'}</p>
  const config = settings.ai
  const provider = providerChoices[config.provider]
  function change(patch: Partial<Settings['ai']>) {
    setSettings(previous => previous && ({ ...previous, ai: { ...previous.ai, ...patch } }))
  }
  async function save(check: boolean) {
    if (!settings) return
    setBusy(true); setError(''); setMessage(''); setStatus(undefined)
    try {
      const saved = await api.saveSettings({ ai: settings.ai, keepRunning: settings.keepRunning, apiKey, searchKey })
      setSettings(saved); setSavedProvider(saved.ai.provider); setApiKey(undefined); setSearchKey(undefined)
      setMessage('Settings saved on this device.')
      if (check) setStatus(await api.checkAi())
    } catch (error) { setError(String(error)) } finally { setBusy(false) }
  }
  function submit(event: FormEvent) { event.preventDefault(); void save(false) }
  return <form className="stack" onSubmit={submit}>
    <section className="panel form-section">
      <h2>AI connection</h2>
      <label>Provider<select value={config.provider} onChange={event => {
        const next = event.target.value as Provider
        change({ provider: next, endpoint: providerChoices[next].endpoint, model: '', cloudManual: false, cloudBackground: false })
        setStatus(undefined); setApiKey(undefined)
      }}>
        {Object.entries(providerChoices).map(([id, choice]) => <option key={id} value={id}>{choice.label}</option>)}
      </select></label>
      <div className="hint">{provider.description}</div>
      <div className="fields">
        {config.provider !== 'copilot' && <label>API base URL<input value={config.endpoint} onChange={e => change({ endpoint: e.target.value })} /></label>}
        <label>Text model ID<input list="bestme-models" value={config.model} placeholder="Choose or type after testing"
          onChange={e => change({ model: e.target.value })} />
          <datalist id="bestme-models">{status?.models.map(model => <option key={model} value={model} />)}</datalist>
        </label>
        {(config.provider === 'openai' || config.provider === 'anthropic') && <label>API key
          <input type="password" autoComplete="new-password" placeholder={settings.apiKeyConfigured && savedProvider === config.provider ? 'Saved • leave blank to keep' : 'Paste your API key'}
            value={apiKey ?? ''} onChange={e => setApiKey(e.target.value || undefined)} />
        </label>}
      </div>
      {(config.provider === 'openai' || config.provider === 'anthropic') && settings.apiKeyConfigured && savedProvider === config.provider
        && <div className="actions"><button type="button" onClick={() => setApiKey('')}>Remove saved AI key on save</button>{apiKey === '' && <small className="muted">Key removal pending</small>}</div>}
      {config.provider !== 'local' && <div className="inset form-section">
        <h3>Cloud AI data sharing</h3>
        <div className="hint">Matching sends the job text and relevant resume sections: summary, skills, work and education. BestMe excludes dedicated name, email and phone fields; remove any contact details typed into free-text sections. Resume drafting sends summary, skills, work and education only.</div>
        <label className="check"><input type="checkbox" checked={config.cloudManual} onChange={e => change({ cloudManual: e.target.checked })} />Allow manual matching and resume drafting with this cloud provider</label>
        <label className="check"><input type="checkbox" checked={config.cloudBackground} onChange={e => change({ cloudBackground: e.target.checked })} />Allow automatic matching and search interpretation with this cloud provider</label>
      </div>}
      <div className="actions"><button type="button" disabled={busy} onClick={() => void save(true)}>Save &amp; test connection</button>
        {status && <span className={status.connected ? 'notice' : 'error'} role="status">{status.detail}{status.models.length ? ` ${status.models.length} models found.` : ''}</span>}
      </div>
    </section>
    <section className="panel form-section">
      <h2>Search and background</h2>
      <label>Brave Search API key (optional)<input type="password" autoComplete="new-password"
        value={searchKey ?? ''} onChange={e => setSearchKey(e.target.value || undefined)}
        placeholder={settings.searchKeyConfigured ? 'Saved • leave blank to keep' : 'Paste your search key'} /></label>
      <div className="hint">Used to discover public job pages and learning resources. Search terms and requested skill names go to Brave, never the resume itself. Without this key, company boards and built-in resources remain available.</div>
      {settings.searchKeyConfigured && <div className="actions"><button type="button" onClick={() => setSearchKey('')}>Remove saved search key on save</button>{searchKey === '' && <small className="muted">Key removal pending</small>}</div>}
      <label className="check"><input type="checkbox" checked={settings.keepRunning} onChange={event => setSettings({ ...settings, keepRunning: event.target.checked })} />Keep BestMe running in the tray or menu bar after closing the window</label>
      <small className="muted">If you quit or shut down, searches pause and catch up when BestMe restarts.</small>
    </section>
    <div className="actions"><button className="primary" type="submit" disabled={busy}>{busy ? 'Working…' : 'Save settings'}</button>
      {message && <span role="status" className="notice">{message}</span>}
    </div>
    {error && <div role="alert" className="error">{error}</div>}
  </form>
}
