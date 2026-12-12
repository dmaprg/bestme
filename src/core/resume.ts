import { z } from 'zod'

export const resumeTemplates = [
  { id: 'classic', label: 'Classic' },
  { id: 'modern', label: 'Modern' }
] as const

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
  language: z.enum(['en', 'zh']),
  template: z.enum(['classic', 'modern']),
  // Used for import review only; the editor omits this when saving or requesting a draft.
  sourceText: z.string().optional()
})

export type Resume = z.infer<typeof resumeSchema>
export type ResumeVersion = { id: string; resumeId: string; version: number; createdAt: string; resume: Resume }

export function emptyResume(): Resume {
  return {
    title: '', name: '', email: '', phone: '', location: '', summary: '',
    skills: [], experience: [], education: [], language: 'en', template: 'classic'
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
    const divider = line.search(/[:：]/u)
    const heading = divider >= 0 ? line.slice(0, divider).trim() : line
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
  zh: { summary: '个人简介', skills: '专业技能', experience: '工作经历', education: '教育背景', document: '简历' }
}

const escapeHtml = (value: string) => value.replace(/[&<>"']/gu, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char] ?? char)
const cleaned = (values: string[]) => values.map((value) => value.trim()).filter(Boolean)
const joinText = (values: string[], separator: string) => cleaned(values).map(escapeHtml).join(separator)
const paragraph = (value: string) => value.trim() ? `<p>${escapeHtml(value.trim())}</p>` : ''
const section = (title: string, content: string) => content ? `<section><h2>${title}</h2>${content}</section>` : ''

function renderEntry(heading: string, organization: string, location: string, startDate: string, endDate: string, items: string[]) {
  const title = joinText([heading, organization], ' · ')
  const meta = [joinText([startDate, endDate], ' – '), joinText([location], '')].filter(Boolean).join(' · ')
  const details = cleaned(items).map((item) => `<li>${escapeHtml(item)}</li>`).join('')
  if (!title && !meta && !details) return ''
  return `<div class="entry">${title ? `<h3>${title}</h3>` : ''}${meta ? `<p class="meta">${meta}</p>` : ''}${details ? `<ul>${details}</ul>` : ''}</div>`
}

function resumeMarkup(resume: Resume) {
  const words = labels[resume.language]
  const documentTitle = escapeHtml(resume.name.trim() || resume.title.trim() || words.document)
  const contact = joinText([resume.email, resume.phone, resume.location], ' · ')
  const header = [
    resume.name.trim() ? `<h1>${escapeHtml(resume.name.trim())}</h1>` : '',
    resume.title.trim() ? `<p class="headline">${escapeHtml(resume.title.trim())}</p>` : '',
    contact ? `<p class="contact">${contact}</p>` : ''
  ].join('')
  const markup = `${header ? `<header>${header}</header>` : ''}
${section(words.summary, paragraph(resume.summary))}
${section(words.skills, paragraph(cleaned(resume.skills).join(' · ')))}
${section(words.experience, resume.experience.map((entry) => renderEntry(entry.role, entry.company, entry.location, entry.startDate, entry.endDate, entry.highlights)).join(''))}
${section(words.education, resume.education.map((entry) => renderEntry(entry.degree, entry.school, entry.location, entry.startDate, entry.endDate, entry.details)).join(''))}`
  return { documentTitle, markup }
}

const resumePrintStyles = `<style>
  @page { size: A4; margin: 15mm 17mm; }
  * { box-sizing: border-box; }
  .resume-document { margin: 0; color: #172033; background: #fff; font: 10.5pt/1.45 Arial, "Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", sans-serif; text-align: start; overflow-wrap: anywhere; }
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
  @media screen {
    .resume-document { padding: clamp(16px, 5vw, 42px); }
  }
  @media print { .resume-document { print-color-adjust: exact; -webkit-print-color-adjust: exact; } }
</style>`

/** CSS and escaped document markup for use inside an isolated shadow root. */
export function renderResumePreview(resume: Resume): string {
  const { markup } = resumeMarkup(resume)
  return `${resumePrintStyles}<div class="${resume.template} resume-document" lang="${resume.language}"><main>${markup}</main></div>`
}

/** Self-contained, escaped HTML for selectable-text PDF output. */
export function renderResumeHtml(resume: Resume): string {
  const { documentTitle, markup } = resumeMarkup(resume)
  return `<!doctype html>
<html lang="${resume.language}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${documentTitle}</title>
${resumePrintStyles}
</head>
<body class="${resume.template} resume-document"><main>${markup}</main></body></html>`
}
