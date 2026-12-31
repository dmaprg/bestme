import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { diffArrays } from 'diff'
import {
  emptyResume, parseResumeText, templateChoices, type PdfTemplate, type Resume, type ResumeVersion
} from '../../../../core/resume'
import './resume.css'
import { TemplateGallery } from './TemplateGallery'
import { ResumePreview } from './ResumePreview'
import { mergeSkills, Skills } from './Skills'
import { languages, useLanguage } from '../../i18n'
import { revisionFields, type Revision, type RevisionChange } from '../../../../core/resumeRevision'
import type { ImportAnalysis } from '../../../../core/resumeImport'

type ResumeApi = {
  listPhotos(): Promise<string[]>
  listResumes(): Promise<ResumeVersion[]>
  listPdfTemplates(): Promise<PdfTemplate[]>
  importPdfTemplate(): Promise<PdfTemplate | null>
  savePdfTemplate(template: PdfTemplate): Promise<PdfTemplate[]>
  saveResume(input: { resumeId?: string; resume: Resume }): Promise<ResumeVersion>
  importResume(): Promise<Resume | null>
  analyzeImport(text: string): Promise<ImportAnalysis>
  exportResume(resume: Resume): Promise<boolean>
  previewResume(resume: Resume): Promise<Uint8Array>
  exportWord(resume: Resume): Promise<boolean>
  renameResumeVersion(id: string, name: string): Promise<void>
  listSearches(): Promise<{ id: string; query: string; resumeVersionId: string }[]>
  deleteResumeVersion(id: string, confirmedSearches?: string[]): Promise<void>
  suggestResume(resume: Resume): Promise<string>
  reviseResume(request: Revision): Promise<RevisionChange[]>
  suggestSkills(title: string, language: Resume['language']): Promise<string[]>
}

const steps = ['Profile', 'Experience', 'Education', 'Preview'] as const
type Step = typeof steps[number]
type Feedback = { message: string; detail?: string; imported?: boolean; error?: boolean }
const importedNotice = 'File imported. Review the fields and check the extracted text for anything that did not map.'
const aiImportKey = 'bestme.aiImport'
const remoteMessage = (error: unknown) => (error instanceof Error ? error.message : String(error))
  .replace(/^Error invoking remote method '[^']+': (?:\w*Error: )?/, '')
const grammarLabel = 'AI Grammar Check & Repair'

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
      .filter((entry) => entry.details.length || [entry.degree, entry.major ?? '', entry.school, entry.location, entry.startDate, entry.endDate].some((text) => text.trim()))
  }
}

function TextField({ label, value, onChange, type = 'text', placeholder }: {
  label: string; value: string; onChange(value: string): void; type?: 'text' | 'email' | 'tel'; placeholder?: string
}) {
  const { t } = useLanguage()
  return <label className="resume-field">
    <span>{t(label)}</span>
    <input type={type} value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} />
  </label>
}

function TextArea({ label, value, onChange, rows = 4 }: {
  label: string; value: string; onChange(value: string): void; rows?: number
}) {
  const { t } = useLanguage()
  return <label className="resume-field">
    <span>{t(label)}</span>
    <textarea rows={rows} value={value} onChange={(event) => onChange(event.target.value)} />
  </label>
}

function RevisionDiff({ before, after }: { before: string; after: string }) {
  const changes = useMemo(() => {
    const segmenter = new Intl.Segmenter(undefined, { granularity: 'word' })
    const tokens = (value: string) => Array.from(segmenter.segment(value), item => item.segment)
    return diffArrays(tokens(before), tokens(after), { maxEditLength: 1000, timeout: 80 })
  }, [before, after])
  return <>
    <div className="original" dir="auto">{changes ? changes.map(({ added, removed, value }, index) =>
      added ? null : removed ? <del key={index}>{value.join('')}</del> : value.join('')) : <del>{before}</del>}</div>
    <div className="suggested" dir="auto">{changes ? changes.map(({ added, removed, value }, index) =>
      removed ? null : added ? <ins key={index}>{value.join('')}</ins> : value.join('')) : <ins>{after}</ins>}</div>
  </>
}

