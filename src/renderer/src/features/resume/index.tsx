import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  emptyResume, parseResumeText, renderResumePreview, resumeLanguages, resumeLanguageSchema, resumeTemplateKey,
  resumeTemplateLabel, templateSelection, type Resume, type ResumeVersion, type TemplateCard
} from '../../../../core/resume'
import type { BestMeApi } from '../../../../shared/api'
import { TemplateGallery } from './TemplateGallery'
import './resume.css'

type ResumeApi = Pick<BestMeApi, 'listResumes' | 'saveResume' | 'importResume' | 'exportResume' |
  'saveTemplateSample' | 'suggestResume' | 'suggestSkills' | 'listTemplates' | 'importTemplate' | 'deleteTemplate'>

const steps = ['Profile', 'Experience', 'Education', 'Preview'] as const
type Step = typeof steps[number]
type Feedback = { message: string; error?: boolean }

const blankExperience = (): Resume['experience'][number] => ({
  role: '', company: '', location: '', startDate: '', endDate: '', highlights: []
})
const blankEducation = (): Resume['education'][number] => ({
  degree: '', school: '', location: '', startDate: '', endDate: '', details: []
})
const sortedVersions = (versions: ResumeVersion[]) => [...versions].sort((a, b) =>
  b.createdAt.localeCompare(a.createdAt) || b.version - a.version)
const normalizeLines = (values: string[]) => values.map((value) => value.trim()).filter(Boolean)

function documentFields({ sourceText: _reviewOnly, ...resume }: Resume): Resume {
  return {
    ...resume,
    skills: normalizeLines(resume.skills),
    experience: resume.experience.map((entry) => ({ ...entry, highlights: normalizeLines(entry.highlights) }))
      .filter((entry) => entry.highlights.length || [entry.role, entry.company, entry.location, entry.startDate, entry.endDate].some((text) => text.trim())),
    education: resume.education.map((entry) => ({ ...entry, details: normalizeLines(entry.details) }))
      .filter((entry) => entry.details.length || [entry.degree, entry.school, entry.location, entry.startDate, entry.endDate].some((text) => text.trim()))
  }
}

function TextField({ label, value, onChange, type = 'text', placeholder }: {
  label: string; value: string; onChange(value: string): void; type?: 'text' | 'email' | 'tel'; placeholder?: string
}) {
  return <label className="resume-field">
    <span>{label}</span>
    <input type={type} value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} />
  </label>
}

function TextArea({ label, value, onChange, rows = 4 }: {
  label: string; value: string; onChange(value: string): void; rows?: number
}) {
  return <label className="resume-field">
    <span>{label}</span>
    <textarea rows={rows} value={value} onChange={(event) => onChange(event.target.value)} />
  </label>
}

function ResumePreview({ resume }: { resume: Resume }) {
  return <div className="resume-preview" role="region" aria-label="Resume template preview" tabIndex={0} ref={(element) => {
    if (!element) return
    // Share the escaped print markup and styles without a frame or app-wide CSS changes.
    const root = element.shadowRoot ?? element.attachShadow({ mode: 'open' })
    root.innerHTML = renderResumePreview(resume)
  }} />
}

function Entries<T extends { location: string; startDate: string; endDate: string }>({
  singular, entries, create, onChange, fields
}: {
  singular: string; entries: T[]; create(): T; onChange(entries: T[]): void
  fields: (entry: T, update: (entry: Partial<T>) => void) => ReactNode
}) {
  return <div className="stack resume-entries">
    {entries.map((entry, index) => {
      const update = (patch: Partial<T>) => onChange(entries.map((item, position) => position === index ? { ...item, ...patch } : item))
      return <fieldset className="resume-entry" key={index}>
        <legend>{singular} {index + 1}</legend>
        <div className="fields resume-fields">
          {fields(entry, update)}
          <TextField label="Location" value={entry.location} onChange={(location) => update({ ...entry, location })} />
          <TextField label="Start date" value={entry.startDate} placeholder="e.g. Jan 2022" onChange={(startDate) => update({ ...entry, startDate })} />
          <TextField label="End date" value={entry.endDate} placeholder="e.g. Present" onChange={(endDate) => update({ ...entry, endDate })} />
        </div>
        <div className="actions resume-actions">
          <button type="button" onClick={() => onChange(entries.filter((_, position) => position !== index))}>
            Remove {singular.toLowerCase()} {index + 1}
          </button>
        </div>
      </fieldset>
    })}
    {!entries.length && <p>No {singular.toLowerCase()} entries yet.</p>}
    <div className="actions resume-actions">
      <button type="button" onClick={() => onChange([...entries, create()])}>Add {singular.toLowerCase()}</button>
    </div>
  </div>
}

