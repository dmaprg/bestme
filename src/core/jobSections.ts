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

export type Pay = { label?: string; text: string; unit?: 'year' | 'hour' }

const payHeading = /salary|pay|range|compensation|base|hiring|rate|wage|annual|total|expected|target/i

/** "for Level 4" or "(Zone A)" directly after a range. */
function labelAfter(text: string) {
  const match = /^\s*(?:\(([^)]{2,60})\)|(?:for|in)\s+((?:the\s+)?[A-Z](?:[^;:.\n]|\.(?=\S)){1,58}?))(?=\s*(?:[;.]|,?\s+and\b|$))/.exec(text)
  return (match?.[1] ?? match?.[2])?.trim()
}

/** "in Seattle, WA and in New York, NY is" or "Zone A:" directly before a range. */
function labelBefore(text: string) {
  const lead = text.replace(/\s*(?:\b(?:is|are|will be|ranges?(?: from)?|between|from|of)\b|[:\u2013\u2014-])?\s*$/i, '')
  const place = /\b(?:in|for)\s+((?:the\s+)?[A-Z](?:[^;:.\n]|\.(?=\S)){1,110})$/.exec(lead)?.[1]
  const named = /[:\u2013\u2014-]\s*$/.test(text) ? /(?:^|[;,.\n]\s*|\band\s+)([A-Z][\w ,&/()-]{1,50})$/.exec(lead)?.[1] : undefined
  const label = place ?? (named && !payHeading.test(named) ? named : undefined)
  return label?.replace(/,?\s+and\s+(?:in\s+|for\s+)?/g, ' / ').trim()
}

function linePay(line: string): Pay[] {
  for (const pattern of [range, rate]) {
    const matches = [...line.matchAll(new RegExp(pattern.source, 'gi'))].filter(match => {
      const sentence = line.slice(Math.max(0, match.index - 90), match.index)
      if (/\b(?:bonus|equity|revenue|funding|raised|stipend|401|reimburse|budget|sales of|valuation|referral)/i.test(sentence)) return false
      const values = [...match[0].matchAll(/(\d[\d,.]*)\s?(k)?/gi)].map(value => Number(value[1].replace(/,/g, '')) * (value[2] ? 1000 : 1))
      // Small figures without a period, such as "$5 to $10", are not a wage.
      return values.every(value => value >= 15_000) || new RegExp(period, 'i').test(line)
    })
    if (!matches.length) continue
    const after = matches.map((match, index) => labelAfter(line.slice(match.index + match[0].length, matches[index + 1]?.index)))
    const before = matches.map((match, index) => {
      const previous = matches[index - 1]
      return labelBefore(line.slice(previous ? previous.index + previous[0].length : 0, match.index))
    })
    const labels = after.every(Boolean) ? after : before
    return matches.map((match, index) => ({ text: match[0].replace(/\s+/g, ' ').trim(), ...(labels[index] && { label: labels[index] }) }))
  }
  return []
}

/** Pay as written in the posting, with the place or level of each range. Nothing is estimated. */
export function statedPay(description: string): Pay[] {
  const lines = description.split('\n').filter(line => line.trim())
  const first = lines.findIndex(line => linePay(line).length)
  const found: Pay[] = []
  // Some postings put one range per line.
  for (let index = first; index >= 0 && index < lines.length; index++) {
    const next = linePay(lines[index])
    if (!next.length) break
    found.push(...next)
  }
  const distinct = [...new Map(found.map(item => [`${item.label ?? ''} ${item.text}`, item])).values()].slice(0, 6)
  // A label only helps to tell several ranges apart.
  return distinct.length > 1 ? distinct : distinct.map(({ text }) => ({ text }))
}

export const payLabel = ({ label, text, unit }: Pay, translate = (value: string) => value) =>
  `${label ? `${label}: ` : ''}${text}${unit ? ` / ${translate(unit)}` : ''}`

/** Drops the country from U.S. locations: "New York, US; Seattle, US" becomes "New York; Seattle". */
export function withoutUnitedStates(location: string) {
  const country = /^(?:us|usa|u\.s\.(?:a\.)?|united states(?: of america)?)$/i
  return location.replace(/\s*\((?:us|usa|u\.s\.(?:a\.)?|united states(?: of america)?)\)/gi, '').split(/\s*;\s*/)
    .map(place => place.split(/\s*\u00b7\s*/).map(part => part.split(/\s*,\s*/).filter(item => item && !country.test(item)).join(', ')).filter(Boolean).join(' \u00b7 '))
    .filter(Boolean).join('; ')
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

/** Location, including remote work, and pay for the line under the job title. Missing facts stay empty. */
export function jobFacts(job: Pick<Job, 'description' | 'location' | 'workMode' | 'salary' | 'payText'>): { location?: string; pay: Pay[] } {
  const stated = statedPay(job.description)
  const mode = /telecommute|remote/i.test(job.workMode ?? '') ? 'Remote' : /hybrid/i.test(job.workMode ?? '') ? 'Hybrid' : /on-?site/i.test(job.workMode ?? '') ? 'On-site' : ''
  const place = job.location.trim() || statedLocation(job.description) || ''
  return {
    location: mode && !place.toLowerCase().includes(mode.toLowerCase()) ? [place, mode].filter(Boolean).join(' · ') : place || undefined,
    pay: stated.length > 1 ? stated
      : job.salary ? [{ text: `${job.salary.currency} ${job.salary.min.toLocaleString('en-US')}–${job.salary.max.toLocaleString('en-US')}`, unit: job.salary.unit }]
        : job.payText?.trim() ? [{ text: job.payText.trim() }] : stated
  }
}
