import { afterEach, describe, expect, it, vi } from 'vitest'
import { defaultSources, type BoardSource, type Job } from '../src/core/jobs'
import { emptyResume } from '../src/core/resume'
import { defaultAiConfig, searchInputSchema, type SavedSearch, type SearchInput } from '../src/core/settings'
import type { AiService } from '../src/main/ai'
import { Store } from '../src/main/database'
import type { discoverWeb as defaultDiscoverWeb } from '../src/main/jobs'
import type { Preferences } from '../src/main/preferences'
import { isCandidate, Workflows } from '../src/main/workflows'

const palantir: BoardSource = { id: 'lever:palantir', kind: 'lever', slug: 'palantir', company: 'Palantir', country: 'US', enabled: false }
const legacySources: BoardSource[] = [
  { id: 'greenhouse:affirm', kind: 'greenhouse', slug: 'affirm', company: 'Affirm', country: 'both', enabled: true },
  { id: 'greenhouse:figma', kind: 'greenhouse', slug: 'figma', company: 'Figma', country: 'US', enabled: true },
  palantir,
  { id: 'lever:omnidian', kind: 'lever', slug: 'omnidian', company: 'Omnidian', country: 'US', enabled: true },
]
const enabledBoard = defaultSources[0]
const boardJob: Job = {
  id: 'greenhouse:stripe:901', title: 'Platform Engineer', company: 'Stripe', country: 'US',
  location: 'Seattle, WA', url: 'https://job-boards.greenhouse.io/stripe/jobs/901', description: 'Build reliable platforms.',
  source: 'greenhouse', official: true,
}
const webJob: Job = {
  ...boardJob, id: 'web:unmonitored', company: 'Unmonitored Publisher', official: undefined,
  url: 'https://unmonitored-publisher.com/careers/jobs/902', source: 'web',
}
const now = '2026-03-01T10:00:00.000Z'
const rejectingModel = { session: () => { throw new Error('Scoring offline') } } as unknown as AiService
const searchInput = (resumeVersionId: string): SearchInput => ({
  query: 'platform', country: 'US', location: 'Seattle', hours: 12, mode: 'keywords',
  enabled: true, threshold: 75, resumeVersionId,
})

afterEach(() => vi.useRealTimers())

describe('saved Job Monitor configuration', () => {
  it('only replaces unchanged legacy defaults and preserves opt-outs and source order', () => {
    const store = new Store(':memory:')
    try {
      expect(store.sources(defaultSources)).toEqual(defaultSources)
      const old = [...legacySources].reverse().map(source => source.slug === 'figma' ? { ...source, enabled: false } : source)
      store.setPreference('sources', old)
      const migrated = store.sources(defaultSources)
      expect(migrated.map(source => source.slug)).toEqual(['glossier', 'hermeus', 'airbnb', 'stripe'])
      expect(migrated.map(source => source.enabled)).toEqual([true, false, false, true])
      expect(store.preference('sources', [])).toEqual(migrated)
      for (const customized of [
        [...old, { ...palantir, id: 'lever:custom', slug: 'custom' }],
        old.filter(source => source.slug !== 'affirm'),
        old.map(source => source.slug === 'palantir' ? { ...source, company: 'My Palantir board' } : source),
        old.map(source => source.slug === 'affirm' ? { ...source, country: 'CA' as const } : source),
        [],
      ]) {
        store.setPreference('sources', customized)
        expect(store.sources(defaultSources)).toEqual(customized)
        expect(store.preference('sources', [])).toEqual(customized)
      }
    } finally { store.close() }
  })

  it('defaults new and legacy searches to any company, retaining legacy scheduling data', () => {
    const store = new Store(':memory:')
    try {
      const resume = store.saveResume(emptyResume())
      expect(searchInputSchema.parse(searchInput(resume.id)).scope).toBe('any-company')
      const saved = store.saveSearch(searchInput(resume.id))
      expect(saved.scope).toBe('any-company')
      const { scope: _scope, ...legacy } = { ...saved, lastRunAt: now, detail: 'Existing detail' }
      store.updateSearch(legacy as SavedSearch)
      expect(store.listSearches()).toEqual([{ ...legacy, scope: 'any-company' }])
    } finally { store.close() }
  })
})

