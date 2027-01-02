import { describe, expect, it, vi } from 'vitest'
import type { Job } from '../src/core/jobs'
import { assessGhost, buildReport, type JobObservation } from '../src/core/insights'
import { advertisedPay, observedSkills } from '../src/core/market-data'
import { searchVideos, verifiedInPerson } from '../src/main/jobs/learning-extra'
import { covers, planLearning, selectSkills } from '../src/main/jobs/learning-plan'
import { PublicFetchError, type PublicFetch } from '../src/main/jobs/http'

const job: Job = {
  id: 'public-1', company: 'Example Co', title: 'Platform engineer', country: 'CA', location: 'Toronto, ON',
  url: 'https://work.example.com/jobs/1', description: 'K8s, Terraform and SQL required.\nAnnual base salary: CAD $120,000 to $150,000.',
  source: 'fixture', official: true
}

describe('market evidence', () => {
  it('uses reproducible mentions and explicitly stated base pay, without guessing terms', () => {
    expect(observedSkills(job)).toEqual(expect.arrayContaining(['SQL', 'Kubernetes', 'Terraform']))
    expect(advertisedPay(job)).toEqual({ min: 120000, max: 150000, currency: 'CAD', unit: 'year' })
    expect(advertisedPay({ ...job, description: 'Base salary $100,000–$140,000.' })).toBeUndefined()
    expect(advertisedPay({ ...job, description: 'Annual total compensation CAD $100k–$140k.' })).toBeUndefined()
  })

  it('counts first-seen public listings and keeps small regional samples distinct from market demand', () => {
    const observations: JobObservation[] = [
      { job, status: 'active', sourceId: 'company', observedAt: '2026-03-15T00:00:00Z' },
      { job, status: 'active', sourceId: 'company', observedAt: '2026-03-19T00:00:00Z' },
      { job: { ...job, id: 'pasted', url: '' }, status: 'unverified', sourceId: 'manual', observedAt: '2026-03-18T00:00:00Z' }
    ]
    const report = buildReport(observations, '2026-03-20T00:00:00Z', 14)
    expect(report.current.newlyObservedJobs).toBe(1)
    expect(report.current.activeJobs).toBe(1)
    expect(report.regionalSalaryBands?.[0]).toMatchObject({
      region: 'Toronto, ON (CA)', currency: 'CAD', unit: 'year', current: { jobs: 1, medianMin: null }
    })
  })

  it('counts a return after confirmed absence separately from source outages', () => {
    const observations: JobObservation[] = ['active', 'closed', 'active', 'unavailable', 'active', 'closed', 'active']
      .map((status, index) => ({ job, official: true, sourceId: 'company',
        status: status as JobObservation['status'], observedAt: `2026-03-0${index + 1}T00:00:00Z` }))
    const report = assessGhost(observations, '2026-03-20T00:00:00Z')
    expect(report.reviewSignal).toBe('repeated-posting')
    expect(report.officialReappearances).toHaveLength(2)
    expect(report.status).toBe('official-listing-only')
  })
})

