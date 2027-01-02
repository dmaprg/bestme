import { load } from 'cheerio'
import { jobSite } from '../../core/jobSites.js'
import type { BoardSource, Job } from '../../core/jobs.js'
import { closedPosting, isExpired, verificationSchema, type VerificationInput, type VerificationResult } from '../../core/verification.js'
import type { BrowseResult } from '../../shared/api.js'
import { boardPosting, fetchBoard } from './boards.js'
import { boundedMap, braveLinks } from './brave.js'
import { eightfoldJobId, searchEightfold } from './eightfold.js'
import { acceptablePublicPage, importPublicJob, isJobPlatform } from './discovery.js'
import { employer, employerFromSite, employerSite, fold, sharedText } from './employer.js'
import { PublicFetchError, publicUrl, type PublicFetch } from './http.js'

/** Opens a page in BestMe's own browser. user: the address the person entered, so they may be asked to sign in there. */
export type Browse = (url: string, user: boolean) => Promise<BrowseResult>
type Reading = { job?: Job; text?: string; closed?: boolean; removed?: boolean; needsUser?: boolean; refused?: boolean }
type Evidence = VerificationResult['evidence'][number]
const rank = { verified: 3, possible: 2, stale: 1 }

function pageText(html: string) {
  const $ = load(html)
  $('script,style,noscript,template,[hidden],[aria-hidden=true]').remove()
  return $('body').text().replace(/\s+/g, ' ')
}

async function readPosting(fetch: PublicFetch, link: string, user: boolean, browse?: Browse): Promise<Reading> {
  let html = ''
  const watched: PublicFetch = async (url, options) => {
    const page = await fetch(url, options)
    if (options?.types?.includes('text/html')) html = page.text
    return page
  }
  let refused = false
  try {
    const job = await importPublicJob(watched, link)
    const text = html && pageText(html)
    return { job, text, closed: closedPosting.test(text) }
  } catch (error) {
    if (error instanceof PublicFetchError) {
      if (error.status === 404 || error.status === 410) return { removed: true }
      refused = error.message.includes('robots.txt')
    }
    if (error instanceof Error && error.message.includes('not a homepage or board')) return {}
  }
  // A page that only search results point to is left alone when it does not want automated visits.
  if (!browse || (refused && !user)) return { refused }
  const opened = await browse(link, user).catch(() => undefined)
  if (!opened || !('job' in opened)) return { needsUser: opened?.reason === 'signin' }
  const { job, page, closed } = opened
  return { closed, job: { ...job, id: `page:${page}`, source: 'web', url: page, company: job.company ?? '', location: job.location ?? '' } }
}

/** Compares places by city, because sites write regions and countries differently. */
function samePlace(first = '', second = '') {
  if (fold(first) && fold(first) === fold(second)) return true
  const parts = (text: string) => text.split(/[;,|/()]/).map(fold).filter(part => part.length > 3 && !/^(?:united states(?: of america)?|canada|remote|hybrid|on site)$/.test(part))
  const others = parts(second)
  return parts(first).some(part => others.includes(part))
}

