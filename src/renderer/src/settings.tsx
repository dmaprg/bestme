import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ollamaEndpoint } from '../../core/ollama'
import {
  activeAiProfile, defaultAiEndpoints, defaultAiProfiles, maxAiProfiles, newAiConfig, providerNames, providers, usesAiKey,
  type AiProfile, type AiProfiles, type AiStatus, type Provider, type Settings, type SettingsInput
} from '../../core/settings'
import type { BestMeApi } from '../../shared/api'
import { OllamaSetup } from './ollama-setup'
import './settings.css'

const providerChoices: Record<Provider, string> = {
  local: 'Set up Ollama below, or connect to a trusted OpenAI-compatible server using the advanced settings. Processing stays local only when both the server and model are local.',
  openai: 'Connect to OpenAI or another service that supports OpenAI Chat Completions. Use an API key from that service. ChatGPT web subscriptions are separate from API billing.',
  anthropic: 'Use an Anthropic Console API key and a Claude text model. A Claude web subscription does not include API usage.',
  copilot: 'Use your GitHub Copilot subscription through the bundled CLI. No API key is needed. Available models depend on your plan and organization policy.'
}
const braveDashboard = 'https://api-dashboard.search.brave.com/'
type BraveStatus = Awaited<ReturnType<BestMeApi['checkBraveSearch']>>

