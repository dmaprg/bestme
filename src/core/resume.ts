import { z } from 'zod'
import { builtInDesigns, importedTemplateSchema, type ImportedTemplate, type ResumeDesign } from './resume-designs.ts'

const legacyTemplates = [
  { id: 'classic', label: 'Classic', filename: 'classic-en.pdf', description: 'Traditional layout with restrained typography.' },
  { id: 'modern', label: 'Modern', filename: 'modern-zh.pdf', description: 'Teal accents and clear section dividers.' },
  { id: 'executive', label: 'Executive', filename: 'executive-en.pdf', description: 'Centered serif heading for senior roles.' },
  { id: 'minimal', label: 'Minimal', filename: 'minimal-en.pdf', description: 'Open, monochrome layout with generous spacing.' },
  { id: 'editorial', label: 'Editorial', filename: 'editorial-en.pdf', description: 'Distinctive burgundy headings and rules.' },
  { id: 'technical', label: 'Technical', filename: 'technical-en.pdf', description: 'Prominent technical skills and monospace headings.' },
  { id: 'professional', label: 'Professional', filename: 'professional-en.pdf', description: 'Navy format with clearly labeled sections.' },
  { id: 'compact', label: 'Compact', filename: 'compact-en.pdf', description: 'Tighter typography for longer work histories.' },
  { id: 'graduate', label: 'Graduate', filename: 'graduate-en.pdf', description: 'Education comes first for early-career applications.' },
  { id: 'portfolio', label: 'Portfolio', filename: 'portfolio-en.pdf', description: 'Color-block headline and a creative accent.' }
] as const
export const resumeTemplates = [
  ...legacyTemplates,
  ...builtInDesigns.map(template => ({ ...template, filename: `${template.id}-en.pdf` }))
] as const
export const resumeTemplateSchema = z.enum(resumeTemplates.map(template => template.id))
export type ResumeTemplate = z.infer<typeof resumeTemplateSchema>
export const templateKeySchema = z.union([resumeTemplateSchema, z.string().uuid()])
export const templateSampleSchema = z.union([resumeTemplateSchema, importedTemplateSchema])
export type TemplateSample = z.infer<typeof templateSampleSchema>
export type TemplateCard = { id: string; label: string; description: string; sample: TemplateSample }

export const defaultTemplateCards: TemplateCard[] = builtInDesigns.map(({ id, label, description }) => ({
  id, label, description, sample: id
}))
export const customTemplateCard = (template: ImportedTemplate): TemplateCard => ({
  id: template.id, label: template.label, description: 'Editable layout inferred from a local document.', sample: template
})

export const resumeLanguageSchema = z.enum(['en', 'zh', 'ja', 'ar', 'fr', 'de'])
export type ResumeLanguage = z.infer<typeof resumeLanguageSchema>
export const resumeLanguages: Record<ResumeLanguage, { label: string; english: string }> = {
  en: { label: 'English', english: 'English' },
  zh: { label: '中文 (Chinese)', english: 'Chinese' },
  ja: { label: '日本語 (Japanese)', english: 'Japanese' },
  ar: { label: 'العربية (Arabic)', english: 'Arabic' },
  fr: { label: 'Français (French)', english: 'French' },
  de: { label: 'Deutsch (German)', english: 'German' }
}
export const resumeSuggestionSchema = z.object({
  title: z.string().trim().min(1, 'Enter a resume title or headline first.').max(300),
  language: resumeLanguageSchema
})
export type ResumeSuggestionInput = z.infer<typeof resumeSuggestionSchema>

const experienceSchema = z.object({
  role: z.string(),
  company: z.string(),
  location: z.string(),
  startDate: z.string(),
  endDate: z.string(),
  highlights: z.array(z.string())
})

const educationSchema = z.object({
  degree: z.string(),
  school: z.string(),
  location: z.string(),
  startDate: z.string(),
  endDate: z.string(),
  details: z.array(z.string())
})

