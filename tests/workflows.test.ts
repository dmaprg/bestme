import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BoardSource, Job } from '../src/core/jobs'
import { emptyResume } from '../src/core/resume'
import { defaultAiConfig } from '../src/core/settings'
import type { AiService } from '../src/main/ai'
import { Store } from '../src/main/database'
import type { Preferences } from '../src/main/preferences'
import { Workflows } from '../src/main/workflows'

const source: BoardSource = { id: 'greenhouse:fixture', slug: 'fixture', kind: 'greenhouse',
  company: 'Fixture', country: 'US', enabled: true }
const job: Job = {
  id: 'greenhouse-fixture-1', company: 'Fixture', title: 'Platform engineer', country: 'US',
  description: 'Requirements\nKubernetes required.', location: 'Seattle, WA', url: 'https://example.com/fixture/platform',
  official: true, source: 'greenhouse', requisitionId: 'REQ-1'
}
const second: Job = {
  ...job, id: 'greenhouse-fixture-2', title: 'Platform engineer II',
  description: 'Requirements\nTerraform required.', url: 'https://example.com/fixture/platform-2', requisitionId: 'REQ-2'
}

const config = {
  get: () => ({ ai: { ...defaultAiConfig, model: 'fixture' }, keepRunning: true, apiKeyConfigured: false, searchKeyConfigured: false }),
  key: () => undefined
} as unknown as Preferences

function model() {
  return {
    session: () => ({
      label: 'fixture',
      generate: async (system: string, input: unknown) => {
        if (system.includes('criterion extractor')) {
          const sources = (input as { jobSources: { id: string; text: string }[] }).jobSources
          const requirement = sources.find(item => /required\./.test(item.text))!
          const label = requirement.text.includes('Kubernetes') ? 'Kubernetes' : 'Terraform'
          return { requirements: [{ sourceId: requirement.id, quote: `${label} required.`, label, priority: 'required', category: 'skill' }] }
        }
        const sources = (input as { resumeSources: { id: string; text: string }[] }).resumeSources
        const evidence = sources.find(item => item.text.includes('Kubernetes'))
        return { decisions: [{
          requirementId: 'requirement-1', status: evidence ? 'met' : 'missing',
          evidence: evidence ? [{ sourceId: evidence.id, quote: 'Kubernetes' }] : []
        }] }
      }
    })
  } as unknown as AiService
}

afterEach(() => vi.useRealTimers())

describe('job archive and durable workflows', () => {
  it('merges previously separate source identities when a verified record ties them together', () => {
    const store = new Store(':memory:')
    const at = '2026-01-01T10:00:00Z'
    try {
      const board = store.observe(job, source.id, at, 'active')
      const independent = store.observe({ ...job, source: 'web', id: 'public-url', requisitionId: undefined,
        url: 'https://careers.example.com/platform' }, 'web-publisher', at, 'active')
      expect(independent.id).not.toBe(board.id)
      expect(store.markNotified(board.id)).toBe(true)
      const combined = store.observe({ ...independent, id: 'public-url', requisitionId: 'REQ-1' },
        'web-publisher', '2026-01-02T10:00:00Z', 'active')
      expect(store.archive()).toHaveLength(1)
      expect(store.observations(combined.id)).toHaveLength(3)
      expect(store.markNotified(combined.id)).toBe(false)
    } finally { store.close() }
  })

  it('uses the same rules by hand and in a resumed scheduled run; archives low scores and alerts only once', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-01-01T10:00:00Z'))
    const root = mkdtempSync(join(tmpdir(), 'bestme-workflow-'))
    let store = new Store(join(root, 'test.sqlite'))
    try {
      store.setPreference('sources', [source])
      const resume = store.saveResume({ ...emptyResume(), name: 'Private Person', title: 'Platform', skills: ['Kubernetes'] })
      const search = store.saveSearch({ query: 'platform', country: 'US', location: 'Seattle',
        threshold: 75, hours: 2, resumeVersionId: resume.id, enabled: true, mode: 'keywords' })
      store.close()

      vi.setSystemTime(new Date('2026-01-02T10:00:00Z'))
      store = new Store(join(root, 'test.sqlite'))
      const notify = vi.fn()
      const mockJobs = { board: vi.fn(async () => [job, second]), web: vi.fn(async () => []) }
      const workflows = new Workflows(store, config, model(), notify, mockJobs)
      await workflows.tick()
      const archive = store.archive()
      expect(archive).toHaveLength(2)
      const high = archive.find(entry => entry.job.title === job.title)!
      const low = archive.find(entry => entry.job.title === second.title)!
      expect(high.score).toBe(100)
      expect(low.score).toBe(0)
      expect(await workflows.match(resume.id, high.job, 'manual')).toEqual(high.match)
      expect(notify).toHaveBeenCalledTimes(1)
      expect(store.listSearches()[0]?.lastRunAt).toBe('2026-01-02T10:00:00.000Z')

      await workflows.tick(search.id)
      expect(notify).toHaveBeenCalledTimes(1)
      expect(store.archive()).toHaveLength(2)
      expect(store.reports()).toHaveLength(1)
    } finally { store.close(); rmSync(root, { force: true, recursive: true }) }
  })

  it('keeps failures unscored and treats a feed outage differently from a confirmed absence', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-01-01T10:00:00Z'))
    const store = new Store(':memory:')
    try {
      store.setPreference('sources', [source])
      const resume = store.saveResume(emptyResume())
      const search = store.saveSearch({ query: 'platform', country: 'US', location: '',
        threshold: 75, hours: 2, resumeVersionId: resume.id, enabled: true, mode: 'keywords' })
      const board = vi.fn<() => Promise<Job[]>>().mockResolvedValueOnce([job])
        .mockRejectedValueOnce(new Error('feed unavailable')).mockResolvedValue([])
      const failing = { session: () => { throw new Error('Model unavailable') } } as unknown as AiService
      const workflows = new Workflows(store, config, failing, vi.fn(), { board, web: async () => [] })
      await workflows.tick()
      const [entry] = store.archive()
      expect(entry.score).toBeUndefined()
      expect(store.listSearches()[0].detail).toContain('Scoring pending')

      vi.setSystemTime(new Date('2026-01-02T10:00:00Z'))
      await workflows.tick(search.id)
      expect(workflows.ghost(entry.job.id).status).toBe('unknown')
      expect(store.archive()[0].status).toBe('active')

      vi.setSystemTime(new Date('2026-01-03T10:00:00Z'))
      await workflows.tick(search.id)
      expect(workflows.ghost(entry.job.id).status).toBe('official-absent')
      expect(store.archive()[0].status).toBe('closed')
    } finally { store.close() }
  })
})
