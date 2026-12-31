import { z } from 'zod'
import { mentionedTechnologies } from './market-data'
import { formatPhone, pageMargins, paperDimensions, regions, resumeLanguageSchema, type PageLayout, type PaperSize, type PersonalProfile } from './settings'

export const resumeTemplates = [
  { id: 'atlas', label: 'Atlas' },
  { id: 'classic', label: 'Classic' },
  { id: 'ember', label: 'Ember' },
  { id: 'folio', label: 'Folio' },
  { id: 'grove', label: 'Grove' },
  { id: 'harbor', label: 'Harbor' },
  { id: 'index', label: 'Index' },
  { id: 'ledger', label: 'Ledger' },
  { id: 'linen', label: 'Linen' },
  { id: 'mosaic', label: 'Mosaic' },
  { id: 'modern', label: 'Modern' },
  { id: 'muse', label: 'Muse' },
  { id: 'orbit', label: 'Orbit' },
  { id: 'prism', label: 'Prism' },
  { id: 'pulse', label: 'Pulse' },
  { id: 'quartz', label: 'Quartz' },
  { id: 'relay', label: 'Relay' },
  { id: 'summit', label: 'Summit' }
] as const

export const galleryTemplates = resumeTemplates

export const photoTemplates = ['atlas', 'folio', 'ledger', 'mosaic', 'muse', 'relay'] as const
export function usesPortrait(template: Resume['template']): template is typeof photoTemplates[number] {
  return photoTemplates.some(id => id === template)
}

export const pdfLayoutSchema = z.object({
  id: z.string().uuid(),
  base: z.enum(['classic', 'grove', 'harbor']),
  align: z.enum(['left', 'center', 'right']),
  serif: z.boolean(),
  accent: z.string().regex(/^[0-9A-F]{6}$/),
  nameSize: z.number().int().min(15).max(36)
})
export const pdfTemplateSchema = z.object({
  label: z.string().trim().min(1).max(255),
  layout: pdfLayoutSchema
})
export type PdfTemplate = z.infer<typeof pdfTemplateSchema>
export type TemplateChoice = { id: string; label: string; base: Resume['template']; layout?: PdfTemplate['layout'] }
export function templateChoices(imported: PdfTemplate[]): TemplateChoice[] {
  const choices: TemplateChoice[] = resumeTemplates.map(item => ({ ...item, base: item.id }))
  // Keep the built-in portrait spacing while inserting imported layouts by name.
  for (const { label, layout } of imported) {
    const index = choices.findIndex(item => item.id !== 'atlas' && item.label.localeCompare(label, 'en', { sensitivity: 'base' }) > 0)
    choices.splice(index < 0 ? choices.length : index, 0, { id: layout.id, label, base: layout.base, layout })
  }
  return choices
}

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
  major: z.string().optional(),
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
  linkedin: z.string().optional(),
  phone: z.string(),
  location: z.string(),
  summary: z.string(),
  skills: z.array(z.string()),
  experience: z.array(experienceSchema),
  education: z.array(educationSchema),
  other: z.string().optional(),
  language: resumeLanguageSchema,
  template: z.enum(resumeTemplates.map(({ id }) => id)),
  pdfLayout: pdfLayoutSchema.optional(),
  photo: z.string().max(400_000).regex(/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/).optional(),
  // Used for import review only; the editor omits this when saving or requesting a draft.
  sourceText: z.string().optional()
})

export type Resume = z.infer<typeof resumeSchema>
export type ResumeVersion = { id: string; resumeId: string; version: number; createdAt: string; resume: Resume; displayName?: string }

export function emptyResume(): Resume {
  return {
    title: '', name: '', email: '', phone: '', location: '', summary: '',
    skills: [], experience: [], education: [], language: 'en', template: 'classic'
  }
}

const sections = {
  summary: /^(?:summary|professional summary|profile|professional profile|objective|about me|个人简介|个人总结|自我评价|个人概况|个人摘要)$/iu,
  skills: /^(?:skills(?:\s*(?:&|and)\s*tools)?|technical skills|technical (?:expertise|proficienc(?:y|ies))|tech(?:nology|nical)?\s*stack|technologies|tools\s*(?:&|and)\s*technologies|core skills|core competencies|competencies|技能|专业技能|技术技能|技术栈|核心技能)$/iu,
  experience: /^(?:experience|professional experience|work experience|work history|employment(?: history)?|career history|工作经历|工作经验|职业经历|实习经历)$/iu,
  education: /^(?:education(?:\s*(?:&|and)\s*(?:training|other))?|academic background|qualifications|教育背景|教育经历|学习经历|学历)$/iu,
  other: /^(?:other|otros|autres|sonstiges|その他|أخرى|special technical highlights|其他|专项技术亮点)$/iu
} as const

type Section = keyof typeof sections

