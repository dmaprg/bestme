import { describe, expect, it, vi } from 'vitest'
import type { Job } from '../src/core/jobs'
import { assessGhost, buildReport, type JobObservation } from '../src/core/insights'
import { advertisedPay, observedSkills } from '../src/core/market-data'
import { extraLearning, verifiedInPerson } from '../src/main/jobs/learning-extra'
import type { PublicFetch } from '../src/main/jobs/http'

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
    const results = await extraLearning(request, 'Kubernetes', 'fixture')
    expect(results).toHaveLength(1)
    expect(results[0]).toMatchObject({ title: 'Kubernetes tutorial', price: 'unknown', kind: 'video', popularity: '10,124 views reported by search' })
    expect(request).toHaveBeenCalledTimes(2)
  })
})
