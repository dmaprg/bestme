import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { defaultTemplateCards, emptyResume, renderResumeHtml, resumeSchema, templateSelection } from '../src/core/resume'
import { builtInDesigns, type ImportedTemplate } from '../src/core/resume-designs'
import { Store } from '../src/main/database'
import { addTemplate, deleteTemplate, listTemplates } from '../src/main/resume/template-catalog'

it('keeps catalog deletions across restart without changing saved resume versions', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bestme-catalog-'))
  const path = join(dir, 'profile.sqlite')
  let store = new Store(path)
  try {
    const template: ImportedTemplate = { id: '12589bd6-6c8c-4c7e-9892-89d2748302af', label: 'My imported template',
      design: builtInDesigns[0].design }
    expect(listTemplates(store)).toEqual(defaultTemplateCards)
    const builtIn = store.saveResume({ ...emptyResume(), template: 'summit', title: 'Built-in draft' })
    const card = addTemplate(store, template)
    const custom = store.saveResume({ ...emptyResume(), ...templateSelection(template), title: 'Custom draft' })
    expect(listTemplates(store)[0]).toEqual(card)
    for (const { id } of listTemplates(store)) deleteTemplate(store, id)
    store.close()
    store = new Store(path)
    expect(listTemplates(store)).toEqual([])
    expect(store.getResume(builtIn.id)).toEqual(builtIn)
    expect(store.getResume(custom.id)).toEqual(custom)
    expect(renderResumeHtml(resumeSchema.parse(store.getResume(custom.id).resume))).toContain('layout-right header-band')
    expect(resumeSchema.safeParse({ ...emptyResume(), template: 'custom' }).success).toBe(false)
  } finally { store.close(); rmSync(dir, { recursive: true, force: true }) }
})
