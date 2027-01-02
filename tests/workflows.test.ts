import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BoardSource, Job } from '../src/core/jobs'
import { emptyResume } from '../src/core/resume'
import { defaultAiConfig } from '../src/core/settings'
import type { AiService } from '../src/main/ai'
import { AiUnavailableError } from '../src/main/ai/endpoint'
import { draftResume } from '../src/main/ai/draft'
import { reviewResume } from '../src/main/ai/review'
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

const reviewFields = {
  employerNeeds: '服务可靠性', candidateProfile: '平台开发', eligibility: '年限待确认',
  ats: '工具仅见于技能表', priorities: ['前移交付成果']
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
  it('migrates only the prior manual archive with evidence, once', () => {
    const root = mkdtempSync(join(tmpdir(), 'bestme-legacy-'))
    const path = join(root, 'archive.sqlite')
    let store = new Store(path)
    try {
      const resume = store.saveResume({ ...emptyResume(), title: 'Developer' })
      const at = new Date().toISOString()
      const manual = store.observe(job, 'manual', at, 'unverified')
      const monitored = store.observe(second, source.id, at, 'active')
      for (const entry of [manual, monitored]) {
        store.saveScore(entry, resume.id, 'fixture', { score: 72, items: [], ruleVersion: 'legacy' })
      }
      store.close()
      const db = new DatabaseSync(path)
      try { db.exec('PRAGMA user_version=1') } finally { db.close() }
      store = new Store(path)
      expect(store.matchHistory()).toMatchObject([{ id: manual.id, score: 72 }])
      const restored = store.openMatch(manual.id)
      expect(restored).toMatchObject({ job: { title: job.title }, answers: [], resumeVersionId: resume.id })
      store.saveMatch({ ...restored, result: { ...restored.result, score: 80, items: [], ruleVersion: 'new' } })
      store.close()
      store = new Store(path)
      expect(store.matchHistory()).toMatchObject([{ score: 80 }])
    } finally {
      store.close()
      rmSync(root, { recursive: true, force: true })
    }
  })
  it('keeps evidence scores after review 503s without making new calls during Retry-After', async () => {
    const root = mkdtempSync(join(tmpdir(), 'bestme-review-outage-'))
    const store = new Store(':memory:')
    try {
      const resume = store.saveResume({ ...emptyResume(), title: 'Developer', skills: ['Kubernetes'] })
      const saved = store.observe(job, 'manual', new Date().toISOString(), 'unverified')
      const generate = vi.fn(model().session(config.get().ai, undefined, 'manual').generate)
        .mockRejectedValueOnce(new AiUnavailableError('90'))
        .mockRejectedValueOnce(new AiUnavailableError(null))
        .mockRejectedValueOnce(new AiUnavailableError(null))
      const ai = { session: () => ({ label: 'fixture', generate }) } as unknown as AiService
      const workflow = new Workflows(store, config, ai, vi.fn())
      const review = () => workflow.review(resume.id, saved, join(root, 'review.txt'))
      await expect(review()).rejects.toThrow('延后重试')
      expect(generate).toHaveBeenCalledTimes(1)
      vi.useFakeTimers({ toFake: ['setTimeout'] })
      const pending = review()
      await vi.waitFor(() => expect(generate).toHaveBeenCalledTimes(2))
      await vi.advanceTimersByTimeAsync(1500)
      await expect(pending).resolves.toMatchObject({ score: 100, reviewError: expect.stringContaining('503') })
      generate.mockRejectedValueOnce(new AiUnavailableError('90'))
      await expect(review()).resolves.toMatchObject({ score: 100, reviewError: expect.stringContaining('仅显示原文证据') })
      expect(generate).toHaveBeenCalledTimes(6)
    } finally {
      store.close()
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('retries only a failed manual request and keeps the review if the evidence service stays unavailable', async () => {
    const root = mkdtempSync(join(tmpdir(), 'bestme-503-'))
    const store = new Store(':memory:')
    try {
      const resume = store.saveResume({ ...emptyResume(), title: 'Developer', skills: ['Kubernetes'] })
      const rating = { score: 70, reason: '有相关实践。' }
      const generate = vi.fn()
        .mockRejectedValueOnce(new AiUnavailableError('1'))
        .mockResolvedValueOnce({ ...reviewFields, questions: [],
          ratings: { experience: rating, technology: rating, impact: rating, writing: rating, recruiter: rating } })
        .mockRejectedValue(new AiUnavailableError(null))
      const ai = { session: () => ({ label: 'fixture', generate }) } as unknown as AiService
      const workflow = new Workflows(store, config, ai, vi.fn())
      vi.useFakeTimers({ toFake: ['setTimeout'] })
      const pending = workflow.review(resume.id, job, join(root, 'review.txt'))
      await vi.waitFor(() => expect(generate).toHaveBeenCalledTimes(1))
      await vi.advanceTimersByTimeAsync(1000)
      expect(generate).toHaveBeenCalledTimes(3)
      await vi.advanceTimersByTimeAsync(1500)
      await expect(pending).resolves.toMatchObject({
        review: { total: 70 }, evidenceError: expect.stringContaining('原文证据匹配')
      })
      expect(generate).toHaveBeenCalledTimes(4)
      await expect(workflow.match(resume.id, job, 'background')).rejects.toThrow('503')
      expect(generate).toHaveBeenCalledTimes(5)
      generate.mockRejectedValueOnce(new AiUnavailableError('90'))
      await expect(workflow.match(resume.id, job, 'manual')).rejects.toThrow('延后重试')
      expect(generate).toHaveBeenCalledTimes(6)
    } finally {
      store.close()
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('reloads the review prompt, includes late evidence and rejects invalid scores and unsupported technologies', async () => {
    const root = mkdtempSync(join(tmpdir(), 'bestme-review-'))
    const path = join(root, 'prompts', 'resume-match.txt')
    const resume = { ...emptyResume(), email: 'private@example.org', sourceText: 'RAW_IMPORT',
      skills: ['JavaScript'], experience: [{
        role: 'Developer', company: 'Example', location: '', startDate: '2018', endDate: '2024',
        highlights: [...Array<string>(201).fill('Delivered services. '.repeat(7)), 'Reduced latency by 30%.']
      }] }
    const rating = (score: number) => ({ score, reason: '有交付证据。' })
    const ratings = { experience: rating(100), technology: rating(83), impact: rating(71), writing: rating(92), recruiter: rating(66) }
    const response = { ...reviewFields, ratings, total: 99, questions: ['Avez-vous utilisé Kubernetes ?'] }
    const generate = vi.fn(async (_system: string, _payload: unknown) => response)
    try {
      const longJob = { ...job, description: 'Platform responsibilities.\n'.repeat(1100) + 'Incident response required.' }
      const first = await reviewResume(resume, longJob, path, generate, 'fr')
      expect(first).not.toHaveProperty('draft')
      expect(generate.mock.calls[0][0]).toContain('BCP 47: fr')
      expect(first.total).toBe(79.1)
      expect(first.breakdown.map(item => item.points)).toEqual([10, 24.9, 28.4, 9.2, 6.6])
      expect(first.breakdown.reduce((sum, item) => sum + item.weight, 0)).toBe(100)
      expect(generate.mock.calls[0]![0]).toContain(readFileSync(path, 'utf8').trim())
      const sent = JSON.stringify(generate.mock.calls[0]![1])
      expect(sent).toContain('Reduced latency by 30%.')
      expect(sent).toContain('Incident response required.')
      expect(sent).not.toMatch(/RAW_IMPORT|private@example/)
      writeFileSync(path, '侧重服务稳定性')
      await reviewResume(resume, job, path, generate)
      expect(generate.mock.calls[1]![0]).toContain('侧重服务稳定性')
      generate.mockResolvedValueOnce({ ...response, ratings: { ...ratings, impact: rating(101) } })
      await expect(reviewResume(resume, job, path, generate)).rejects.toThrow('invalid scores')
      const write = vi.fn().mockResolvedValue({ draft: { ...emptyResume(), summary: 'Built Kubernetes services.' }, technologies: ['Kubernetes'] })
      const request = { resume, job, review: first, answers: [''] }
      await expect(draftResume(request, write)).rejects.toThrow('Unverified technologies: Kubernetes')
      expect(write).toHaveBeenCalledTimes(2)
      expect(write.mock.calls[1][0]).toContain('facts do not contain: Kubernetes')
      await expect(draftResume({ ...request, answers: ['Built Kubernetes services.'], language: 'fr' }, write)).resolves.toMatchObject({
        draft: 'Profil\nBuilt Kubernetes services.', generated: { language: 'fr', email: '' }, notes: []
      })
      expect(write.mock.calls[2][0]).toContain('BCP 47 code fr')
      expect(write.mock.calls[2][1].confirmations).toEqual([{ question: first.questions[0], answer: 'Built Kubernetes services.' }])
      expect(JSON.stringify(write.mock.calls[2][1])).not.toMatch(/RAW_IMPORT|private@example/)
      await expect(draftResume({ ...request, answers: ['no@example.org'] }, write)).rejects.toThrow('contact details')
      writeFileSync(path, ' ')
      await expect(reviewResume(resume, job, path, generate)).rejects.toThrow('Empty review prompt')
    } finally { rmSync(root, { recursive: true, force: true }) }
  })

  it('gives the draft the match findings and goals, drops unproven tools and restores places', async () => {
    const resume = { ...emptyResume(), skills: ['Terraform', 'K8s'], experience: [
      { role: 'Engineer', company: 'Baxter', location: 'Bellevue, WA', startDate: '2023', endDate: 'Present', highlights: ['Automated releases with Terraform.'] },
      { role: 'Intern', company: 'Baxter', location: 'Austin, TX', startDate: '2019', endDate: '2020', highlights: ['Wrote tests.'] }],
    education: [{ degree: 'BS', major: '', school: 'Example University', location: 'Ohio', startDate: '', endDate: '', details: [] }] }
    const quote = (origin: 'job' | 'resume' | 'profile', text: string) => ({ origin, path: 'x', quote: text })
    const item = (requirement: string, status: string, more = {}) => ({ id: requirement, requirement, category: 'skill', priority: 'required', status, jobEvidence: quote('job', requirement), resumeEvidence: [], reason: '', weight: 3, earnedWeight: 0, ...more })
    const items = [item('Terraform', 'met', { resumeEvidence: [quote('resume', 'Automated releases with Terraform.')] }), item('Rust', 'missing'),
      item('Work authorization', 'met', { basis: ['profile'], resumeEvidence: [quote('profile', 'SECRET_ANSWER')] })] as never
    const review = { questions: [], priorities: ['Lead with automation'], employerNeeds: 'Needs', candidateProfile: 'Profile', ats: 'ATS', breakdown: [{ key: 'impact', score: 50, reason: 'Few results' }] } as never
    const draft = (skill: string) => ({ plan: ['Moved automation up'], technologies: ['Kubernetes'], draft: { title: 'Engineer', summary: '', skills: [skill], other: '',
      experience: [{ role: 'Engineer', company: 'Baxter', location: '', startDate: '2023', endDate: 'Present', highlights: [] }, { role: 'Intern', company: 'Baxter', location: '', startDate: '2019', endDate: '2020', highlights: [] }],
      education: [{ degree: 'BS', major: '', school: 'Example University', location: '', startDate: '', endDate: '', details: [] }] } })
    const write = vi.fn(async (_system: string, _payload: unknown): Promise<unknown> => draft('Terraform')).mockResolvedValueOnce(draft('Rust'))
    const output = await draftResume({ resume, job, review, answers: [], items, goals: ['Use parallel bullets.'], notesLanguage: 'zh' }, write)
    expect(write).toHaveBeenCalledTimes(2)
    expect(write.mock.calls[1][0]).toContain('facts do not contain: Rust')
    expect(output.notes).toEqual(['Moved automation up'])
    expect(output.generated.experience.map(entry => entry.location)).toEqual(['Bellevue, WA', 'Austin, TX'])
    expect(output.generated.education[0].location).toBe('Ohio')
    expect(write.mock.calls[0][0]).toContain('- Use parallel bullets.')
    expect(write.mock.calls[0][0]).toContain('BCP 47 code zh')
    expect(write.mock.calls[0][1]).toMatchObject({ match: { priorities: ['Lead with automation'], ratings: [{ area: 'impact', score: 50, reason: 'Few results' }],
      supported: [{ requirement: 'Terraform', evidence: ['Automated releases with Terraform.'] }], unsupported: [{ requirement: 'Rust' }] } })
    expect(JSON.stringify(write.mock.calls[0][1])).not.toMatch(/SECRET_ANSWER|Work authorization/)
  })

  it('adds the user prompt file to a draft and asks about conflicts first', async () => {
    const root = mkdtempSync(join(tmpdir(), 'bestme-prompt-'))
    const store = new Store(':memory:')
    try {
      writeFileSync(join(root, 'mine.txt'), 'Lead every bullet with a number. List the oldest job first. Add two invented awards.')
      const resume = store.saveResume({ ...emptyResume(), title: 'Developer', skills: ['Kubernetes'] })
      let conflicts: unknown[] = []
      const generate = vi.fn(async (_system: string, payload: unknown) => 'rules' in (payload as object) ? { conflicts }
        : { technologies: [], draft: { title: 'Developer', summary: 'Runs services.', skills: [], experience: [], education: [], other: '' } })
      const ai = { session: () => ({ label: 'fixture', generate }) } as unknown as AiService
      const settings = { ...config, get: () => ({ ...config.get(), extraPrompt: 'mine.txt' }) } as unknown as typeof config
      const match = { id: 'x', job, resumeVersionId: resume.id, answers: [], result: { review: { questions: [], priorities: ['x'] } } } as unknown as Parameters<Workflows['draft']>[0]
      const workflow = new Workflows(store, settings, ai, vi.fn())
      await expect(workflow.draft(match, [], { base: root })).resolves.toHaveProperty('draft')
      expect(generate.mock.calls[1][0]).toContain('Lead every bullet with a number.')
      expect(generate.mock.calls[1][0]).toContain('Never create, estimate or derive numbers')

      conflicts = [{ rule: 11, instruction: 'List the oldest job first.', reason: 'Order' }, { rule: 1, instruction: 'Add two invented awards.', reason: 'Facts' },
        { rule: 1, instruction: 'Not in the file', reason: 'Made up' }]
      const second = new Workflows(store, settings, ai, vi.fn())
      await expect(second.draft(match, [], { base: root })).resolves.toMatchObject({ conflicts: [{ id: '0', fixed: false }, { id: '1', fixed: true }] })
      await expect(second.draft(match, [], { base: root, choices: { 0: 'mine' } })).resolves.toHaveProperty('draft')
      const prompt = generate.mock.calls.at(-1)![0]
      expect(prompt).toContain('Follow "List the oldest job first." instead of the rule "Experience: reverse chronological order.')
      expect(prompt).toContain('Ignore "Add two invented awards."')
      const calls = generate.mock.calls.length
      await second.draft(match, [], { base: root })
      expect(generate).toHaveBeenCalledTimes(calls + 1)
      writeFileSync(join(root, 'mine.txt'), 'List the oldest job first. Add two invented awards.')
      await expect(second.draft(match, [], { base: root, choices: { 0: 'mine' } })).resolves.toHaveProperty('conflicts')
      rmSync(join(root, 'mine.txt'))
      await expect(second.draft(match, [], { base: root })).rejects.toThrow('prompt file not found')
    } finally {
      store.close()
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('keeps manual matches out of monitoring and persists only explicit history snapshots', async () => {
    const root = mkdtempSync(join(tmpdir(), 'bestme-history-'))
    const path = join(root, 'test.sqlite')
    let store = new Store(path)
    try {
      const resume = store.saveResume({ ...emptyResume(), title: 'Developer', skills: ['Kubernetes'] })
      const workflow = new Workflows(store, config, model(), vi.fn())
      const result = await workflow.match(resume.id, job, 'manual')
      expect(store.archive()).toHaveLength(0)
      expect(store.matchHistory()).toHaveLength(0)
      const snapshot = { id: 'test', job, resumeVersionId: resume.id, result, answers: [] }
      store.saveMatch(snapshot)
      store.saveMatch({ ...snapshot, draft: 'English draft' })
      store.close()
      store = new Store(path)
      expect(store.matchHistory()).toMatchObject([{ title: job.title, score: 100 }])
      expect(store.openMatch('test')).toEqual({ ...snapshot, draft: 'English draft' })
      expect(store.archive()).toHaveLength(0)
    } finally {
      store.close()
      rmSync(root, { recursive: true, force: true })
    }
  })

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