export const resumeSchema = z.object({
  title: z.string(),
  name: z.string(),
  email: z.string(),
  phone: z.string(),
  location: z.string(),
  summary: z.string(),
  skills: z.array(z.string()),
  experience: z.array(experienceSchema),
  education: z.array(educationSchema),
  language: resumeLanguageSchema,
  template: z.union([resumeTemplateSchema, z.literal('custom')]),
  customTemplate: importedTemplateSchema.optional(),
  // Used for import review only; the editor omits this when saving or requesting a draft.
  sourceText: z.string().optional()
}).refine(value => (value.template === 'custom') === Boolean(value.customTemplate), {
  path: ['customTemplate'], message: 'A custom resume must include its template design.'
})

export type Resume = z.infer<typeof resumeSchema>
export type ResumeVersion = { id: string; resumeId: string; version: number; createdAt: string; resume: Resume }

export const templateSelection = (sample: TemplateSample): Pick<Resume, 'template' | 'customTemplate'> =>
  typeof sample === 'string' ? { template: sample, customTemplate: undefined } : { template: 'custom', customTemplate: sample }
export const resumeTemplateKey = (resume: Resume) => resume.customTemplate?.id ?? resume.template
export const resumeTemplateLabel = (resume: Resume) =>
  resume.customTemplate?.label ?? resumeTemplates.find(template => template.id === resume.template)?.label ?? 'Classic'

export function emptyResume(): Resume {
  return {
    title: '', name: '', email: '', phone: '', location: '', summary: '',
    skills: [], experience: [], education: [], language: 'en', template: 'classic'
  }
}

export function resumeTemplateSample(template: TemplateSample): Resume {
  return {
    ...emptyResume(),
    ...templateSelection(template),
    title: 'Product Operations Manager', name: 'Jordan Lee',
    email: 'jordan.lee@example.com', phone: '+1 415 555 0138', location: 'Oakland, CA',
    summary: 'Product operations manager helping cross-functional teams launch reliable customer-facing products and measure adoption.',
    skills: ['Process design', 'Product analytics', 'Stakeholder management', 'SQL'],
    experience: [{
      role: 'Product Operations Manager', company: 'Harbor Studio', location: 'Oakland, CA',
      startDate: 'Mar 2022', endDate: 'Present',
      highlights: [
        'Established launch readiness reviews for three product teams.',
        'Built a shared adoption dashboard and reduced weekly reporting time by 40%.'
      ]
    }, {
      role: 'Operations Analyst', company: 'Juniper Works', location: 'Berkeley, CA',
      startDate: 'Jul 2018', endDate: 'Feb 2022',
      highlights: ['Mapped customer support workflows and standardized service metrics across teams.']
    }],
    education: [{ degree: 'BS, Information Systems', school: 'Cedar State University', location: '',
      startDate: '2014', endDate: '2018', details: [] }]
  }
}

const sections = {
  summary: /^(?:summary|professional summary|profile|professional profile|objective|about me|个人简介|个人总结|自我评价|个人概况|个人摘要)$/iu,
  skills: /^(?:skills(?:\s*(?:&|and)\s*tools)?|technical skills|core skills|core competencies|competencies|技能|专业技能|技术技能|核心技能)$/iu,
  experience: /^(?:experience|professional experience|work experience|work history|employment(?: history)?|career history|工作经历|工作经验|职业经历|实习经历)$/iu,
  education: /^(?:education(?:\s*(?:&|and)\s*training)?|academic background|qualifications|教育背景|教育经历|学习经历|学历)$/iu
} as const

type Section = keyof typeof sections