const statedId = /\b(?:requisition|req\.?|job|position|posting)\s*(?:requisition\s*)?(?:id|number|no\.?|#)\s*[:#]?\s*([A-Z]{0,5}[-_]?\d[\w-]{3,19})\b/i

function sameEmployer(first: string, second: string) {
  const [a, b] = [employer(first), employer(second)]
  return !!a && !!b && (a === b || a.startsWith(`${b} `) || b.startsWith(`${a} `))
}

function compare(job: Job, details: VerificationInput, checkedAt: string, closed = false): Evidence | undefined {
  if (!details.company || !sameEmployer(job.company, details.company)) return
  const matched: Evidence['matched'] = ['Company']
  const title = !!fold(details.title) && fold(job.title) === fold(details.title)
  const location = samePlace(details.location, job.location)
  const id = !!details.requisitionId && details.requisitionId.toLowerCase() === job.requisitionId?.toLowerCase()
  const shared = details.description ? sharedText(details.description, job.description) : undefined
  const content = shared !== undefined && shared >= .6
  if (details.requisitionId && job.requisitionId && !id && !content) return
  if (!title && !id && !(content && shared >= .85)) return
  if (title) matched.push('Job title')
  if (location) matched.push('Location')
  if (id) matched.push('Job ID')
  if (content) matched.push('Job description')
  // With a description, the text decides. Otherwise another detail besides the title has to agree.
  const same = (title && id) || content || (shared === undefined && title && location && !details.requisitionId)
  return { job, matched, status: !same ? 'possible' : closed || isExpired(job, checkedAt) ? 'stale' : 'verified' }
}

/** Public hiring boards are usually named after the employer. */
function likelyBoards(company: string, sources: BoardSource[]): BoardSource[] {
  const name = employer(company)
  const known = sources.filter(board => board.enabled && (employer(board.company) === name || employer(board.slug) === name)).slice(0, 4)
  const words = name.split(' ').map(word => word.replace(/[^a-z0-9]/g, '')).filter(Boolean)
  const slugs = [...new Set([words.join(''), words.join('-')])].filter(slug => slug.length > 1 && slug.length <= 80)
  const guesses = slugs.flatMap(slug => (['greenhouse', 'lever'] as const).map(kind =>
    ({ id: `${kind}:${slug}`, kind, slug, company: slug, country: 'both' as const, enabled: true })))
  // The user-editable display name cannot establish the employer's identity.
  return [...known.map(board => ({ ...board, company: board.slug })),
    ...guesses.filter(guess => !known.some(board => board.kind === guess.kind && board.slug === guess.slug))]
}

/**
 * Verified means: the employer's own site or hiring board shows this job and does not mark it as closed.
 * A posting on another site is verified only when the same job is found at the employer.
 */
export async function verifyPosting(fetch: PublicFetch, input: VerificationInput, sources: BoardSource[], key?: string,
  browse?: Browse): Promise<VerificationResult> {
  const fields = verificationSchema.parse(input)
  const site = fields.url ? jobSite(fields.url) : undefined
  const link = site?.link ?? fields.url
  const first: Reading = link && !site?.list && !site?.overview ? await readPosting(fetch, link, true, browse) : {}
  const source = first.job
  if (source && !source.company) {
    const address = new URL(source.url)
    source.company = fields.company && employerSite(address, fields.company) ? fields.company
      : employerFromSite(address, `${source.title}\n${source.description}`) || fields.company || ''
  }
  // A readable posting takes precedence: pasting different fields must not verify another job.
  const details: VerificationInput = {
    company: source?.company || fields.company,
    title: source?.title || fields.title,
    location: source?.location || fields.location,
    requisitionId: source?.requisitionId || fields.requisitionId,
    description: source?.description || fields.description
  }
  const result: VerificationResult = {
    status: 'unverified', reason: 'not-found', checkedAt: new Date().toISOString(), unreadable: !!fields.url && !source && !first.removed,
    needsUser: !!first.needsUser, evidence: [], boardsRead: 0, web: 'off',
    details: { company: details.company, title: details.title, location: details.location, requisitionId: details.requisitionId }
  }
  const finish = (status: VerificationResult['status'], reason: VerificationResult['reason']) =>
    ({ ...result, status, reason, checkedAt: new Date().toISOString() })
  const own = (address?: string) => {
    try { return !!address && !!details.company && employerSite(publicUrl(address), details.company) } catch { return false }
  }
  if (first.removed && !isJobPlatform(new URL(link!))) return finish('stale', 'removed')
  if (source && (source.official || own(source.url))) {
    source.requisitionId ||= await eightfoldJobId(fetch, new URL(source.url)) ?? statedId.exec(first.text ?? '')?.[1]
    result.details.requisitionId = source.requisitionId || fields.requisitionId
    const ended = first.closed || isExpired(source, result.checkedAt)
    result.evidence.push({ job: { ...source, official: true }, status: ended ? 'stale' : 'verified',
      matched: ['Company', 'Job title', ...(source.location ? ['Location' as const] : []), 'Job description'] })
    if (ended) return finish('stale', 'closed')
    if (fields.description && sharedText(fields.description, source.description) < .3) {
      result.evidence[0].status = 'possible'
      return finish('unverified', 'differs')
    }
    return finish('verified', 'own-site')
  }
  if (!details.company || !employer(details.company) || (!fold(details.title) && !details.requisitionId)) return finish('unverified', 'no-details')

  const consider = (job: Job, closed?: boolean) => {
    const candidate = compare(job, details, new Date().toISOString(), closed)
    if (candidate && !result.evidence.some(item => item.job.id === job.id)) result.evidence.push({ ...candidate, job: { ...job, official: true } })
  }
  const verified = () => result.evidence.some(item => item.status === 'verified')
  await boundedMap(likelyBoards(details.company, sources), 2, async board => {
    const postings = await fetchBoard(fetch, board).catch(() => undefined)
    if (!postings) return
    result.boardsRead++
    for (const job of postings) consider(job)
  })
  if (!verified() && details.title) {
    const postings = await searchEightfold(fetch, details.company, details.title)
    if (postings) result.boardsRead++
    for (const job of postings ?? []) consider(job)
  }
  if (key && !verified()) {
    result.web = 'incomplete'
    const query = [details.company, details.requisitionId, details.title, details.location?.slice(0, 60), 'careers jobs apply'].filter(Boolean).join(' ')
    const name = employer(details.company).replace(/[^a-z0-9]/g, '')
    // The second search looks only at the employer's likely domain.
    const searches = await Promise.allSettled([query, ...(name.length > 2 ? [`${details.title ?? details.requisitionId} site:${name}.com`] : [])]
      .map(text => braveLinks(fetch, key, text, undefined, 20)))
    if (searches[0].status === 'fulfilled') result.web = 'checked'
    const links = [...new Map(searches.toReversed().flatMap(item => item.status === 'fulfilled' ? item.value : []).map(url => [url.href, url])).values()]
    const candidates = links.filter(url => acceptablePublicPage(url) && url.pathname !== '/' && (boardPosting(url) || own(url.href))).slice(0, 8)
    const unread: URL[] = []
    await boundedMap(candidates, 3, async url => {
      const { job, closed, removed, refused } = await readPosting(fetch, url.href, false)
      if (job) consider(job, closed)
      else if (!removed && !refused && !boardPosting(url)) unread.push(url)
    })
    for (const url of browse ? unread.slice(0, 2) : []) {
      if (verified()) break
      const { job, closed } = await readPosting(fetch, url.href, false, browse)
      if (job && own(job.url)) consider({ ...job, company: job.company || details.company }, closed)
    }
  }
  result.evidence.sort((a, b) => rank[b.status] - rank[a.status] || b.matched.length - a.matched.length)
  result.evidence = result.evidence.slice(0, 5)
  const best = result.evidence[0]?.status
  if (best === 'verified') return finish('verified', 'found')
  if (best === 'stale' || (first.closed && !best)) return finish('stale', 'closed')
  return finish('unverified', best ? 'similar' : 'not-found')
}
