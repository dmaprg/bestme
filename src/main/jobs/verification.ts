import type { BoardSource, Job } from '../../core/jobs.js'
import { isExpired, verificationSchema, type VerificationInput, type VerificationResult } from '../../core/verification.js'
import { fetchBoard } from './boards.js'
import { boundedMap } from './brave.js'
import { discoverPublicJobs, importPublicJob } from './discovery.js'
import type { PublicFetch } from './http.js'

const fold = (text = '') => text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}+#&]+/gu, ' ').trim()
const employer = (text: string) => fold(text).replace(/ (?:inc|corp|corporation|llc|ltd|limited)$/, '')
const rank = { verified: 3, possible: 2, stale: 1 }

function compare(job: Job, details: VerificationInput, checkedAt: string, direct: boolean): VerificationResult['evidence'][number] | undefined {
  if (!job.official || !details.company || employer(job.company) !== employer(details.company)) return
  const matched: VerificationResult['evidence'][number]['matched'] = ['Company']
  const title = !!fold(details.title) && fold(job.title) === fold(details.title)
  const location = !!fold(details.location) && fold(job.location) === fold(details.location)
  const id = !!details.requisitionId && details.requisitionId.toLowerCase() === job.requisitionId?.toLowerCase()
  if (details.requisitionId && job.requisitionId && !id) return
  if (!title && !id) return
  if (title) matched.push('Job title')
  if (location) matched.push('Location')
  if (id) matched.push('Requisition ID')
  const corroborated = title && (direct || id || (location && !details.requisitionId))
  return { job, matched, status: isExpired(job, checkedAt) ? 'stale' : corroborated ? 'verified' : 'possible' }
}

export async function verifyPosting(fetch: PublicFetch, input: VerificationInput, sources: BoardSource[], key?: string): Promise<VerificationResult> {
  const fields = verificationSchema.parse(input)
  const source = fields.url ? await importPublicJob(fetch, fields.url).catch(() => undefined) : undefined
  // A readable posting takes precedence: pasting different fields must not verify another job.
  const details = {
    company: source?.company || fields.company,
    title: source?.title || fields.title,
    location: source?.location || fields.location,
    requisitionId: source?.requisitionId || fields.requisitionId
  }
  const result: VerificationResult = {
    status: 'unverified', checkedAt: new Date().toISOString(), details, unreadable: !!fields.url && !source,
    evidence: [], boardsRead: 0, web: 'off'
  }
  if (!details.company || !employer(details.company) || (!fold(details.title) && !details.requisitionId)) return result
  const jobs = new Map<string, Job>()
  if (source?.official) jobs.set(source.id, source)
  else {
    const name = employer(details.company)
    const boards = sources.filter(board => board.enabled && (employer(board.company) === name || employer(board.slug) === name))
    await boundedMap(boards.slice(0, 4), 2, async board => {
      // The user-editable display name cannot establish the employer's identity.
      const postings = await fetchBoard(fetch, { ...board, company: board.slug }).catch(() => undefined)
      if (!postings) return
      result.boardsRead++
      for (const job of postings) jobs.set(job.id, job)
    })
    if (key) {
      result.web = 'incomplete'
      const query = [details.company, details.requisitionId, details.title].filter(Boolean).join(' ')
      const postings = await discoverPublicJobs(fetch, { query, country: 'both', location: details.location || '' }, key,
        coverage => { if (!coverage.issues.length) result.web = 'checked' }, 'verification').catch(() => [])
      for (const job of postings) jobs.set(job.id, job)
    }
  }
  result.checkedAt = new Date().toISOString()
  for (const job of jobs.values()) {
    const candidate = compare(job, details, result.checkedAt, job === source)
    if (candidate) result.evidence.push(candidate)
  }
  result.evidence.sort((a, b) => rank[b.status] - rank[a.status] || b.matched.length - a.matched.length)
  result.evidence = result.evidence.slice(0, 5)
  result.status = result.evidence[0]?.status ?? 'unverified'
  return result
}