function Entries<T extends { location: string; startDate: string; endDate: string }>({
  singular, entries, create, onChange, fields, details
}: {
  singular: string; entries: T[]; create(): T; onChange(entries: T[]): void
  fields: (entry: T, update: (entry: Partial<T>) => void) => ReactNode
  details: (entry: T, update: (entry: Partial<T>) => void) => ReactNode
}) {
  const { t } = useLanguage()
  return <div className="stack resume-entries">
    {entries.map((entry, index) => {
      const update = (patch: Partial<T>) => onChange(entries.map((item, position) => position === index ? { ...item, ...patch } : item))
      return <fieldset className="resume-entry" key={index}>
        <legend>{t(singular)} {index + 1}</legend>
        <div className="fields resume-fields">
          {fields(entry, update)}
          <TextField label="Location" value={entry.location} onChange={(location) => update({ ...entry, location })} />
          <TextField label="Start date" value={entry.startDate} placeholder="e.g. Jan 2022" onChange={(startDate) => update({ ...entry, startDate })} />
          <TextField label="End date" value={entry.endDate} placeholder="e.g. Present" onChange={(endDate) => update({ ...entry, endDate })} />
          <div className="resume-wide">{details(entry, update)}</div>
        </div>
        <div className="actions resume-actions">
          <button type="button" onClick={() => onChange(entries.filter((_, position) => position !== index))}>
            {t(`Remove ${singular.toLowerCase()}`)} {index + 1}
          </button>
        </div>
      </fieldset>
    })}
    {!entries.length && <p>{t(`No ${singular.toLowerCase()} entries yet.`)}</p>}
    <div className="actions resume-actions">
      <button type="button" onClick={() => onChange([...entries, create()])}>{t(`Add ${singular.toLowerCase()}`)}</button>
    </div>
  </div>
}

const versionLabel = (version: ResumeVersion) => {
  const date = new Date(version.createdAt)
  return `${version.displayName ? `${version.displayName} · ` : ''}v${version.version}${Number.isNaN(date.getTime()) ? '' : ` · ${date.toLocaleString()}`}`
}

