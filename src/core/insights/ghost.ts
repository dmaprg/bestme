import {
  DAY_MS, asOfTime, compareRecency, deadlineOf, groupObservations, latestOf, timeOf, timedObservations,
  type JobObservation, type TimedObservation,
} from './observations';

export type GhostStatus = 'official-open' | 'official-closed' | 'official-absent'
  | 'official-listing-only' | 'conflicting-official-evidence' | 'unverified-active' | 'expired' | 'unknown';

export type GhostEvidence = {
  observedAt: string;
  sourceId: string;
  publisher: string | null;
  official: boolean;
  listingStatus: JobObservation['status'];
  applicationStatus: NonNullable<JobObservation['applicationStatus']>;
  publishedOn: string | null;
  validThrough: string | null;
  explanation: string;
};

export type GhostAssessment = {
  asOf: string;
  jobId: string | null;
  status: GhostStatus;
  explanation: string;
  firstObservedAt: string | null;
  lastObservedAt: string | null;
  latestOfficialCheckAt: string | null;
  earliestReportedPublication: string | null;
  publicationAdvances: string[];
  officialReappearances: string[];
  reviewSignal: 'repeated-posting' | 'verify-current-status' | 'no-warning-observed' | 'insufficient-evidence';
  sources: string[];
  evidence: GhostEvidence[];
  limitation: string;
};

const LIMITATION = 'Listing and application checks cannot establish whether an employer intends to hire. Repeated checks or copies on different sources do not establish reposting.';
const EXPLANATIONS: Record<GhostStatus, string> = {
  'official-open': 'At the latest official check, applications were reported open.',
  'official-closed': 'At the latest official check, applications were reported closed.',
  'official-absent': 'The official recruitment page or ATS no longer returned the previously listed posting.',
  'official-listing-only': 'The posting appeared on the official source; whether it accepted applications was not verified.',
  'conflicting-official-evidence': 'Official checks recorded incompatible application or listing states at the same time.',
  'unverified-active': 'A non-official source showed the posting; official availability and applications were not verified.',
  expired: 'The available record indicates that the listing expired. This does not verify its current application state.',
  unknown: 'There is no conclusive check of the listing or application status.',
};

function reportedDate(record: TimedObservation): string | null {
  const { status, job } = record.observation;
  if (status !== 'active' && status !== 'expired') return null;
  const published = timeOf(job.postedAt);
  const observedDay = Math.floor(record.time / DAY_MS);
  if (published === undefined || Math.floor(published / DAY_MS) > observedDay) return null;
  return new Date(published).toISOString().slice(0, 10);
}

function statusOf(record: TimedObservation): GhostStatus {
  const { status, applicationStatus } = record.observation;
  if (status === 'unavailable' || status === 'unverified') return 'unknown';
  if (record.official) {
    if (applicationStatus === 'closed') return 'official-closed';
    // The archive uses closed + unknown application status when a successful
    // official-board reconciliation did not find a previously seen listing.
    if (status === 'closed') return 'official-absent';
    if (status === 'active') return applicationStatus === 'open' ? 'official-open' : 'official-listing-only';
  }
  if (status === 'expired') return 'expired';
  if (status === 'active' && applicationStatus !== 'closed') return 'unverified-active';
  return 'unknown';
}

function evidenceFor(record: TimedObservation): GhostEvidence {
  const { status, applicationStatus, job } = record.observation;
  let publisher: string | null = null;
  try { publisher = new URL(job.url).hostname.toLowerCase() || null; } catch { /* No publisher identity. */ }
  const explanation = status === 'unavailable'
    ? 'The source could not be checked; this is not evidence that the posting was removed.'
    : status === 'unverified'
      ? 'This observation did not establish the listing or application status.'
      : EXPLANATIONS[statusOf(record)];
  return {
    observedAt: new Date(record.time).toISOString(),
    sourceId: record.sourceId,
    publisher,
    official: record.official,
    listingStatus: status,
    applicationStatus: applicationStatus ?? 'unknown',
    publishedOn: reportedDate(record),
    validThrough: deadlineOf(job.validThrough) === undefined ? null : job.validThrough ?? null,
    explanation,
  };
}

