import { useEffect, useState, type FormEvent } from 'react'
import {
  defaultAiEndpoints, defaultAiProfiles, maxAiProfiles, newAiConfig, providers, usesAiKey,
  type AiProfile, type AiProfiles, type AiStatus, type Provider, type Settings, type SettingsInput
} from '../../core/settings'
import type { BestMeApi } from '../../shared/api'
import './settings.css'

const providerChoices: Record<Provider, { label: string; description: string }> = {
  local: { label: 'Local Ollama / OpenAI-compatible', description: 'Install and run Ollama yourself, then pull a text model (for example, ollama pull qwen2.5:3b). BestMe does not install or start Ollama. For another trusted local server, use its OpenAI-compatible API base URL, typically ending in /v1. BestMe sends data directly to that address; it is only local if the server is local.' },
  openai: { label: 'OpenAI-compatible API', description: 'Use an API key from the service that owns this URL and select a text chat model. ChatGPT and other web subscriptions do not include separate API billing.' },
  anthropic: { label: 'Anthropic API', description: 'Use an Anthropic Console API key and a Claude model available to that API account. A Claude web subscription does not include API usage.' },
  copilot: { label: 'GitHub Copilot subscription', description: 'Use the bundled GitHub Copilot CLI with a GitHub account that has Copilot CLI access. No API key is needed. Available models and usage limits depend on your plan and organization policy.' }
}
const braveDashboard = 'https://api-dashboard.search.brave.com/'
type BraveStatus = Awaited<ReturnType<BestMeApi['checkBraveSearch']>>

