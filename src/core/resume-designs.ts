import { z } from 'zod'

export const resumeDesignSchema = z.object({
  layout: z.enum(['linear', 'left', 'right', 'columns', 'timeline', 'brief', 'rail']),
  header: z.enum(['plain', 'center', 'band', 'frame', 'split', 'stripe']),
  accent: z.string().regex(/^#[0-9a-f]{6}$/i),
  font: z.enum(['sans', 'serif', 'mono']),
  density: z.enum(['compact', 'standard', 'airy']),
  headings: z.enum(['rule', 'block', 'caps', 'numbered'])
})
export type ResumeDesign = z.infer<typeof resumeDesignSchema>

export const builtInDesigns = [
  { id: 'summit', label: 'Summit', description: 'Dark blue masthead above a right sidebar for skills and education.',
    design: { layout: 'right', header: 'band', accent: '#244263', font: 'sans', density: 'standard', headings: 'rule' } },
  { id: 'ledger', label: 'Ledger', description: 'Unadorned, compact single column for detailed work histories.',
    design: { layout: 'linear', header: 'plain', accent: '#2c3742', font: 'sans', density: 'compact', headings: 'caps' } },
  { id: 'meridian', label: 'Meridian', description: 'Centered serif nameplate with an editorial heading rail.',
    design: { layout: 'rail', header: 'center', accent: '#704151', font: 'serif', density: 'airy', headings: 'caps' } },
  { id: 'canopy', label: 'Canopy', description: 'Soft green left sidebar balanced by a bordered header.',
    design: { layout: 'left', header: 'frame', accent: '#326648', font: 'sans', density: 'standard', headings: 'rule' } },
  { id: 'milestone', label: 'Milestone', description: 'A vertical experience timeline with numbered sections.',
    design: { layout: 'timeline', header: 'stripe', accent: '#8a512c', font: 'sans', density: 'standard', headings: 'numbered' } },
  { id: 'folio', label: 'Folio', description: 'Serif split header with full-width summary and experience above two columns.',
    design: { layout: 'columns', header: 'split', accent: '#6f4074', font: 'serif', density: 'airy', headings: 'block' } },
  { id: 'signal', label: 'Signal', description: 'Technical nameplate with a highlighted skills brief above experience.',
    design: { layout: 'brief', header: 'band', accent: '#2d4d70', font: 'mono', density: 'compact', headings: 'block' } },
  { id: 'harbor', label: 'Harbor', description: 'Teal single column with an open, left-aligned nameplate and soft section blocks.',
    design: { layout: 'linear', header: 'stripe', accent: '#224e54', font: 'serif', density: 'airy', headings: 'block' } },
  { id: 'fieldnote', label: 'Fieldnote', description: 'Numbered section rail with a two-part header and compact entries.',
    design: { layout: 'rail', header: 'split', accent: '#654839', font: 'mono', density: 'compact', headings: 'numbered' } },
  { id: 'verge', label: 'Verge', description: 'Plum sidebar and an offset, high-contrast banner.',
    design: { layout: 'left', header: 'band', accent: '#54395d', font: 'sans', density: 'airy', headings: 'caps' } },
  { id: 'bridge', label: 'Bridge', description: 'Framed heading and a green work timeline for career progression.',
    design: { layout: 'timeline', header: 'frame', accent: '#346354', font: 'serif', density: 'compact', headings: 'rule' } },
  { id: 'prism', label: 'Prism', description: 'Blue split nameplate with a narrow right column and tinted headings.',
    design: { layout: 'right', header: 'split', accent: '#315b86', font: 'sans', density: 'compact', headings: 'block' } }
] as const satisfies readonly { id: string; label: string; description: string; design: ResumeDesign }[]

export const templateNameSchema = z.string().trim().min(1, 'Enter a template name.').max(60).regex(/^[^\p{Cc}]+$/u)
export const importedTemplateSchema = z.object({ id: z.string().uuid(), label: templateNameSchema, design: resumeDesignSchema })
export type ImportedTemplate = z.infer<typeof importedTemplateSchema>
