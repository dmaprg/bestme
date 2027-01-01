import { createHash, randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { migrateDefaultSources, type BoardSource, type Job } from '../core/jobs'
import { jobFacts, payLabel, withoutUnitedStates } from '../core/jobSections'
import type { JobObservation, MarketReport } from '../core/insights'
import type { MatchResult } from '../core/matching'
import type { HistoryRow, MatchSession } from '../shared/api'
import type { Resume, ResumeVersion } from '../core/resume'
import { defaultSearchScope, type SavedSearch, type SearchInput } from '../core/settings'

export type ArchiveEntry = {
  job: Job
  observedAt: string
  score?: number
  match?: MatchResult
  resumeVersionId?: string
  engine?: string
  status: JobObservation['status']
}
export type PendingMatch = { searchId: string; jobId: string; hash: string; job: Job; attempts: number }
type JobRow = { id: string; hash: string; data: string; seen: string; status: JobObservation['status'] }
const json = JSON.stringify
const from = <T>(value: string): T => JSON.parse(value) as T
const normalize = (value: string) => value.normalize('NFKC').toLowerCase().replace(/[\s_-]+/g, ' ').trim()
export const nowISO = () => new Date().toISOString()

function canonicalUrl(value: string) {
  try {
    const url = new URL(value)
    if (!['https:', 'http:'].includes(url.protocol)) return ''
    for (const key of [...url.searchParams.keys()]) {
      if (/^(?:utm_|gh_src$|fbclid$|gclid$|lever-source)/i.test(key)) url.searchParams.delete(key)
    }
    url.searchParams.sort()
    return `${url.hostname.toLowerCase()}${url.pathname.replace(/\/+$/, '')}${url.search}`
  } catch { return '' }
}

export function jobHash(job: Job): string {
  return createHash('sha256').update(json([
    job.title, job.company, job.location, job.country, job.description, job.salary, job.skills,
    job.postedAt, job.validThrough, job.requisitionId
  ])).digest('hex')
}

export class Store {
  private readonly db: DatabaseSync

  constructor(path: string) {
    this.db = new DatabaseSync(path)
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;
      PRAGMA busy_timeout = 4000;
      CREATE TABLE IF NOT EXISTS preferences (name TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS resume_versions (
        id TEXT PRIMARY KEY, resume_id TEXT NOT NULL, version INTEGER NOT NULL,
        created TEXT NOT NULL, data TEXT NOT NULL, UNIQUE(resume_id,version)
      );
      CREATE TABLE IF NOT EXISTS resume_version_names (
        id TEXT PRIMARY KEY REFERENCES resume_versions(id) ON DELETE CASCADE, display_name TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS resume_deleted_versions (
        resume_id TEXT PRIMARY KEY, highest INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS job_archive (
        id TEXT PRIMARY KEY, hash TEXT NOT NULL, data TEXT NOT NULL, seen TEXT NOT NULL,
        status TEXT NOT NULL, source_id TEXT NOT NULL, official INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS identities (alias TEXT PRIMARY KEY, job_id TEXT NOT NULL REFERENCES job_archive(id));
      CREATE TABLE IF NOT EXISTS observations (
        id INTEGER PRIMARY KEY, job_id TEXT NOT NULL REFERENCES job_archive(id), observed TEXT NOT NULL,
        source_id TEXT NOT NULL, status TEXT NOT NULL, data TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS observation_job ON observations(job_id,observed,id);
      CREATE INDEX IF NOT EXISTS observation_source ON observations(source_id,observed,id);
      CREATE TABLE IF NOT EXISTS searches (id TEXT PRIMARY KEY, next TEXT NOT NULL, data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS scores (
        job_id TEXT NOT NULL REFERENCES job_archive(id), hash TEXT NOT NULL,
        resume_version TEXT NOT NULL REFERENCES resume_versions(id), engine TEXT NOT NULL,
        rule TEXT NOT NULL, result TEXT NOT NULL, created TEXT NOT NULL,
        PRIMARY KEY(job_id,hash,resume_version,engine,rule)
      );
      CREATE TABLE IF NOT EXISTS pending (
        search_id TEXT NOT NULL REFERENCES searches(id) ON DELETE CASCADE,
        job_id TEXT NOT NULL REFERENCES job_archive(id), hash TEXT NOT NULL, data TEXT NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0, due TEXT NOT NULL, PRIMARY KEY(search_id,job_id)
      );
      CREATE INDEX IF NOT EXISTS pending_due ON pending(due);
      CREATE TABLE IF NOT EXISTS notification_inbox (
        job_id TEXT PRIMARY KEY REFERENCES job_archive(id), created TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS reports (created TEXT PRIMARY KEY, data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS match_history (id TEXT PRIMARY KEY, saved TEXT NOT NULL, data TEXT NOT NULL);
    `)
    if (Number(this.db.prepare('PRAGMA user_version').get()?.user_version) < 2) {
      this.transaction(() => {
        this.db.exec(`INSERT OR IGNORE INTO match_history(id,saved,data)
          SELECT a.id, s.created, json_object('id',a.id,'job',json(a.data),'resumeVersionId',s.resume_version,
            'result',json(s.result),'answers',json('[]'))
          FROM job_archive a JOIN scores s ON s.rowid=(
            SELECT rowid FROM scores WHERE job_id=a.id AND hash=a.hash ORDER BY created DESC LIMIT 1
          ) WHERE a.source_id='manual';
          PRAGMA user_version = 2;`)
      })
    }
  }

  close() { this.db.close() }

  saveMatch(session: MatchSession) {
    this.db.prepare('INSERT OR REPLACE INTO match_history(id,saved,data) VALUES(?,?,?)')
      .run(session.id, nowISO(), json(session))
  }

  matchHistory(): HistoryRow[] {
    return this.db.prepare(`SELECT id, saved AS savedAt, json_extract(data,'$.job') AS job,
      coalesce(json_extract(data,'$.result.review.total'),json_extract(data,'$.result.score')) AS score
      FROM match_history ORDER BY saved DESC, rowid DESC`).all().map(row => {
      const job = from<Job>(String(row.job))
      const { location, pay } = jobFacts(job)
      return {
        id: String(row.id), savedAt: String(row.savedAt), title: job.title, company: job.company,
        location: withoutUnitedStates(location ?? ''), pay: pay[0] ? payLabel({ ...pay[0], label: undefined }) : '', score: row.score === null ? null : Number(row.score)
      }
    })
  }

  deleteMatches(ids: string[]) {
    this.transaction(() => {
      const remove = this.db.prepare('DELETE FROM match_history WHERE id=?')
      for (const id of ids) remove.run(id)
    })
  }

  openMatch(id: string): MatchSession {
    const row = this.db.prepare('SELECT data FROM match_history WHERE id=?').get(id)
    if (!row) throw new Error('Saved match not found.')
    return from<MatchSession>(String(row.data))
  }

  private transaction<T>(work: () => T): T {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const result = work()
      this.db.exec('COMMIT')
      return result
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  preference<T>(name: string, fallback: T): T {
    const row = this.db.prepare('SELECT value FROM preferences WHERE name=?').get(name)
    return row ? from<T>(row.value as string) : fallback
  }

  setPreference(name: string, value: unknown) {
    this.db.prepare('INSERT INTO preferences VALUES (?,?) ON CONFLICT(name) DO UPDATE SET value=excluded.value')
      .run(name, json(value))
  }

  private mergeIdentity(winner: string, loser: string) {
    this.db.prepare('UPDATE identities SET job_id=? WHERE job_id=?').run(winner, loser)
    this.db.prepare("UPDATE observations SET job_id=?,data=json_set(data,'$.job.id',?) WHERE job_id=?").run(winner, winner, loser)
    this.db.prepare(`INSERT OR IGNORE INTO scores SELECT ?,hash,resume_version,engine,rule,result,created FROM scores WHERE job_id=?`)
      .run(winner, loser)
    this.db.prepare('DELETE FROM scores WHERE job_id=?').run(loser)
    this.db.prepare(`INSERT OR IGNORE INTO pending
      SELECT search_id,?,hash,json_set(data,'$.id',?),attempts,due FROM pending WHERE job_id=?`).run(winner, winner, loser)
    this.db.prepare('DELETE FROM pending WHERE job_id=?').run(loser)
    this.db.prepare('INSERT OR IGNORE INTO notification_inbox SELECT ?,created FROM notification_inbox WHERE job_id=?').run(winner, loser)
    this.db.prepare('DELETE FROM notification_inbox WHERE job_id=?').run(loser)
    this.db.prepare('DELETE FROM job_archive WHERE id=?').run(loser)
  }

  saveResume(resume: Resume, resumeId = randomUUID() as string): ResumeVersion {
    const id = randomUUID()
    const createdAt = nowISO()
    // Allocate in the insert so concurrent saves cannot claim the same number.
    const row = this.db.prepare(`INSERT INTO resume_versions (id,resume_id,version,created,data)
      SELECT ?,?,COALESCE(MAX(version),0)+1,?,? FROM (
        SELECT MAX(version) AS version FROM resume_versions WHERE resume_id=?
        UNION ALL SELECT highest FROM resume_deleted_versions WHERE resume_id=?
      ) RETURNING version`).get(id, resumeId, createdAt, json(resume), resumeId, resumeId)
    return { id, resumeId, version: Number(row!.version), createdAt, resume }
  }

  renameResumeVersion(id: string, displayName: string): void {
    const name = displayName.trim()
    if (!name) throw new Error('Enter a resume version name.')
    const result = this.db.prepare(`INSERT INTO resume_version_names (id,display_name)
      SELECT id,? FROM resume_versions WHERE id=?
      ON CONFLICT(id) DO UPDATE SET display_name=excluded.display_name`).run(name, id)
    if (!result.changes) throw new Error('That resume version does not exist.')
  }

  deleteResumeVersion(id: string, confirmedSearches: string[] = []): void {
    this.transaction(() => {
      const version = this.getResume(id)
      for (const searchId of confirmedSearches) {
        this.db.prepare("DELETE FROM searches WHERE id=? AND json_extract(data,'$.resumeVersionId')=?").run(searchId, id)
      }
      // Roll back if a new search was linked after confirmation.
      if (this.db.prepare("SELECT 1 FROM searches WHERE json_extract(data,'$.resumeVersionId')=? LIMIT 1").get(id)) {
        throw new Error('This resume version is used by a saved search. Update or delete the saved search first.')
      }
      this.db.prepare(`INSERT INTO resume_deleted_versions (resume_id,highest) VALUES (?,?)
        ON CONFLICT(resume_id) DO UPDATE SET highest=MAX(highest,excluded.highest)`)
        .run(version.resumeId, version.version)
      this.db.prepare('DELETE FROM scores WHERE resume_version=?').run(id)
      this.db.prepare('DELETE FROM resume_versions WHERE id=?').run(id)
    })
  }

  private resumeRow(row: Record<string, unknown>): ResumeVersion {
    return { id: row.id as string, resumeId: row.resume_id as string, version: Number(row.version),
      ...(typeof row.display_name === 'string' ? { displayName: row.display_name } : {}),
      createdAt: row.created as string, resume: from<Resume>(row.data as string) }
  }

  getResume(id: string): ResumeVersion {
    const row = this.db.prepare('SELECT * FROM resume_versions LEFT JOIN resume_version_names USING(id) WHERE id=?').get(id)
    if (!row) throw new Error('That resume version does not exist.')
    return this.resumeRow(row)
  }

  listResumes(): ResumeVersion[] {
    return this.db.prepare(`SELECT * FROM resume_versions LEFT JOIN resume_version_names USING(id)
      ORDER BY created DESC, version DESC`).all().map(row => this.resumeRow(row))
  }

  sources(defaults: BoardSource[]): BoardSource[] {
    const saved = this.preference<BoardSource[] | null>('sources', null)
    if (!saved) return defaults
    const migrated = migrateDefaultSources(saved)
    if (migrated !== saved) this.setPreference('sources', migrated)
    return migrated
  }

  listSearches(): SavedSearch[] {
    return this.db.prepare('SELECT data FROM searches ORDER BY next,id').all().map(row => {
      const saved = from<SavedSearch>(row.data as string)
      return { ...saved, scope: saved.scope ?? defaultSearchScope }
    })
  }

  saveSearch(input: SearchInput): SavedSearch {
    const search = { ...input, scope: input.scope ?? defaultSearchScope, id: input.id ?? randomUUID(), nextRunAt: nowISO() }
    this.transaction(() => {
      this.updateSearch(search)
      this.db.prepare('DELETE FROM pending WHERE search_id=?').run(search.id)
    })
    return search
  }

  updateSearch(search: SavedSearch) {
    const result = this.db.prepare(`INSERT INTO searches SELECT ?,?,? FROM resume_versions WHERE id=?
      ON CONFLICT(id) DO UPDATE SET next=excluded.next,data=excluded.data`)
      .run(search.id, search.nextRunAt, json(search), search.resumeVersionId)
    if (!result.changes) throw new Error('That resume version does not exist.')
  }

  deleteSearch(id: string) { this.db.prepare('DELETE FROM searches WHERE id=?').run(id) }

  observe(job: Job, sourceId: string, observedAt: string, status: JobObservation['status'],
    applicationStatus?: JobObservation['applicationStatus']): Job {
    const url = canonicalUrl(job.url)
    const aliases = [
      ...(url ? [`url:${url}`] : []),
      ...(job.official && job.requisitionId && job.company
        ? [`req:${normalize(job.company)}:${normalize(job.requisitionId)}`] : []),
      `source:${job.source}:${job.id}`
    ]
    return this.transaction(() => {
      const lookup = this.db.prepare('SELECT job_id FROM identities WHERE alias=?')
      const ids = [...new Set(aliases.flatMap(key => {
        const found = lookup.get(key)?.job_id
        return typeof found === 'string' ? [found] : []
      }))]
      const id = ids[0] ?? randomUUID()
      for (const other of ids.slice(1)) this.mergeIdentity(id, other)
      const existing = this.db.prepare('SELECT * FROM job_archive WHERE id=?').get(id) as JobRow & { official: number } | undefined
      const canonical = { ...job, id }
      const replace = !existing || (status === 'active' ? !existing.official || job.official :
        existing.status !== 'active' || Boolean(job.official))
      if (replace) {
        this.db.prepare(`INSERT INTO job_archive VALUES (?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET
          hash=excluded.hash,data=excluded.data,seen=excluded.seen,status=excluded.status,source_id=excluded.source_id,official=excluded.official`)
          .run(id, jobHash(canonical), json(canonical), observedAt, status, sourceId, job.official ? 1 : 0)
      }
      const add = this.db.prepare('INSERT OR IGNORE INTO identities VALUES (?,?)')
      for (const key of aliases) add.run(key, id)
      const observation: JobObservation = { job: canonical, observedAt, sourceId, status, official: job.official, applicationStatus }
      this.db.prepare('INSERT INTO observations(job_id,observed,source_id,status,data) VALUES (?,?,?,?,?)')
        .run(id, observedAt, sourceId, status, json(observation))
      return canonical
    })
  }

  reconcileBoard(sourceId: string, seenIds: Set<string>, at: string) {
    const rows = this.db.prepare(`SELECT data FROM job_archive WHERE source_id=? AND official=1 AND status='active'`).all(sourceId)
    for (const row of rows) {
      const job = from<Job>(row.data as string)
      if (!seenIds.has(job.id)) this.recordBoardStatus(job, sourceId, at, 'closed')
    }
  }

  knownId(job: Job): string | undefined {
    const url = canonicalUrl(job.url)
    const find = this.db.prepare('SELECT job_id FROM identities WHERE alias=?')
    return (url ? find.get(`url:${url}`)?.job_id as string | undefined : undefined)
      ?? find.get(`source:${job.source}:${job.id}`)?.job_id as string | undefined
  }

  recordBoardUnavailable(sourceId: string, at: string) {
    for (const row of this.db.prepare("SELECT data FROM job_archive WHERE source_id=? AND official=1 AND status='active'").all(sourceId)) {
      this.recordBoardStatus(from<Job>(row.data as string), sourceId, at, 'unavailable')
    }
  }

  dueOfficialPages(before: string, limit: number): Job[] {
    return this.db.prepare(`SELECT a.data FROM job_archive a
      WHERE a.source_id='web-publisher' AND a.official=1 AND a.status IN ('active','expired')
      AND (SELECT MAX(o.observed) FROM observations o WHERE o.job_id=a.id AND o.source_id=a.source_id)<=?
      ORDER BY a.seen LIMIT ?`).all(before, limit).map(row => from<Job>(row.data as string))
  }

  recordOfficialPage(job: Job, at: string, status: 'closed' | 'unavailable') {
    this.recordBoardStatus(job, 'web-publisher', at, status)
  }

  private recordBoardStatus(job: Job, sourceId: string, observedAt: string, status: 'closed' | 'unavailable') {
    this.transaction(() => {
      const observation: JobObservation = { job, sourceId, observedAt, status, official: true, applicationStatus: 'unknown' }
      this.db.prepare('INSERT INTO observations(job_id,observed,source_id,status,data) VALUES (?,?,?,?,?)')
        .run(job.id, observedAt, sourceId, status, json(observation))
      if (status === 'closed') this.db.prepare('UPDATE job_archive SET status=?,seen=? WHERE id=?').run(status, observedAt, job.id)
    })
  }

  observations(jobId?: string): JobObservation[] {
    const rows = jobId
      ? this.db.prepare('SELECT data FROM observations WHERE job_id=? ORDER BY observed,id').all(jobId)
      : this.db.prepare('SELECT data FROM observations ORDER BY observed,id').all()
    return rows.map(row => from<JobObservation>(row.data as string))
  }

  archive(): ArchiveEntry[] {
    return this.db.prepare(`SELECT a.data,a.seen,a.status,s.result AS match,s.engine,s.resume_version
      FROM job_archive a LEFT JOIN scores s ON s.rowid=(
        SELECT v.rowid FROM scores v WHERE v.job_id=a.id AND v.hash=a.hash ORDER BY v.created DESC,v.rowid DESC LIMIT 1)
      ORDER BY a.seen DESC,a.id`).all().map(row => {
      const match = row.match ? from<MatchResult>(row.match as string) : undefined
      return { job: from<Job>(row.data as string), observedAt: row.seen as string,
        status: row.status as ArchiveEntry['status'], score: match?.score, match,
        resumeVersionId: typeof row.resume_version === 'string' ? row.resume_version : undefined,
        engine: typeof row.engine === 'string' ? row.engine : undefined }
    })
  }

  score(jobId: string, hash: string, resumeVersion: string, engine: string, rule: string): MatchResult | undefined {
    const row = this.db.prepare('SELECT result FROM scores WHERE job_id=? AND hash=? AND resume_version=? AND engine=? AND rule=?')
      .get(jobId, hash, resumeVersion, engine, rule)
    return row && from<MatchResult>(row.result as string)
  }

  saveScore(job: Job, resumeVersion: string, engine: string, result: MatchResult) {
    this.db.prepare('INSERT OR REPLACE INTO scores VALUES (?,?,?,?,?,?,?)')
      .run(job.id, jobHash(job), resumeVersion, engine, result.ruleVersion, json(result), nowISO())
  }

  enqueue(searchId: string, job: Job, due: string) {
    this.db.prepare(`INSERT INTO pending(search_id,job_id,hash,data,due) VALUES (?,?,?,?,?)
      ON CONFLICT(search_id,job_id) DO UPDATE SET hash=excluded.hash,data=excluded.data,due=excluded.due,attempts=0
      WHERE pending.hash!=excluded.hash`).run(searchId, job.id, jobHash(job), json(job), due)
  }

  pending(at: string, limit: number, forceId?: string): PendingMatch[] {
    return this.db.prepare(`SELECT p.* FROM pending p JOIN searches s ON s.id=p.search_id
      WHERE p.due<=? AND (json_extract(s.data,'$.enabled')=1 OR p.search_id=?) ORDER BY p.due,p.rowid LIMIT ?`)
      .all(at, forceId ?? '', limit).map(row => ({
      searchId: row.search_id as string, jobId: row.job_id as string, hash: row.hash as string,
      job: from<Job>(row.data as string), attempts: Number(row.attempts)
    }))
  }

  archivedVersion(id: string): { hash: string; status: JobObservation['status'] } | undefined {
    return this.db.prepare('SELECT hash,status FROM job_archive WHERE id=?').get(id) as
      { hash: string; status: JobObservation['status'] } | undefined
  }

  finishMatch(item: PendingMatch) {
    this.db.prepare('DELETE FROM pending WHERE search_id=? AND job_id=? AND hash=?')
      .run(item.searchId, item.jobId, item.hash)
  }

  delayMatch(item: PendingMatch, due: string) {
    this.db.prepare('UPDATE pending SET due=?,attempts=attempts+1 WHERE search_id=? AND job_id=? AND hash=?')
      .run(due, item.searchId, item.jobId, item.hash)
  }

  markNotified(jobId: string): boolean {
    return Number(this.db.prepare('INSERT OR IGNORE INTO notification_inbox VALUES (?,?)').run(jobId, nowISO()).changes) === 1
  }

  reports(): MarketReport[] {
    return this.db.prepare('SELECT data FROM reports ORDER BY created DESC LIMIT 52').all()
      .map(row => from<MarketReport>(row.data as string))
  }

  saveReport(created: string, report: MarketReport) {
    this.db.prepare('INSERT OR REPLACE INTO reports VALUES (?,?)').run(created, json(report))
  }
}