export function SettingsScreen({ api }: { api: BestMeApi }) {
  const [settings, setSettings] = useState<Settings>()
  const [aiProfiles, setProfiles] = useState<AiProfiles>()
  const [activeProvider, setActiveProvider] = useState<Provider>('local')
  const [apiKeyUpdates, setApiKeyUpdates] = useState<NonNullable<SettingsInput['apiKeyUpdates']>>({})
  const [searchKey, setSearchKey] = useState<string>()
  const [status, setStatus] = useState<AiStatus>()
  const [braveStatus, setBraveStatus] = useState<BraveStatus>()
  const [busy, setBusy] = useState<'save' | 'ai' | 'brave' | 'copilot'>()
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  useEffect(() => {
    let active = true
    api.getSettings().then(value => {
      if (!active) return
      setSettings(value)
      setProfiles(value.aiProfiles ?? defaultAiProfiles(value.ai))
      setActiveProvider(value.ai.provider)
    })
      .catch(error => { if (active) setError(String(error)) })
    return () => { active = false }
  }, [api])
  if (!settings || !aiProfiles) return <p role={error ? 'alert' : 'status'}>{error || 'Loading settings…'}</p>
  const profileId = aiProfiles.selected[activeProvider]
  const config = aiProfiles.profiles.find(profile => profile.id === profileId)!
  const provider = providerChoices[config.provider]
  const apiKey = apiKeyUpdates[profileId]
  const keyConfigured = settings.configuredAiProfileIds?.includes(profileId)
    ?? (settings.ai.provider === activeProvider && settings.apiKeyConfigured)

  function change(patch: Partial<AiProfile>) {
    // An edited destination requires an explicit sharing decision.
    const updated = 'endpoint' in patch && activeProvider !== 'local'
      ? { ...patch, cloudManual: false, cloudBackground: false }
      : patch
    setProfiles(previous => previous && ({
      ...previous, profiles: previous.profiles.map(profile => profile.id === profileId ? { ...profile, ...updated } : profile)
    }))
    if ('endpoint' in patch) setStatus(undefined)
  }
  function selectProfile(id: string) {
    setProfiles(previous => previous && ({ ...previous, selected: { ...previous.selected, [activeProvider]: id } }))
    setStatus(undefined)
    setMessage('')
  }
  function addProfile() {
    const profile: AiProfile = { ...newAiConfig(activeProvider), id: crypto.randomUUID(), name: 'New connection' }
    setProfiles(previous => previous && ({
      selected: { ...previous.selected, [activeProvider]: profile.id }, profiles: [...previous.profiles, profile]
    }))
    setStatus(undefined)
    setMessage('')
  }
  function removeProfile() {
    setProfiles(previous => previous && ({
      selected: { ...previous.selected, [activeProvider]: activeProvider },
      profiles: previous.profiles.filter(profile => profile.id !== profileId)
    }))
    changeKey(undefined)
    setStatus(undefined)
    setMessage('Profile will be deleted when you save.')
  }
  function changeKey(value: string | undefined) {
    setApiKeyUpdates(previous => {
      const next = { ...previous }
      if (value === undefined) delete next[profileId]
      else next[profileId] = value
      return next
    })
    setStatus(undefined)
  }
  async function save(check: boolean) {
    if (!settings || !aiProfiles) return
    setBusy(check ? 'ai' : 'save'); setError(''); setMessage('')
    if (check) setStatus(undefined)
    try {
      const saved = await api.saveSettings({ aiProfiles, ai: config, keepRunning: settings.keepRunning, apiKeyUpdates, searchKey })
      setSettings(saved); setProfiles(saved.aiProfiles ?? defaultAiProfiles(saved.ai))
      setApiKeyUpdates({}); setSearchKey(undefined)
      setMessage('Settings saved on this device.')
      if (check) setStatus(await api.checkAi())
    } catch (error) { setError(String(error)) } finally { setBusy(undefined) }
  }
  async function openCopilot() {
    setBusy('copilot'); setError(''); setMessage(''); setStatus(undefined)
    try {
      await api.openCopilotLogin()
      setMessage('Complete GitHub sign-in in the terminal, then use Save & list models.')
    } catch (error) { setError(String(error)) } finally { setBusy(undefined) }
  }
  async function checkBrave() {
    setBusy('brave'); setError(''); setBraveStatus(undefined)
    try { setBraveStatus(await api.checkBraveSearch()) }
    catch (error) { setError(String(error)) } finally { setBusy(undefined) }
  }
  function submit(event: FormEvent) { event.preventDefault(); void save(false) }
  return <form onSubmit={submit}>
    <fieldset className="settings-fields stack" disabled={Boolean(busy)} aria-busy={Boolean(busy)} aria-label="BestMe settings">
    <section className="panel form-section">
      <h2>AI connection</h2>
      <label>Active provider<select value={activeProvider} onChange={event => {
        setActiveProvider(event.target.value as Provider)
        setStatus(undefined); setMessage('')
      }}>
        {providers.map(id => <option key={id} value={id}>{providerChoices[id].label}</option>)}
      </select></label>
      <div className="hint">{provider.description}</div>
      <div className="fields">
        <label>Connection profile<select value={profileId} onChange={event => selectProfile(event.target.value)}>
          {aiProfiles.profiles.filter(item => item.provider === config.provider).map(item =>
            <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        <label>Profile name<input required maxLength={80} value={config.name} onChange={e => change({ name: e.target.value })} /></label>
      </div>
      <div className="actions">
        {activeProvider !== 'copilot' && <button type="button" disabled={aiProfiles.profiles.length >= maxAiProfiles} onClick={addProfile}>New profile</button>}
        {profileId !== activeProvider && <button type="button" onClick={removeProfile}>Delete this profile on save</button>}
        <small className="muted">{activeProvider === 'copilot'
          ? 'Models and consent are saved here; sign-in is shared for BestMe.'
          : aiProfiles.profiles.length >= maxAiProfiles ? `Profile limit reached (${maxAiProfiles}).`
            : 'Each profile remembers its endpoint, model, key, and sharing preferences.'}</small>
      </div>
      {activeProvider === 'copilot' && <div className="inset form-section">
        <h3>Sign in to GitHub Copilot</h3>
        <ol className="settings-steps">
          <li>Open the sign-in terminal and follow the GitHub device-code instructions. Use the account that has Copilot CLI access.</li>
          <li>Keep BestMe open until sign-in finishes, especially with the portable Windows app.</li>
          <li>Return here, use Save &amp; list models, select a model, and save again.</li>
        </ol>
        <div className="actions"><button type="button" onClick={() => void openCopilot()}>
          {busy === 'copilot' ? 'Opening terminal…' : 'Open Copilot sign-in terminal'}
        </button></div>
      </div>}
      <div className="fields">
        {config.provider !== 'copilot' && <label>API base URL<input maxLength={512} value={config.endpoint} placeholder={defaultAiEndpoints[activeProvider]} onChange={e => change({ endpoint: e.target.value })} /></label>}
        <label>Text model ID<input maxLength={200} value={config.model} placeholder="Choose a model or enter its exact ID"
          onChange={e => change({ model: e.target.value })} />
        </label>
        {usesAiKey(config.provider) && <label>API key
          <input type="password" autoComplete="new-password" maxLength={4096} placeholder={keyConfigured ? 'Saved • leave blank to keep' : 'Paste your API key'}
            value={apiKey ?? ''} onChange={e => changeKey(e.target.value || undefined)} />
        </label>}
      </div>
      {Boolean(status?.models.length) && <label>Discovered models<select value={status!.models.includes(config.model) ? config.model : ''} onChange={e => change({ model: e.target.value })}>
        <option value="" disabled>Choose a model</option>
        {status!.models.map(model => <option key={model} value={model}>{model}</option>)}
      </select></label>}
      {usesAiKey(config.provider) && keyConfigured && <div className="actions">
        <button type="button" onClick={() => changeKey(apiKey === '' ? undefined : '')}>
          {apiKey === '' ? 'Undo key removal' : 'Remove saved AI key on save'}
        </button>
        {apiKey === '' && <small className="muted">Key removal pending</small>}
        {apiKey === undefined && <small className="muted">Changing the endpoint host clears the saved key.</small>}
      </div>}
      {config.provider !== 'local' && <div className="inset form-section">
        <h3>Cloud AI data sharing</h3>
        <div className="hint">Matching sends the job text and relevant resume sections: summary, skills, work and education. BestMe excludes dedicated name, email and phone fields; remove any contact details typed into free-text sections. Resume drafting sends summary, skills, work and education only.</div>
        <label className="check"><input type="checkbox" checked={config.cloudManual} onChange={e => change({ cloudManual: e.target.checked })} />Allow manual matching and resume drafting with this cloud provider</label>
        <label className="check"><input type="checkbox" checked={config.cloudBackground} onChange={e => change({ cloudBackground: e.target.checked })} />Allow automatic matching and search interpretation with this cloud provider</label>
      </div>}
      <div className="actions"><button type="button" onClick={() => void save(true)}>{busy === 'ai' ? 'Checking…' : 'Save & list models'}</button>
        {status && <span className={status.connected ? 'notice' : 'error'} role="status">{status.connected && status.models.length
          ? `${status.models.length} models found.${config.model && !status.models.includes(config.model) ? ' The selected model is not listed.' : ''}`
          : status.detail}</span>}
      </div>
    </section>
    <section className="panel form-section">
      <h2>Search and background</h2>
      <label>Brave Search API key (optional)<input type="password" autoComplete="new-password"
        value={searchKey ?? ''} maxLength={4096} onChange={e => { setSearchKey(e.target.value || undefined); setBraveStatus(undefined) }}
        placeholder={settings.searchKeyConfigured ? 'Saved • leave blank to keep' : 'Paste your search key'} /></label>
      <div className="hint">This is separate from your AI provider key. It adds cross-company discovery on public job sites and web search for learning resources. It cannot cover every job site. Company boards and built-in learning resources work without Brave.</div>
      <div className="hint">Create a Web Search API key in the official Brave dashboard, paste it above, and save. Brave receives search terms and requested skills, never your resume. Avoid personal details in searches. Your Brave plan sets quotas, rate limits, and possible charges.</div>
      <div className="actions">
        <button type="button" onClick={() => { void api.openExternal(braveDashboard).catch(error => setError(String(error))) }}>Open Brave Search API dashboard</button>
        <button type="button" disabled={!settings.searchKeyConfigured || searchKey !== undefined}
          onClick={() => void checkBrave()}>{busy === 'brave' ? 'Checking…' : 'Check saved Brave key'}</button>
      </div>
      <small role="status" className={braveStatus?.state === 'unavailable' ? 'error' : 'muted'}>
        {searchKey !== undefined ? 'Save settings before testing the changed key.'
          : braveStatus?.detail ?? (settings.searchKeyConfigured ? 'Configured · connection not checked.' : 'Not configured · Brave web discovery is off.')}
      </small>
      {settings.searchKeyConfigured && <div className="actions"><button type="button" onClick={() => {
        setSearchKey(searchKey === '' ? undefined : ''); setBraveStatus(undefined)
      }}>{searchKey === '' ? 'Undo key removal' : 'Remove saved search key on save'}</button>{searchKey === '' && <small className="muted">Key removal pending</small>}</div>}
      <label className="check"><input type="checkbox" checked={settings.keepRunning} onChange={event => setSettings({ ...settings, keepRunning: event.target.checked })} />Keep BestMe running in the tray or menu bar after closing the window</label>
      <small className="muted">If you quit or shut down, searches pause and catch up when BestMe restarts.</small>
    </section>
    <div className="actions"><button className="primary" type="submit">{busy === 'save' ? 'Saving…' : 'Save settings'}</button>
      {message && <span role="status" className="notice">{message}</span>}
    </div>
    {error && <div role="alert" className="error">{error}</div>}
    </fieldset>
  </form>
}
