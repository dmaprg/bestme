import { useLanguage, languages, type Language } from './i18n'
import { Fragment, useEffect, useRef, useState, type FormEvent } from 'react'
import {
  defaultAiEndpoints, defaultAiProfiles, formatPhone, linkedInPrefix, maxAiProfiles, newAiConfig, profileChoices, providers, usesAiKey,
  optimizationFocus, pageLayoutSchema, pageMargins, paperDimensions, paperSizeSchema, regions, type PersonalProfile,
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

async function preparePhoto(file: File) {
  const invalid = new Error('Choose a valid JPEG, PNG or WebP photo up to 10 MB.')
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024) throw invalid
  const bitmap = await createImageBitmap(file).catch(() => { throw invalid })
  try {
    const canvas = document.createElement('canvas')
    const size = Math.min(bitmap.width, bitmap.height)
    canvas.width = canvas.height = Math.min(384, size)
    const context = canvas.getContext('2d')
    if (!context || !size) throw invalid
    context.fillStyle = 'white'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(bitmap, (bitmap.width - size) / 2, (bitmap.height - size) / 2, size, size,
      0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', 0.9)
  } finally {
    bitmap.close()
  }
}

function PhotoLibrary({ api }: { api: BestMeApi }) {
  const { t } = useLanguage()
  const input = useRef<HTMLInputElement>(null)
  const [photos, setPhotos] = useState<string[]>([])
  const [selected, setSelected] = useState<number>()
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  useEffect(() => {
    api.listPhotos().then(items => { setPhotos(items); setBusy(false) }, error => setError(String(error)))
  }, [api])

  async function change(selection: File[] | number) {
    setError('')
    setBusy(true)
    try {
      if (typeof selection !== 'number' && photos.length + selection.length > 3) throw new Error('Choose up to three photos.')
      const next = typeof selection === 'number' ? photos.filter((_, index) => index !== selection)
        : [...new Set([...photos, ...await Promise.all(selection.map(preparePhoto))])]
      setPhotos(await api.savePhotos(next))
      setSelected(undefined)
    } catch (error) {
      setError(error instanceof Error ? t(error.message) : String(error))
    } finally { setBusy(false) }
  }

  return <>
    <h3>{t('Resume photo')} · {photos.length}/3</h3>
    <small>{t('Try different photos in resume templates that contain a photo, then save a PDF or Word file on this device.')}</small>
    <div className="actions photo-library">
      {photos.map((photo, index) => <button key={index} type="button" disabled={busy}
        aria-pressed={selected === index} className="photo-choice"
        onClick={() => setSelected(selected === index ? undefined : index)}>
        <img width="80" height="80" alt={`${t('Resume photo')} ${index + 1}`} src={photo} />
      </button>)}
      <input style={{ display: 'none' }} multiple ref={input} type="file" accept="image/jpeg,image/png,image/webp" disabled={busy || photos.length >= 3}
        onChange={event => {
          const files = Array.from(event.currentTarget.files ?? [])
          event.currentTarget.value = ''
          if (files.length) void change(files)
        }} />
      <div className="photo-controls">
        <button type="button" disabled={busy || photos.length >= 3} onClick={() => input.current?.click()}>{t('Upload photo')}</button>
        <button type="button" disabled={busy || selected === undefined}
          onClick={() => selected !== undefined && void change(selected)}>{t('Remove photo')}</button>
      </div>
    </div>
    {error && <div role="alert" className="error">{error}</div>}
  </>
}

const profileFields = [
  ['firstName', 'Legal first name', 'text'], ['lastName', 'Legal last name', 'text'], ['preferredName', 'Preferred first name', 'text'],
  ['street', 'Street address', 'text'], ['city', 'City', 'text'], ['county', 'County', 'text'],
  ['state', 'State / Province', 'text'], ['postalCode', 'Postal code', 'text'], ['email', 'Email', 'email']
] as const
const choiceLabels = {
  suffix: 'Suffix', residency: 'US residency status', age18: 'At least 18 years old?',
  gender: 'Gender', race: 'Race', authorized: 'Authorized to work in the US?',
  sponsorship: 'Require visa sponsorship?', veteran: 'Veteran status', disability: 'Disability status'
} as const

export function SettingsScreen({ api, onDirtyChange, onLeave, cancelLeave }: {
  api: BestMeApi; onDirtyChange: (dirty: boolean) => void; onLeave?: () => void; cancelLeave: () => void
}) {
  const { t, language, setLanguage } = useLanguage()
  const [settings, setSettings] = useState<Settings>()
  const [baseline, setBaseline] = useState<Settings>()
  const form = useRef<HTMLFormElement>(null)
  const [copyStatus, setCopyStatus] = useState<'copied' | 'failed'>()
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
      setBaseline(value)
      setProfiles(value.aiProfiles ?? defaultAiProfiles(value.ai))
      setActiveProvider(value.ai.provider)
    })
      .catch(error => { if (active) setError(String(error)) })
    return () => { active = false }
  }, [api])
  const dirty = !!settings && !!baseline && (JSON.stringify(settings) !== JSON.stringify(baseline)
    || activeProvider !== baseline.ai.provider || JSON.stringify(aiProfiles) !== JSON.stringify(baseline.aiProfiles ?? defaultAiProfiles(baseline.ai))
    || Object.keys(apiKeyUpdates).length > 0 || searchKey !== undefined)
  useEffect(() => { onDirtyChange(dirty) }, [dirty, onDirtyChange])
  if (!settings || !aiProfiles) return <p role={error ? 'alert' : 'status'}>{error || t("Loading settings…")}</p>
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
    setMessage(t("Profile will be deleted when you save."))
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
  const personal = settings.personalProfile ?? {}
  const focus = settings.optimization ?? optimizationFocus.options
  function editProfile(key: keyof PersonalProfile, value: string) {
    setCopyStatus(undefined)
    setMessage('')
    setSettings(previous => previous && ({ ...previous, personalProfile: { ...previous.personalProfile, [key]: value } }))
  }
  function normalizedProfile() {
    const phoneCode = personal.phoneCode || '+1'
    return { ...personal, phoneCode, phone: formatPhone(personal.phone || '', phoneCode) }
  }
  async function save(check: boolean, leave?: () => void) {
    if (!settings || !aiProfiles || busy) return
    setBusy(check ? 'ai' : 'save'); setError(''); setMessage('')
    if (check) setStatus(undefined)
    try {
      const saved = await api.saveSettings({ aiProfiles, ai: config, keepRunning: settings.keepRunning,
        personalProfile: normalizedProfile(), resumeLanguage: settings.resumeLanguage, matchLanguage: settings.matchLanguage ?? language,
        paperSize: settings.paperSize, pageLayout: settings.pageLayout, optimization: settings.optimization, extraPrompt: settings.extraPrompt,
        apiKeyUpdates, searchKey })
      setBaseline(saved)
      setSettings(saved); setProfiles(saved.aiProfiles ?? defaultAiProfiles(saved.ai))
      setApiKeyUpdates({}); setSearchKey(undefined)
      setMessage(t("Settings saved on this device."))
      if (check) setStatus(await api.checkAi())
      leave?.()
    } catch (error) { setError(String(error)) } finally { setBusy(undefined) }
  }
  async function openCopilot() {
    setBusy('copilot'); setError(''); setMessage(''); setStatus(undefined)
    try {
      await api.openCopilotLogin()
      setMessage(t("Complete GitHub sign-in in the terminal, then use Save & list models."))
    } catch (error) { setError(String(error)) } finally { setBusy(undefined) }
  }
  async function checkBrave() {
    setBusy('brave'); setError(''); setBraveStatus(undefined)
    try { setBraveStatus(await api.checkBraveSearch()) }
    catch (error) { setError(String(error)) } finally { setBusy(undefined) }
  }
  function submit(event: FormEvent) { event.preventDefault(); void save(false) }
  return <form ref={form} id="settings-form" onSubmit={submit} lang={language} dir={language === 'ar' ? 'rtl' : 'ltr'}>
    {onLeave && <dialog className="studio-dialog" ref={node => { if (node && !node.open) node.showModal() }}
      onCancel={cancelLeave}>
      <h2>{t('Save settings before leaving?')}</h2>
      <p>{t('Unsaved changes will be lost.')}</p>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="actions">
        <button type="button" className="primary" disabled={!!busy} onClick={() => {
          if (!form.current?.checkValidity()) {
            cancelLeave()
            requestAnimationFrame(() => form.current?.reportValidity())
          } else void save(false, onLeave)
        }}>{t('Save settings')}</button>
        <button type="button" disabled={!!busy} onClick={onLeave}>{t('Discard')}</button>
        <button type="button" disabled={!!busy} onClick={cancelLeave}>{t('Cancel')}</button>
      </div>
    </dialog>}
    <fieldset className="settings-fields stack" disabled={Boolean(busy)} aria-busy={Boolean(busy)} aria-label={t("BestMe settings")}>
    <section className="panel form-section">
      <div className="fields"><label>{t('Software language')}
        <select value={language} onChange={event => setLanguage(event.target.value as Language)}>
          {Object.entries(languages).map(([code, label]) =>
            <option key={code} value={code} lang={code} dir="auto">{label}</option>)}
        </select>
      </label>
      <label>{t('Generated Resume language')}
        <select value={settings.resumeLanguage ?? 'en'} onChange={event => setSettings({ ...settings, resumeLanguage: event.target.value as Language })}>
          {Object.entries(languages).map(([code, label]) =>
            <option key={code} value={code} lang={code} dir="auto">{label}</option>)}
        </select>
      </label>
      <label>{t('Match analysis language')}
        <select value={settings.matchLanguage ?? language} onChange={event => setSettings({ ...settings, matchLanguage: event.target.value as Language })}>
          {Object.entries(languages).map(([code, label]) =>
            <option key={code} value={code} lang={code} dir="auto">{label}</option>)}
        </select>
      </label></div>
    </section>
    <section className="panel form-section profile-panel">
      <div className="actions profile-heading"><h2>{t('Profile')}</h2>
        <button type="button" disabled={!Object.entries(personal).some(([key, value]) => key !== 'phoneCode' && value?.trim() && value !== linkedInPrefix)}
          onClick={event => {
            if (!event.currentTarget.form?.reportValidity()) return
            void api.copyProfile(normalizedProfile())
              .then(() => setCopyStatus('copied'), () => setCopyStatus('failed'))
          }}>{t('Copy profile for extension')}</button>
        {copyStatus === 'copied'
          ? <small className="copy-instructions" role="status">{t(`Paste in Browser Extension BestMe's "Application answers", and save.`)}</small>
          : <small className="copy-instructions">{t("To be Pasted to Browser Extension's Application Answers form")}</small>}
        {copyStatus === 'failed' && <small role="alert" className="error">{t('Could not copy profile.')}</small>}
        {dirty && <small role="status" className="unsaved-settings">{t('Unsaved changes')}</small>}
      </div>
      <div className="profile-fields">
        {profileFields.map(([key, label, type]) => <Fragment key={key}>{key === 'email' && <span className="profile-break" />}<label data-field={key}>{t(label)}
          <input type={type} maxLength={400} list={key === 'state' ? 'regions' : undefined}
            value={personal[key] ?? ''} onChange={event => editProfile(key, event.target.value)} />
        </label></Fragment>)}
        <datalist id="regions">{regions.map(region => <option key={region} value={region} />)}</datalist>
        <div className="profile-phone">
          <label>{t('Dial code')}<input dir="ltr" type="tel" maxLength={4} pattern="\+[1-9][0-9]{0,2}"
            value={personal.phoneCode ?? '+1'} onChange={e => editProfile('phoneCode', e.target.value)} /></label>
          <label>{t('Phone')}<input type="tel" dir="ltr" maxLength={40} value={personal.phone ?? ''}
            onChange={e => editProfile('phone', formatPhone(e.target.value, personal.phoneCode))} /></label>
        </div>
        {Object.entries(choiceLabels).map(([key, label]) => {
          const field = key as keyof typeof choiceLabels
          return <Fragment key={key}>{key === 'authorized' && <span className="profile-break wide" />}<label data-field={key}>{t(label)}
            <select title={personal[field] && t(personal[field])} value={personal[field] ?? ''} onChange={event => editProfile(field, event.target.value)}>
              <option value="">—</option>
              {profileChoices[field].map(option => <option key={option} value={option}>
                {option === 'No' && language === 'en' ? option : t(option === 'No' ? 'No (answer)' : option)}
              </option>)}
            </select>
          </label></Fragment>
        })}
        <label data-field="linkedin">{t('LinkedIn profile URL')}
          <input dir="ltr" type="url" maxLength={400} value={personal.linkedin || linkedInPrefix}
            onChange={event => editProfile('linkedin', event.target.value.replace(linkedInPrefix + 'https://', 'https://'))} />
        </label>
      </div>
    </section>
    <section className="panel form-section">
      <h2>{t('Resume Elements')}</h2>
      <div className="resume-elements">
        <div className="form-section"><PhotoLibrary api={api} /></div>
        <div className="form-section paper-options">
        <label>{t('Paper size')}
          <select value={settings.paperSize ?? 'Letter'} onChange={event =>
            setSettings({ ...settings, paperSize: paperSizeSchema.parse(event.target.value) })}>
            {paperSizeSchema.options.map(size => <option key={size} value={size}>
              {size} · {paperDimensions[size].join(' × ')} mm
            </option>)}
          </select>
        </label>
        <label>{t('Paper layout')}
          <select value={settings.pageLayout ?? 'Normal'} onChange={event =>
            setSettings({ ...settings, pageLayout: pageLayoutSchema.parse(event.target.value) })}>
            {pageLayoutSchema.options.map(layout => <option key={layout} value={layout}>
              {t(layout)} · {[...new Set(pageMargins[layout])].join(' / ')} mm
            </option>)}
          </select>
          <small>{t('Margins: top and bottom / sides')}</small>
        </label>
        </div>
        <div className="form-section optimization-options">
          <h3>{t('AI optimization')}</h3>
          <div className="actions">
            {optimizationFocus.options.map(option => <label className="check" key={option}>
              <input type="checkbox" checked={focus.includes(option)} disabled={focus.length === 1 && focus.includes(option)}
                onChange={event => setSettings({ ...settings, optimization: event.target.checked
                  ? [...focus, option] : focus.filter(item => item !== option) })} />
              {t(option)}
            </label>)}
          </div>
          <div className="extra-prompt">
            <label>{t('Optional: Add an additional AI prompt file')}
              <textarea dir="ltr" rows={2} spellCheck={false} maxLength={1000} value={settings.extraPrompt ?? ''} placeholder="C:\\Resumes\\my-prompt.txt"
                onChange={event => setSettings({ ...settings, extraPrompt: event.target.value.replace(/[\r\n]+/g, '') })} /></label>
            <button type="button" onClick={() => void api.choosePromptFile().then(path => {
              if (path) setSettings(previous => previous && ({ ...previous, extraPrompt: path }))
            }, error => setError(String(error)))}>{t('Choose file…')}</button>
          </div>
          <small>{t('Used together with the built-in prompt when you click Generate resume. Plain text, sent to your selected AI. If it conflicts with a built-in rule, BestMe asks you first. Leave blank to turn it off.')}</small>
        </div>
      </div>
    </section>
    <section className="panel form-section">
      <h2>{t("AI connection")}</h2>
      <label>{t("Active provider")}<select value={activeProvider} onChange={event => {
        setActiveProvider(event.target.value as Provider)
        setStatus(undefined); setMessage('')
      }}>
        {providers.map(id => <option key={id} value={id}>{t(providerChoices[id].label)}</option>)}
      </select></label>
      <div className="hint provider-note">{t(provider.description)}</div>
      <div className="fields">
        <label>{t("Connection profile")}<select value={profileId} onChange={event => selectProfile(event.target.value)}>
          {aiProfiles.profiles.filter(item => item.provider === config.provider).map(item =>
            <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        <label>{t("Profile name")}<input required maxLength={80} value={config.name} onChange={e => change({ name: e.target.value })} /></label>
      </div>
      <div className="actions">
        {activeProvider !== 'copilot' && <button type="button" disabled={aiProfiles.profiles.length >= maxAiProfiles} onClick={addProfile}>{t("New profile")}</button>}
        {profileId !== activeProvider && <button type="button" onClick={removeProfile}>{t("Delete this profile on save")}</button>}
        <small className="muted">{activeProvider === 'copilot'
          ? t("Models and consent are saved here; sign-in is shared for BestMe.")
          : aiProfiles.profiles.length >= maxAiProfiles ? `${t('Profile limit reached')} (${maxAiProfiles}).`
            : t("Each profile remembers its endpoint, model, key, and sharing preferences.")}</small>
      </div>
      {activeProvider === 'copilot' && <div className="inset form-section copilot-login">
        <h3>{t("Sign in to GitHub Copilot")}</h3>
        <ol className="settings-steps">
          <li>{t("Authorize GitHub Copilot in your browser. Only enter a device code if the terminal shows one.")}</li>
          <li>{t("Keep BestMe open until sign-in finishes, especially with the portable Windows app.")}</li>
          <li>{t("Return here, use Save & list models, select a model, and save again.")}</li>
        </ol>
        <div className="actions"><button type="button" onClick={() => void openCopilot()}>
          {busy === 'copilot' ? t("Opening terminal…") : t("Open Copilot sign-in terminal")}
        </button></div>
      </div>}
      <div className="fields">
        {config.provider !== 'copilot' && <label>{t("API base URL")}<input maxLength={512} value={config.endpoint} placeholder={defaultAiEndpoints[activeProvider]} onChange={e => change({ endpoint: e.target.value })} /></label>}
        <label>{t("Text model ID")}<input maxLength={200} value={config.model} placeholder={t("Choose a model or enter its exact ID")}
          onChange={e => change({ model: e.target.value })} />
        </label>
        {usesAiKey(config.provider) && <label>{t("API key")}
          <input type="password" autoComplete="new-password" maxLength={4096} placeholder={keyConfigured ? t("Saved • leave blank to keep") : t("Paste your API key")}
            value={apiKey ?? ''} onChange={e => changeKey(e.target.value || undefined)} />
        </label>}
      </div>
      {Boolean(status?.models.length) && <label>{t("Discovered models")}<select value={status!.models.includes(config.model) ? config.model : ''} onChange={e => change({ model: e.target.value })}>
        <option value="" disabled>{t("Choose a model")}</option>
        {status!.models.map(model => <option key={model} value={model}>{model}</option>)}
      </select></label>}
      {usesAiKey(config.provider) && keyConfigured && <div className="actions">
        <button type="button" onClick={() => changeKey(apiKey === '' ? undefined : '')}>
          {apiKey === '' ? t("Undo key removal") : t("Remove saved AI key on save")}
        </button>
        {apiKey === '' && <small className="muted">{t("Key removal pending")}</small>}
        {apiKey === undefined && <small className="muted">{t("Changing the endpoint host clears the saved key.")}</small>}
      </div>}
      {config.provider !== 'local' && <div className="inset form-section settings-notes">
        <h3>{t("Cloud AI data sharing")}</h3>
        <div className="hint">{t("Matching sends the job text and relevant resume sections: summary, skills, work and education. BestMe excludes dedicated name, email and phone fields; remove any contact details typed into free-text sections. Resume drafting sends summary, skills, work and education only.")} {t("AI-assisted import sends the resume text with email, phone and links hidden. The name is also hidden when BestMe can match it to your email or LinkedIn address.")}</div>
        <label className="check"><input type="checkbox" checked={config.cloudManual} onChange={e => change({ cloudManual: e.target.checked })} />{t("Allow manual matching, resume import, drafting and editing with this cloud provider")}</label>
        <label className="check"><input type="checkbox" checked={config.cloudBackground} onChange={e => change({ cloudBackground: e.target.checked })} />{t("Allow automatic matching and search interpretation with this cloud provider")}</label>
      </div>}
      <div className="actions"><button type="button" onClick={() => void save(true)}>{busy === 'ai' ? t("Checking…") : t("Save & list models")}</button>
        {status && <span className={status.connected ? 'notice' : 'error'} role="status">{status.connected && status.models.length
          ? `${t('Models found')}: ${status.models.length}.${config.model && !status.models.includes(config.model) ? t(" The selected model is not listed.") : ''}`
          : status.detail}</span>}
      </div>
    </section>
    <section className="panel form-section settings-notes">
      <h2>{t("Search and background")}</h2>
      <label>{t("Brave Search API key (optional)")}<input type="password" autoComplete="new-password"
        value={searchKey ?? ''} maxLength={4096} onChange={e => { setSearchKey(e.target.value || undefined); setBraveStatus(undefined) }}
        placeholder={settings.searchKeyConfigured ? t("Saved • leave blank to keep") : t("Paste your search key")} /></label>
      <div className="hint">{t("This is separate from your AI provider key. It adds cross-company discovery on public job sites and web search for learning resources. It cannot cover every job site. Company boards and built-in learning resources work without Brave.")}</div>
      <div className="hint">{t("Create a Web Search API key in the official Brave dashboard, paste it above, and save. Brave receives search terms and requested skills, never your resume. Avoid personal details in searches. Your Brave plan sets quotas, rate limits, and possible charges.")}</div>
      <div className="actions">
        <button type="button" onClick={() => { void api.openExternal(braveDashboard).catch(error => setError(String(error))) }}>{t("Open Brave Search API dashboard")}</button>
        <button type="button" disabled={!settings.searchKeyConfigured || searchKey !== undefined}
          onClick={() => void checkBrave()}>{busy === 'brave' ? t("Checking…") : t("Check saved Brave key")}</button>
      </div>
      <small role="status" className={braveStatus?.state === 'unavailable' ? 'error' : 'muted'}>
        {searchKey !== undefined ? t("Save settings before testing the changed key.")
          : braveStatus?.detail ?? (settings.searchKeyConfigured ? t("Configured · connection not checked.") : t("Not configured · Brave web discovery is off."))}
      </small>
      {settings.searchKeyConfigured && <div className="actions"><button type="button" onClick={() => {
        setSearchKey(searchKey === '' ? undefined : ''); setBraveStatus(undefined)
      }}>{searchKey === '' ? t("Undo key removal") : t("Remove saved search key on save")}</button>{searchKey === '' && <small className="muted">{t("Key removal pending")}</small>}</div>}
      <label className="check"><input type="checkbox" checked={settings.keepRunning} onChange={event => setSettings({ ...settings, keepRunning: event.target.checked })} />{t("Keep BestMe running in the tray or menu bar after closing the window")}</label>
      <small className="muted">{t("If you quit or shut down, searches pause and catch up when BestMe restarts.")}</small>
    </section>
    <div className="actions"><button className="primary" type="submit">{busy === 'save' ? t("Saving…") : t("Save settings")}</button>
      {message && !dirty && <span role="status" className="notice">{message}</span>}
    </div>
    {error && <div role="alert" className="error">{error}</div>}
    </fieldset>
  </form>
}
