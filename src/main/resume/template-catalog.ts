import { customTemplateCard, defaultTemplateCards, type TemplateCard } from '../../core/resume'
import type { ImportedTemplate } from '../../core/resume-designs'
import type { Store } from '../database'

type Catalog = { hidden: string[]; imported: ImportedTemplate[] }
const key = 'resume:template-catalog'
const catalog = (store: Store) => store.preference<Catalog>(key, { hidden: [], imported: [] })

export function listTemplates(store: Store): TemplateCard[] {
  const { hidden, imported } = catalog(store)
  return [...imported.map(customTemplateCard), ...defaultTemplateCards.filter(card => !hidden.includes(card.id))]
}

export function addTemplate(store: Store, template: ImportedTemplate): TemplateCard {
  const current = catalog(store)
  store.setPreference(key, { ...current, imported: [template, ...current.imported] })
  return customTemplateCard(template)
}

export function deleteTemplate(store: Store, id: string): TemplateCard[] {
  const current = catalog(store)
  const hidden = defaultTemplateCards.some(card => card.id === id) ? [...new Set([...current.hidden, id])] : current.hidden
  store.setPreference(key, { hidden, imported: current.imported.filter(template => template.id !== id) })
  // Saved versions keep their own template snapshot (or bundled style ID).
  return listTemplates(store)
}
