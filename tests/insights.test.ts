import { describe, expect, it } from 'vitest';
import type { Job } from '../src/core/jobs';
import { assessGhost, buildReport, type JobObservation } from '../src/core/insights';

const AS_OF = '2026-06-21T00:00:00Z';

function job(id: string, extra: Partial<Job> = {}): Job {
  return {
    id, title: 'Developer', company: 'Widgets', description: 'Build software',
    url: `https://example.com/jobs/${id}`, source: 'board', location: 'Toronto',
    ...extra,
  };
}

function obs(value: Job, day: number, extra: Partial<JobObservation> = {}): JobObservation {
  return {
    job: value, observedAt: `2026-06-${String(day).padStart(2, '0')}T00:00:00Z`,
    sourceId: 'company-board', status: 'active', ...extra,
  };
}

describe('market reports', () => {
  it('uses adjacent point-in-time windows and one latest status per distinct listing', () => {
    const listing = job('old', { requisitionId: 'REQ-9' });
    const alias = job('syndicated', { company: ' widgets ', requisitionId: 'req-9' });
    const observations = [
      obs(listing, 11),
      obs(job('outside'), 1),
      obs(alias, 14, { sourceId: 'syndicator' }),
      obs(alias, 15, { status: 'closed', official: true }),
      obs(job('good'), 16),
      obs(job('good-mirror', { url: 'https://example.com/jobs/good?utm_source=mirror' }), 17, { sourceId: 'syndicator' }),
      obs(job('unconfirmed'), 18, { status: 'unverified' }),
      obs(job('deadline', { validThrough: '2026-06-19' }), 18),
      obs(job('application-closed'), 18, { applicationStatus: 'closed' }),
      obs(job('good'), 22, { status: 'closed' }),
      obs(job('bad-date'), 17, { observedAt: 'not a date' }),
    ];
    const current = buildReport(observations, AS_OF, 10);
    expect(current.previous).toMatchObject({ observedJobs: 1, activeJobs: 1 });
    expect(current.current).toMatchObject({ observedJobs: 5, activeJobs: 1 });
    expect(current.current.sources).toEqual([
      { sourceId: 'company-board', observedJobs: 5, activeJobs: 1 },
      { sourceId: 'syndicator', observedJobs: 2, activeJobs: 1 },
    ]);
  });

  it('does not use a later identity bridge when constructing the previous window', () => {
    const a = job('first', { requisitionId: 'RE-1' });
    const b = job('second');
    const bridge = job('bridge', { url: b.url, requisitionId: a.requisitionId });
    const report = buildReport([obs(a, 9), obs(b, 10), obs(bridge, 15), obs(a, 16), obs(b, 17)], AS_OF, 10);
    expect(report.previous.observedJobs).toBe(2);
    expect(report.current.observedJobs).toBe(1);
  });

  it('includes the listed UTC deadline day and honors an open check after stale deadline metadata', () => {
    const expired = job('expired', { validThrough: '2026-06-20' });
    const current = job('current', { validThrough: '2026-06-21' });
    const observations = [
      obs(expired, 19, { applicationStatus: 'open' }),
      obs(current, 19),
      obs(job('explicit', { validThrough: '2026-06-18' }), 20, { official: true, applicationStatus: 'open' }),
    ];
    expect(buildReport(observations, AS_OF, 10).current.activeJobs).toBe(2);
  });

  it('measures salary disclosure and keeps independent currency and unit samples', () => {
    const observations: JobObservation[] = [];
    for (const [i, min] of [60, 10, 30, 20, 40].entries()) {
      observations.push(obs(job(`usd-${i}`, { salary: { min, max: min + 10, currency: 'USD', unit: 'year' } }), 15));
      observations.push(obs(job(`prior-${i}`, { salary: { min: min * 2, max: min * 2 + 10, currency: 'USD', unit: 'year' } }), 10));
    }
    observations.push(obs(job('cad', { salary: { min: 20, max: 40, currency: 'CAD', unit: 'year' }, country: 'CA' }), 19));
    observations.push(obs(job('usd-hour', { salary: { min: 10, max: 40, currency: 'USD', unit: 'hour' } }), 19));
    observations.push(obs(job('no-pay'), 19));
    const report = buildReport(observations, AS_OF, 10);
    expect(report.current).toMatchObject({ activeJobs: 8, salaryDisclosedJobs: 7 });
    expect(report.salaryBands).toEqual([
      { currency: 'CAD', unit: 'year', current: { jobs: 1, medianMin: null, medianMax: null }, previous: { jobs: 0, medianMin: null, medianMax: null } },
      { currency: 'USD', unit: 'hour', current: { jobs: 1, medianMin: null, medianMax: null }, previous: { jobs: 0, medianMin: null, medianMax: null } },
      { currency: 'USD', unit: 'year', current: { jobs: 5, medianMin: 30, medianMax: 40 }, previous: { jobs: 5, medianMin: 60, medianMax: 70 } },
    ]);
  });

  it('reports observed skill percentage-point changes with eligible sample denominators', () => {
    const observations = Array.from({ length: 5 }, (_, i) => [
      obs(job(`prior-${i}`, { skills: i < 2 ? [' sql ', 'SQL', 'Go'] : ['Go'] }), 10),
      obs(job(`current-${i}`, { skills: i < 4 ? ['SQL', 'TypeScript'] : ['TypeScript'] }), 15),
    ]).flat();
    observations.push(obs(job('no-skill-data', { skills: ['  '] }), 16));
    const report = buildReport(observations, AS_OF, 10);
    expect(report.current).toMatchObject({ activeJobs: 6, skillDataJobs: 5 });
    expect(report.skillComparison).toBe('available');
    expect(report.skills).toEqual([
      { skill: 'TypeScript', current: { jobs: 5, sampleSize: 5, percentage: 100 }, previous: { jobs: 0, sampleSize: 5, percentage: 0 }, changePercentagePoints: 100 },
      { skill: 'SQL', current: { jobs: 4, sampleSize: 5, percentage: 80 }, previous: { jobs: 2, sampleSize: 5, percentage: 40 }, changePercentagePoints: 40 },
      { skill: 'Go', current: { jobs: 0, sampleSize: 5, percentage: 0 }, previous: { jobs: 5, sampleSize: 5, percentage: 100 }, changePercentagePoints: -100 },
    ]);

    const unlikeSources = observations.map((record) => ({ ...record, sourceId: record.observedAt.includes('-10T') ? 'old-board' : 'new-board' }));
    const notComparable = buildReport(unlikeSources, AS_OF, 10);
    expect(notComparable.skillComparison).toBe('different-sources');
    expect(notComparable.skills.every((skill) => skill.changePercentagePoints === null)).toBe(true);
  });

  it('exposes cold-start and small sample counts without manufacturing trends', () => {
    const empty = buildReport([], AS_OF);
    expect(empty).toMatchObject({ windowDays: 30, skills: [], salaryBands: [], skillComparison: 'small-sample' });
    expect(empty.current.observedJobs).toBe(0);
    const report = buildReport([obs(job('one', { skills: ['Python'] }), 18)], AS_OF);
    expect(report.skills[0]).toMatchObject({
      current: { jobs: 1, sampleSize: 1, percentage: null },
      previous: { jobs: 0, sampleSize: 0, percentage: null },
      changePercentagePoints: null,
    });
    expect(() => buildReport([], 'invalid')).toThrow(RangeError);
    expect(() => buildReport([], AS_OF, 0)).toThrow(RangeError);
  });
});

