import { mentionedTechnologies } from '../market-data'
import { regions } from '../settings'
import type { Source } from './sources'

/** How a requirement is supported when the resume does not state it word for word. */
export type Basis = 'work' | 'implied' | 'duration' | 'profile'

/** Application answers from Settings. They are compared on this device and never sent to the AI. */
export type ProfileFacts = { authorized?: string; sponsorship?: string; residency?: string; age18?: string; state?: string }

const unitedStates = /\b(?:united states(?: of america)?|usa|us)\b|\bu\.s\.(?:a\.)?/i
const abroad = /\b(?:canada|canadian|united kingdom|uk|european union|eu|australia|india|germany|ireland|singapore|mexico)\b/i
const usStates = new Set(regions.slice(0, regions.indexOf('Wyoming') + 1).map(name => name.toLowerCase()))

export function profileDecision(quote: string, facts: ProfileFacts, usJob: boolean): { status: 'met' | 'contradicted'; text: string } | undefined {
  if (quote.length > 400 || /\bclearance\b/i.test(quote)) return
  const american = unitedStates.test(quote)
  if (!american && (abroad.test(quote) || !usJob)) return
  const permanent = facts.residency === 'U.S. Citizen' || facts.residency === 'Permanent Resident'
  const authorized = facts.authorized || (permanent ? 'Yes' : '')
  const sponsorship = facts.sponsorship || (permanent ? 'No' : '')
  const authorization = /\b(?:authori[sz]ed|eligible|permitted|right|authori[sz]ation|eligibility)\b.{0,40}\bwork\b|\bwork (?:authori[sz]ation|permit|eligibility)\b/i.test(quote)

  if (/\b18\b.{0,20}\b(?:years (?:old|of age)|age|or older)\b/i.test(quote)) {
    return facts.age18 ? { status: facts.age18 === 'Yes' ? 'met' : 'contradicted', text: `At least 18 years old: ${facts.age18}` } : undefined
  }
  if (/\b(?:u\.?s\.?|united states|american)\s+(?:citizen(?:s|ship)?|persons?|nationals?)\b/i.test(quote)) {
    if (!facts.residency) return
    const text = `US residency status: ${facts.residency}`
    if (facts.residency === 'U.S. Citizen') return { status: 'met', text }
    if (facts.residency === 'Permanent Resident' && /permanent resident|green card|lawful|\bu\.?s\.? persons?\b/i.test(quote)) return { status: 'met', text }
    return authorization ? undefined : { status: 'contradicted', text }
  }
  const unsponsored = /\bsponsor/i.test(quote) && (authorization || /\b(?:visa|immigration|employ|work)/i.test(quote))
    && (/\b(?:without|not|no|unable|cannot|can['\u2019]t|won['\u2019]t)\b.{0,70}\bsponsor/i.test(quote) || /\bsponsor\w*\b.{0,40}\b(?:not|unavailable|isn['\u2019]t)\b/i.test(quote))
  if (authorization || unsponsored) {
    const text = [authorized && `Authorized to work in the US: ${authorized}`, unsponsored && sponsorship && `Require visa sponsorship: ${sponsorship}`].filter(Boolean).join(' \u00b7 ')
    if (authorized === 'No' || (unsponsored && sponsorship === 'Yes')) return { status: 'contradicted', text }
    return authorized === 'Yes' && (!unsponsored || sponsorship === 'No') ? { status: 'met', text } : undefined
  }
  if (american && /\b(?:us|u\.s\.|united states)[- ]based\b|\b(?:resid(?:e|ing)|located|liv(?:e|ing)|based)\b.{0,20}\b(?:in|within)\b.{0,12}(?:\bus\b|u\.s\.|\bunited states\b)/i.test(quote)
    && usStates.has((facts.state ?? '').trim().toLowerCase())) return { status: 'met', text: `State: ${facts.state}` }
}

const teamwork = /^(?:teams?|teamwork|teammates?|collaborat\w*|cooperat\w*|independent(?:ly)?|autonomous(?:ly)?|cross|functional(?:ly)?|motivated|starter|directed|interpersonal|players?|colleagues|peers|stakeholders)$/
const communication = /^(?:communicat\w*|written|verbal(?:ly)?|oral|spoken|writing|listening|speaking)$/
const softFiller = new Set(`ability able to work works working effectively effective efficiently strong excellent good great solid proven demonstrated exceptional outstanding clear clearly concise
  skills skill both as part of a an the and or in with within across environment environments setting member members highly very well must have has you your be is are on at for other others also while
  minimal supervision minimum guidance little direction self fast paced diverse small large experience required preferred possess`.split(/\s+/))

/** Generic teamwork or communication wording with no further demand, such as a language, audience or tool. */
export function genericSkill(quote: string): 'teamwork' | 'communication' | undefined {
  const words = quote.toLowerCase().match(/\p{L}+/gu) ?? []
  const team = words.some(word => teamwork.test(word))
  const talk = words.some(word => communication.test(word))
  if ((!team && !talk) || words.some(word => !teamwork.test(word) && !communication.test(word) && !softFiller.has(word))) return
  return team ? 'teamwork' : 'communication'
}

export const leadershipJob = (title: string) => /\b(?:lead|leader|manager|head|director|supervisor|vp|vice president|chief|superintendent)\b/i.test(title)
const leadership = /\b(?:led|leads?|leading|manag(?:e[ds]?|ing)|supervis\w+|mentor\w*|coach\w*|coordinat\w+|direct(?:ed|ing)|headed|oversaw|overs(?:ee|aw|eeing)|facilitat\w+)\b.{0,90}\b(?:teams?|engineers?|developers?|staff|people|reports|members|groups?|cross-functional|stakeholders|vendors|offshore)\b/i
const shared = {
  teamwork: /\b(?:team|collaborat|partner|cross-functional|coordinat|worked with|support(?:ed|ing) \w+ (?:teams|developers|engineers)|mentor)/i,
  communication: /\b(?:present|document|train|mentor|communicat|report|stakeholder|customer|client|coordinat|explain|wrote|write)/i
}

const inJob = (source: Source) => /^experience\[(\d+)\]\.(?:highlights|bullets|summary|description|achievements|responsibilities)/.exec(source.path)
export const jobIndex = (path: string) => { const match = /^experience\[(\d+)\]/.exec(path); return match ? Number(match[1]) : undefined }

/** A real task from the resume that shows the applicant has worked in such a setting. Lead roles need explicit team leadership. */
export function workEvidence(kind: 'teamwork' | 'communication', sources: Source[], leads: boolean): Source | undefined {
  const tasks = sources.filter(source => inJob(source) && source.text.length > 15)
  if (kind === 'teamwork' && leads) return sources.find(source => leadership.test(source.text))
  return tasks.find(source => shared[kind].test(source.text)) ?? tasks[0]
}

// A general concept, and the concrete tools or tasks that are instances of it.
const concepts: [RegExp, RegExp][] = [
  [/\binfrastructure[- ]as[- ]code\b|\biac\b/gi, /\b(?:infrastructure[- ]as[- ]code|terraform|pulumi|cloudformation|bicep|ansible|arm templates?)\b/i],
  [/\bcontaineri[sz](?:ed|ation|ing)\b|\bcontainers?\b(?: orchestration)?/gi, /\b(?:docker|kubernetes|k8s|podman|containers?|containeri[sz]\w+|openshift|eks|aks|gke|ecs)\b/i],
  [/\bcontinuous (?:integration|delivery|deployment)\b(?:\s*(?:and|&|\/)\s*(?:continuous )?(?:delivery|deployment)\b)?|\bci\s*\/\s*cd\b/gi, /\bci\s*\/\s*cd\b|\bcontinuous (?:integration|delivery)\b|\b(?:jenkins|github actions|gitlab ci|azure devops|teamcity|circleci|bamboo|argo ?cd|harness)\b/i],
  [/\b(?:public )?cloud(?: computing| platforms?| services?| infrastructure| providers?)?\b/gi, /\b(?:aws|amazon web services|azure|gcp|google cloud)\b/i],
  [/\bconfiguration management\b/gi, /\b(?:configuration management|ansible|chef|puppet|salt ?stack)\b/i],
  [/\b(?:source|version) control\b|\bsource code management\b/gi, /\b(?:git|github|gitlab|bitbucket|perforce|subversion|svn|clearcase|tfs)\b/i],
  [/\b(?:monitoring|observability|logging|alerting)\b/gi, /\b(?:monitor\w*|observability|logging|alert\w*|prometheus|grafana|datadog|splunk|elk|elasticsearch|cloudwatch|new relic|dynatrace|nagios|zabbix|pagerduty)\b/i],
  [/\b(?:root[- ]cause analysis|runbooks?|incident (?:response|management)|on[- ]call|troubleshoot\w*|debugging)\b/gi, /\b(?:root[- ]cause|runbooks?|incidents?|on[- ]call|troubleshoot\w*|debug\w*|postmortems?|production (?:support|issues?)|resolv\w+)\b/i],
  [/\bscripting(?: languages?)?\b|\bscripts\b/gi, /\b(?:python|bash|powershell|perl|groovy|shell|scripts?|scripting)\b/i],
  [/\brelational databases?\b|\brdbms\b/gi, /\b(?:sql|postgres\w*|mysql|oracle|sql server|mariadb|db2)\b/i],
  [/\bnosql(?: databases?)?\b/gi, /\b(?:mongodb|cassandra|dynamodb|redis|couchbase|nosql)\b/i],
  [/\bbuild (?:tools?|systems?|automation)\b/gi, /\b(?:maven|gradle|cmake|msbuild|bazel|make|ant|npm|build automation)\b/i],
  [/\bagile(?: (?:methodolog(?:y|ies)|development|practices))?\b/gi, /\b(?:agile|scrum|kanban|sprints?)\b/i],
  [/\b(?:automated testing|test automation)\b/gi, /\b(?:selenium|cypress|playwright|junit|pytest|automated tests?|test automation)\b/i]
]
const conceptFiller = new Set(`experience experienced with of in and or the a an to using use recent production hands on strong solid proven deep good knowledge understanding familiarity proficiency proficient working
  building build deploying deployment deployments deploy maintaining maintain managing supporting support operating developing designing implementing services service automation automations automated systems system applications
  application tools tooling technologies technology platforms platform environments environment solutions practices principles concepts pipelines pipeline workflows modern enterprise including such as like for at scale years year yrs
  professional related similar equivalent required preferred must have ability able demonstrated least minimum plus more than etc is are by`.split(/\s+/))

function conceptPatterns(quote: string, duration: RegExp) {
  const text = quote.replace(duration, ' ')
  const used = concepts.filter(([asked]) => { asked.lastIndex = 0; return asked.test(text) })
  const rest = used.reduce((value, [asked]) => value.replace(asked, ' '), text)
  return { used: used.map(([, shown]) => shown), rest }
}

/** Technologies a requirement insists on by name, leaving out general concepts such as CI/CD. */
export function namedTechnologies(quote: string, duration: RegExp) {
  return mentionedTechnologies(conceptPatterns(quote, duration).rest)
}

/** Lines naming concrete tools for every general concept in the requirement. Undefined when anything else is asked. */
export function conceptEvidence(quote: string, sources: Source[], duration: RegExp): Source[][] | undefined {
  const { used, rest } = conceptPatterns(quote, duration)
  const words = rest.toLowerCase().match(/\p{L}[\p{L}\d+#]*/gu) ?? []
  if (!used.length || words.some(word => !conceptFiller.has(word))) return
  const found = used.map(pattern => sources.filter(source => pattern.test(source.text)))
  return found.every(lines => lines.length) ? found : undefined
}

const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
function monthOf(value: unknown, now: number, end: boolean): number | undefined {
  const text = typeof value === 'string' ? value.trim().toLowerCase() : ''
  if (/^(?:present|current|now|today|ongoing|至今|现在|今)$/.test(text)) return now
  const name = /\b([a-z]{3})[a-z]*\.?,?\s+(\d{4})\b/.exec(text)
  const iso = /\b(\d{4})\s*[-/.年]\s*(\d{1,2})/.exec(text)
  const us = /\b(\d{1,2})\s*[-/.]\s*(\d{4})\b/.exec(text)
  const [year, month] = name && months.includes(name[1]) ? [Number(name[2]), months.indexOf(name[1])]
    : iso ? [Number(iso[1]), Number(iso[2]) - 1] : us ? [Number(us[2]), Number(us[1]) - 1] : []
  if (year !== undefined && month! >= 0 && month! < 12) return year * 12 + month! + (end ? 1 : 0)
  // A bare year counts from January, which never overstates the time.
  const bare = /^(\d{4})$/.exec(text)
  return bare ? Number(bare[1]) * 12 : undefined
}

/** Years covered by the given jobs, counting overlapping jobs once. */
export function yearsInJobs(resume: unknown, indexes: Iterable<number>, recent: boolean, today = new Date()): number {
  const jobs = (resume as { experience?: { startDate?: unknown; endDate?: unknown }[] } | undefined)?.experience
  const now = today.getFullYear() * 12 + today.getMonth() + 1
  const spans = [...new Set(indexes)].flatMap(index => {
    const start = monthOf(jobs?.[index]?.startDate, now, false)
    const end = monthOf(jobs?.[index]?.endDate, now, true)
    return start === undefined || end === undefined || end <= start || (recent && end < now - 60) ? [] : [[start, Math.min(end, now)]]
  }).sort((a, b) => a[0] - b[0])
  let total = 0
  let covered = 0
  for (const [start, end] of spans) {
    total += Math.max(0, end - Math.max(start, covered))
    covered = Math.max(covered, end)
  }
  return Math.floor(total / 12 * 10) / 10
}