export const emailPattern = /[\w.!#$%&'*+/=?^`{|}~-]+@[\w-]+(?:\.[\w-]+)+/u
export const phonePattern =  /(?:^|[\s:：·|])((?:\+?1[ .-]?)?\(\d{3}\)[ .-]*\d{3}[ .-]*\d{4}|\+?\d[\d ().-]{5,}\d)(?=$|[\s·|])/u
export const linkedinPattern = /(?:https?:\/\/)?(?:[\w-]+\.)?linkedin\.com\/in\/[^\s|｜·]+/iu
export const bulletPattern = /^\s*(?:[•●▪◦‣・]|\s*[-–*]\s+)\s*/u
const dateText = String.raw`\d{1,2}/\d{4}|\d{4}(?:[./年\-]\d{1,2}月?)?|\p{L}{3,9}\.?\s+\d{4}`
const datePattern = new RegExp(String.raw`^(.*?)\s*(${dateText})\s*(?:[\-–—~～]|to\b|至)\s*(${dateText}|present|current|now|至今|现在|今)(?:\s*[·|｜]\s*(.+?))?\s*$`, 'iu')
const stackLabel = /^(?:tech(?:nology|nical)?\s*stack|technologies(?:\s+used)?|tools(?:\s*(?:&|and)\s*technologies)?|environment|技术栈|使用技术)$/iu
const otherHeading = /^(?:projects|certifications|licenses|interests|awards|references|volunteer experience|languages|项目经历|项目经验|证书|语言能力|获奖经历|兴趣爱好)$/iu

const explicitBreak = /\s*(?:[|｜·]|\t+)\s*/u

// Wrapped prose from the previous job can sit directly above the next heading.
function looksLikeHeading(line: string) {
  return line.length <= 100 && !bulletPattern.test(line) && !datePattern.test(line) && !/^\p{Ll}/u.test(line)
    && !(/[.。;；,，:：]$/u.test(line) && line.split(/\s+/u).length > 3 && !/\b(?:Inc|Corp|Ltd|Co)\.$/iu.test(line))
    && !/^[^:：]{2,50}[:：]\s*\S.{25,}/u.test(line)
}

function sectionBlocks(source: string[]): string[][] {
  const lines = source.map(line => line.trim())
  const content = lines.flatMap((line, index) => line ? [{ line, blank: index > 0 && !lines[index - 1] }] : [])
  // DOCX extraction puts a blank line after every paragraph, so gaps carry no meaning there.
  const doubleSpaced = content.length > 3 && content.filter(item => item.blank).length > content.length * .6
  const blocks: string[][] = []
  let current: string[] = []
  for (const [index, item] of content.entries()) {
    const { line } = item
    const blank = item.blank && !doubleSpaced
    const datedHeading = !!line.match(datePattern)?.[1]?.trim() && !bulletPattern.test(line)
    const previousHasDates = current.some((entry) => datePattern.test(entry))
    const dated = content.slice(index + 1, index + 3).find(next => datePattern.test(next.line))
    // "Role | Company | 2010 - 2015" starts its own job; the line above belongs to the previous one.
    const selfContained = (dated?.line.match(datePattern)?.[1] ?? '').split(explicitBreak).filter(Boolean).length > 1
    const isHeading = looksLikeHeading(line) && !/[,，]$/u.test(current.at(-1) ?? '')
    if (current.length && ((previousHasDates && datedHeading)
      || (isHeading && (blank || previousHasDates) && dated && !selfContained)
      || (isHeading && blank && current.some((entry) => bulletPattern.test(entry))))) {
      blocks.push(current)
      current = []
    }
    current.push(line)
  }
  if (current.length) blocks.push(current)
  return blocks
}

export function joinWrappedLines(lines: string[]) {
  const result: string[] = []
  for (const line of lines) {
    const previous = result.at(-1)
    if (previous && line && !bulletPattern.test(line) && !datePattern.test(line)
      && !/[.!?。！？:：;；]$/u.test(previous)
      && (/^\p{Ll}/u.test(line) || /(?:\b(?:and|or|for|with|of|to|using|in|on|the)|[,，、])$/iu.test(previous)
        || (/\p{Script=Han}{12,}$/u.test(previous) && /^\p{Script=Han}/u.test(line)))) {
      const space = /[-\u00ad]$/u.test(previous) || (/[\p{Script=Han}，、]$/u.test(previous) && /^\p{Script=Han}/u.test(line)) ? '' : ' '
      result[result.length - 1] = previous.replace(/\u00ad$/u, '') + space + line
    } else result.push(line)
  }
  return result
}

const schoolPattern = /\b(?:university|college|institute|polytechnic|academy|school|conservatory)\b|大学|学院/iu
const columnBreak = /\s*(?:[|｜·–—]|\s-\s|\s@\s|\sat\s|\t+)\s*/iu
const regionPattern = /^(?:[A-Z]{2}|USA|UK)$/u
const countryPattern = /^(?:Canada|United States(?: of America)?|China|India|United Kingdom|Australia|Germany|France|Japan|Singapore|中国|加拿大|美国)$/iu
const cityRegion = /^[\p{L}.'’ -]+,?\s+(?:AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|AB|BC|MB|NB|NL|NS|NT|NU|ON|PE|QC|SK|YT)(?:\s+\d{5})?(?:\s*\([^)]*\))?$/u

function isLocation(value: string) {
  const parts = value.split(/\s*[,，]\s*/u)
  const last = parts.at(-1) ?? ''
  return cityRegion.test(value) || /^(?:remote|hybrid|远程)$/iu.test(value) ||
    (parts.length >= 2 && (regionPattern.test(last) || countryPattern.test(last) || regions.includes(last)))
}

const cityPrefix = /^(?:San|Santa|Los|Las|New|Fort|Ft\.?|Saint|St\.?|El|La|Palo|Long|Mount|Mt\.?|North|South|East|West|Grand|Little|Des|Baton|Kansas|Oklahoma|Jersey|Virginia|Menlo|Mountain|Redwood|Culver|Ann|Cedar|Colorado|Boca|Corpus|Overland|Round|Sioux|Green|Foster|Daly|Costa|Newport|Huntington|Beverly|Sugar|College|Iowa|Coral|Chapel|Silver|Hong)$/iu
const isRegion = (value: string) => regionPattern.test(value) || countryPattern.test(value) || regions.includes(value)

function headingColumns(text: string) {
  const columns = text.split(explicitBreak).filter(Boolean)
  // A dash inside "Engineer - DevOps | Company" is part of the title.
  return columns.length > 1 ? columns : text.split(columnBreak)
}

function splitOrganization(text: string) {
  const [name, ...place] = text.split(explicitBreak)
  if (place.length) return { name, place: place.join(', ') }
  const [organization, ...rest] = text.split(columnBreak)
  if (rest.length && isLocation(rest.join(', '))) return { name: organization, place: rest.join(', ') }
  const parenthesis = text.match(/^(.+?)\s*[(（]([^()（）]+)[)）]$/u)
  if (parenthesis && isLocation(parenthesis[2])) return { name: parenthesis[1], place: parenthesis[2] }
  const separated = text.match(/^(.+?)\s{2,}(.+)$/u)
    ?? text.match(/^(.+\b(?:Inc\.|Corp\.|LLC|Ltd\.))\s+(.+)$/iu)
  if (separated && isLocation(separated[2])) {
    return { name: separated[1], place: separated[2] }
  }
  const parts = text.split(/\s*[,，]\s*/u)
  const region: string[] = []
  while (region.length < 2 && parts.length > 1 && isRegion(parts.at(-1)!)) region.unshift(parts.pop()!)
  const comma = region.length > 0
  if (!comma && parts.length === 1 && cityRegion.test(text) && !/[\d(]/u.test(text)) {
    const words = text.split(/\s+/u)
    region.push(words.pop()!)
    parts[0] = words.join(' ')
  }
  if (region.length) {
    if (parts.length > 1) return { name: parts.slice(0, -1).join(', '), place: [parts.at(-1), ...region].join(', ') }
    // "Baxter Bellevue, WA": only the city belongs to the location.
    const words = parts[0].split(/\s+/u)
    const size = /\bSalt Lake City$/iu.test(parts[0]) ? 3 : cityPrefix.test(words.at(-2) ?? '') ? 2 : 1
    const company = words.slice(0, -size).join(' ')
    const city = words.slice(-size).join(' ')
    if (!/\b(?:of|at|the)$/iu.test(company)) {
      return { name: company, place: comma ? [city, ...region].join(', ') : `${city} ${region[0]}` }
    }
  }
  if (parts.length > 1 && isLocation(parts.at(-1)!)) return { name: parts.slice(0, -1).join(', '), place: parts.at(-1)! }
  return { name: text, place: '' }
}

function splitEducation(text: string) {
  const columns = headingColumns(text.replace(/\s+from\s+/iu, ' | '))
  const parts = columns[0].split(/\s*[,，]\s*/u)
  const school = parts.findIndex(part => schoolPattern.test(part))
  let study = columns[0]
  let institution = columns.slice(1).join(' · ')
  if (school === 0) {
    study = columns[1] ?? ''
    institution = columns[0]
  } else if (school > 0) {
    study = parts.slice(0, school).join(', ')
    institution = [parts.slice(school).join(', '), ...columns.slice(1)].join(' · ')
  } else if (columns.length >= 3 && schoolPattern.test(columns[2]) && !schoolPattern.test(columns[1])) {
    study = columns.slice(0, 2).join(', ')
    institution = columns.slice(2).join(' · ')
  } else if (columns.length === 1 && parts.length >= 3) {
    study = parts.slice(0, 2).join(', ')
    institution = parts.slice(2).join(', ')
  }
  const match = study.match(/^(.+?)(?:\s+in\s+|,\s*|\s+[(（])(?:major\s*[:：]?\s*)?(.+)$/iu)
    ?? study.match(/^((?:[BM]\.?(?:Sc?|A|BA|FA|Eng)|Ph\.?D)\.?)\s+(.+)$/iu)
  return { degree: match?.[1] ?? study, major: match?.[2].replace(/[)）]$/u, '') ?? '', institution }
}

const rolePattern = /\b(?:engineer|developer|manager|architect|analyst|administrator|director|consultant|specialist|designer|intern|scientist|coordinator|technician|programmer|tester|supervisor|accountant)\b|工程师|经理|架构师|分析师|主管|总监/iu

function splitSkills(lines: string[]) {
  const skills: string[] = []
  let described = false
  for (const raw of joinWrappedLines(lines)) {
    const line = raw.replace(bulletPattern, '').trim()
    if (!line) continue
    const labelled = line.match(/^([^:：]{2,60})[:：]\s*(.*)$/u)
    const text = labelled ? labelled[2] : line
    // Commas inside parentheses belong to one skill, for example AWS (EC2, S3).
    const items = text.split(/[,;，；、|｜·](?![^(（]*[)）])/u).map(item => item.trim()).filter(Boolean)
    const average = items.reduce((sum, item) => sum + item.split(/\s+/u).length, 0) / (items.length || 1)
    const prose = average > 4 || (/[.!?。！？](?:\s|$)/u.test(text) && (items.length < 3 || average > 3))
    if (!prose) skills.push(...items.map(item => item.replace(/[.。]$/u, '')))
    else if (labelled) skills.push(labelled[1].trim())
    else if (!described) skills.push(line)
    described = prose && (described || !!labelled)
  }
  return skills
}

const foldSkill = (value: string) => value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}+#.]+/gu, ' ').trim()

export function uniqueSkills(skills: string[]) {
  const seen = new Set<string>()
  return skills.map(skill => skill.trim()).filter(skill => {
    const key = foldSkill(skill)
    if (!key || seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/** Adds technologies the resume names elsewhere, unless a listed skill such as "AWS (EC2, S3)" already covers them. */
function withMentioned(listed: string[], text: string) {
  const names = mentionedTechnologies(text)
  const covering = [...listed.filter(skill => skill.split(/\s+/u).length <= 6), ...names].map(foldSkill)
  return uniqueSkills([...listed, ...names.filter(name => {
    const key = foldSkill(name)
    return !covering.some(other => other !== key && ` ${other} `.includes(` ${key} `))
  })])
}

/** True only when every word also appears in the owner's email address or LinkedIn path. */
export function matchesContact(value: string, email = '', linkedin = '') {
  const identity = `${email.split('@')[0]} ${linkedin.split('/in/')[1] ?? ''}`.toLowerCase().replace(/[^\p{L} ]/gu, '')
  const words = value.replace(/,.*$/u, '').toLowerCase().split(/\s+/u).map(word => word.replace(/[^\p{L}]/gu, ''))
  return words.length >= 2 && words.length <= 4 && words.every(word => word.length > 1 && identity.includes(word))
}

function parseEntry(lines: string[], education = false) {
  const dateLine = lines.findIndex((line) => datePattern.test(line) && !bulletPattern.test(line))
  const date = dateLine < 0 ? null : lines[dateLine].match(datePattern)
  const content = lines.flatMap((line, index) => {
    if (index !== dateLine) return [line]
    const prefix = date?.[1].replace(/[\s|·,–—-]+$/u, '').trim()
    return prefix ? [prefix] : []
  })
  const firstLine = content[0] ?? ''
  const heading = bulletPattern.test(firstLine) ? '' : firstLine
  const [title, ...remainder] = headingColumns(heading)
  let details = content.slice(heading ? 1 : 0)
  const study = education ? splitEducation(heading) : undefined
  let first = study?.degree ?? title
  let second = study?.institution ?? remainder.join(' · ')
  let major = study?.major ?? ''
  if (education && !first && second && details[0] && !bulletPattern.test(details[0])) {
    const qualification = splitEducation(details.shift()!)
    first = qualification.degree
    major = qualification.major
  }
  if (education && !major && !second && details[0] && !bulletPattern.test(details[0]) && schoolPattern.test(details[1] ?? '') && !schoolPattern.test(details[0])) {
    major = details.shift()!.replace(/^major\s*[:：]\s*/iu, '')
  }
  const nextIsHeading = !!details[0] && looksLikeHeading(details[0])
  const role = education || rolePattern.test(first) ? -1 : remainder.findIndex(part => rolePattern.test(part))
  if (role >= 0) {
    second = [first, ...remainder.filter((_, index) => index !== role)].join(' · ')
    first = remainder[role]
  } else if (!education && second && isLocation(second) && !splitOrganization(second).name && nextIsHeading) {
    second = heading
    first = details.shift()!
  } else if (!education && !second && splitOrganization(first).place && nextIsHeading) {
    second = first
    first = details.shift()!
  } else if (!education && !second && /[,，]/u.test(first) && (!details.length || bulletPattern.test(details[0]))) {
    const separator = first.search(/[,，]/u)
    second = first.slice(separator + 1).trim()
    first = first.slice(0, separator).trim()
  }
  if (!second && details[0] && looksLikeHeading(details[0])) {
    second = details[0]
    details = details.slice(1)
    if (!education && rolePattern.test(second) && !rolePattern.test(first)) [first, second] = [second, first]
  }
  const organization = splitOrganization(second)
  let location = date?.[4] ?? organization.place
  if (!location && details[0] && !bulletPattern.test(details[0]) && isLocation(details[0])) {
    location = details.shift()!
  }
  return {
    first, second: organization.name, ...(major && { major }), location, startDate: date?.[2] ?? '', endDate: date?.[3] === '今' ? '至今' : date?.[3] ?? '',
    details: joinWrappedLines(details).map((line) => line.replace(bulletPattern, ''))
  }
}

/** Best-effort mapping for PDF, DOCX and pasted plain text. Always keep the original text for review. */
export function parseResumeText(text: string): Resume {
  const sourceText = text.replace(/\r\n?/gu, '\n').trim()
  const resume: Resume = { ...emptyResume(), sourceText }
  if (!sourceText) return resume

  const header: string[] = []
  const body: Record<Section, string[]> = { summary: [], skills: [], experience: [], education: [], other: [] }
  const stack: string[] = []
  let current: Section | 'unmapped' | undefined
  // PDF text runs can split a heading across rows or attach it to the last education line.
  const mappedText = sourceText.replace(/[\u200b\ufeff]/gu, '')
    .replace(/\bspecial\s*technical\s*highlights?\b[ \t]*(?:[:：][ \t]*)?\n?/giu, '\nSpecial Technical Highlights\n')
  for (const raw of mappedText.split('\n')) {
    const line = raw.trim()
    // Default page separator produced by pdf-parse.
    if (/^--\s+\d+\s+of\s+\d+\s+--$/iu.test(line)) continue
    const divider = line.search(/[:：]/u)
    const heading = divider >= 0 ? line.slice(0, divider).trim() : line
    const matched = (Object.keys(sections) as Section[]).find((key) => sections[key].test(heading))
    // "Languages: Python, Go" within a skills section is a labelled list, not a new section.
    const skillGroup = current === 'skills' && divider >= 0 && !!line.slice(divider + 1).trim()
      && (otherHeading.test(heading) || (matched === 'other' && !/^special/iu.test(heading)))
    // "Tech Stack: Jenkins, Docker" inside a job describes that job and also names skills.
    const jobStack = current === 'experience' && divider >= 0 && stackLabel.test(heading.replace(bulletPattern, ''))
    if (jobStack) stack.push(line)
    const match = skillGroup || jobStack ? undefined : matched
    if (match) {
      if (body[match].length) body[match].push('')
      current = match
      if (current === 'other' && /^(special technical highlights|专项技术亮点)$/iu.test(heading)) body.other.push(line)
      else if (divider >= 0) body[current].push(line.slice(divider + 1).trim())
    } else if (!skillGroup && otherHeading.test(heading)) {
      current = 'unmapped'
    } else if (!current) {
      if (line) header.push(line)
    } else if (current !== 'unmapped') {
      body[current].push(line)
    }
  }

  const headerText = header.join('\n')
  resume.email = headerText.match(emailPattern)?.[0] ?? sourceText.match(emailPattern)?.[0] ?? ''
  const contactParts = header.flatMap(line => line.split(/\s*[·|｜]\s*/u))
  const phone = contactParts.find(part => /^(?:phone|mobile|tel|电话|手机)\s*[:：]/iu.test(part))
  resume.phone = phone?.match(phonePattern)?.[1] ?? headerText.match(phonePattern)?.[1] ?? ''
  const linkedin = headerText.match(linkedinPattern)?.[0].replace(/[.,;)]*$/u, '')
  if (linkedin) resume.linkedin = linkedin
  const locationLabel = /^(?:location|based in|所在地|地址|现居地)\s*[:：]\s*/iu
  const contactLine = header.find(line => emailPattern.test(line) || phonePattern.test(line))
  // "DAVID MA" also reads as a city and state, so settle the name first.
  const firstLine = header[0] ?? ''
  resume.name = contactParts.find(part => matchesContact(part, resume.email, linkedin))
    ?? (cityRegion.test(firstLine) && /^[\p{L}.'’ -]+$/u.test(firstLine) ? firstLine : '')
  const candidates = contactParts.filter(part => part !== resume.name)
  resume.location = candidates.find(part => locationLabel.test(part))?.replace(locationLabel, '')
    ?? candidates.find(isLocation)
    ?? contactLine?.split(/\s*[·|｜]\s*/u).slice(1).find(part =>
      part && part !== resume.name && !emailPattern.test(part) && !phonePattern.test(part) && !linkedinPattern.test(part) && !/(?:https?:\/\/|www\.)/iu.test(part)) ?? ''
  const descriptors = header
    .map((line) => line.replace(/^(?:name|姓名|title|职位)\s*[:：]\s*/iu, ''))
    .filter((line) => line !== resume.location && line !== resume.name && !emailPattern.test(line) && !phonePattern.test(line)
      && !/(?:https?:\/\/|www\.|^linkedin\.com|^(?:location|based in|所在地|地址|现居地)\s*[:：])/iu.test(line))
  if (!resume.name && descriptors[0] && !/[|/]/u.test(descriptors[0]) && descriptors[0].length <= 80 && descriptors[0].split(/\s+/u).length <= 6) {
    resume.name = descriptors.shift() ?? ''
  }
  if (descriptors[0] && ((resume.name && descriptors[0].length <= 100 && !/[.!?。！？]$/u.test(descriptors[0]))
    || (descriptors[0].length <= 200 && /[|/]|engineer|architect|manager|developer/iu.test(descriptors[0])))) {
    resume.title = descriptors.shift()!
  }
  resume.summary = [...descriptors, ...joinWrappedLines(body.summary)].join('\n').trim()
  if (body.other.length) resume.other = body.other.join('\n').trim()
  const prose = mappedText.replace(new RegExp(emailPattern.source, 'gu'), ' ').replace(/(?:https?:\/\/|www\.)\S+|\b[\w-]+\.com\/\S*/giu, ' ')
  resume.skills = withMentioned(uniqueSkills([...splitSkills(body.skills), ...splitSkills(stack)]), prose)
  resume.experience = sectionBlocks(body.experience).map((lines) => {
    const { first, second, details, ...rest } = parseEntry(lines)
    return { role: first, company: second, highlights: details, ...rest }
  })
  resume.education = sectionBlocks(body.education).map((lines) => {
    const { first, second, details, ...rest } = parseEntry(lines, true)
    return { degree: first, school: second, details, ...rest }
  })
  const hanCount = [...sourceText.matchAll(/\p{Script=Han}/gu)].length
  const latinCount = [...sourceText.matchAll(/\p{Script=Latin}/gu)].length
  if (hanCount > 0 && (hanCount >= latinCount / 3 || /^(?:自我评价|工作经历|教育背景|专业技能)(?:\s|[:：]|$)/mu.test(sourceText))) {
    resume.language = 'zh'
  }
  return resume
}

export const otherLabels = {
  en: 'Other', zh: '其他', es: 'Otros', ja: 'その他', ar: 'أخرى', fr: 'Autres', de: 'Sonstiges'
}

export const resumeLabels = {
  en: { summary: 'Summary', skills: 'Skills', experience: 'Experience', education: 'Education', document: 'Resume' },
  zh: { summary: '个人简介', skills: '专业技能', experience: '工作经历', education: '教育背景', document: '简历' },
  es: { summary: 'Perfil', skills: 'Competencias', experience: 'Experiencia', education: 'Formación', document: 'Currículum' },
  ja: { summary: '職務要約', skills: 'スキル', experience: '職歴', education: '学歴', document: '履歴書' },
  ar: { summary: 'الملخص', skills: 'المهارات', experience: 'الخبرة', education: 'التعليم', document: 'السيرة الذاتية' },
  fr: { summary: 'Profil', skills: 'Compétences', experience: 'Expérience', education: 'Formation', document: 'CV' },
  de: { summary: 'Profil', skills: 'Kenntnisse', experience: 'Berufserfahrung', education: 'Ausbildung', document: 'Lebenslauf' }
}

export function withProfile(resume: Resume, profile: PersonalProfile = {}): Resume {
  const code = profile.phoneCode || '+1'
  const phone = formatPhone(profile.phone || '', code)
  return {
    ...resume,
    name: [profile.firstName, profile.lastName, profile.suffix].filter(Boolean).join(' '),
    phone: phone && !phone.startsWith('+') ? `${code} ${phone}` : phone,
    email: profile.email || '', linkedin: profile.linkedin || '',
    location: [profile.city, profile.state].filter(Boolean).join(', ')
  }
}

export function draftText(resume: Resume) {
  const words = resumeLabels[resume.language]
  const entry = (heading: string[], dates: string[], bullets: string[]) =>
    [heading.filter(Boolean).join(' · '), dates.filter(Boolean).join(' – '), ...bullets.map(text => `• ${text}`)].filter(Boolean).join('\n')
  return [resume.title, resume.summary && `${words.summary}\n${resume.summary}`,
    resume.skills.length && `${words.skills}\n${resume.skills.join(', ')}`,
    resume.experience.length && words.experience,
    ...resume.experience.map(e => entry([e.role, e.company, e.location], [e.startDate, e.endDate], e.highlights)),
    resume.education.length && words.education,
    ...resume.education.map(e => entry([e.degree, e.major ?? '', e.school, e.location], [e.startDate, e.endDate], e.details)),
    resume.other?.trim() && `${otherLabels[resume.language]}\n${resume.other.trim()}`
  ].filter(Boolean).join('\n\n')
}

const escapeHtml = (value: string) => value.replace(/[&<>"']/gu, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char] ?? char)
const joinMarkup = (values: string[], separator: string) => values.filter(Boolean).join(separator)
const paragraph = (markup: string) => markup ? `<p>${markup}</p>` : ''
const section = (title: string, content: string) => content ? `<section><h2>${title}</h2>${content}</section>` : ''

function renderEntry(heading: string, organization: string, location: string, startDate: string, endDate: string, items: string[]) {
  const title = joinMarkup([heading, organization], ' · ')
  const meta = joinMarkup([joinMarkup([startDate, endDate], ' – '), location], ' · ')
  const details = items.filter(Boolean).map((item) => `<li>${item}</li>`).join('')
  if (!title && !meta && !details) return ''
  return `<div class="entry">${title ? `<h3>${title}</h3>` : ''}${meta ? `<p class="meta">${meta}</p>` : ''}${details ? `<ul>${details}</ul>` : ''}</div>`
}

export const previewLink = 'https://bestme.invalid/edit/'
type EditField = { value: string; set: (text: string) => void; multiline: boolean }

function portrait(resume: Resume, photo = resume.photo, interactive = false) {
  if (!usesPortrait(resume.template)) return ''
  const initials = resume.name.trim().split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join('')
  if (interactive && (initials || photo)) return `<a class="portrait" href="${previewLink}photo">${escapeHtml(initials) || '&nbsp;'}</a>`
  if (photo) return `<img class="portrait" alt="" src="${escapeHtml(photo)}">`
  return initials ? `<span class="portrait" aria-hidden="true">${escapeHtml(initials)}</span>` : ''
}

function resumeMarkup(resume: Resume, sample?: string, fields?: EditField[]) {
  // Chromium fragments a link into precise per-line rectangles, even across page breaks.
  function field(value: string, set: (text: string) => void, multiline = false) {
    const text = escapeHtml(value.trim())
    if (!text || !fields) return text
    const index = fields.push({ value, set, multiline }) - 1
    return `<a href="${previewLink}${index}">${text}</a>`
  }
  const list = (items: string[], multiline = false) => items.map((item, i) =>
    field(item, value => { items[i] = value }, multiline)).filter(Boolean)
  const words = resumeLabels[resume.language]
  const documentTitle = escapeHtml(resume.name.trim() || resume.title.trim() || words.document)
  const contact = joinMarkup((['email', 'phone', 'location', 'linkedin'] as const).map(key =>
    field(resume[key] || '', value => { resume[key] = value })), ' · ')
  const header = [
    portrait(resume, sample, !!fields),
    resume.name.trim() ? `<h1>${field(resume.name, value => { resume.name = value })}</h1>` : '',
    resume.title.trim() ? `<p class="headline">${field(resume.title, value => { resume.title = value })}</p>` : '',
    contact ? `<p class="contact">${contact}</p>` : ''
  ].join('')
  const summary = section(words.summary, paragraph(field(resume.summary, value => { resume.summary = value }, true)))
  const skillItems = list(resume.skills)
  const skills = section(words.skills, ['mosaic', 'pulse', 'orbit'].includes(resume.template)
    ? skillItems.map(skill => `<span class="skill">${skill}</span>`).join('')
    : paragraph(skillItems.join(' · ')))
  function entryMarkup(entry: Resume['experience'][number] | Resume['education'][number]) {
    return renderEntry(
      'role' in entry ? field(entry.role, v => { entry.role = v }) : joinMarkup([
        field(entry.degree, v => { entry.degree = v }), field(entry.major ?? '', v => { entry.major = v })
      ], ', '),
      'company' in entry ? field(entry.company, v => { entry.company = v }) : field(entry.school, v => { entry.school = v }),
      field(entry.location, v => { entry.location = v }), field(entry.startDate, v => { entry.startDate = v }),
      field(entry.endDate, v => { entry.endDate = v }), list('highlights' in entry ? entry.highlights : entry.details, true))
  }
  const experience = section(words.experience, resume.experience.map(entryMarkup).join(''))
  const education = section(words.education, resume.education.map(entryMarkup).join('')) +
    section(otherLabels[resume.language], paragraph(field(resume.other ?? '', value => { resume.other = value }, true)))
  const split = ['harbor', 'grove', 'atlas', 'mosaic'].includes(resume.template)
  const body = split && (skills || education) && (summary || experience)
    ? `<div class="columns"><div>${summary}${experience}</div><aside>${skills}${education}</aside></div>`
    : [summary, skills, experience, education].join('\n')
  const markup = `${header ? `<header>${header}</header>` : ''}\n${body}`
  return { documentTitle, markup }
}

export function previewField(resume: Resume, index: number) {
  const copy = structuredClone(resume)
  const fields: EditField[] = []
  resumeMarkup(copy, undefined, fields)
  const field = fields[index]
  if (!field) throw new Error('Invalid preview field.')
  return { value: field.value, multiline: field.multiline, apply(text: string) {
    field.set(text.trim())
    copy.skills = copy.skills.filter(skill => skill.trim())
    return copy
  } }
}

const resumePrintStyles = `<style>
  img.portrait { object-fit: cover; }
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
  .columns { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); gap: 18px; }
  .columns aside { margin-top: 12px; padding: 0 12px 14px; }
  .columns aside h3 { font-size: 10pt; }
  :is(.harbor,.orbit,.grove,.relay,.ember,.summit) h2 {
    color: var(--ink); text-transform: uppercase; font-size: 10pt; letter-spacing: 1.6px; margin-top: 18px;
  }
  :is(.harbor,.summit) header { color: white; background: var(--ink); padding: 24px; border: 0; }
  :is(.harbor,.summit) .contact { color: white; }
  .harbor { --ink: #193854; }
  .harbor .headline { color: #9ee3ee; }
  .harbor aside { background: #eaf2f7; border-top: 4px solid #258394; }
  :is(.folio,.linen,.ledger) { font-family: Georgia, "Songti SC", serif; }
  .folio header { text-align: center; border-block: 4px double #482337; padding: 16px 0; }
  .folio h1 { letter-spacing: 2px; color: #662746; }
  .folio h2 { font-variant: small-caps; letter-spacing: 1px; color: #662746; border-bottom: 1px solid #ccb7c1; }
  .relay { --ink: #135c8a; }
  .relay header { border: 0; padding-left: 16px; border-left: 8px solid var(--ink); }
  .relay .entry { margin-left: 5px; padding-left: 16px; border-left: 2px solid #94c6e5; }
  .relay h3::before { content: ""; float: left; margin: 5px 0 0 -22px; width: 10px; height: 10px; border-radius: 50%; background: var(--ink); }
  .orbit { --ink: #503b97; }
  .orbit header { border: 0; text-align: center; background: #eeeaff; border-radius: 28px 0; padding: 22px; }
  .orbit h1 { color: var(--ink); font-size: 29pt; }
  .skill { display: inline-block; max-width: 100%; padding: 3px 9px; margin: 2px 5px 2px 0; border-radius: 18px; background: #eeeaff; }
  .orbit .entry { padding: 9px 14px; border-left: 4px solid var(--ink); background: #f8f6ff; }
  .quartz header { border-bottom: 2px solid #24282d; }
  .quartz h2 { font: bold 10pt/1.6 Consolas, monospace; text-transform: uppercase; letter-spacing: 1px; }
  .quartz section { border-bottom: 1px solid #d5d8df; padding-bottom: 10px; }
  .quartz .meta { font-family: Consolas, monospace; }
  .grove { --ink: #245544; }
  .grove header { border: 0; border-top: 6px solid var(--ink); padding-top: 15px; }
  .grove h1 { font: 30pt Georgia, serif; color: var(--ink); }
  .grove .columns { grid-template-columns: minmax(0, 1fr) minmax(0, 2fr); }
  .grove aside { grid-area: 1 / 1; background: #e4efe5; border-radius: 12px; }
  .ledger header { border-bottom: 3px double #253141; }
  .ledger h1 { text-transform: uppercase; font-size: 21pt; letter-spacing: 2px; }
  .ledger h2 { background: #edf0f3; padding: 3px 8px; border-left: 3px solid #253141; }
  .ember { --ink: #a33e21; }
  .ember header { border-bottom: 5px solid #dd6336; }
  .ember h1 { font-size: 32pt; letter-spacing: -1px; }
  .ember .headline { color: var(--ink); font-size: 14pt; }
  .ember section { display: grid; grid-template-columns: 25% minmax(0,1fr); gap: 8px; }
  .ember section > :not(h2) { grid-column: 2; }
  .ember h2 { margin: 0; }
  .summit { --ink: #293442; }
  .summit header { text-align: right; border-bottom: 6px solid #caa25c; }
  .summit section { padding-left: 16px; border-left: 2px solid #caa25c; }
  .summit h2 { border-bottom: 1px solid #caa25c; padding-bottom: 4px; }
  .linen header { background: #f6efe6; padding: 18px; border: 0; }
  .linen h1, .linen h2 { color: #76472c; font-weight: normal; }
  .linen h2 { font-style: italic; font-size: 15pt; }
  .linen section { padding-inline: 18px; }
  .linen h2 { display: flex; align-items: center; gap: 14px; }
  .linen h2::before, .linen h2::after { content: ""; flex: 1; height: 1px; background: #c7a590; }
  header:has(.portrait) { display: flow-root; }
  .portrait { display: grid; place-items: center; width: 84px; height: 84px; background: #e2ebe9; color: #23424c; font: bold 22pt Georgia, serif; }
  :is(.folio,.ledger,.mosaic,.relay) .portrait { float: right; margin-left: 20px; }
  .folio .portrait { border-radius: 50%; border: 2px solid #662746; }
  .ledger .portrait { border: 3px double #253141; }
  .relay .portrait { border-radius: 12px; }
  :is(.muse,.atlas) header { display: flow-root; padding: 16px; border: 0; }
  .muse header { background: #faeceb; text-align: right; }
  .muse .portrait { float: right; margin-left: 20px; border-radius: 50%; width: 102px; height: 102px; background: #fffcfb; }
  .muse h1, .muse h2 { color: #782e48; font-family: Georgia, serif; }
  .muse h2 { border-bottom: 2px dotted #c998a4; }
  .atlas header { background: #133e52; color: white; }
  .atlas .contact { color: #c9f0f6; }
  .atlas .portrait { float: left; margin-right: 20px; border: 2px solid white; border-radius: 6px; }
  .atlas aside { background: #133e52; color: white; }
  .atlas aside .meta, .atlas aside h2 { color: #c9f0f6; }
  .atlas h2 { color: #096977; text-transform: uppercase; }
  .mosaic header { border: 0; border-left: 16px solid #f9b632; padding: 14px; background: #fff1d3; }
  .mosaic .portrait { border-radius: 0 18px; }
  .mosaic .columns { grid-template-columns: minmax(0,3fr) minmax(0,2fr); }
  .mosaic section { background: #e1f3ef; padding: 14px; border-radius: 0 18px; }
  .mosaic aside { padding: 0; margin: 0; }
  .mosaic aside section { background: #fbe4da; }
  .mosaic .skill { background: white; }
  .pulse header { color: #085751; border-bottom: 4px solid #18a19b; }
  .pulse h2 { color: #085751; }
  .pulse h2::before { content: "+"; display: inline-block; margin-right: 8px; background: #085751; color: white; width: 21px; text-align: center; }
  .pulse .skill { border: 1px solid #6fb6ad; border-radius: 3px; background: #eafffa; }
  .prism header { padding: 26px 20px; background: linear-gradient(115deg,#3c2362 70%,#a03972 70% 85%,#a84a34 85%); color: white; border: 0; }
  .prism .contact { color: white; }
  .prism h2 { display: inline-block; padding: 2px 10px; background: #3c2362; color: white; transform: skew(-8deg); }
  .prism h2 + p { display: block; }
  .index main { counter-reset: chapter; border-left: 1px solid #272727; padding-left: 22px; }
  .index header { border: 0; }
  .index h1 { font: bold 26pt Consolas, monospace; }
  .index h2 { display: flex; gap: 12px; align-items: center; text-transform: uppercase; letter-spacing: 2px; }
  .index h2::before { counter-increment: chapter; content: counter(chapter, decimal-leading-zero); margin-left: -23px; padding: 3px 9px; font-family: monospace; background: #252525; color: white; }
  @media screen {
    .resume-document { padding: clamp(16px, 5vw, 42px); }
    :host(.template-sheet) .resume-document { padding: 15mm 17mm; }
  }
  @media print { .resume-document { print-color-adjust: exact; -webkit-print-color-adjust: exact; } }
</style>`

function layoutStyles(resume: Resume) {
  if (!resume.pdfLayout) return resumePrintStyles
  const { accent, align, serif, nameSize } = pdfLayoutSchema.parse(resume.pdfLayout)
  return `${resumePrintStyles}<style>
    .resume-document { font-family: ${serif ? 'Georgia, serif' : 'Arial, sans-serif'}; }
    .resume-document header { text-align: ${align}; background: white; color: #${accent}; border: 0; border-bottom: 2pt solid #${accent}; padding: 0 0 12px; }
    .resume-document header h1 { font: bold ${nameSize}pt/1.12 ${serif ? 'Georgia, serif' : 'Arial, sans-serif'}; color: #${accent}; }
    .resume-document header :is(.headline,.contact) { color: #253141; }
    .resume-document h2 { color: #${accent}; }
  </style>`
}

/** CSS and escaped document markup for use inside an isolated shadow root. */
export function renderResumePreview(resume: Resume, sample?: string): string {
  const { markup } = resumeMarkup(resume, sample)
  return `${layoutStyles(resume)}<div class="${resume.template} resume-document" lang="${resume.language}" dir="${resume.language === 'ar' ? 'rtl' : 'ltr'}"><main>${markup}</main></div>`
}

/** Self-contained, escaped HTML for selectable-text PDF output. */
export function renderResumeHtml(resume: Resume, paper: PaperSize = 'Letter', interactive = false, layout: PageLayout = 'Normal'): string {
  const { documentTitle, markup } = resumeMarkup(resume, undefined, interactive ? [] : undefined)
  const size = paper === 'Letter' ? paper : paperDimensions[paper].map(mm => `${mm}mm`).join(' ')
  return `<!doctype html>
<html lang="${resume.language}"${resume.language === 'ar' ? ' dir="rtl"' : ''}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">
<title>${documentTitle}</title>
<style>@page { size: ${size}; margin: ${pageMargins[layout].map(mm => `${mm}mm`).join(' ')}; }</style>
${layoutStyles(resume)}
${interactive ? '<style>a { color: inherit; text-decoration: none; }</style>' : ''}
</head>
<body class="${resume.template} resume-document"><main>${markup}</main></body></html>`
}
