import { describe, expect, it } from 'vitest'
import { join } from 'node:path'
import { extractTemplate, inferLayout } from '../src/main/resume/pdfTemplate'
import { emptyResume, renderResumeHtml, resumeSchema, templateChoices } from '../src/core/resume'

describe('PDF template extraction', () => {
  it('extracts typography without carrying over resume text', async () => {
    const template = await extractTemplate(join(process.cwd(), 'resources', 'templates', 'classic-en.pdf'))
    expect(template.label).toBe('classic-en')
    expect(template.layout.base).toBe('classic')
    expect(Object.keys(template.layout).sort()).toEqual(['accent', 'align', 'base', 'id', 'nameSize', 'serif'])
    expect(templateChoices([template]).find(item => item.id === template.layout.id)?.label).toBe('classic-en')
    expect(JSON.stringify(template)).not.toContain('Jordan')
  })
  it.each([['grove', 0.18, 0.35], ['harbor', 0.52, 0.7]] as const)('identifies %s columns and applies the measured header', (base, width, right) => {
    const heading = { x: 0.3, width: 0.4, y: 0.06, size: 29, family: 'serif' }
    const body = Array.from({ length: 12 }, (_, i) => ({ ...heading, x: 0.07, y: 0.25 + i * 0.04, width, size: 11 }))
    const layout = inferLayout([heading, ...body, ...body.map(item => ({ ...item, x: right, width: 0.23 }))], ['#ffffff', '#14679a'])
    expect(layout).toMatchObject({ base, nameSize: 29, align: 'center', accent: '14679A', serif: true })
    const resume = resumeSchema.parse({ ...emptyResume(), name: 'My Name', template: base, pdfLayout: layout })
    const html = renderResumeHtml(resume)
    expect(html).toContain('#14679A')
    expect(html).toContain('My Name')
    expect(html).toContain('bold 29pt')
  })
  it('rejects image-only pages', () => {
    expect(() => inferLayout([], [])).toThrow('selectable text')
  })
})