export function SettingsScreen({ api, savedSettings, onSaved }: {
  api: BestMeApi
  savedSettings: Settings
  onSaved: (settings: Settings) => Promise<AiStatus>
}) {
  const [keepRunning, setKeepRunning] = useState(savedSettings.keepRunning)
  const [aiProfiles, setProfiles] = useState<AiProfiles>(() => savedSettings.aiProfiles ?? defaultAiProfiles(savedSettings.ai))
  const [activeProvider, setActiveProvider] = useState<Provider>(savedSettings.ai.provider)
  const [apiKeyUpdates, setApiKeyUpdates] = useState<NonNullable<SettingsInput['apiKeyUpdates']>>({})
  const [searchKey, setSearchKey] = useState<string>()
  const [status, setStatus] = useState<AiStatus>()
  const [braveStatus, setBraveStatus] = useState<BraveStatus>()
  const [busy, setBusy] = useState<'save' | 'ai' | 'brave' | 'copilot'>()
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const previousSettings = useRef(savedSettings)
  useEffect(() => {
    const before = activeAiProfile(previousSettings.current)
    const after = activeAiProfile(savedSettings)
    previousSettings.current = savedSettings
    // A status bar model change should not erase any unsaved connection edits.
    if (before.id === after.id && before.model !== after.model) {
      setProfiles(value => ({ ...value, profiles: value.profiles.map(profile =>
        profile.id === before.id && profile.model === before.model ? { ...profile, model: after.model } : profile) }))
    }
  }, [savedSettings])
  const settings = savedSettings
  const profileId = aiProfiles.selected[activeProvider]
  const config = aiProfiles.profiles.find(profile => profile.id === profileId)!
  const apiKey = apiKeyUpdates[profileId]
  const keyConfigured = settings.configuredAiProfileIds?.includes(profileId)
    ?? (settings.ai.provider === activeProvider && settings.apiKeyConfigured)

  function change(patch: Partial<AiProfile>) {
    // An edited destination requires an explicit sharing decision.
    const updated = 'endpoint' in patch
      ? activeProvider === 'local' ? { managedLocal: false, ...patch } : { ...patch, cloudManual: false, cloudBackground: false }
      : patch
    setProfiles(previous => previous && ({
      ...previous, profiles: previous.profiles.map(profile => profile.id === profileId ? { ...profile, ...updated } : profile)
    }))
    if ('endpoint' in patch || 'copilotLogin' in patch) setStatus(undefined)
  }
  function selectProfile(id: string) {
    setProfiles(previous => previous && ({ ...previous, selected: { ...previous.selected, [activeProvider]: id } }))
    setStatus(undefined)
    setMessage('')
  }
  function addProfile() {
    const num = aiProfiles.profiles.filter(item => item.provider === activeProvider).length + 1
    const profile: AiProfile = { ...newAiConfig(activeProvider), id: crypto.randomUUID(), name: `${providerNames[activeProvider]} ${num}` }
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
    setBusy(check ? 'ai' : 'save'); setError(''); setMessage('')
    if (check) setStatus(undefined)
    try {
      const saved = await api.saveSettings({ aiProfiles, ai: config, keepRunning, apiKeyUpdates, searchKey })
      setProfiles(saved.aiProfiles ?? defaultAiProfiles(saved.ai))
      setApiKeyUpdates({}); setSearchKey(undefined)
      setMessage('Settings saved on this device.')
      const checking = onSaved(saved)
      if (check) setStatus(await checking)
    } catch (error) { setError(String(error)) } finally { setBusy(undefined) }
  }
  async function openCopilot() {
    setBusy('copilot'); setError(''); setMessage(''); setStatus(undefined)
    try {
      await api.openCopilotLogin()
      if (config.copilotLogin === 'cli') change({ copilotLogin: 'bestme' })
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
      <h2>AI connections</h2>
      <p className="hint ai-settings-intro">Select the AI BestMe should use. Save your choice, then switch models from the status bar.</p>
      <div className="provider-cards" role="group" aria-label="AI providers">
      {providers.map(id => <section key={id} className={`provider-card ${activeProvider === id ? 'provider-card-active' : ''}`}>
        <label className="provider-choice">
          <input type="radio" name="ai-provider" checked={activeProvider === id} onChange={() => {
            setActiveProvider(id); setStatus(undefined); setMessage('')
          }} />
          <span>{providerNames[id]}</span>
          {settings.ai.provider === id && <small className="pill">In use</small>}
        </label>
      {activeProvider === id && <div className="form-section provider-options">
      <div className="hint">{providerChoices[id]}</div>
      <div className="fields">
        <label>Connection profile<select value={profileId} onChange={event => selectProfile(event.target.value)}>
          {aiProfiles.profiles.filter(item => item.provider === config.provider).map(item =>
            <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        <label>Profile name<input required maxLength={80} value={config.name} onChange={e => change({ name: e.target.value })} /></label>
      </div>
      <div className="actions">
        <button type="button" disabled={aiProfiles.profiles.length >= maxAiProfiles} onClick={addProfile}>New profile</button>
        {profileId !== activeProvider && <button type="button" onClick={removeProfile}>Delete this profile on save</button>}
        <small className="muted">{activeProvider === 'copilot'
          ? 'Each profile remembers its model, sign-in source, and sharing preferences.'
          : aiProfiles.profiles.length >= maxAiProfiles ? `Profile limit reached (${maxAiProfiles}).`
            : 'Each profile remembers its endpoint, model, key, and sharing preferences.'}</small>
      </div>
      {activeProvider === 'local' && <OllamaSetup api={api} key={profileId} model={config.model}
        onPrepared={model => change({ endpoint: ollamaEndpoint, model, managedLocal: true })} />}
      {activeProvider === 'copilot' && <div className="inset form-section">
        <h3>GitHub Copilot sign-in</h3>
        <label>Sign-in source<select value={config.copilotLogin ?? 'auto'}
          onChange={e => change({ copilotLogin: e.target.value as AiProfile['copilotLogin'] })}>
          <option value="auto">Automatic (BestMe login or existing CLI login)</option>
          <option value="cli">Use my existing Copilot CLI login</option>
          <option value="bestme">Use the separate BestMe login</option>
        </select></label>
        <ol className="settings-steps">
          <li>If you already ran <code>copilot login</code>, choose the existing CLI login and use Save &amp; list models.</li>
          <li>For a separate BestMe login, open the sign-in terminal below and follow the GitHub device-code instructions. Keep BestMe open while you sign in.</li>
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
        {status && <span className={status.connected ? 'notice' : 'error'} role="status">{status.detail}</span>}
      </div>
      </div>}
      </section>)}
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
      <label className="check"><input type="checkbox" checked={keepRunning} onChange={event => setKeepRunning(event.target.checked)} />Keep BestMe running in the tray or menu bar after closing the window</label>
      <small className="muted">If you quit or shut down, searches pause and catch up when BestMe restarts.</small>
    </section>
    <div className="actions"><button className="primary" type="submit">{busy === 'save' ? 'Saving…' : 'Save settings'}</button>
      {message && <span role="status" className="notice">{message}</span>}
    </div>
    {error && <div role="alert" className="error">{error}</div>}
    </fieldset>
  </form>
}
