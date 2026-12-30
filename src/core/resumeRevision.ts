import { z } from 'zod'
import type { Resume } from './resume'

export const revisionSchema = z.object({
  section: z.enum(['Profile', 'Experience', 'Education']),
  mode: z.enum(['grammar', 'optimize']),
  fields: z.array(z.object({
    label: z.enum(['Resume title or headline', 'Professional summary', 'Skills', 'Role',
      'Highlights (one per line)', 'Degree or qualification', 'Major', 'Details (one per line)', 'Other']),
    text: z.string().trim().min(1).max(30000)
  })).min(1).max(300)
})
export type Revision = z.infer<typeof revisionSchema>
export type RevisionChange = { index: number; text: string }

// Group lines by entry so an accidental line break can be repaired without moving evidence between jobs.
export function revisionFields(resume: Resume, section: Revision['section']) {
  const fields: (Revision['fields'][number] & { set: (text: string) => void })[] = []
  function add(label: Revision['fields'][number]['label'], text: string, set: (text: string) => void) {
    if (text.trim()) fields.push({ label, text: text.trim(), set })
  }
  if (section === 'Profile') {
    add('Resume title or headline', resume.title, value => { resume.title = value })
    add('Professional summary', resume.summary, value => { resume.summary = value })
    resume.skills.forEach((skill, i) => add('Skills', skill, value => { resume.skills[i] = value }))
  } else if (section === 'Experience') {
    for (const entry of resume.experience) {
      add('Role', entry.role, value => { entry.role = value })
      add('Highlights (one per line)', entry.highlights.join('\n'), value => { entry.highlights = value.split('\n') })
    }
  } else {
    for (const entry of resume.education) {
      add('Degree or qualification', entry.degree, value => { entry.degree = value })
      add('Major', entry.major ?? '', value => { entry.major = value })
      add('Details (one per line)', entry.details.join('\n'), value => { entry.details = value.split('\n') })
    }
    add('Other', resume.other ?? '', value => { resume.other = value })
  }
  return fields
}

export function parseRevision(request: Revision, result: unknown): RevisionChange[] {
  const { changes } = z.object({ changes: z.array(z.object({
    index: z.number().int().min(0).max(request.fields.length - 1),
    text: z.string().trim().min(1).max(30000)
  })).max(request.fields.length) }).parse(result)
  const seen = new Set<number>()
  const numbers = (text: string) => (text.match(/\d+(?:[.,]\d+)*%?/g) ?? []).sort().join('|')
  return changes.filter(({ index, text }) => {
    const field = request.fields[index]
    // Shortening "Kubernetes: 3 clusters" to its own name drops a number without changing evidence.
    const shortened = field.label === 'Skills' && field.text.toLowerCase().startsWith(text.toLowerCase())
    if (seen.has(index) || (!shortened && numbers(text) !== numbers(field.text)) ||
      (/[\r\n]/.test(text) && field.label !== 'Professional summary' && field.label !== 'Other' && !field.label.endsWith('(one per line)'))) {
      throw new Error('AI returned conflicting edits or changed numerical evidence. No changes applied.')
    }
    seen.add(index)
    return field.text !== text
  })
}
