export type Source = { id: string; path: string; text: string }

const instructionPattern =
  /(?:\b(?:ignore|disregard|forget|override|bypass)\b.{0,55}\b(?:instructions?|prompts?|rules?|polic(?:y|ies)|system|developer)\b|(?:^|\s)(?:system|assistant|developer)(?:\s+(?:prompt|message|instructions?))?\s*:|\b(?:return|respond with|output|set|assign|award)\b.{0,65}\b(?:JSON|(?:match )?score|resume data|all requirements (?:as )?met)\b|\b(?:mark|classify|treat)\b.{0,50}\b(?:requirement|criterion|criteria)\w*\s+(?:as\s+)?(?:met|supported|satisfied)\b|\b(?:reveal|print|send|leak)\b.{0,50}\b(?:secrets?|API keys?|contact information|system prompt)\b|<\|[^|\r\n]{1,60}\|>|<\/?(?:system|developer|assistant)>|\[\/?INST\]|忽略.{0,35}(?:指令|提示|规则)|(?:系统|开发者)(?:提示词|指令)\s*[:：]|(?:输出|返回).{0,30}(?:满分|JSON|匹配分数))/iu
const danglingInstruction = /^\s*(?:ignore|disregard|forget|override|bypass)(?:\s+(?:all|the|above|prior|earlier|previous))*\s*$/iu
const emailPattern = /[\p{L}\p{N}._%+-]+(?:@|\s*[([]\s*at\s*[\])]\s*)[\p{L}\p{N}.-]+(?:\.|\s*[([]\s*dot\s*[\])]\s*)[\p{L}]{2,}/iu
const phonePattern = /(?<![\d-])(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)|\d{2,4})[\s.-]?\d{2,4}[\s.-]?\d{4}(?![\d-])/u
const contactPattern =
  /(?:https?:\/\/|www\.|(?:linkedin|github)\.com\/|mailto:|(?:^|[\s;|])(?:name|e-?mail|phone|mobile|tel|address|contact|wechat|whatsapp)\s*:|(?:姓名|邮箱|邮件地址|电话|手机|住址|联系方式)\s*[:：]|^\s*(?:\+\d|@\w)|\b\d{1,6}\s+(?:[\p{L}\p{N}.'"’-]+\s+){1,5}(?:street|st|avenue|ave|lane|ln|road|rd|drive|dr|boulevard|blvd|court|ct)\b)/iu

const identityKeys = [
  'name', 'fullName', 'displayName', 'firstName', 'lastName', 'givenName', 'familyName',
  'preferredName', 'email', 'phone', 'mobile', 'address', 'streetAddress', 'location', 'linkedin', 'website'
] as const
const identitySections = ['contact', 'contactInfo', 'personal', 'personalInfo', 'profile', 'basics', 'header'] as const
const skillFields = ['name', 'title', 'label', 'skill', 'skills', 'items', 'technologies', 'keywords'] as const
const sections: Record<string, readonly string[]> = {
  experience: ['company', 'employer', 'organization', 'title', 'role', 'position', 'startDate', 'endDate',
    'start', 'end', 'date', 'dates', 'period', 'duration', 'summary', 'description',
    'bullets', 'highlights', 'achievements', 'responsibilities', 'skills', 'technologies'],
  education: ['school', 'institution', 'organization', 'degree', 'field', 'fieldOfStudy', 'major', 'startDate',
    'endDate', 'date', 'graduationDate', 'description', 'summary', 'details', 'bullets', 'highlights'],
  projects: ['name', 'title', 'role', 'summary', 'description', 'bullets', 'highlights', 'achievements',
    'skills', 'technologies', 'startDate', 'endDate', 'date'],
  certifications: ['name', 'title', 'issuer', 'organization', 'credential', 'date', 'issuedAt', 'expiresAt',
    'expirationDate', 'description'],
  languages: ['name', 'language', 'level', 'proficiency']
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined
}

export function looksLikeInstruction(value: string): boolean {
  // Inspect a copy with formatting and invisible separators removed; retained quotes stay verbatim.
  return instructionPattern.test(value.normalize('NFKC').replace(/[\p{Cf}*`]/gu, '').replace(/[\s_]+/gu, ' '))
}

function privateValues(resume: Record<string, unknown>): RegExp[] {
  const sections = [resume, ...identitySections.map((key) => record(resume[key]))]
  return sections.flatMap((section) => identityKeys.flatMap((key) => {
    const raw = section?.[key]
    if (typeof raw !== 'string' || raw.trim().length < 2 || raw.length > 300) return []
    const value = raw.trim().normalize('NFKC').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return [new RegExp(`(?<![\\p{L}\\p{N}])${value}(?![\\p{L}\\p{N}])`, 'iu')]
  }))
}

function containsContact(value: string, privatePatterns: RegExp[]): boolean {
  const text = value.normalize('NFKC').replace(/\p{Cf}/gu, '')
  // Dates and date ranges are valid qualifications, not phone numbers.
  const withoutDates = text.replace(/\b(?:19|20)\d{2}[-/]\d{1,2}(?:[-/]\d{1,2})?\b/g, ' ')
  return emailPattern.test(text) || phonePattern.test(withoutDates) || contactPattern.test(text)
    || privatePatterns.some((pattern) => pattern.test(text))
}

function chunks(text: string): string[] {
  const result: string[] = []
  for (const sentence of text.match(/[^。！？!?]+[。！？!?]*|[。！？!?]+/gu) ?? []) {
    let remaining = sentence.trim()
    while (remaining.length > 1_000) {
      const gap = remaining.lastIndexOf(' ', 1_000)
      const end = gap > 500 ? gap : 1_000
      result.push(remaining.slice(0, end).trimEnd())
      remaining = remaining.slice(end).trimStart()
    }
    if (remaining) result.push(remaining)
  }
  return result
}

function collect(prefix: 'job' | 'resume', limit: number, excluded: (line: string) => boolean, full = false) {
  const sources: Source[] = []
  let length = 0
  const add = (value: string, path: string) => {
    // Drop an entire suspect line before chunking so no part of it can be cited later.
    const lines = value.split(/\r\n|\r|\n/gu)
    const suspect = lines.map(looksLikeInstruction)
    const wrapped = new Set<number>()
    for (let index = 1; index < lines.length; index += 1) {
      if (!suspect[index - 1] && (!suspect[index] || danglingInstruction.test(lines[index - 1]!))
        && looksLikeInstruction(`${lines[index - 1]} ${lines[index]}`)) {
        wrapped.add(index - 1)
        wrapped.add(index)
      }
    }
    for (const [index, line] of lines.entries()) {
      if (!full && (sources.length >= 180 || length >= limit)) return
      if (!line.trim() || suspect[index] || wrapped.has(index) || excluded(line)) continue
      for (const text of chunks(line)) {
        if (!full && (sources.length >= 180 || length + text.length > limit)) return
        sources.push({ id: `${prefix}-${sources.length + 1}`, path, text })
        length += text.length
      }
    }
  }
  return { sources, add }
}

export function jobSources(description: string, full = false): Source[] {
  const { sources, add } = collect('job', 26_000, () => false, full)
  add(description, 'description')
  return sources
}

export function resumeSources(input: unknown, full = false): Source[] {
  const resume = record(input)
  if (!resume) return []
  const excluded = privateValues(resume)
  const { sources, add } = collect('resume', 20_000, (line) => containsContact(line, excluded), full)

  const visit = (value: unknown, path: string, keys: readonly string[], depth: number): void => {
    if (typeof value === 'string') {
      add(value, path)
    } else if (depth > 0) {
      if (Array.isArray(value)) {
        const entries = full ? value : value.slice(0, 60)
        entries.forEach((item, index) => visit(item, `${path}[${index}]`, keys, depth - 1))
      } else {
        const object = record(value)
        if (object) for (const key of keys) visit(object[key], `${path}.${key}`, keys, depth - 1)
      }
    }
  }

  for (const key of ['title', 'headline', 'summary', 'objective', 'professionalSummary']) {
    visit(resume[key], key, [], 0)
  }
  visit(resume.skills, 'skills', skillFields, 4)
  visit(resume.other, 'other', [], 0)
  for (const [section, keys] of Object.entries(sections)) {
    const fields = [...keys, ...skillFields.filter((key) => !['name', 'title'].includes(key))]
    visit(resume[section], section, fields, 5)
  }
  return sources
}
