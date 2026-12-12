import type { Job } from '../jobs';

export type JobObservation = {
  job: Job;
  observedAt: string;
  status: 'active' | 'expired' | 'unavailable' | 'unverified' | 'closed';
  sourceId: string;
  official?: boolean;
  applicationStatus?: 'open' | 'closed' | 'unknown';
};

export const DAY_MS = 86_400_000;

export type TimedObservation = {
  observation: JobObservation;
  time: number;
  sourceId: string;
  official: boolean;
};

export function timeOf(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : undefined;
}

export function asOfTime(value: string): number {
  const time = timeOf(value);
  if (time === undefined) throw new RangeError('asOf must be a valid date or timestamp');
  return time;
}

export function deadlineOf(value: string | undefined): number | undefined {
  const time = timeOf(value);
  if (time === undefined) return undefined;
  return /^\d{4}-\d{2}-\d{2}$/.test(value ?? '') ? time + DAY_MS - 1 : time;
}

export function timedObservations(observations: JobObservation[], end: number): TimedObservation[] {
  const result: TimedObservation[] = [];
  for (const observation of observations) {
    const time = timeOf(observation.observedAt);
    if (time !== undefined && time <= end) {
      result.push({
        observation,
        time,
        sourceId: observation.sourceId.trim() || '(unknown source)',
        official: observation.official ?? observation.job.official ?? false,
      });
    }
  }
  return result.sort((a, b) => a.time - b.time);
}

function normalized(value: string | undefined): string {
  return value?.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase() ?? '';
}

function canonicalUrl(value: string): string | undefined {
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol)) return undefined;
    for (const key of [...url.searchParams.keys()]) {
      if (/^(utm_.+|fbclid|gclid)$/i.test(key)) url.searchParams.delete(key);
    }
    url.searchParams.sort();
    return `${url.hostname.toLowerCase()}${url.port ? `:${url.port}` : ''}${url.pathname.replace(/\/+$/, '')}${url.search}${url.hash}`;
  } catch {
    return undefined;
  }
}

function identifiers(job: Job): string[] {
  const keys: string[] = [];
  if (job.id.trim()) keys.push(`id:${job.id.trim()}`);
  const url = canonicalUrl(job.url);
  if (url) keys.push(`url:${url}`);
  const company = normalized(job.company);
  const requisition = normalized(job.requisitionId);
  if (company && requisition) keys.push(`req:${JSON.stringify([company, requisition])}`);
  return keys;
}

// Exact aliases can bridge different sources; title/company similarity is not enough.
export function groupObservations(observations: TimedObservation[]): TimedObservation[][] {
  const parents = observations.map((_, i) => i);
  function root(index: number): number {
    while (parents[index] !== index) {
      parents[index] = parents[parents[index]];
      index = parents[index];
    }
    return index;
  }
  const owners = new Map<string, number>();
  observations.forEach(({ observation }, index) => {
    for (const key of identifiers(observation.job)) {
      const owner = owners.get(key);
      if (owner === undefined) owners.set(key, index);
      else parents[root(index)] = root(owner);
    }
  });
  const groups = new Map<number, TimedObservation[]>();
  observations.forEach((value, index) => {
    const key = root(index);
    const values = groups.get(key);
    if (values) values.push(value);
    else groups.set(key, [value]);
  });
  return [...groups.values()];
}

const statePriority: Record<JobObservation['status'], number> = {
  unverified: 0,
  active: 1,
  expired: 2,
  unavailable: 3,
  closed: 4,
};

export function compareRecency(a: TimedObservation, b: TimedObservation): number {
  const priority = ({ observation }: TimedObservation) => (
    observation.applicationStatus === 'closed' ? statePriority.closed : statePriority[observation.status]
  );
  return a.time - b.time
    || Number(a.official) - Number(b.official)
    || priority(a) - priority(b)
    || Number(a.observation.applicationStatus === 'open') - Number(b.observation.applicationStatus === 'open')
    || a.sourceId.localeCompare(b.sourceId);
}

export function latestOf(observations: TimedObservation[]): TimedObservation | undefined {
  return observations.reduce<TimedObservation | undefined>(
    (latest, next) => !latest || compareRecency(next, latest) >= 0 ? next : latest,
    undefined,
  );
}
