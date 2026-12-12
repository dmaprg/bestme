import type { Job } from '../jobs';
import { advertisedPay, observedSkills } from '../market-data';
import {
  DAY_MS, asOfTime, deadlineOf, groupObservations, latestOf, timedObservations,
  type JobObservation, type TimedObservation,
} from './observations';

type Salary = NonNullable<Job['salary']>;
export type SourceCoverage = { sourceId: string; observedJobs: number; activeJobs: number };
export type ReportWindow = {
  startExclusive: string;
  endInclusive: string;
  observedJobs: number;
  newlyObservedJobs?: number;
  activeJobs: number;
  salaryDisclosedJobs: number;
  skillDataJobs: number;
  sources: SourceCoverage[];
  countries: { country: NonNullable<Job['country']> | 'unknown'; activeJobs: number }[];
};
export type SalaryBand = {
  currency: Salary['currency'];
  unit: Salary['unit'];
  region?: string;
  current: SalarySample;
  previous: SalarySample;
};
type SalarySample = { jobs: number; medianMin: number | null; medianMax: number | null };
export type SkillTrend = {
  skill: string;
  current: SkillSample;
  previous: SkillSample;
  changePercentagePoints: number | null;
};
type SkillSample = { jobs: number; sampleSize: number; percentage: number | null };

export type MarketReport = {
  asOf: string;
  windowDays: number;
  minimumSampleSize: number;
  current: ReportWindow;
  previous: ReportWindow;
  salaryBands: SalaryBand[];
  regionalSalaryBands?: SalaryBand[];
  skills: SkillTrend[];
  skillComparison: 'available' | 'small-sample' | 'different-sources';
};

const MINIMUM_SAMPLE_SIZE = 5;
const DEFAULT_WINDOW_DAYS = 30;

function isActive(record: TimedObservation, end: number): boolean {
  const { status, applicationStatus, job } = record.observation;
  if (status !== 'active' || applicationStatus === 'closed') return false;
  const deadline = deadlineOf(job.validThrough);
  return deadline === undefined || deadline >= end
    || (applicationStatus === 'open' && record.time >= deadline);
}

function salaryOf(job: Job): Salary | undefined {
  const salary = advertisedPay(job);
  return salary && Number.isFinite(salary.min) && Number.isFinite(salary.max)
    && salary.min >= 0 && salary.min <= salary.max ? salary : undefined;
}

function skillsOf(job: Job): Map<string, string> {
  const skills = new Map<string, string>();
  for (const raw of observedSkills(job)) {
    const label = raw.normalize('NFKC').trim().replace(/\s+/g, ' ');
    const key = label.toLowerCase();
    if (key && !skills.has(key)) skills.set(key, label);
  }
  return skills;
}

type Sample = {
  window: ReportWindow;
  salary: Map<string, Salary[]>;
  skills: Map<string, { label: string; jobs: number }>;
  skillSources: Set<string>;
};

function sample(observations: TimedObservation[], start: number, end: number): Sample {
  const sources = new Map<string, SourceCoverage>();
  const countries = new Map<NonNullable<Job['country']> | 'unknown', number>();
  const salary = new Map<string, Salary[]>();
  const skills = new Map<string, { label: string; jobs: number }>();
  const skillSources = new Set<string>();
  let observedJobs = 0;
  let newlyObservedJobs = 0;
  let activeJobs = 0;
  let salaryDisclosedJobs = 0;
  let skillDataJobs = 0;

  // Earlier observations can establish aliases, but future observations cannot
  // change what was known at the end of this window.
  for (const group of groupObservations(observations.filter(({ time }) => time <= end))) {
    // Pasted text and manual URL assessments are not part of the observed market sample.
    const sampledRecords = group.filter(({ sourceId }) => sourceId !== 'manual');
    const windowRecords = sampledRecords.filter(({ time }) => time > start);
    const latest = latestOf(windowRecords);
    if (!latest) continue;

    observedJobs++;
    if (sampledRecords.every(({ time }) => time > start)
      && windowRecords.some(({ observation }) => observation.status === 'active' || observation.status === 'expired')) newlyObservedJobs++;
    const active = isActive(latest, end);
    const bySource = new Map<string, TimedObservation[]>();
    for (const record of windowRecords) {
      const sourceRecords = bySource.get(record.sourceId);
      if (sourceRecords) sourceRecords.push(record);
      else bySource.set(record.sourceId, [record]);
    }
    for (const [sourceId, records] of bySource) {
      const coverage = sources.get(sourceId) ?? { sourceId, observedJobs: 0, activeJobs: 0 };
      coverage.observedJobs++;
      const sourceLatest = latestOf(records);
      if (active && sourceLatest && isActive(sourceLatest, end)) coverage.activeJobs++;
      sources.set(sourceId, coverage);
    }
    if (!active) continue;

    activeJobs++;
    const { job } = latest.observation;
    const country = job.country ?? 'unknown';
    countries.set(country, (countries.get(country) ?? 0) + 1);
    const disclosed = salaryOf(job);
    if (disclosed) {
      salaryDisclosedJobs++;
      const location = job.location.trim().replace(/\s+/g, ' ');
      const region = job.country && location && location.length <= 90 && !/[;|/]/.test(location)
        ? `${location} (${job.country})` : undefined;
      const keys = [JSON.stringify([disclosed.currency, disclosed.unit, ''])];
      if (region) keys.push(JSON.stringify([disclosed.currency, disclosed.unit, region]));
      for (const key of keys) {
        const values = salary.get(key);
        if (values) values.push(disclosed);
        else salary.set(key, [disclosed]);
      }
    }
    const listedSkills = skillsOf(job);
    if (!listedSkills.size) continue;
    skillDataJobs++;
    skillSources.add(latest.sourceId);
    for (const [key, label] of listedSkills) {
      const entry = skills.get(key) ?? { label, jobs: 0 };
      entry.jobs++;
      skills.set(key, entry);
    }
  }

  return {
    window: {
      startExclusive: new Date(start).toISOString(),
      endInclusive: new Date(end).toISOString(),
      observedJobs, newlyObservedJobs, activeJobs, salaryDisclosedJobs, skillDataJobs,
      sources: [...sources.values()].sort((a, b) => a.sourceId.localeCompare(b.sourceId)),
      countries: [...countries].sort(([a], [b]) => a.localeCompare(b))
        .map(([country, count]) => ({ country, activeJobs: count })),
    },
    salary, skills, skillSources,
  };
}

