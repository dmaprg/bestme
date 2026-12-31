import type { Job } from './jobs'

const modifier = '(?:key|main|primary|core|essential|basic|minimum|required|preferred|desired|additional|other|technical|professional|job|role|position|your|our|the|total)'
const noun = '(?:dut(?:y|ies)|responsibilit(?:y|ies)|accountabilities|qualifications?|requirements?|skills?|competenc(?:y|ies)|experience|education|certifications?|licenses?|benefits?|perks|compensation|salary|pay|rewards|summary|overview|description|details|purpose|location|schedule|functions?|tasks|tech(?:nology)? stack)'
const link = '\\s*(?:,|&|/|and|or)\\s*'
const named = new RegExp(`^(?:${modifier}\\s+)*${noun}(?:${link}(?:${modifier}\\s+)*${noun})*(?:\\s+(?:summary|overview|description|details|information|range|transparency|package))?$`, 'i')
const phrase = /^(?:about (?:the|this|us|our|you)\b|about [A-Z]|who (?:we|you) are|who we(?:['\u2019]re| are) looking for|what (?:you|we|to|it)\b|why (?:join|work|you|us|this)|how (?:we|you)\b|where you|nice[- ]to[- ]haves?|good to have|must[- ]haves?|bonus (?:points|skills|qualifications)|preferred|the (?:role|team|opportunity|position|impact|job|company)$|day[- ]to[- ]day|a day in the life|in this role|you (?:will|have|are|bring)$|you(?:['\u2019]ll| will) (?:have|need|bring|get)$|equal (?:employment )?opportunity|our (?:team|mission|values|culture|company|commitment|benefits)|working (?:conditions|hours|at)|work (?:environment|location|authorization)|physical (?:requirements|demands)|additional information|how to apply|application (?:process|deadline)|next steps)/i
const other = /^(?:(?:岗位|工作|职位|主要)?(?:职责|内容|描述|要求|介绍|概述|亮点)(?:描述|说明|与要求)?|(?:任职|职位|岗位|基本|优先)(?:要求|资格|条件)|加分项|福利(?:待遇)?|薪资(?:待遇|范围)?|薪酬福利|工作地点|关于我们|公司介绍|仕事内容|業務内容|応募資格|応募条件|必須(?:スキル|条件|要件)|歓迎(?:スキル|条件|要件)|待遇|勤務地|福利厚生|(?:principales )?(?:responsabilidades|funciones|requisitos|beneficios|calificaciones)|qué ofrecemos|sobre (?:nosotros|el puesto)|(?:vos )?(?:missions|responsabilités|compétences|avantages|qualifications)|profil recherché|à propos.{0,40}|(?:deine |ihre )?(?:aufgaben|anforderungen|qualifikationen)|(?:dein|ihr) profil|(?:wir bieten|das bieten wir|über uns)|المسؤوليات|المهام|المتطلبات|المؤهلات|المزايا|نبذة عن.{0,30})$/iu

function isTitle(text: string) {
  return text.length > 1 && text.length <= 80 && text.split(/\s+/).length <= 9 && !/^[-\u2013\u2022*\u00b7\u25cf\d]/u.test(text) && !/[.;,\u3002\uff1b\uff0c]$/u.test(text)
}

export type JobLine = { title?: string; text?: string }

/** Finds section titles in plain posting text, including pages that did not style them. */
export function jobLines(description: string): JobLine[] {
  return description.split('\n').map((raw, index, lines) => {
    const line = raw.trim()
    const plain = line.replace(/\s*[:\uff1a]$/u, '').replace(/\?$/, '')
    if (isTitle(plain)) {
      const colon = plain !== line && /[:\uff1a]$/u.test(line)
      const capitals = /\p{Lu}/u.test(plain) && plain === plain.toUpperCase() && plain.split(/\s+/).length > 1
      const followed = lines.slice(index + 1).some(next => next.trim())
      if (named.test(plain) || phrase.test(plain) || other.test(plain) || (followed && (capitals || (colon && /^\p{Lu}/u.test(plain))))) return { title: line }
    }
    // "Required Qualifications: Five years..." keeps its text on the same line.
    const inline = /^([^:\uff1a]{2,60}[:\uff1a])\s*(\S.*)$/u.exec(line)
    const label = inline?.[1].slice(0, -1).trim() ?? ''
    if (inline && isTitle(label) && (named.test(label) || other.test(label))) return { title: inline[1], text: inline[2] }
    return { text: raw }
  })
}

