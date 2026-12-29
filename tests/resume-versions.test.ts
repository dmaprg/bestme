import { randomUUID } from 'node:crypto'
import { rmSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it } from 'vitest'
import { emptyResume } from '../src/core/resume'
import { jobHash, Store } from '../src/main/database'

const at = '2026-01-01T10:00:00Z'

describe('resume version persistence', () => {
  it('removes a last version only with confirmation of every linked search and leaves unrelated searches intact', () => {
    const store = new Store(':memory:')
    try {
      const target = store.saveResume(emptyResume())
      const other = store.saveResume(emptyResume())
      const first = store.saveSearch({ query: 'platform', country: 'US', location: '', threshold: 75,
        hours: 2, resumeVersionId: target.id, enabled: false, mode: 'keywords' })
      const second = store.saveSearch({ ...first, id: undefined, query: 'tools' })
      const independent = store.saveSearch({ ...first, id: undefined, resumeVersionId: other.id })
      expect(() => store.deleteResumeVersion(target.id, [first.id])).toThrow(/saved search/)
      expect(store.listSearches()).toHaveLength(3)
      store.deleteResumeVersion(target.id, [first.id, second.id, independent.id])
      expect(store.listResumes()).toEqual([other])
      expect(store.listSearches().map(item => item.id)).toEqual([independent.id])
    } finally { store.close() }
  })

  it('opens legacy rows, persists names independently and never reuses deleted numbers', () => {
    const path = `tests/resumes-${randomUUID()}.sqlite`
    const resume = { ...emptyResume(), title: 'Engineer', sourceText: 'Original document' }
    try {
      const legacy = new DatabaseSync(path)
      try {
        legacy.exec(`PRAGMA user_version = 1;
          CREATE TABLE resume_versions (
            id TEXT PRIMARY KEY, resume_id TEXT NOT NULL, version INTEGER NOT NULL,
            created TEXT NOT NULL, data TEXT NOT NULL, UNIQUE(resume_id,version)
          )`)
        legacy.prepare('INSERT INTO resume_versions VALUES (?,?,?,?,?)').run('old', 'series', 4, at, JSON.stringify(resume))
      } finally { legacy.close() }

      let store = new Store(path)
      try {
        const original = { id: 'old', resumeId: 'series', version: 4, createdAt: at, resume }
        expect(store.getResume('old')).toStrictEqual(original)
        const next = store.saveResume(resume, 'series')
        expect(next.version).toBe(5)
        store.renameResumeVersion('old', 'Draft')
        store.renameResumeVersion('old', '  Équipe  ')
        expect(() => store.renameResumeVersion('old', '  ')).toThrow()
        store.close()
        store = new Store(path)
        const renamed = { ...original, displayName: 'Équipe' }
        expect(store.getResume('old')).toEqual(renamed)
        expect(store.listResumes()).toContainEqual(renamed)
        expect(store.getResume(next.id)).toStrictEqual(next)
        store.deleteResumeVersion(next.id)
        store.deleteResumeVersion('old')
        store.close()
        store = new Store(path)
        expect(store.listResumes()).toEqual([])
        expect(() => store.renameResumeVersion('old', 'Gone')).toThrow(/does not exist/)
        expect(() => store.deleteResumeVersion('old')).toThrow(/does not exist/)
        expect(store.saveResume(resume, 'series').version).toBe(6)
        expect(store.saveResume(resume).version).toBe(1)
      } finally { store.close() }
    } finally {
      for (const suffix of ['', '-wal', '-shm']) rmSync(path + suffix, { force: true })
    }
  })

  it.each([true, false])('protects searches (enabled=%s), pending work and unrelated scores', enabled => {
    const store = new Store(':memory:')
    try {
      const target = store.saveResume(emptyResume())
      const sibling = store.saveResume(emptyResume(), target.resumeId)
      const job = store.observe({ id: 'job', title: 'Platform', company: 'Example', location: 'Seattle',
        country: 'US', description: 'Platform engineer', url: 'https://example.org/job',
        official: true, source: 'greenhouse' }, 'board', at, 'active')
      const search = store.saveSearch({ query: 'platform', country: 'US', location: '', threshold: 75,
        hours: 2, resumeVersionId: target.id, enabled, mode: 'keywords' })
      const other = store.saveSearch({ ...search, id: undefined, resumeVersionId: sibling.id, enabled: true })
      for (const id of [other.id, search.id]) store.enqueue(id, job, at)
      const result = { score: 80, ruleVersion: 'v1', items: [] }
      store.saveScore(job, sibling.id, 'engine', result)
      store.saveScore(job, target.id, 'engine', { ...result, score: 90 })
      const pending = store.pending(at, 10, search.id)
      expect(pending).toHaveLength(2)
      store.renameResumeVersion(target.id, 'Named')
      expect(() => store.deleteResumeVersion(target.id)).toThrow(/saved search/)
      expect(store.pending(at, 10, search.id)).toEqual(pending)
      expect(store.archive()[0]).toMatchObject({ resumeVersionId: target.id, score: 90 })
      store.saveSearch({ ...search, resumeVersionId: sibling.id })
      store.deleteResumeVersion(target.id)
      expect(() => store.updateSearch(search)).toThrow(/does not exist/)
      expect(store.pending(at, 10)).toEqual([pending[0]])
      expect(store.score(job.id, jobHash(job), target.id, 'engine', 'v1')).toBeUndefined()
      expect(store.archive()[0]).toMatchObject({ resumeVersionId: sibling.id, score: 80 })
      expect(store.observations()).toHaveLength(1)
      expect(store.listResumes()).toEqual([sibling])
    } finally { store.close() }
  })
})