function publicationAdvances(evidence: GhostEvidence[]): string[] {
  // Compare only successive checks at the same source. Syndication can change
  // the displayed date; disagreement among simultaneous checks is ambiguous.
  const sources = new Map<string, Map<string, Set<string>>>();
  for (const event of evidence) {
    if (event.listingStatus !== 'active' || !event.publishedOn || !event.publisher || event.sourceId === '(unknown source)') continue;
    // Broad discovery feeds can carry copies from multiple publishers.
    const source = JSON.stringify([event.sourceId, event.publisher]);
    const times = sources.get(source) ?? new Map<string, Set<string>>();
    const dates = times.get(event.observedAt) ?? new Set<string>();
    dates.add(event.publishedOn);
    times.set(event.observedAt, dates);
    sources.set(source, times);
  }
  const advances = new Set<string>();
  for (const times of sources.values()) {
    let mostRecentPublication: string | undefined;
    for (const [, dates] of [...times].sort(([a], [b]) => a.localeCompare(b))) {
      if (dates.size !== 1) continue;
      const date = [...dates][0];
      if (mostRecentPublication === undefined) mostRecentPublication = date;
      else if (date > mostRecentPublication) {
        advances.add(date);
        mostRecentPublication = date;
      }
    }
  }
  return [...advances].sort();
}

function conflictingOfficialChecks(records: TimedObservation[], time: number): boolean {
  const states = new Set(records.filter((record) => record.time === time).map(statusOf));
  return (states.has('official-open') && states.has('official-closed'))
    || (states.has('official-absent') && (states.has('official-open') || states.has('official-listing-only')));
}

function reappearances(history: TimedObservation[]): string[] {
  const states = new Map<string, { time: number; status: 'active' | 'closed' }>();
  const dates = new Set<string>();
  for (const { time, sourceId, observation, official } of history) {
    if (!official || !['active', 'closed'].includes(observation.status)) continue;
    const status = observation.status as 'active' | 'closed';
    const before = states.get(sourceId);
    if (before && before.time < time && before.status === 'closed' && status === 'active') {
      dates.add(new Date(time).toISOString());
    }
    if (!before || before.time < time) states.set(sourceId, { time, status });
  }
  return [...dates].sort();
}

export function assessGhost(observations: JobObservation[], asOf: string): GhostAssessment {
  const end = asOfTime(asOf);
  const timed = timedObservations(observations, end);
  const latest = latestOf(timed);
  // This is a per-job history. A stray observation for another job cannot
  // constitute a repost of the assessed listing.
  const history = latest ? groupObservations(timed).find((group) => group.includes(latest)) ?? [] : [];
  const official = history.filter((record) => record.official);
  const latestOfficial = latestOf(official);
  const reference = latestOfficial ?? latest;
  let status: GhostStatus = reference ? statusOf(reference) : 'unknown';
  let inferredExpiry = false;
  if (latestOfficial && conflictingOfficialChecks(official, latestOfficial.time)) {
    status = 'conflicting-official-evidence';
  } else if (reference && ['official-open', 'official-listing-only', 'unverified-active'].includes(status)) {
    const deadline = deadlineOf(reference.observation.job.validThrough);
    if (deadline !== undefined && deadline < end
      && (reference.observation.applicationStatus !== 'open' || reference.time < deadline)) {
      status = 'expired';
      inferredExpiry = true;
    }
  }

  const unique = new Map<string, GhostEvidence>();
  for (const record of [...history].sort(compareRecency)) {
    const evidence = evidenceFor(record);
    unique.set(JSON.stringify(evidence), evidence);
  }
  const evidence = [...unique.values()];
  const publications = evidence.flatMap((event) => event.publishedOn ? [event.publishedOn] : []).sort();
  const advances = publicationAdvances(evidence);
  const officialReappearances = reappearances(history);
  const repeatDays = new Set([...advances, ...officialReappearances.map(value => value.slice(0, 10))]);
  const reviewSignal = repeatDays.size >= 2 ? 'repeated-posting'
    : repeatDays.size || ['official-absent', 'official-closed', 'expired', 'conflicting-official-evidence'].includes(status)
      ? 'verify-current-status' : status === 'official-open' || status === 'official-listing-only'
        ? 'no-warning-observed' : 'insufficient-evidence';
  return {
    asOf: new Date(end).toISOString(),
    jobId: latest?.observation.job.id ?? null,
    status,
    explanation: inferredExpiry
      ? 'The recorded listing deadline has passed. This is date-based evidence, not a new verification of removal or applications.'
      : status === 'unknown' && reference ? evidenceFor(reference).explanation : EXPLANATIONS[status],
    firstObservedAt: evidence[0]?.observedAt ?? null,
    lastObservedAt: latest ? new Date(latest.time).toISOString() : null,
    latestOfficialCheckAt: latestOfficial ? new Date(latestOfficial.time).toISOString() : null,
    earliestReportedPublication: publications[0] ?? null,
    publicationAdvances: advances,
    officialReappearances, reviewSignal,
    sources: [...new Set(evidence.map(({ sourceId, publisher }) => publisher ? `${sourceId} · ${publisher}` : sourceId))].sort(),
    evidence,
    limitation: LIMITATION,
  };
}