const resumeLabel = (resume: Resume) => `${resume.title || resume.name || 'Untitled resume'} [模板: ${resumeTemplateLabel(resume)}]`
const versionLabel = (version: ResumeVersion, draft?: Resume) => {
  const date = new Date(version.createdAt)
  return `${resumeLabel(draft ? { ...version.resume, template: draft.template, customTemplate: draft.customTemplate } : version.resume)} · v${version.version}${Number.isNaN(date.getTime()) ? '' : ` · ${date.toLocaleString()}`}`
}
const aDefault = (templates: TemplateCard[]) => templates[0] ? templateSelection(templates[0].sample) : { template: 'classic' as const, customTemplate: undefined }

export function ResumeScreen({ api, templatesVisible, templatePaneId, onTemplatesVisible }: {
  api: ResumeApi
  templatesVisible: boolean
  templatePaneId: string
  onTemplatesVisible: (visible: boolean) => void
}) {
  const [versions, setVersions] = useState<ResumeVersion[]>([])
  const [templates, setTemplates] = useState<TemplateCard[]>([])
  const [selected, setSelected] = useState<ResumeVersion>()
  const [draft, setDraft] = useState<Resume>(emptyResume)
  const [step, setStep] = useState<Step>('Profile')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<string>()
  const [feedback, setFeedback] = useState<Feedback>()
  const [showPaste, setShowPaste] = useState(false)
  const [pastedText, setPastedText] = useState('')
  const [suggestion, setSuggestion] = useState('')
  const [skillSuggestions, setSkillSuggestions] = useState<string[]>([])
  const suggestionField = useRef<HTMLTextAreaElement>(null)
  const templatePane = useRef<HTMLElement>(null)
  const focusTemplateOnOpen = useRef(false)
  const disabled = loading || !!busy

  useEffect(() => {
    if (templatesVisible && focusTemplateOnOpen.current) {
      focusTemplateOnOpen.current = false
      templatePane.current?.focus()
    }
  }, [templatesVisible])

  useEffect(() => {
    let active = true
    async function loadVersions() {
      try {
        const [versions, available] = await Promise.all([api.listResumes(), api.listTemplates()])
        if (!active) return
        const saved = sortedVersions(versions)
        setVersions(saved)
        setTemplates(available)
        if (saved[0]) {
          setSelected(saved[0])
          setDraft(saved[0].resume)
        } else setDraft({ ...emptyResume(), ...aDefault(available) })
      } catch (error) {
        if (active) setFeedback({ message: error instanceof Error ? error.message : 'Could not load saved resumes.', error: true })
      } finally {
        if (active) setLoading(false)
      }
    }
    void loadVersions()
    return () => { active = false }
  }, [api])

  const update = (patch: Partial<Resume>) => {
    if ('title' in patch || 'language' in patch) {
      setSuggestion('')
      setSkillSuggestions([])
    }
    setDraft((resume) => ({ ...resume, ...patch }))
  }
  const preparedResume = documentFields(draft)
  const hasContent = [draft.title, draft.name, draft.email, draft.phone, draft.location, draft.summary].some((value) => value.trim())
    || !!(preparedResume.skills.length || preparedResume.experience.length || preparedResume.education.length)
  const dirty = JSON.stringify(preparedResume) !== JSON.stringify(documentFields(selected?.resume ?? { ...emptyResume(), ...aDefault(templates) }))
    || !!draft.sourceText && !selected

  function canReplaceDraft() {
    return !dirty || window.confirm('Discard unsaved changes to this resume?')
  }

  function replaceDraft(resume: Resume, version?: ResumeVersion) {
    setSelected(version)
    setDraft(resume)
    setStep('Profile')
    setSuggestion('')
    setSkillSuggestions([])
    setFeedback(undefined)
    setShowPaste(false)
  }

  async function runAction(label: string, operation: () => Promise<void>) {
    setBusy(label)
    setFeedback(undefined)
    try {
      await operation()
    } catch (error) {
      setFeedback({ message: error instanceof Error ? error.message : `Could not ${label.toLowerCase()}.`, error: true })
    } finally {
      setBusy(undefined)
    }
  }

  function switchVersion(id: string) {
    if (id === (selected?.id ?? '') || !canReplaceDraft()) return
    const version = versions.find((candidate) => candidate.id === id)
    replaceDraft(version?.resume ?? { ...emptyResume(), ...aDefault(templates) }, version)
  }

  async function importFile() {
    await runAction('Import resume', async () => {
      let imported: Resume | null
      try {
        imported = await api.importResume()
      } catch (error) {
        setShowPaste(true)
        throw error
      }
      if (!imported || !canReplaceDraft()) return
      replaceDraft({ ...imported, ...aDefault(templates) })
      if (imported.sourceText) {
        setFeedback({ message: 'File imported. Review the fields and check the extracted text for anything that did not map.' })
      } else {
        setShowPaste(true)
        setFeedback({ message: 'No selectable text was found. Paste text from OCR or enter the resume manually.' })
      }
    })
  }

  function importText() {
    if (!pastedText.trim() || !canReplaceDraft()) return
    replaceDraft({ ...parseResumeText(pastedText), ...aDefault(templates) })
    setPastedText('')
    setFeedback({ message: 'Text mapped to a new draft. Review each section before saving.' })
  }

  const save = () => runAction('Save version', async () => {
    const saved = await api.saveResume({ resumeId: selected?.resumeId, resume: preparedResume })
    setVersions((current) => sortedVersions([saved, ...current.filter((version) => version.id !== saved.id)]))
    setSelected(saved)
    setDraft({ ...saved.resume, sourceText: draft.sourceText })
    setFeedback({ message: `Saved version ${saved.version}.` })
  })

  const exportPdf = () => runAction('Export PDF', async () => {
    if (await api.exportResume(preparedResume)) setFeedback({ message: 'PDF exported.' })
  })

  const saveSample = () => runAction('Save sample', async () => {
    const sample = draft.template === 'custom' ? draft.customTemplate! : draft.template
    if (await api.saveTemplateSample(sample)) setFeedback({ message: 'Sample PDF saved.' })
  })

  async function addTemplate(label: string) {
    let added = false
    await runAction('Add template', async () => {
      const card = await api.importTemplate(label)
      if (!card) return
      setTemplates(current => [card, ...current])
      update(templateSelection(card.sample))
      setFeedback({ message: `Template “${card.label}” added.` })
      added = true
    })
    return added
  }

  function removeTemplate(card: TemplateCard) {
    return runAction('Delete template', async () => {
      const next = await api.deleteTemplate(card.id)
      setTemplates(next)
      if (!selected && resumeTemplateKey(draft) === card.id) update(aDefault(next))
      setFeedback({ message: `Template “${card.label}” removed from the gallery.` })
    })
  }

  const suggest = () => runAction('Draft summary', async () => {
    const text = (await api.suggestResume({ title: draft.title.trim(), language: draft.language })).trim()
    if (!text) {
      setFeedback({ message: 'No draft was returned. You can try again or write a summary manually.', error: true })
      return
    }
    setSuggestion(text)
  })

  const suggestSkills = () => runAction('Suggest skills', async () => {
    const skills = await api.suggestSkills({ title: draft.title.trim(), language: draft.language })
    setSkillSuggestions(skills)
  })

  async function copySuggestion() {
    try {
      await navigator.clipboard.writeText(suggestion)
      setFeedback({ message: 'Summary draft copied.' })
    } catch {
      const field = suggestionField.current
      if (!field) return
      field.focus()
      field.select()
      setFeedback({ message: document.execCommand('copy')
        ? 'Summary draft copied.'
        : 'Summary draft selected. Use Ctrl+C or Command+C to copy.' })
    }
  }

  const groups = new Map<string, ResumeVersion[]>()
  for (const version of versions) {
    const group = groups.get(version.resumeId) ?? []
    group.push(version)
    groups.set(version.resumeId, group)
  }
  const stepIndex = steps.indexOf(step)

  return <div className="resume-screen">
    <TemplateGallery templates={templates} selected={resumeTemplateKey(draft)} disabled={disabled} visible={templatesVisible} pane={templatePane}
      paneId={templatePaneId} onSelect={sample => update(templateSelection(sample))}
      onImport={addTemplate} onDelete={card => void removeTemplate(card)}>
    <section className="panel stack">
      <div>
        <h2>Resume workspace</h2>
        <p>Start from scratch or import a resume, then edit, preview, and export a PDF.</p>
      </div>
      <div className="actions resume-actions">
        <button type="button" className="primary" aria-controls={templatePaneId}
          aria-expanded={templatesVisible} onClick={() => {
            if (templatesVisible) templatePane.current?.focus()
            else { focusTemplateOnOpen.current = true; onTemplatesVisible(true) }
          }}>Choose template</button>
        <button type="button" disabled={disabled} onClick={() => { if (canReplaceDraft()) replaceDraft({ ...emptyResume(), ...aDefault(templates) }) }}>New resume</button>
        <button type="button" disabled={disabled} onClick={() => void importFile()}>Import PDF or DOCX</button>
        <button type="button" disabled={disabled} aria-expanded={showPaste} onClick={() => setShowPaste(!showPaste)}>Paste resume text</button>
      </div>
      <label className="resume-field">
        <span>Saved resume versions</span>
        <select value={selected?.id ?? ''} disabled={disabled} onChange={(event) => switchVersion(event.target.value)}>
          <option value="">{loading ? 'Loading versions…' : 'New draft'}</option>
          {[...groups].map(([resumeId, group]) => <optgroup key={resumeId} label={group[0].resume.title || group[0].resume.name || 'Untitled resume'}>
            {group.map((version) => <option key={version.id} value={version.id}>
              {versionLabel(version, version.id === selected?.id ? draft : undefined)}
            </option>)}
          </optgroup>)}
        </select>
      </label>
      {showPaste && <div className="stack resume-review">
        <p>For a scanned PDF, copy text from an OCR tool or enter the details in the editor below.</p>
        <TextArea label="Plain text to import" value={pastedText} onChange={setPastedText} rows={6} />
        <div className="actions resume-actions">
          <button type="button" disabled={disabled || !pastedText.trim()} onClick={importText}>Start new draft from text</button>
        </div>
      </div>}
      {draft.sourceText && <details className="resume-review">
        <summary>Review extracted text</summary>
        <label className="resume-field">
          <span>Import reference (not saved or sent for suggestions)</span>
          <textarea rows={8} value={draft.sourceText} readOnly />
        </label>
      </details>}
      {busy && <p role="status">{busy}…</p>}
      {feedback && <p role={feedback.error ? 'alert' : 'status'}>{feedback.message}</p>}
    </section>

    <section className="panel stack" aria-label="Resume editor">
      <nav className="actions resume-actions resume-steps" aria-label="Resume steps">
        {steps.map((name, index) => <button
          type="button" key={name} disabled={disabled} aria-current={step === name ? 'step' : undefined}
          onClick={() => setStep(name)}
        >{index + 1}. {name}</button>)}
      </nav>
      <fieldset className="resume-editor stack" disabled={disabled}>
        <legend>{step}</legend>
        {step === 'Profile' && <>
          <div className="fields resume-fields">
            <TextField label="Resume title or headline" value={draft.title} onChange={(title) => update({ title })} />
            <TextField label="Full name" value={draft.name} onChange={(name) => update({ name })} />
            <TextField label="Email" type="email" value={draft.email} onChange={(email) => update({ email })} />
            <TextField label="Phone" type="tel" value={draft.phone} onChange={(phone) => update({ phone })} />
            <TextField label="Location" value={draft.location} onChange={(location) => update({ location })} />
            <label className="resume-field">
              <span>Resume language</span>
              <select value={draft.language} onChange={(event) => update({ language: resumeLanguageSchema.parse(event.target.value) })}>
                {resumeLanguageSchema.options.map(language => <option key={language} value={language}>{resumeLanguages[language].label}</option>)}
              </select>
            </label>
          </div>
          <div className="actions resume-actions">
            <button type="button" disabled={!draft.title.trim()} onClick={() => void suggest()}>Suggest a summary draft</button>
            <button type="button" disabled={!draft.title.trim()} onClick={() => void suggestSkills()}>Suggest skills</button>
          </div>
          <TextArea label="Professional summary" value={draft.summary} onChange={(summary) => update({ summary })} />
          {suggestion && <div className="stack resume-review">
            <label className="resume-field">
              <span>AI summary draft — review before using</span>
              <textarea ref={suggestionField} rows={6} value={suggestion} readOnly />
            </label>
            <div className="actions resume-actions">
              <button type="button" onClick={() => void copySuggestion()}>Copy draft</button>
              <button type="button" onClick={() => {
                update({ summary: suggestion })
                setSuggestion('')
                setFeedback({ message: 'Draft applied to the summary. Save a version to keep it.' })
              }}>Use as summary</button>
              <button type="button" onClick={() => setSuggestion('')}>Dismiss</button>
            </div>
          </div>}
          <TextArea label="Skills (one per line)" value={draft.skills.join('\n')} onChange={(skills) => update({ skills: skills.split('\n') })} />
          {skillSuggestions.length > 0 && <div className="stack resume-review">
            <p>AI-suggested skills — add only the ones you have.</p>
            <div className="actions resume-actions">
              {skillSuggestions.map(skill => <button key={skill} type="button"
                disabled={draft.skills.some(value => value.trim().normalize('NFKC').toLowerCase() === skill.normalize('NFKC').toLowerCase())}
                onClick={() => update({ skills: [...normalizeLines(draft.skills), skill] })}>Add {skill}</button>)}
              <button type="button" onClick={() => setSkillSuggestions([])}>Dismiss skills</button>
            </div>
          </div>}
        </>}
        {step === 'Experience' && <Entries
          singular="Experience" entries={draft.experience} create={blankExperience} onChange={(experience) => update({ experience })}
          fields={(entry, apply) => <>
            <TextField label="Role" value={entry.role} onChange={(role) => apply({ role })} />
            <TextField label="Company" value={entry.company} onChange={(company) => apply({ company })} />
            <div className="resume-wide">
              <TextArea label="Highlights (one per line)" value={entry.highlights.join('\n')} onChange={(highlights) => apply({ highlights: highlights.split('\n') })} />
            </div>
          </>}
        />}
        {step === 'Education' && <Entries
          singular="Education" entries={draft.education} create={blankEducation} onChange={(education) => update({ education })}
          fields={(entry, apply) => <>
            <TextField label="Degree or qualification" value={entry.degree} onChange={(degree) => apply({ degree })} />
            <TextField label="School" value={entry.school} onChange={(school) => apply({ school })} />
            <div className="resume-wide">
              <TextArea label="Details (one per line)" value={entry.details.join('\n')} onChange={(details) => apply({ details: details.split('\n') })} />
            </div>
          </>}
        />}
        {step === 'Preview' && <>
          <p>Template: <strong>{resumeTemplateLabel(draft)}</strong></p>
          {hasContent
            ? <ResumePreview resume={preparedResume} />
            : <p>Add content to see a preview.</p>}
        </>}
      </fieldset>
      <div className="actions resume-actions">
        <button type="button" disabled={disabled || stepIndex === 0} onClick={() => setStep(steps[stepIndex - 1])}>Back</button>
        {stepIndex < steps.length - 1 && <button type="button" disabled={disabled} onClick={() => setStep(steps[stepIndex + 1])}>Next</button>}
        <button type="button" disabled={disabled || !hasContent} onClick={() => void save()}>{selected ? 'Save new version' : 'Save resume'}</button>
        {step === 'Preview' && <button type="button" disabled={disabled || !hasContent} onClick={() => void exportPdf()}>Export PDF</button>}
        {step === 'Preview' && <button type="button" disabled={disabled} onClick={() => void saveSample()}>Save sample PDF</button>}
      </div>
    </section>
    </TemplateGallery>
  </div>
}