describe('ghost assessments', () => {
  const posting = job('one', { official: true, postedAt: '2026-05-01' });
  const active = obs(posting, 10);

  it('distinguishes official application and listing checks from non-official data', () => {
    expect(assessGhost([active], AS_OF).status).toBe('official-listing-only');
    expect(assessGhost([{ ...active, applicationStatus: 'open' }], AS_OF).status).toBe('official-open');
    expect(assessGhost([{ ...active, applicationStatus: 'closed' }], AS_OF).status).toBe('official-closed');
    expect(assessGhost([{ ...active, official: false, applicationStatus: 'open' }], AS_OF).status).toBe('unverified-active');
  });

  it('distinguishes verified official absence from failed checks and newer third-party sightings', () => {
    const inactive = obs(posting, 15, { status: 'closed', applicationStatus: 'unknown' });
    const syndication = obs(posting, 16, { official: false, sourceId: 'syndicator' });
    const absent = assessGhost([syndication, inactive, active], AS_OF);
    expect(absent.status).toBe('official-absent');
    expect(absent.latestOfficialCheckAt).toBe('2026-06-15T00:00:00.000Z');
    const inaccessible = assessGhost([active, inactive, obs(posting, 17, { status: 'unavailable' })], AS_OF);
    expect(inaccessible.status).toBe('unknown');
    expect(inaccessible.explanation).toContain('could not be checked');
    expect(inaccessible.evidence.map(({ listingStatus }) => listingStatus)).toEqual(['active', 'closed', 'unavailable']);
    expect(assessGhost([{ ...inactive, official: false }], AS_OF).status).toBe('unknown');
    expect(assessGhost([active, obs(posting, 17, { status: 'unverified' })], AS_OF).status).toBe('unknown');
  });

  it('surfaces conflicting same-time official checks', () => {
    const open = { ...active, applicationStatus: 'open' as const };
    const missing = obs(posting, 10, { status: 'closed', sourceId: 'official-board-alternate' });
    const assessment = assessGhost([open, missing], AS_OF);
    expect(assessment.status).toBe('conflicting-official-evidence');
    expect(assessment.evidence).toHaveLength(2);
  });

  it('shows a deadline as date-based expiry and excludes checks after the assessment timestamp', () => {
    const dated = job('one', { official: true, validThrough: '2026-06-13' });
    const assessment = assessGhost([
      obs(dated, 12, { applicationStatus: 'open' }),
      obs(dated, 22, { status: 'closed' }),
    ], AS_OF);
    expect(assessment.status).toBe('expired');
    expect(assessment.explanation).toContain('date-based');
    expect(assessment.evidence).toHaveLength(1);
    expect(assessment.evidence[0].applicationStatus).toBe('open');
  });

  it('separates first observation from stated publication and excludes cross-source copies from date advances', () => {
    const vendor = obs(job('one', { postedAt: '2026-06-09' }), 11, { sourceId: 'syndicator' });
    const repeat = obs(posting, 12);
    const noisyHistory = [repeat, vendor, active, active];
    const base = assessGhost(noisyHistory, AS_OF);
    expect(base.firstObservedAt).toBe('2026-06-10T00:00:00.000Z');
    expect(base.earliestReportedPublication).toBe('2026-05-01');
    expect(base.publicationAdvances).toEqual([]);
    expect(base.evidence).toHaveLength(3);

    const redated = job('one', { official: true, postedAt: '2026-06-14' });
    const final = assessGhost([
      ...noisyHistory,
      obs(redated, 15),
      obs(redated, 16, { sourceId: 'syndicator' }),
      obs(posting, 17),
      obs(redated, 18),
      obs(job('one', { postedAt: '2026-06-30' }), 19),
    ], AS_OF);
    expect(final.publicationAdvances).toEqual(['2026-06-14']);
    expect(final.limitation).toContain('cannot establish whether an employer intends to hire');
  });

  it('does not invent evidence when there is no history', () => {
    expect(assessGhost([], AS_OF)).toMatchObject({
      jobId: null, status: 'unknown', firstObservedAt: null, latestOfficialCheckAt: null, evidence: [],
    });
  });

  it('distinguishes publishers collected by the same discovery feed', () => {
    const one = job('shared', { url: 'https://publisher-a.example/jobs/5', postedAt: '2026-06-05' });
    const copy = job('shared', { url: 'https://publisher-b.example/jobs/5', postedAt: '2026-06-17' });
    const assessment = assessGhost([
      obs(one, 10, { sourceId: 'web-publisher' }),
      obs(copy, 18, { sourceId: 'web-publisher' }),
    ], AS_OF);
    expect(assessment.sources).toHaveLength(2);
    expect(assessment.publicationAdvances).toEqual([]);
  });
});