export function ResumeScreen({ api, templatesVisible = true, active: visible = true, incoming, clearIncoming }: {
  api: ResumeApi; templatesVisible?: boolean; active?: boolean; incoming?: Resume; clearIncoming?: () => void
}) {
  const { t } = useLanguage()
  const [rename, setRename] = useState<string>()
  const [versions, setVersions] = useState<ResumeVersion[]>([])
  const [selected, setSelected] = useState<ResumeVersion>()
  const [draft, setDraft] = useState<Resume>(emptyResume)
  const [imports, setImports] = useState<PdfTemplate[]>([])
  const templates = templateChoices(imports)
  const templateId = draft.pdfLayout?.id ?? draft.template
  const [step, setStep] = useState<Step>('Profile')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<string>()
  const [feedback, setFeedback] = useState<Feedback>()
  const [showPaste, setShowPaste] = useState(false)
  const [pastedText, setPastedText] = useState('')
  const [suggestion, setSuggestion] = useState('')
  const [aiImport, setAiImport] = useState(() => {
    try { return window.localStorage.getItem(aiImportKey) !== 'off' } catch { return true }
  })
  const [review, setReview] = useState<{
    draft: Resume; request: Revision; changes: RevisionChange[]
  }>()
  const suggestionField = useRef<HTMLTextAreaElement>(null)
  const [photos, setPhotos] = useState<string[]>([])
  const [enlarged, setEnlarged] = useState(false)
  const disabled = loading || !!busy

  useEffect(() => {
    if (!visible) return
    let active = true
    api.listPdfTemplates().then(items => { if (active) setImports(items) })
      .catch(error => { if (active) setFeedback({ message: String(error), error: true }) })
    api.listPhotos().then(items => { if (active) setPhotos(items) })
      .catch(error => { if (active) setFeedback({ message: String(error), error: true }) })
    return () => { active = false }
  }, [api, visible])

  useEffect(() => {
    let active = true
    async function loadVersions() {
      try {
        const saved = sortedVersions(await api.listResumes())
        if (!active) return
        setVersions(saved)
        if (saved[0]) {
          setSelected(saved[0])
          setDraft(saved[0].resume)
        }
      } catch (error) {
        if (active) setFeedback({ message: error instanceof Error ? error.message : 'Could not load saved resumes.', error: true })
      } finally {
        if (active) setLoading(false)
      }
    }
    void loadVersions()
    return () => { active = false }
  }, [api])

  const update = (patch: Partial<Resume>) => setDraft((resume) => ({ ...resume, ...patch }))
  function selectTemplate(id: string) {
    const choice = templates.find(template => template.id === id)
    if (choice) update({ template: choice.base, pdfLayout: choice.layout })
  }
  const preparedResume = useMemo(() => documentFields(draft), [draft])
  const hasContent = [draft.title, draft.name, draft.email, draft.phone, draft.linkedin || '', draft.location, draft.summary].some((value) => value.trim())
    || !!(preparedResume.skills.length || preparedResume.experience.length || preparedResume.education.length || preparedResume.other?.trim())
  const dirty = JSON.stringify(preparedResume) !== JSON.stringify(documentFields(selected?.resume ?? emptyResume()))
    || !!draft.sourceText && !selected

  function canReplaceDraft() {
    return !dirty || window.confirm(t('Discard unsaved changes to this resume?'))
  }

  function replaceDraft(resume: Resume, version?: ResumeVersion) {
    setReview(undefined)
    setRename(undefined)
    setSelected(version)
    setDraft(resume)
    setStep('Profile')
    setSuggestion('')
    setFeedback(undefined)
    setShowPaste(false)
  }

  async function runAction(label: string, operation: () => Promise<void>) {
    setBusy(label)
    setFeedback(undefined)
    try {
      await operation()
    } catch (error) {
      setFeedback({ message: error instanceof Error ? remoteMessage(error) : `Could not ${label.toLowerCase()}.`, error: true })
    } finally {
      setBusy(undefined)
    }
  }

  function switchVersion(id: string) {
    if (id === (selected?.id ?? '') || !canReplaceDraft()) return
    const version = versions.find((candidate) => candidate.id === id)
    replaceDraft(version?.resume ?? emptyResume(), version)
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
      replaceDraft(imported)
      if (imported.sourceText) await analyzeDraft(imported.sourceText)
      else {
        setShowPaste(true)
        setFeedback({ message: 'No selectable text was found. Paste text from OCR or enter the resume manually.' })
      }
    })
  }

  // The local result is already on screen, so a failed or declined analysis never blocks the import.
  async function analyzeDraft(source: string) {
    if (!aiImport) {
      setFeedback({ message: importedNotice, imported: true })
      return
    }
    setBusy('AI is checking the imported fields')
    try {
      const { resume, unassigned } = await api.analyzeImport(source)
      setDraft(resume)
      setFeedback({ message: importedNotice, imported: true,
        detail: `${t('Fields checked by AI.')}${unassigned ? ` ${t('Lines not assigned to a field')}: ${unassigned}.` : ''}` })
    } catch (error) {
      setFeedback({ message: importedNotice, imported: true,
        detail: `${t('AI check not used; local rules were applied.')} ${t(remoteMessage(error))}` })
    }
  }

  function importText() {
    if (!pastedText.trim() || !canReplaceDraft()) return
    const resume = parseResumeText(pastedText)
    void runAction('Import resume', async () => {
      replaceDraft(resume)
      setPastedText('')
      await analyzeDraft(resume.sourceText!)
    })
  }

  async function saveVersion() {
    const saved = await api.saveResume({ resumeId: selected?.resumeId, resume: preparedResume })
    setVersions((current) => sortedVersions([saved, ...current.filter((version) => version.id !== saved.id)]))
    return saved
  }

  function applyIncoming() {
    if (!incoming) return
    replaceDraft(incoming)
    clearIncoming?.()
  }
  useEffect(() => {
    if (visible && !disabled && !dirty && incoming) applyIncoming()
  }, [visible, disabled, dirty, incoming])

  const save = () => runAction('Save version', async () => {
    const saved = await saveVersion()
    setSelected(saved)
    setDraft({ ...saved.resume, sourceText: draft.sourceText })
    setFeedback({ message: `Saved version ${saved.version}.` })
  })

  const exportPdf = () => runAction('Export PDF', async () => {
    if (await api.exportResume(preparedResume)) setFeedback({ message: 'PDF exported.' })
  })

  const exportWord = () => runAction('Export Word', async () => {
    if (await api.exportWord(preparedResume)) setFeedback({ message: 'Word document exported.' })
  })

  function renameVersion(version: ResumeVersion, name: string) {
    return runAction('Rename', async () => {
      await api.renameResumeVersion(version.id, name.trim())
      const renamed = { ...version, displayName: name.trim() }
      setVersions(current => current.map(item => item.id === version.id ? renamed : item))
      setSelected(renamed)
      setRename(undefined)
    })
  }

  function deleteVersion(version: ResumeVersion) {
    return runAction('Delete', async () => {
      const remaining = versions.filter(item => item.id !== version.id)
      const sibling = remaining.find(item => item.resumeId === version.resumeId)
      const linked = (await api.listSearches()).filter(search => search.resumeVersionId === version.id)
      const message = [
        `${t('Delete')} ${versionLabel(version)}?`,
        !sibling && t('This is the last version. The saved resume will be deleted.'),
        dirty && t('Discard unsaved changes to this resume?'),
        linked.length > 0 && t('Also delete these linked searches and their pending matches? Cancel to keep them.'),
        ...linked.map(search => `• ${search.query}`)
      ].filter(Boolean).join('\n')
      if (!window.confirm(message)) return
      await api.deleteResumeVersion(version.id, linked.map(search => search.id))
      setVersions(remaining)
      replaceDraft(sibling?.resume ?? emptyResume(), sibling)
    })
  }

  const suggest = () => runAction('Draft summary', async () => {
    const { photo: _localPhoto, ...evidence } = preparedResume
    const text = (await api.suggestResume(evidence)).trim()
    if (!text) {
      setFeedback({ message: 'No draft was returned. You can try again or write a summary manually.', error: true })
      return
    }
    if (!draft.sourceText && !draft.summary.trim() && draft.title.trim()) {
      update({ summary: text })
      setFeedback({ message: 'Summary drafted. Review it before saving.' })
    } else setSuggestion(text)
  })

  const fields = step === 'Preview' ? [] : revisionFields(draft, step)
  function revise(mode: Revision['mode']) {
    if (step === 'Preview') return
    const request: Revision = { section: step, mode, fields: fields.map(({ label, text }) => ({ label, text })) }
    void runAction(mode === 'grammar' ? grammarLabel : 'AI optimization', async () => {
      const changes = await api.reviseResume(request)
      if (!changes.length) setFeedback({ message: 'No edits suggested.' })
      else setReview({ draft, request, changes })
    })
  }

  const suggestSkills = () => runAction('Suggest skills', async () => {
    const skills = await api.suggestSkills(draft.title.trim(), draft.language)
    update({ skills: mergeSkills(draft.skills, skills) })
    setFeedback({ message: 'Review the suggestions and remove any skills you do not have before saving.' })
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

  if (!visible) return null
  return <div className="resume-studio">
    {review && review.draft === draft && !incoming && <dialog className="studio-dialog revision-review"
      ref={node => { if (node && !node.open) node.showModal() }} onCancel={() => setReview(undefined)}>
      <form className="stack" onSubmit={event => {
        event.preventDefault()
        const selected = new FormData(event.currentTarget)
        const copy = structuredClone(draft)
        const targets = revisionFields(copy, review.request.section)
        for (const { index, text } of review.changes) {
          if (selected.has(String(index))) targets[index].set(text)
        }
        setDraft(copy)
        setReview(undefined)
      }}>
        <h2>{t(review.request.mode === 'grammar' ? grammarLabel : 'AI optimization')} · {t(review.request.section)}</h2>
        <small>{t('Check facts and ownership before applying edits.')}</small>
        {review.changes.map(({ index, text }) => <label key={index}>
          <span><input type="checkbox" name={String(index)} defaultChecked /> {t(review.request.fields[index].label)}</span>
          <RevisionDiff before={review.request.fields[index].text} after={text} />
        </label>)}
        <div className="actions">
          <button className="primary" type="submit">{t('Apply selected edits')}</button>
          <button type="button" onClick={() => setReview(undefined)}>{t('Cancel')}</button>
        </div>
      </form>
    </dialog>}
    {incoming && dirty && <dialog className="studio-dialog" ref={node => { if (node && !node.open) node.showModal() }}
      onCancel={event => { event.preventDefault(); if (!disabled) clearIncoming?.() }}>
      <h2>{t('Save the current resume before replacing it?')}</h2>
      {feedback?.error && <p role="alert" className="error">{feedback.message}</p>}
      <div className="actions">
        <button type="button" className="primary" disabled={disabled} onClick={() => void runAction('Save version', async () => {
          await saveVersion()
          applyIncoming()
        })}>{t('Save new version')}</button>
        <button type="button" disabled={disabled} onClick={applyIncoming}>{t('Discard')}</button>
        <button type="button" disabled={disabled} onClick={clearIncoming}>{t('Cancel')}</button>
      </div>
    </dialog>}
    <div className="resume-screen stack">
    <section className="panel stack">
      <div>
        <h2>{t('Resume workspace')}</h2>
        <p>{t('Start from scratch or import a resume, then edit, preview, and export a PDF.')}</p>
      </div>
      <div className="actions resume-actions">
        <button type="button" disabled={disabled} onClick={() => { if (canReplaceDraft()) replaceDraft(emptyResume()) }}>{t('New resume')}</button>
        <button type="button" disabled={disabled} onClick={() => void importFile()}>{t('Import PDF or DOCX')}</button>
        <button type="button" disabled={disabled} aria-expanded={showPaste} onClick={() => setShowPaste(!showPaste)}>{t('Paste resume text')}</button>
        <label className="check ai-import"><input type="checkbox" checked={aiImport} disabled={disabled} onChange={event => {
          setAiImport(event.target.checked)
          try { window.localStorage.setItem(aiImportKey, event.target.checked ? 'on' : 'off') } catch { /* Keep session preference. */ }
        }} />{t('AI-assisted import (email, phone and links are hidden from AI)')}</label>
      </div>
      <label className="resume-field">
        <span>{t('Saved resume versions')}</span>
        <select value={selected?.id ?? ''} disabled={disabled} onChange={(event) => switchVersion(event.target.value)}>
          <option value="">{t(loading ? 'Loading versions…' : 'New draft')}</option>
          {[...groups].map(([resumeId, group]) => <optgroup key={resumeId} label={group[0].resume.title || group[0].resume.name || t('Untitled resume')}>
            {group.map((version) => <option key={version.id} value={version.id}>{versionLabel(version)}</option>)}
          </optgroup>)}
        </select>
      </label>
      {selected && (rename === undefined ? <div className="resume-actions">
        <button type="button" disabled={disabled} onClick={() => setRename(selected.displayName ?? `v${selected.version}`)}>{t('Rename')}</button>
        <button type="button" disabled={disabled} onClick={() => void deleteVersion(selected)}>{t('Delete')}</button>
      </div> : <form className="resume-actions" onSubmit={event => {
        event.preventDefault()
        if (!disabled && rename.trim()) void renameVersion(selected, rename)
      }}>
        <label>{t('Version name')} <input autoFocus aria-label={t('Version name')} maxLength={100} value={rename} disabled={disabled}
          onChange={event => setRename(event.target.value)} onKeyDown={event => { if (event.key === 'Escape') setRename(undefined) }} /></label>
        <button disabled={disabled || !rename.trim() || rename.trim().length > 100}>{t('Save')}</button>
        <button type="button" disabled={disabled} onClick={() => setRename(undefined)}>{t('Cancel')}</button>
      </form>)}
      {showPaste && <div className="stack resume-review">
        <p>{t('For a scanned PDF, copy text from an OCR tool or enter the details in the editor below.')}</p>
        <TextArea label="Plain text to import" value={pastedText} onChange={setPastedText} rows={6} />
        <div className="actions resume-actions">
          <button type="button" disabled={disabled || !pastedText.trim()} onClick={importText}>{t('Start new draft from text')}</button>
        </div>
      </div>}
      {draft.sourceText && <details className="resume-review">
        <summary>{t('Review extracted text')}</summary>
        <label className="resume-field">
          <span>{t('Import reference (not saved or sent for suggestions)')}</span>
          <textarea rows={8} value={draft.sourceText} readOnly />
        </label>
      </details>}
      {busy && <p role="status">{t(busy)}…</p>}
      {feedback && <p className={feedback.imported ? 'import-notice' : undefined}
        role={feedback.error ? 'alert' : 'status'}>{t(feedback.message)} {feedback.detail}</p>}
    </section>

    <section className="panel stack" aria-label="Resume editor">
      <nav className="actions resume-actions resume-steps" aria-label="Resume steps">
        {steps.map((name, index) => <button
          type="button" key={name} disabled={disabled} aria-current={step === name ? 'step' : undefined}
          onClick={() => setStep(name)}
        >{index + 1}. {t(name === 'Education' ? 'Education & Other' : name)}</button>)}
      </nav>
      <fieldset className="resume-editor stack" disabled={disabled}>
        <legend>{t(step === 'Education' ? 'Education & Other' : step)}</legend>
        {step !== 'Preview' && <div className="actions resume-actions">
          <button type="button" disabled={!fields.length} onClick={() => revise('grammar')}>{t(grammarLabel)}</button>
          <button type="button" disabled={!fields.length} onClick={() => revise('optimize')}>{t('AI optimization')}</button>
        </div>}
        {step === 'Preview' && <div className="actions resume-actions">
          {photos.map((photo, index) => <button key={index} type="button" aria-pressed={draft.photo === photo}
            className="photo-choice" onClick={() => update({ photo })}>
            <img width="52" height="52" src={photo} alt={`${t('Resume photo')} ${index + 1}`} />
          </button>)}
          {draft.photo && !photos.includes(draft.photo) && <img width="52" height="52" src={draft.photo} alt={t('Resume photo')} />}
          {!photos.length && <small>{t('Add up to three photos in Settings.')}</small>}
          {draft.photo && <button type="button" onClick={() => update({ photo: undefined })}>{t('Remove photo')}</button>}
          <label className="resume-field preview-template">
            <span>{t('Template')}</span>
            <select value={templateId} onChange={event => selectTemplate(event.target.value)}>
              {templates.map(template => <option key={template.id} value={template.id}>{template.label}</option>)}
            </select>
          </label>
          <button type="button" className="preview-enlarge" disabled={!hasContent} onClick={() => setEnlarged(true)}>{t('Enlarge')}</button>
        </div>}
        {step === 'Profile' && <>
          <div className="fields resume-fields">
            <TextField label="Resume title or headline" value={draft.title} onChange={(title) => update({ title })} />
            <TextField label="Full name" value={draft.name} onChange={(name) => update({ name })} />
            <TextField label="Email" type="email" value={draft.email} onChange={(email) => update({ email })} />
            <TextField label="Phone" type="tel" value={draft.phone} onChange={(phone) => update({ phone })} />
            <TextField label="Location" value={draft.location} onChange={(location) => update({ location })} />
            <TextField label="LinkedIn profile URL" value={draft.linkedin ?? ''} onChange={linkedin => update({ linkedin })} />
            <label className="resume-field">
              <span>{t('Resume language')}</span>
              <select value={draft.language} onChange={event => update({ language: event.target.value as Resume['language'] })}>
                {Object.entries(languages).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
              </select>
            </label>
          </div>
          <div className="actions resume-actions">
            <button type="button" disabled={!hasContent} onClick={() => void suggest()}>{t('Suggest a summary draft')}</button>
            <button type="button" disabled={!draft.title.trim()} onClick={() => void suggestSkills()}>{t('Suggest Skills')}</button>
          </div>
          <TextArea label="Professional summary" value={draft.summary} onChange={(summary) => update({ summary })} />
          {suggestion && <div className="stack resume-review">
            <label className="resume-field">
              <span>{t('AI summary draft — review before using')}</span>
              <textarea ref={suggestionField} rows={6} value={suggestion} readOnly />
            </label>
            <div className="actions resume-actions">
              <button type="button" onClick={() => void copySuggestion()}>{t('Copy draft')}</button>
              <button type="button" onClick={() => {
                update({ summary: suggestion })
                setSuggestion('')
                setFeedback({ message: 'Draft applied to the summary. Save a version to keep it.' })
              }}>{t('Use as summary')}</button>
              <button type="button" onClick={() => setSuggestion('')}>{t('Dismiss')}</button>
            </div>
          </div>}
          <Skills skills={draft.skills} onChange={skills => update({ skills })} />
        </>}
        {step === 'Experience' && <Entries
          singular="Experience" entries={draft.experience} create={blankExperience} onChange={(experience) => update({ experience })}
          fields={(entry, apply) => <>
            <TextField label="Role" value={entry.role} onChange={(role) => apply({ role })} />
            <TextField label="Company" value={entry.company} onChange={(company) => apply({ company })} />
          </>}
          details={(entry, apply) => <TextArea label="Highlights (one per line)" value={entry.highlights.join('\n')}
            onChange={(highlights) => apply({ highlights: highlights.split('\n') })} />}
        />}
        {step === 'Education' && <Entries
          singular="Education" entries={draft.education} create={blankEducation} onChange={(education) => update({ education })}
          fields={(entry, apply) => <>
            <TextField label="Degree or qualification" value={entry.degree} onChange={(degree) => apply({ degree })} />
            <TextField label="Major" value={entry.major ?? ''} onChange={(major) => apply({ major })} />
            <TextField label="School" value={entry.school} onChange={(school) => apply({ school })} />
          </>}
          details={(entry, apply) => <TextArea label="Details (one per line)" rows={1} value={entry.details.join('\n')}
            onChange={(details) => apply({ details: details.split('\n') })} />}
        />}
        {step === 'Education' && <TextArea label="Other" value={draft.other ?? ''} rows={5} onChange={other => update({ other })} />}
        {step === 'Preview' && <>
          {hasContent
            ? <ResumePreview resume={draft} print={api.previewResume} onChange={update}
              enlarged={enlarged} onClose={() => setEnlarged(false)} />
            : <p>{t('Add content to see a preview.')}</p>}
        </>}
      </fieldset>
      <div className="actions resume-actions">
        <button type="button" disabled={disabled || stepIndex === 0} onClick={() => setStep(steps[stepIndex - 1])}>{t('Back')}</button>
        {stepIndex < steps.length - 1 && <button type="button" disabled={disabled} onClick={() => setStep(steps[stepIndex + 1])}>{t('Next')}</button>}
        <button type="button" disabled={disabled || !hasContent} onClick={() => void save()}>{t(selected ? 'Save new version' : 'Save resume')}</button>
        {step === 'Preview' && <button type="button" disabled={disabled || !hasContent} onClick={() => void exportPdf()}>{t('Export PDF')}</button>}
        {step === 'Preview' && <button type="button" disabled={disabled || !hasContent} onClick={() => void exportWord()}>{t('Export Word')}</button>}
      </div>
    </section>
    </div>
    <TemplateGallery visible={templatesVisible} selected={templateId} disabled={disabled}
      templates={templates} onSelect={selectTemplate} onImport={() => api.importPdfTemplate()}
      onSave={async template => setImports(await api.savePdfTemplate(template))} />
  </div>
}