const emailPattern = /[\w.!#$%&'*+/=?^`{|}~-]+@[\w-]+(?:\.[\w-]+)+/u
const phonePattern = /(?:^|[\s:：·|])(\+?\d[\d ().-]{5,}\d)(?=$|[\s·|])/u
const bulletPattern = /^\s*(?:[•●▪◦‣・]|\s*[-–*]\s+)\s*/u
const datePattern = /^(.*?)\s*(\d{4}(?:[./年-]\d{1,2}月?)?|\p{L}{3,9}\s+\d{4})\s*(?:[-–—~～]|to\b|至)\s*(\d{4}(?:[./年-]\d{1,2}月?)?|\p{L}{3,9}\s+\d{4}|present|current|now|至今|现在|今)(?:\s*[·|｜]\s*(.+?))?\s*$/iu
const otherHeading = /^(?:projects|certifications|licenses|interests|awards|references|volunteer experience|languages|项目经历|项目经验|证书|语言能力|获奖经历|兴趣爱好)$/iu

function sectionBlocks(lines: string[]): string[][] {
  const blocks: string[][] = []
  let current: string[] = []
  let blank = false
  for (const [index, raw] of lines.entries()) {
    const line = raw.trim()
    if (!line) {
      blank = current.length > 0
      continue
    }

    const datedHeading = !!line.match(datePattern)?.[1]?.trim()
    const isHeading = !bulletPattern.test(line) && !datePattern.test(line) && line.length <= 100
    const previousHasDates = current.some((entry) => datePattern.test(entry))
    const followingHasDates = lines.slice(index + 1, index + 3).some((entry) => datePattern.test(entry.trim()))
    if (previousHasDates && datedHeading && !bulletPattern.test(line)) {
      blocks.push(current)
      current = []
    } else if (isHeading && (blank || previousHasDates) && followingHasDates && current.length > 0) {
      blocks.push(current)
      current = []
    } else if (isHeading && blank && current.some((entry) => bulletPattern.test(entry))) {
      blocks.push(current)
      current = []
    }
    current.push(line)
    blank = false
  }
  if (current.length) blocks.push(current)
  return blocks
}

function parseEntry(lines: string[]) {
  const dateLine = lines.findIndex((line) => datePattern.test(line) && !bulletPattern.test(line))
  const date = dateLine < 0 ? null : lines[dateLine].match(datePattern)
  const content = lines.flatMap((line, index) => {
    if (index !== dateLine) return [line]
    const prefix = date?.[1].replace(/[\s|·,–—-]+$/u, '').trim()
    return prefix ? [prefix] : []
  })
  const firstLine = content[0] ?? ''
  const [first, ...remainder] = bulletPattern.test(firstLine)
    ? ['']
    : firstLine.split(/\s*(?:[|｜·]|[–—]|\s@\s|\sat\s)\s*/iu)
  let second = remainder.join(' · ')
  const detailStart = first ? 1 : 0
  let details = content.slice(detailStart)
  if (!second && details[0] && !bulletPattern.test(details[0]) && details[0].length <= 100) {
    second = details[0]
    details = details.slice(1)
  }
  return {
    first, second, location: date?.[4] ?? '', startDate: date?.[2] ?? '', endDate: date?.[3] === '今' ? '至今' : date?.[3] ?? '',
    details: details.map((line) => line.replace(bulletPattern, ''))
  }
}

/** Best-effort mapping for PDF, DOCX and pasted plain text. Always keep the original text for review. */
export function parseResumeText(text: string): Resume {
  const sourceText = text.replace(/\r\n?/gu, '\n').trim()
  const resume: Resume = { ...emptyResume(), sourceText }
  if (!sourceText) return resume

  const header: string[] = []
  const body: Record<Section, string[]> = { summary: [], skills: [], experience: [], education: [] }
  let current: Section | 'unmapped' | undefined
  for (const raw of sourceText.split('\n')) {
    const line = raw.trim()
    // Default page separator produced by pdf-parse.
    if (/^--\s+\d+\s+of\s+\d+\s+--$/iu.test(line)) continue
    // Numbered headings and aligned heading rails can become text plus a tab
    // on the same extracted PDF line.
    const divider = line.search(/[:：\t]/u)
    const heading = (divider >= 0 ? line.slice(0, divider).trim() : line).replace(/^\d{1,2}[.)]?\s+/u, '')
    const match = (Object.keys(sections) as Section[]).find((key) => sections[key].test(heading))
    if (match) {
      if (body[match].length) body[match].push('')
      current = match
      if (divider >= 0) body[current].push(line.slice(divider + 1).trim())
    } else if (otherHeading.test(heading)) {
      current = 'unmapped'
    } else if (!current) {
      if (line) header.push(line)
    } else if (current !== 'unmapped') {
      body[current].push(line)
    }
  }

  const headerText = header.join('\n')
  resume.email = headerText.match(emailPattern)?.[0] ?? sourceText.match(emailPattern)?.[0] ?? ''
  resume.phone = headerText.match(phonePattern)?.[1]?.trim() ?? ''
  const contactLine = header.find((line) => emailPattern.test(line) || phonePattern.test(line))
  const contactLocation = contactLine?.split(/\s*[·|｜]\s*/u).slice(1).find((part) =>
    part && !emailPattern.test(part) && !phonePattern.test(part) && !/(?:https?:\/\/|www\.)/iu.test(part))
  resume.location = headerText.match(/^(?:location|based in|所在地|地址|现居地)\s*[:：]\s*(.+)$/imu)?.[1]?.trim()
    ?? contactLocation ?? ''
  const descriptors = header
    .map((line) => line.replace(/^(?:name|姓名|title|职位)\s*[:：]\s*/iu, ''))
    .filter((line) => !emailPattern.test(line) && !phonePattern.test(line)
      && !/(?:https?:\/\/|www\.|^linkedin\.com|^(?:location|based in|所在地|地址|现居地)\s*[:：])/iu.test(line))
  if (descriptors[0] && descriptors[0].length <= 80 && descriptors[0].split(/\s+/u).length <= 6) {
    resume.name = descriptors.shift() ?? ''
    if (descriptors[0] && descriptors[0].length <= 100 && !/[.!?。！？]$/u.test(descriptors[0])) {
      resume.title = descriptors.shift() ?? ''
    }
  }
  resume.summary = [...descriptors, ...body.summary].join('\n').trim()
  resume.skills = body.skills
    .flatMap((line) => line.replace(bulletPattern, '').split(/[,;，；、|｜·]/u))
    .map((skill) => skill.trim()).filter(Boolean)
  resume.experience = sectionBlocks(body.experience).map((lines) => {
    const { first, second, details, ...rest } = parseEntry(lines)
    return { role: first, company: second, highlights: details, ...rest }
  })
  resume.education = sectionBlocks(body.education).map((lines) => {
    const { first, second, details, ...rest } = parseEntry(lines)
    return { degree: first, school: second, details, ...rest }
  })
  const hanCount = [...sourceText.matchAll(/\p{Script=Han}/gu)].length
  const latinCount = [...sourceText.matchAll(/\p{Script=Latin}/gu)].length
  if (hanCount > 0 && (hanCount >= latinCount / 3 || /^(?:自我评价|工作经历|教育背景|专业技能)(?:\s|[:：]|$)/mu.test(sourceText))) {
    resume.language = 'zh'
  }
  return resume
}