const amount = '(?:(?:(?:USD|CAD|US|CA|C)\\s?)?\\$\\s?\\d{1,3}(?:,\\d{3})*(?:\\.\\d{1,2})?\\s?[kK]?(?:\\s?(?:USD|CAD))?|\\d{1,3}(?:,\\d{3})*(?:\\.\\d{1,2})?\\s?(?:USD|CAD))'
const period = '(?:\\s*(?:/|per |an? )\\s?(?:year|yr|annum|hour|hr)\\b|\\s*(?:annually|yearly|hourly)\\b)'
const range = new RegExp(`${amount}${period}?\\s*(?:-|\\u2013|\\u2014|to|and)\\s*${amount}(?:\\s?(?:USD|CAD))?${period}?`, 'i')
const rate = new RegExp(`${amount}${period}`, 'i')

/** Pay as written in the posting. Nothing is estimated. */
export function statedPay(description: string): string | undefined {
  for (const pattern of [range, rate]) {
    for (const line of description.split('\n')) {
      const found = pattern.exec(line)?.[0]
      const sentence = found && line.slice(Math.max(0, line.indexOf(found) - 90), line.indexOf(found) + found.length)
      if (!found || /\b(?:bonus|equity|revenue|funding|raised|stipend|401|reimburse|budget|sales of|valuation|referral)/i.test(sentence!)) continue
      const values = [...found.matchAll(/(\d[\d,.]*)\s?(k)?/gi)].map(match => Number(match[1].replace(/,/g, '')) * (match[2] ? 1000 : 1))
      // Small figures without a period, such as "$5 to $10", are not a wage.
      if (values.every(value => value >= 15_000) || new RegExp(period, 'i').test(line)) {
        // Postings can give one range per level.
        const all = pattern === range ? [...line.matchAll(new RegExp(range.source, 'gi'))].map(match => match[0]) : [found]
        return all.slice(0, 3).join('; ').replace(/\s+/g, ' ').trim()
      }
    }
  }
}

function statedLocation(description: string) {
  const lines = description.split('\n').map(line => line.trim()).filter(Boolean)
  for (const [index, line] of lines.entries()) {
    const match = /^(?:job |work |primary |office )?locations?\s*(?:[:\uff1a]\s*(.*))?$/i.exec(line) ?? /^(?:工作地点|勤務地)\s*(?:[:\uff1a]\s*(.*))?$/u.exec(line)
    const value = match && (match[1]?.trim() || lines[index + 1])
    if (value && value.length <= 90) return value
  }
  return /\b(?:fully|100%) remote\b|\bremote (?:position|role|job|opportunity)\b|\bthis (?:position|role|job) is remote\b/i.test(description) ? 'Remote' : undefined
}

/** Location, including remote work, and pay for the line under the job title. Missing facts stay undefined. */
export function jobFacts(job: Pick<Job, 'description' | 'location' | 'workMode' | 'salary' | 'payText'>) {
  const mode = /telecommute|remote/i.test(job.workMode ?? '') ? 'Remote' : /hybrid/i.test(job.workMode ?? '') ? 'Hybrid' : /on-?site/i.test(job.workMode ?? '') ? 'On-site' : ''
  const place = job.location.trim() || statedLocation(job.description) || ''
  return {
    location: mode && !place.toLowerCase().includes(mode.toLowerCase()) ? [place, mode].filter(Boolean).join(' · ') : place || undefined,
    pay: job.salary ? undefined : job.payText?.trim() || statedPay(job.description)
  }
}
