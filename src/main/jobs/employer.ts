import { isJobPlatform, officialEmployerPage } from './discovery.js'
import { isBoardHost } from './boards.js'

export const fold = (text = '') => text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}+#&]+/gu, ' ').trim()
export const employer = (text: string) => fold(text).replace(/^the /, '').replace(/ (?:inc|incorporated|corp|corporation|co|company|llc|ltd|limited|plc|gmbh|sa|ag)$/, '')

const generic = new Set(('global national international american united general first digital tech technology technologies software systems solutions services service '
  + 'group holdings company partners health healthcare medical energy bank financial insurance university college school city county state data cloud '
  + 'security consulting labs studio studios media network networks online world careers jobs staffing recruiting talent').split(' '))
const careerWords = 'careers?|jobs?|join|work(?:at|with|for)?|hiring|talent|recruit(?:ing|ment)?|apply'
const hiringSystems = /(?:^|\.)(?:myworkdayjobs|myworkdaysite|icims|ashbyhq|smartrecruiters|workable|bamboohr|jobvite|taleo|successfactors|oraclecloud|eightfold|ultipro|ukg|paylocity|recruitee|teamtailor|breezy|applytojob|dayforcehcm|rippling|pinpointhq|personio)\.(?:com|net|io|ai|co|hr|de)$/i

const compact = (text: string) => text.replace(/[^\p{L}\p{N}]/gu, '')

function namesEmployer(label: string, company: string) {
  const name = compact(fold(label)).replace(new RegExp(`^(?:${careerWords})(?=.)|(?<=.)(?:${careerWords}|inc|corp|hq)$`, 'g'), '')
  const words = employer(company).split(' ').filter(Boolean)
  const full = compact(words.join(''))
  if (name.length < 2 || !full) return false
  if (name === full) return true
  if (generic.has(name)) return false
  return (name.length >= 4 && (full.startsWith(name) || words.some(word => compact(word) === name)))
    || (words.length > 2 && name === words.map(word => word[0]).join(''))
}

/** The part of a host name that its owner registered, such as "stripe" in jobs.stripe.com. */
export function ownLabel(url: URL) {
  const parts = url.hostname.split('.')
  return parts.at(/^[a-z]{2}$/.test(parts.at(-1)!) && /^(?:co|com|org|net|ac|gov)$/.test(parts.at(-2) ?? '') ? -3 : -2) ?? ''
}

/**
 * Whether the address belongs to this employer: a known careers route, its page in a hiring system,
 * or a domain that carries the employer's name. Job platforms never count.
 */
export function employerSite(url: URL, company: string): boolean {
  if (url.protocol !== 'https:' || isJobPlatform(url)) return false
  if (isBoardHost(url)) return url.pathname.split('/').some(part => namesEmployer(part, company))
  if (hiringSystems.test(url.hostname)) {
    return [...url.hostname.split('.').slice(0, -2), ...url.pathname.split('/').filter(Boolean).slice(0, 2)].some(part => namesEmployer(part, company))
  }
  return officialEmployerPage(url) || namesEmployer(ownLabel(url), company)
}

/** Names the employer after the domain when the page's own text uses that name, for pages that do not state it separately. */
export function employerFromSite(url: URL, text: string): string | undefined {
  if (isJobPlatform(url) || isBoardHost(url) || hiringSystems.test(url.hostname)) return
  const label = ownLabel(url).replace(new RegExp(`^(?:${careerWords})(?=.)|(?<=.)(?:${careerWords})$`, 'g'), '')
  if (label.length < 3) return
  const found = text.match(new RegExp(`(?<![\\p{L}\\p{N}])${[...label.replace(/[^a-z0-9]/gi, '')].join('[\\s&.-]?')}(?![\\p{L}\\p{N}])`, 'giu'))
  return found && found.length > 1 ? found[0] : undefined
}

function pieces(text: string, characters: boolean) {
  const words = fold(text).split(' ').filter(Boolean)
  const units = characters ? [...words.join('')] : words
  const size = characters ? 4 : 5
  return new Set(Array.from({ length: Math.max(1, units.length - size + 1) }, (_, index) => units.slice(index, index + size).join(' ')))
}

/** Share of the shorter text that also appears in the other one, from 0 to 1. */
export function sharedText(first: string, second: string): number {
  // Scripts without spaces, and very short texts, are compared by characters.
  const characters = [first, second].some(text => /[\u3040-\u30ff\u3400-\u9fff]/u.test(text) || fold(text).split(' ').length < 12)
  const [small, large] = [pieces(first, characters), pieces(second, characters)].sort((a, b) => a.size - b.size)
  return [...small].filter(piece => large.has(piece)).length / small.size
}