describe('scheduled scope and discovery coverage', () => {
  it('matches alternative keyword groups without dropping required words or location constraints', () => {
    const search: SavedSearch = { ...searchInput('resume'), scope: 'any-company', id: 'search', nextRunAt: now,
      query: 'data analyst，platform reliable, ' }
    expect(isCandidate(boardJob, search)).toBe(true)
    expect(isCandidate(boardJob, { ...search, location: 'Boston' })).toBe(false)
    expect(isCandidate(boardJob, { ...search, query: 'data analyst, platform security,' })).toBe(false)
    expect(isCandidate(boardJob, { ...search, query: 'remote' })).toBe(false)
  })

  it('shares enabled boards, runs web only in eligible scope, and honors paused Run now and scoring retries', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(now))
    const store = new Store(':memory:')
    try {
      store.setPreference('sources', [enabledBoard, { ...defaultSources[1], enabled: false }, { ...palantir, country: 'CA', enabled: true }])
      const resume = store.saveResume(emptyResume())
      const input = searchInput(resume.id)
      const boards = store.saveSearch({ ...input, scope: 'monitored-only' })
      const web = store.saveSearch(input)
      const paused = store.saveSearch({ ...input, enabled: false })
      const key = vi.fn(() => 'search-key')
      const board = vi.fn(async () => [boardJob])
      const discoverWeb = vi.fn<typeof defaultDiscoverWeb>().mockImplementation(async (_criteria, _key, report) => {
        report?.({ regions: 1, checked: 5, published: 3, issues: [] })
        return [boardJob, webJob]
      })
      const workflow = new Workflows(store, { key, get: () => ({ ai: defaultAiConfig }) } as unknown as Preferences,
        rejectingModel, vi.fn(), { board, web: discoverWeb })

      await workflow.tick()
      expect(board).toHaveBeenCalledExactlyOnceWith(enabledBoard)
      expect(discoverWeb).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: web.id }), 'search-key', expect.any(Function))
      expect(key).toHaveBeenCalledExactlyOnceWith('search')
      const after = new Map(store.listSearches().map(search => [search.id, search]))
      expect(after.get(boards.id)?.detail).toContain('Web search off: Only monitored companies.')
      expect(after.get(web.id)?.detail).toContain('2 unique active matches saved for scoring.')
      expect(after.get(web.id)?.detail).toContain('5 candidate links checked, 3 public postings read, 2 active matches (1 official, 1 public unverified)')
      expect(after.get(web.id)?.detail).toContain('Scoring pending: Scoring offline')
      expect(after.get(paused.id)?.lastRunAt).toBeUndefined()
      expect(store.archive()).toHaveLength(2)
      const archivedBoard = store.archive().find(({ job }) => job.company === boardJob.company)!.job
      expect(store.observations(archivedBoard.id).every(observation => observation.sourceId === enabledBoard.id)).toBe(true)
      expect(store.archive().find(({ job }) => job.company === webJob.company)?.job.official).toBeUndefined()

      await workflow.tick()
      expect(discoverWeb).toHaveBeenCalledTimes(1)
      await workflow.tick(paused.id)
      expect(discoverWeb).toHaveBeenLastCalledWith(expect.objectContaining({ id: paused.id }), 'search-key', expect.any(Function))
      await workflow.tick(boards.id)
      expect(discoverWeb).toHaveBeenCalledTimes(2)
      expect(key).toHaveBeenCalledTimes(2)
    } finally { store.close() }
  })

  it('shows missing keys every run without an early retry, but retries partial and failed discovery', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(now))
    const store = new Store(':memory:')
    try {
      store.setPreference('sources', [])
      const resume = store.saveResume(emptyResume())
      const search = store.saveSearch({ ...searchInput(resume.id), country: 'both' })
      const key = vi.fn<() => string | undefined>()
      const board = vi.fn(async () => [])
      const discoverWeb = vi.fn<typeof defaultDiscoverWeb>()
        .mockImplementationOnce(async (_criteria, _key, report) => {
          report?.({ regions: 1, checked: 2, published: 1, issues: ['CA: Source returned HTTP 429'] })
          return [webJob]
        }).mockRejectedValueOnce(new Error('Source returned HTTP 503'))
      const workflow = new Workflows(store, { key } as unknown as Preferences, rejectingModel, vi.fn(), { board, web: discoverWeb })
      await workflow.tick()
      expect(board).not.toHaveBeenCalled()
      expect(discoverWeb).not.toHaveBeenCalled()
      expect(store.listSearches()[0]?.detail).toContain('no Brave Search API key configured')
      expect(store.listSearches()[0]?.nextRunAt).toBe('2026-03-01T22:00:00.000Z')
      await workflow.tick(search.id)
      expect(store.listSearches()[0]?.detail).toContain('no Brave Search API key configured')

      key.mockReturnValue('search-key')
      await workflow.tick(search.id)
      expect(store.listSearches()[0]?.detail).toContain('1/2 markets reached')
      expect(store.listSearches()[0]?.detail).toContain('Web discovery incomplete: CA: Source returned HTTP 429')
      expect(store.listSearches()[0]?.nextRunAt).toBe('2026-03-01T11:00:00.000Z')
      vi.setSystemTime(new Date('2026-03-01T11:00:00.000Z'))
      await workflow.tick()
      expect(store.listSearches()[0]?.detail).toContain('Web search failed. This run used company boards only.')
      expect(store.listSearches()[0]?.nextRunAt).toBe('2026-03-01T12:00:00.000Z')
      expect(store.archive()).toHaveLength(1)
    } finally { store.close() }
  })
})