const labels = {
  en: { summary: 'Summary', skills: 'Skills', experience: 'Experience', education: 'Education', document: 'Resume' },
  zh: { summary: '个人简介', skills: '专业技能', experience: '工作经历', education: '教育背景', document: '简历' },
  ja: { summary: '職務要約', skills: 'スキル', experience: '職務経歴', education: '学歴', document: '履歴書' },
  ar: { summary: 'الملخص المهني', skills: 'المهارات', experience: 'الخبرة المهنية', education: 'التعليم', document: 'السيرة الذاتية' },
  fr: { summary: 'Profil professionnel', skills: 'Compétences', experience: 'Expérience professionnelle', education: 'Formation', document: 'Curriculum vitæ' },
  de: { summary: 'Kurzprofil', skills: 'Kenntnisse', experience: 'Berufserfahrung', education: 'Ausbildung', document: 'Lebenslauf' }
} satisfies Record<ResumeLanguage, Record<'summary' | 'skills' | 'experience' | 'education' | 'document', string>>

const escapeHtml = (value: string) => value.replace(/[&<>"']/gu, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char] ?? char)
const cleaned = (values: string[]) => values.map((value) => value.trim()).filter(Boolean)
const joinText = (values: string[], separator: string) => cleaned(values).map(escapeHtml).join(separator)
const paragraph = (value: string) => value.trim() ? `<p>${escapeHtml(value.trim())}</p>` : ''
const section = (kind: string, title: string, content: string, designed: boolean) => content
  ? `<section class="section-${kind}"><h2>${title}</h2>${designed ? `<div class="section-body">${content}</div>` : content}</section>` : ''

function renderEntry(heading: string, organization: string, location: string, startDate: string, endDate: string, items: string[]) {
  const title = joinText([heading, organization], ' · ')
  const meta = [joinText([startDate, endDate], ' – '), joinText([location], '')].filter(Boolean).join(' · ')
  const details = cleaned(items).map((item) => `<li>${escapeHtml(item)}</li>`).join('')
  if (!title && !meta && !details) return ''
  return `<div class="entry">${title ? `<h3>${title}</h3>` : ''}${meta ? `<p class="meta">${meta}</p>` : ''}${details ? `<ul>${details}</ul>` : ''}</div>`
}

function designedBody(design: ResumeDesign, sections: Record<'summary' | 'skills' | 'experience' | 'education', string>) {
  const { summary, skills, experience, education } = sections
  if ((design.layout === 'left' || design.layout === 'right') && (skills || education) && (summary || experience)) {
    const side = `<div class="design-sidebar">${skills}${education}</div>`
    const content = `<div class="design-career">${summary}${experience}</div>`
    return `<div class="design-sidebar-grid">${design.layout === 'left' ? side + content : content + side}</div>`
  }
  if (design.layout === 'columns' && skills && education) {
    return `${summary}${experience}<div class="design-columns">${skills}${education}</div>`
  }
  if (design.layout === 'brief') return `${summary}${skills}${experience}${education}`
  return `${summary}${experience}${skills}${education}`
}

function resumeMarkup(resume: Resume) {
  const words = labels[resume.language]
  const design = resume.customTemplate?.design ?? builtInDesigns.find(item => item.id === resume.template)?.design
  const documentTitle = escapeHtml(resume.name.trim() || resume.title.trim() || words.document)
  const contact = joinText([resume.email, resume.phone, resume.location], ' · ')
  const identity = [
    resume.name.trim() ? `<h1>${escapeHtml(resume.name.trim())}</h1>` : '',
    resume.title.trim() ? `<p class="headline">${escapeHtml(resume.title.trim())}</p>` : ''
  ].join('')
  const details = contact ? `<p class="contact">${contact}</p>` : ''
  const header = design && identity && details ? `<div class="design-identity">${identity}</div>${details}` : identity + details
  const designed = Boolean(design)
  const sections = {
    summary: section('summary', words.summary, paragraph(resume.summary), designed),
    skills: section('skills', words.skills, paragraph(cleaned(resume.skills).join(' · ')), designed),
    experience: section('experience', words.experience, resume.experience.map(entry => renderEntry(entry.role, entry.company, entry.location, entry.startDate, entry.endDate, entry.highlights)).join(''), designed),
    education: section('education', words.education, resume.education.map(entry => renderEntry(entry.degree, entry.school, entry.location, entry.startDate, entry.endDate, entry.details)).join(''), designed)
  }
  const order: (keyof typeof sections)[] = resume.template === 'graduate' ? ['summary', 'education', 'experience', 'skills']
    : resume.template === 'executive' || resume.template === 'professional' ? ['summary', 'experience', 'skills', 'education']
      : ['summary', 'skills', 'experience', 'education']
  const markup = [header ? `<header>${header}</header>` : '', design ? designedBody(design, sections) : order.map(key => sections[key]).join('\n')].join('\n')
  const designClasses = design
    ? ` designed layout-${design.layout} header-${design.header} font-${design.font} density-${design.density} headings-${design.headings}` : ''
  const accent = design && /^#[\da-f]{6}$/i.test(design.accent) ? ` style="--design-accent:${design.accent}"` : ''
  return { documentTitle, markup, designClasses, accent }
}

const resumePrintStyles = `<style>
  @page { size: A4; margin: 15mm 17mm; }
  * { box-sizing: border-box; }
  .resume-document { margin: 0; color: #172033; background: #fff; font: 10.5pt/1.45 Arial, "Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", sans-serif; text-align: start; overflow-wrap: anywhere; }
  .resume-document:lang(ja) { font-family: "Yu Gothic", "Hiragino Sans", "Noto Sans CJK JP", sans-serif; }
  .resume-document:lang(ar) { font-family: "Segoe UI", "Geeza Pro", "Noto Sans Arabic", Arial, sans-serif; }
  .resume-document:lang(ja) :is(h1, h2), .resume-document:lang(ar) :is(h1, h2) { font-family: inherit; }
  .contact, .meta { unicode-bidi: plaintext; }
  main { max-width: 210mm; margin: auto; }
  header { padding-bottom: 12px; border-bottom: 1px solid #8a93a3; }
  h1, h2, h3, p, ul { margin: 0; }
  h1 { font-size: 24pt; line-height: 1.15; }
  h2 { font-size: 12pt; margin-bottom: 6px; break-after: avoid; }
  h3 { font-size: 10.5pt; break-after: avoid; }
  p, li { white-space: pre-wrap; orphans: 2; widows: 2; }
  .headline { font-weight: bold; margin-top: 4px; }
  .contact, .meta { font-size: 9.5pt; color: #46536b; }
  .contact { margin-top: 5px; }
  section, .entry + .entry { margin-top: 12px; }
  ul { padding-inline-start: 18px; padding-top: 2px; }
  .modern { --accent: #136b68; }
  .modern header { border-bottom: 3px solid var(--accent); }
  .modern h1, .modern h2 { color: var(--accent); }
  .modern h2 { border-bottom: 1px solid #c1d9d7; padding-bottom: 2px; }
  .executive header { text-align: center; border-bottom: 4px double #263654; padding-bottom: 15px; }
  .executive h1, .executive h2 { font-family: Georgia, "Noto Serif CJK SC", serif; color: #263654; }
  .executive h1 { font-size: 30pt; }
  .executive h2 { font-variant: small-caps; border-bottom: 1px solid #aeb8c8; }
  .minimal { color: #252525; }
  .minimal header { border: 0; padding-bottom: 3px; }
  .minimal h1 { font-size: 28pt; font-weight: 400; }
  .minimal h2 { font-size: 9.5pt; text-transform: uppercase; }
  .minimal section { padding-top: 12px; border-top: 1px solid #ddd; }
  .editorial header { border: 0; border-top: 5px solid #73334d; padding-top: 12px; }
  .editorial h1, .editorial h2 { color: #73334d; font-family: Georgia, "Noto Serif CJK SC", serif; }
  .editorial h1 { font-size: 33pt; }
  .editorial h2 { border-bottom: 1px solid #d5bac4; padding-bottom: 4px; }
  .technical header { border-bottom: 2px solid #3b5376; }
  .technical h1, .technical h2, .technical .meta { font-family: Consolas, Menlo, monospace; color: #263c5c; }
  .technical .section-skills { background: #eaf2fa; padding: 8px 11px; }
  .professional header { border-bottom-color: #2a4170; }
  .professional h1 { color: #23395f; }
  .professional h2 { color: #23395f; background: #eaf0f9; padding: 4px 8px; border-inline-start: 3px solid #2a4170; }
  .compact { font-size: 9.5pt; line-height: 1.28; }
  .compact header { padding-bottom: 6px; border-bottom: 2px solid #484e52; }
  .compact h1 { font-size: 20pt; }
  .compact h2 { font-size: 10pt; margin-bottom: 2px; text-transform: uppercase; }
  .compact h3 { font-size: 9.5pt; }
  .compact section, .compact .entry + .entry { margin-top: 7px; }
  .graduate header { padding: 9px 13px; border: 0; border-inline-start: 5px solid #36714c; background: #edf5ed; }
  .graduate h1, .graduate h2 { color: #235a39; }
  .graduate h2 { border-bottom: 1px solid #95bca1; }
  .portfolio header { border: 0; border-radius: 6px; padding: 16px; background: #3c365c; color: #fff; }
  .portfolio header .contact { color: #ece5fe; }
  .portfolio h1 { font-size: 30pt; }
  .portfolio h2 { color: #524179; border-inline-start: 4px solid #a88bce; padding-inline-start: 7px; }
  .designed { --design-tint: color-mix(in srgb, var(--design-accent) 10%, white); counter-reset: resume-section; }
  .designed h1, .designed h2 { color: var(--design-accent); }
  .designed header { border-color: var(--design-accent); }
  .designed .section-body { min-width: 0; }
  .designed.font-serif:not(:lang(ja), :lang(ar)) h1, .designed.font-serif:not(:lang(ja), :lang(ar)) h2 { font-family: Georgia, serif; }
  .designed.font-mono:not(:lang(ja), :lang(ar)) h1, .designed.font-mono:not(:lang(ja), :lang(ar)) h2 { font-family: Consolas, Menlo, monospace; }
  .designed.density-compact { font-size: 9.5pt; line-height: 1.28; }
  .designed.density-compact section, .designed.density-compact .entry + .entry { margin-top: 8px; }
  .designed.density-airy section, .designed.density-airy .entry + .entry { margin-top: 18px; }
  .header-center header { text-align: center; border-bottom-style: double; border-bottom-width: 4px; padding: 8px 0 16px; }
  .header-center h1, .header-band h1, .header-stripe h1 { font-size: 29pt; }
  .header-band header { background: color-mix(in srgb, var(--design-accent) 78%, #111); color: white; padding: 16px; border: 0; }
  .header-band header :is(h1, .contact) { color: inherit; }
  .header-frame header { border: 1px solid var(--design-accent); border-inline-start-width: 6px; padding: 12px; }
  .header-split header { display: grid; grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); gap: 12px;
    align-items: end; padding: 12px; background: var(--design-tint); }
  .header-split header:not(:has(.design-identity)) { grid-template-columns: minmax(0, 1fr); }
  .header-split .contact { text-align: end; }
  .header-stripe header { border: 0; border-top: 5px solid var(--design-accent); padding-top: 10px; }
  .headings-rule section h2 { border-bottom: 1px solid var(--design-accent); padding-bottom: 4px; }
  .headings-block section h2 { background: var(--design-tint); border-inline-start: 3px solid var(--design-accent); padding: 4px 8px; }
  .headings-caps section h2, .headings-numbered section h2 { font-size: 10pt; font-weight: bold; text-transform: uppercase; }
  .headings-numbered section h2::before { counter-increment: resume-section; content: counter(resume-section, decimal-leading-zero) '  '; }
  .design-sidebar-grid, .design-columns { display: grid; gap: 14px; align-items: start; }
  .layout-left .design-sidebar-grid { grid-template-columns: minmax(0, 1fr) minmax(0, 2fr); }
  .layout-right .design-sidebar-grid { grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); }
  .design-sidebar { background: var(--design-tint); padding: 0 10px 12px; }
  .design-columns { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .layout-rail section { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 4fr); gap: 12px; border-top: 1px solid var(--design-accent); padding-top: 8px; }
  .layout-timeline .section-experience .entry { border-inline-start: 1px solid var(--design-accent); padding-inline-start: 13px; }
  .layout-timeline .section-experience h3::before { content: ''; display: inline-block; vertical-align: .16em;
    margin-inline: -17px 10px; width: 7px; height: 7px; background: var(--design-accent); border-radius: 50%; }
  .layout-brief .section-skills { padding: 8px 12px; background: var(--design-tint); }
  @media screen {
    .resume-document { padding: clamp(16px, 5vw, 42px); }
    .resume-document.thumbnail { padding: 15mm 17mm; }
  }
  @media print { .resume-document { print-color-adjust: exact; -webkit-print-color-adjust: exact; } }
</style>`

/** CSS and escaped document markup for use inside an isolated shadow root. */
export function renderResumePreview(resume: Resume, thumbnail = false): string {
  const { markup, designClasses, accent } = resumeMarkup(resume)
  return `${resumePrintStyles}<div class="${resume.template} resume-document${thumbnail ? ' thumbnail' : ''}${designClasses}"${accent} lang="${resume.language}"${resume.language === 'ar' ? ' dir="rtl"' : ''}><main>${markup}</main></div>`
}

/** Self-contained, escaped HTML for selectable-text PDF output. */
export function renderResumeHtml(resume: Resume): string {
  const { documentTitle, markup, designClasses, accent } = resumeMarkup(resume)
  return `<!doctype html>
<html lang="${resume.language}"${resume.language === 'ar' ? ' dir="rtl"' : ''}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${documentTitle}</title>
${resumePrintStyles}
</head>
<body class="${resume.template} resume-document${designClasses}"${accent}><main>${markup}</main></body></html>`
}