function median(values: number[]): number {
  const sorted = values.sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : sorted[middle - 1] / 2 + sorted[middle] / 2;
}

function salarySample(values: Salary[]): SalarySample {
  return values.length >= MINIMUM_SAMPLE_SIZE
    ? { jobs: values.length, medianMin: median(values.map((s) => s.min)), medianMax: median(values.map((s) => s.max)) }
    : { jobs: values.length, medianMin: null, medianMax: null };
}

function skillSample(jobs: number, sampleSize: number): SkillSample {
  return {
    jobs,
    sampleSize,
    percentage: sampleSize >= MINIMUM_SAMPLE_SIZE ? 100 * (jobs / sampleSize) : null,
  };
}

/**
 * Compare adjacent observation windows. These are counts and summaries of
 * sampled listings only, not a census or a forecast of the labor market.
 */
export function buildReport(
  observations: JobObservation[],
  asOf: string,
  windowDays = DEFAULT_WINDOW_DAYS,
): MarketReport {
  const end = asOfTime(asOf);
  const span = windowDays * DAY_MS;
  if (!Number.isSafeInteger(windowDays) || windowDays < 1 || !Number.isFinite(new Date(end - 2 * span).getTime())) {
    throw new RangeError('windowDays must be a positive whole number within the date range');
  }
  const timed = timedObservations(observations, end);
  const current = sample(timed, end - span, end);
  const previous = sample(timed, end - 2 * span, end - span);
  const salaryKeys = new Set([...current.salary.keys(), ...previous.salary.keys()]);
  const salaryBands = [...salaryKeys].sort().map((key): SalaryBand => {
    const currentValues = current.salary.get(key) ?? [];
    const previousValues = previous.salary.get(key) ?? [];
    const [currency, unit, region] = JSON.parse(key) as [Salary['currency'], Salary['unit'], string];
    return { currency, unit, ...(region ? { region } : {}),
      current: salarySample(currentValues), previous: salarySample(previousValues) };
  });
  const comparableSources = current.skillSources.size === previous.skillSources.size
    && [...current.skillSources].every((source) => previous.skillSources.has(source))
    && !current.skillSources.has('(unknown source)');
  const skillComparison = Math.min(current.window.skillDataJobs, previous.window.skillDataJobs) < MINIMUM_SAMPLE_SIZE
    ? 'small-sample' : comparableSources ? 'available' : 'different-sources';
  const skillKeys = new Set([...current.skills.keys(), ...previous.skills.keys()]);
  const skills = [...skillKeys].map((key): SkillTrend => {
    const currentSkill = current.skills.get(key);
    const previousSkill = previous.skills.get(key);
    const currentSample = skillSample(currentSkill?.jobs ?? 0, current.window.skillDataJobs);
    const previousSample = skillSample(previousSkill?.jobs ?? 0, previous.window.skillDataJobs);
    return {
      skill: currentSkill?.label ?? previousSkill?.label ?? key,
      current: currentSample,
      previous: previousSample,
      changePercentagePoints: skillComparison === 'available' && currentSample.percentage !== null
        && previousSample.percentage !== null ? currentSample.percentage - previousSample.percentage : null,
    };
  }).sort((a, b) => b.current.jobs - a.current.jobs || b.previous.jobs - a.previous.jobs || a.skill.localeCompare(b.skill));

  return {
    asOf: new Date(end).toISOString(),
    windowDays, minimumSampleSize: MINIMUM_SAMPLE_SIZE,
    current: current.window, previous: previous.window,
    salaryBands: salaryBands.filter(band => !band.region),
    regionalSalaryBands: salaryBands.filter(band => band.region),
    skills, skillComparison,
  };
}