describe('learning verification', () => {
  it('accepts a relevant upcoming physical workshop and distinguishes attendance and price', () => {
    const data = {
      '@type': 'EducationEvent', name: 'Kubernetes hands-on workshop', startDate: '2026-04-04T11:00:00-04:00',
      description: 'A practical workshop', organizer: { name: 'Example Lab' },
      eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
      location: { '@type': 'Place', address: { addressLocality: 'Toronto', addressRegion: 'ON' } },
      offers: { price: 35 }
    }
    const page = (data: unknown) => `<script type="application/ld+json">${JSON.stringify(data)}</script>`
    const url = new URL('https://www.eventbrite.ca/e/kubernetes-example-121')
    const asOf = '2026-04-01T00:00:00Z'
    expect(verifiedInPerson(page(data), url, 'Kubernetes', 'Toronto', asOf)).toMatchObject({ price: 'paid', provider: 'Example Lab' })
    expect(verifiedInPerson(page(data), url, 'Kubernetes', 'Vancouver', asOf)).toBeUndefined()
    expect(verifiedInPerson(page({ ...data, eventAttendanceMode: 'OnlineEventAttendanceMode' }), url, 'Kubernetes', 'Toronto', asOf)).toBeUndefined()
  })

  it('uses search transiently, verifies video identity with the provider and shows reported views', async () => {
    const request = vi.fn(async (input: string | URL) => {
      const url = new URL(input)
      const body = url.hostname === 'api.search.brave.com'
        ? { results: [{ url: 'https://www.youtube.com/watch?v=abcdefghijk', title: 'Misleading search title', video: { views: 10124 } }] }
        : { title: 'Kubernetes tutorial', author_name: 'Example instructor' }
      return { url, status: 200, text: JSON.stringify(body), headers: { get: () => 'application/json' } }
    }) satisfies PublicFetch
    const results = await searchVideos(request, 'Kubernetes', 'fixture')
    expect(results).toHaveLength(1)
    expect(results[0]).toMatchObject({ title: 'Kubernetes tutorial', price: 'unknown', kind: 'video', popularity: '10,124 views reported by search' })
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('opens every AI suggestion, drops missing or unrelated pages and lets the AI choose only among checked links', async () => {
    const pages: Record<string, string> = {
      'https://learn.example.org/helm-guide': '<title>Helm guide</title><h1>Helm charts guide</h1><p>Self-paced reading.</p>',
      'https://learn.example.org/helm-live': '<title>Helm</title><h1>Helm charts course</h1><p>Instructor-led live online class.</p>',
      'https://learn.example.org/cooking': '<title>Cooking</title><h1>Cooking course</h1>'
    }
    const request: PublicFetch = async (input, options) => {
      const url = new URL(input)
      const missing = new PublicFetchError('Source returned HTTP 404', 404)
      if (url.pathname === '/robots.txt') throw missing
      if (options?.allowed && !await options.allowed(url)) throw new Error('blocked')
      if (!pages[url.href]) throw missing
      return { url, status: 200, text: pages[url.href], headers: { get: () => 'text/html' } }
    }
    const shown: string[][] = []
    const generate = vi.fn(async (_system: string, payload: unknown) => {
      const { candidates } = payload as { candidates?: { title: string }[] }
      if (!candidates) return { topic: 'Helm charts', pages: [...Object.keys(pages), 'https://learn.example.org/invented', 'http://127.0.0.1/helm'].map(url => ({ url })) }
      shown.push(candidates.map(item => item.title))
      return { picks: [{ index: candidates.length - 1, reason: 'Clear and practical.' }] }
    })
    const requirement = '3+ years of experience with Helm charts'
    const plan = await planLearning(request, { requirement, mode: 'resources', language: 'en' }, undefined, generate)
    expect(shown[0]).toEqual(['Helm charts guide', 'Helm charts course'])
    expect(plan).toMatchObject({ topic: 'Helm charts', evaluated: true, resources: [{ url: 'https://learn.example.org/helm-live', reason: 'Clear and practical.' }] })
    await planLearning(request, { requirement, mode: 'training', city: 'Seattle', language: 'en' }, undefined, generate)
    expect(shown[1]).toEqual(['Helm charts course'])
    const offline = await planLearning(request, { requirement, mode: 'resources', language: 'en' }, undefined, async () => { throw new Error('AI offline') })
    expect(offline).toMatchObject({ evaluated: false, resources: [], note: 'AI offline' })
  })

  it('asks again when no proposed page can be used and accepts keyless search results only after opening them', async () => {
    const opened: string[] = []
    const request: PublicFetch = async (input, options) => {
      const url = new URL(input)
      if (options?.allowed && !await options.allowed(url)) throw new Error('blocked')
      if (url.pathname === '/robots.txt') throw new PublicFetchError('Source returned HTTP 404', 404)
      opened.push(url.href)
      const reply = (text: string, type = 'text/html') => ({ url, status: 200, text, headers: { get: () => type } })
      if (url.pathname === '/api/search') return reply(JSON.stringify({ results: [
        { title: 'Service mesh overview', url: 'https://learn.microsoft.com/en-us/azure/mesh' }, { title: 'Unrelated', url: 'https://learn.microsoft.com/en-us/other' }] }), 'application/json')
      if (url.href === 'https://learn.example.org/second') return reply('<h1>Service mesh handbook</h1>')
      throw new PublicFetchError('Source returned HTTP 404', 404)
    }
    const generate = vi.fn(async (_system: string, payload: unknown) => {
      const input = payload as { failed?: string[]; candidates?: unknown[] }
      if (input.candidates) return { picks: [{ index: 0, reason: 'Clear.' }] }
      return { topic: 'service mesh', pages: [{ url: `https://learn.example.org/${input.failed ? 'second' : 'first'}` }] }
    })
    const plan = await planLearning(request, { requirement: 'service mesh', mode: 'resources', language: 'en' }, undefined, generate)
    expect(plan.resources.map(item => item.url)).toEqual(['https://learn.example.org/second'])
    expect(opened).toContain('https://learn.microsoft.com/en-us/azure/mesh')
    expect(opened).not.toContain('https://learn.microsoft.com/en-us/other')
  })

  it('keeps only skills named by the requirements, splits long ones and falls back to local rules', async () => {
    const gap = (requirement: string, category = 'skill') => ({ requirement, quote: requirement, category })
    const gaps = [gap('Deep experience with distributed systems, Kafka and service meshes'), gap('US based applicants only', 'other'),
      gap('Sound judgment in protecting sensitive data and taking ownership of final engineering decisions')]
    const chosen = await selectSkills({ title: 'Engineer', gaps }, async () => ({ skills: [
      { name: 'Distributed systems', index: 0 }, { name: 'Kafka', index: 0 }, { name: 'kafka', index: 0 }, { name: 'Service mesh', index: 0 }, { name: 'Haskell', index: 0 }] }))
    expect(chosen).toEqual({ evaluated: true, whole: [0], skills: [{ name: 'Distributed systems', index: 0 }, { name: 'kafka', index: 0 }, { name: 'Service mesh', index: 0 }] })
    expect(await selectSkills({ title: 'Engineer', gaps }, async () => { throw new Error('offline') }))
      .toEqual({ evaluated: false, note: 'offline', whole: [0], skills: [{ name: 'Kafka', index: 0 }] })
    expect((await selectSkills({ title: 'Engineer', gaps: [gap('Rust required')] }, async () => ({ skills: [{ name: 'Rust', index: 0 }] }))).whole).toEqual([])
  })

  it('searches training for a whole requirement and accepts programs that cover most of its themes', async () => {
    const pages: Record<string, string> = {
      'https://learn.example.org/devops-program': '<h1>DevOps professional certificate</h1><p>Enroll online. Covers Terraform, Docker, monitoring and release pipelines.</p>',
      'https://learn.example.org/docker-only': '<h1>Docker course</h1><p>Enroll online to learn Docker.</p>',
      'https://learn.example.org/notes': '<h1>Notes</h1><p>Terraform, Docker and monitoring tips.</p>'
    }
    const request: PublicFetch = async (input, options) => {
      const url = new URL(input)
      if (!pages[url.href] || (options?.allowed && url.pathname === '/robots.txt')) throw new PublicFetchError('Source returned HTTP 404', 404)
      return { url, status: 200, text: pages[url.href], headers: { get: () => 'text/html' } }
    }
    const requirement = 'Experience with infrastructure as code, containerized deployment and monitoring of automation services'
    const generate = vi.fn(async (_system: string, payload: unknown) => {
      const { candidates } = payload as { candidates?: { title: string }[] }
      if (candidates) return { picks: candidates.map((_item, index) => ({ index, reason: 'Covers most points.' })) }
      return { topic: 'platform automation', themes: ['Terraform', 'Docker', 'monitoring', 'incident response'], pages: Object.keys(pages).map(url => ({ url })) }
    })
    const plan = await planLearning(request, { requirement, mode: 'training', whole: true, language: 'en' }, undefined, generate)
    expect(plan.resources.map(item => item.title)).toEqual(['DevOps professional certificate'])
    expect(plan.resources[0].quality).toMatch(/Online course or program/)
  })

  it('matches topics by their meaningful words', () => {
    expect(covers('Distributed Systems for engineers', 'distributed system')).toBe(true)
    expect(covers('Java basics', 'JavaScript')).toBe(false)
    expect(covers('Learn C++', 'C#')).toBe(false)
  })
})
