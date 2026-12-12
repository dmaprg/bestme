import { useEffect, useId, useState } from 'react';
import type { Job } from '../../../../core/jobs';
import type {
  GhostAssessment, GhostStatus, MarketReport, ReportWindow, SalaryBand, SkillTrend,
} from '../../../../core/insights';
import './insights.css';

type ArchiveEntry = { job: Job; observedAt: string; score?: number };

export type InsightsScreenProps = {
  api: {
    getReports(): Promise<MarketReport[]>;
    refreshReport(): Promise<MarketReport>;
    getGhost(jobId: string): Promise<GhostAssessment>;
    listArchive(): Promise<ArchiveEntry[]>;
  };
};

const GHOST_LABELS: Record<GhostStatus, string> = {
  'official-open': 'Applications open at official check',
  'official-closed': 'Applications closed at official check',
  'official-absent': 'Absent from official board at check',
  'official-listing-only': 'Official listing; applications unverified',
  'conflicting-official-evidence': 'Official checks conflict',
  'unverified-active': 'Listing found on an unofficial source',
  expired: 'Listing expiry indicated',
  unknown: 'Status unknown',
};

const when = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const signed = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1, signDisplay: 'exceptZero' });
const money = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
const dateTime = (iso: string) => when.format(new Date(iso));

function sortedSnapshots(reports: MarketReport[]): MarketReport[] {
  return [...new Map(reports.map((report) => [report.asOf, report])).values()]
    .sort((a, b) => Date.parse(b.asOf) - Date.parse(a.asOf));
}

function SampleSummary({ title, window }: { title: string; window: ReportWindow }) {
  return (
    <div className="bestme-insights__sample">
      <h4>{title}</h4>
      <p className="bestme-insights__muted">After {dateTime(window.startExclusive)} through {dateTime(window.endInclusive)}</p>
      <p>{window.observedJobs} distinct checked · {window.activeJobs} active in the sample</p>
      {window.newlyObservedJobs !== undefined && <p>{window.newlyObservedJobs} first seen in this window</p>}
      <p>{window.salaryDisclosedJobs} of {window.activeJobs} active listings disclosed pay · {window.skillDataJobs} with skill data</p>
      {window.countries.length > 0 && (
        <p>Active by reported country: {window.countries.map(({ country, activeJobs }) => (
          `${country === 'unknown' ? 'unknown' : country} ${activeJobs}`
        )).join(' · ')}</p>
      )}
      {window.sources.length > 0 ? (
        <details>
          <summary>{window.sources.length} sources represented</summary>
          <ul>
            {window.sources.map((source) => (
              <li key={source.sourceId}>{source.sourceId}: {source.observedJobs} checked, {source.activeJobs} active</li>
            ))}
          </ul>
          <p className="bestme-insights__muted">A listing can appear in more than one source count. Sources without archived observations are not represented.</p>
        </details>
      ) : <p>No source observations in this window.</p>}
    </div>
  );
}

function salaryLabel(sample: SalaryBand['current']): string {
  if (!sample.jobs) return 'None disclosed';
  return sample.medianMin === null || sample.medianMax === null
    ? `${sample.jobs} disclosed; too few to summarize`
    : `${money.format(sample.medianMin)}–${money.format(sample.medianMax)} (${sample.jobs} disclosed)`;
}

function skillLabel(sample: SkillTrend['current']): string {
  const count = `${sample.jobs} of ${sample.sampleSize}`;
  return sample.percentage === null ? count : `${number.format(sample.percentage)}% (${count})`;
}

function Report({ report }: { report: MarketReport }) {
  const salaryBands = [...report.salaryBands, ...(report.regionalSalaryBands ?? [])];
  return (
    <>
      <p>Two adjacent {report.windowDays}-day windows. These figures describe BestMe’s sampled listings, including those with low or no match score. They do not measure the wider job market.</p>
      <p className="bestme-insights__muted">Each listing is counted once per window. Active counts use the latest recorded status in that window; pay and skills use that record.</p>
      <div className="bestme-insights__windows">
        <SampleSummary title="Current window" window={report.current} />
        <SampleSummary title="Previous window" window={report.previous} />
      </div>
      <h4>Disclosed salary ranges</h4>
      <p className="bestme-insights__muted">
        Endpoints are medians of disclosed lower and upper bounds. Each region, currency and pay period needs at least {report.minimumSampleSize} disclosures. No currency or pay-period conversions.
      </p>
      {salaryBands.length === 0 ? <p>No usable salary ranges were disclosed in these windows.</p> : (
        <div className="bestme-insights__scroll">
          <table aria-label="Disclosed salary ranges">
            <thead><tr><th scope="col">Region, currency and pay period</th><th scope="col">Current</th><th scope="col">Previous</th></tr></thead>
            <tbody>{salaryBands.map((band) => (
              <tr key={`${band.region ?? ''}:${band.currency}:${band.unit}`}>
                <th scope="row">{band.region ?? 'All sampled regions'} · {band.currency} per {band.unit}</th>
                <td>{salaryLabel(band.current)}</td>
                <td>{salaryLabel(band.previous)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      <h4>Skill prevalence</h4>
      <p className="bestme-insights__muted">
        Share of distinct active listings with usable skill data that mention each skill. Counts include explicit skills and recognized technology names in the description; a mention need not be a requirement.
      </p>
      {report.skillComparison === 'small-sample' && <p>Changes need at least {report.minimumSampleSize} listings with skill data in each window.</p>}
      {report.skillComparison === 'different-sources' && <p>Changes are withheld because the windows do not have the same known sources contributing skill data.</p>}
      {report.skills.length === 0 ? <p>No usable skill data in these windows yet.</p> : (
        <div className="bestme-insights__scroll">
          <table aria-label="Skill prevalence in current and previous sample windows">
            <thead><tr><th scope="col">Skill</th><th scope="col">Current</th><th scope="col">Previous</th><th scope="col">Change</th></tr></thead>
            <tbody>{report.skills.map((skill) => (
              <tr key={skill.skill}>
                <th scope="row">{skill.skill}</th>
                <td>{skillLabel(skill.current)}</td>
                <td>{skillLabel(skill.previous)}</td>
                <td>{skill.changePercentagePoints === null ? '—' : `${signed.format(skill.changePercentagePoints)} pp`}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </>
  );
}

function GhostDetails({ assessment }: { assessment: GhostAssessment }) {
  const signals = {
    'repeated-posting': 'Repeated changes: verify the role before relying on this listing.',
    'verify-current-status': 'Verify the current status with the employer.',
    'no-warning-observed': 'No repeat-posting warning in the checks so far; hiring intent is unknown.',
    'insufficient-evidence': 'Not enough evidence for a ghost-job signal.'
  };
  return (
    <div>
      <h4>{GHOST_LABELS[assessment.status]}</h4>
      <p>{assessment.explanation}</p>
      <p><strong>{signals[assessment.reviewSignal]}</strong></p>
      <dl className="bestme-insights__facts">
        <div><dt>First recorded check</dt><dd>{assessment.firstObservedAt ? dateTime(assessment.firstObservedAt) : 'Not recorded'}</dd></div>
        <div><dt>Last recorded check</dt><dd>{assessment.lastObservedAt ? dateTime(assessment.lastObservedAt) : 'Not recorded'}</dd></div>
        <div><dt>Latest official check</dt><dd>{assessment.latestOfficialCheckAt ? dateTime(assessment.latestOfficialCheckAt) : 'Not recorded'}</dd></div>
        <div><dt>Earliest stated publication date</dt><dd>{assessment.earliestReportedPublication ?? 'Not reported'}</dd></div>
      </dl>
      {assessment.publicationAdvances.length > 0 ? (
        <p>Newer publication dates appeared on subsequent checks of the same source: {assessment.publicationAdvances.join(', ')}. These may be reposts or date corrections.</p>
      ) : assessment.evidence.length > 0 && <p>No later publication-date changes were recorded on repeat checks of the same source.</p>}
      {assessment.officialReappearances.length > 0 && <p>
        Returned to the same official source after a recorded removal: {assessment.officialReappearances.map(dateTime).join(', ')}.
      </p>}
      <p className="bestme-insights__muted">{assessment.limitation}</p>
      {assessment.evidence.length > 0 ? (
        <details open>
          <summary>Evidence timeline ({assessment.evidence.length} checks across {assessment.sources.length} sources)</summary>
          <ol className="bestme-insights__timeline">
            {[...assessment.evidence].reverse().map((event, index) => (
              <li key={`${event.observedAt}:${event.sourceId}:${index}`}>
                <time dateTime={event.observedAt}>{dateTime(event.observedAt)}</time>
                {' · '}{event.sourceId}{event.publisher && ` · ${event.publisher}`} ({event.official ? 'official' : 'unofficial'})
                <p>{event.explanation}</p>
                {(event.publishedOn || event.validThrough) && (
                  <p className="bestme-insights__muted">
                    {[event.publishedOn && `Stated publication: ${event.publishedOn}`, event.validThrough && `Recorded deadline: ${event.validThrough}`]
                      .filter(Boolean).join(' · ')}
                  </p>
                )}
              </li>
            ))}
          </ol>
        </details>
      ) : <p>No archived checks for this listing yet.</p>}
    </div>
  );
}

export function InsightsScreen({ api }: InsightsScreenProps) {
  const id = useId();
  const [reports, setReports] = useState<MarketReport[]>();
  const [archive, setArchive] = useState<ArchiveEntry[]>();
  const [reportError, setReportError] = useState('');
  const [archiveError, setArchiveError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [snapshot, setSnapshot] = useState('');
  const [jobId, setJobId] = useState('');
  const [ghostResult, setGhostResult] = useState<{ jobId: string; assessment?: GhostAssessment; error?: string }>();

  useEffect(() => {
    let current = true;
    api.getReports().then(
      (data) => { if (current) { setReports(sortedSnapshots(data)); setReportError(''); } },
      () => { if (current) setReportError('Could not load saved snapshots.'); },
    );
    api.listArchive().then(
      (data) => { if (current) { setArchive([...new Map(data.map((entry) => [entry.job.id, entry])).values()]); setArchiveError(''); } },
      () => { if (current) setArchiveError('Could not load the job archive.'); },
    );
    return () => { current = false; };
  }, [api]);

  useEffect(() => {
    if (!jobId) return;
    let current = true;
    api.getGhost(jobId).then(
      (assessment) => { if (current) setGhostResult({ jobId, assessment }); },
      () => { if (current) setGhostResult({ jobId, error: 'Could not load listing evidence.' }); },
    );
    return () => { current = false; };
  }, [api, jobId]);

  async function refresh() {
    setRefreshing(true);
    setReportError('');
    try {
      const report = await api.refreshReport();
      setReports((existing) => sortedSnapshots([...(existing ?? []), report]));
      setSnapshot(report.asOf);
    } catch {
      setReportError('Could not generate an updated snapshot.');
    } finally {
      setRefreshing(false);
    }
  }

  const selectedReport = (snapshot ? reports?.find((report) => report.asOf === snapshot) : undefined) ?? reports?.[0];
  const selectedEvidence = ghostResult?.jobId === jobId ? ghostResult : undefined;

  return (
    <section className="bestme-insights" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>Insights</h2>
      <section className="bestme-insights__card" aria-labelledby={`${id}-trends`}>
        <div className="bestme-insights__heading">
          <h3 id={`${id}-trends`}>Job trends snapshots</h3>
          <button type="button" disabled={refreshing || (!reports && !reportError)} onClick={() => void refresh()}>
            {refreshing ? 'Generating…' : 'Generate snapshot'}
          </button>
        </div>
        {reportError && <p role="alert">{reportError}</p>}
        {!reports && !reportError && !refreshing && <p role="status">Loading snapshots…</p>}
        {reports?.length === 0 && <p>No snapshots yet. Run job discovery to collect observations, then generate a snapshot or wait for the next scheduled one.</p>}
        {selectedReport && (
          <>
            <label htmlFor={`${id}-snapshot`}>Saved snapshot</label>
            <select id={`${id}-snapshot`} value={selectedReport.asOf} onChange={(event) => setSnapshot(event.target.value)}>
              {reports?.map((report) => <option key={report.asOf} value={report.asOf}>{dateTime(report.asOf)}</option>)}
            </select>
            {!selectedReport.current.observedJobs && (
              <p>No checks have been recorded in this snapshot’s current window. Run job discovery for new observations.</p>
            )}
            <Report report={selectedReport} />
          </>
        )}
      </section>
      <section className="bestme-insights__card" aria-labelledby={`${id}-ghost`}>
        <h3 id={`${id}-ghost`}>Ghost-listing signals</h3>
        <p>Review recorded listing and application checks for an archived job.</p>
        {archiveError && <p role="alert">{archiveError}</p>}
        {!archive && !archiveError && <p role="status">Loading job archive…</p>}
        {archive?.length === 0 && <p>No archived jobs yet. Run job discovery to start collecting listing history.</p>}
        {archive && archive.length > 0 && (
          <>
            <label htmlFor={`${id}-job`}>Archived job</label>
            <select id={`${id}-job`} value={jobId} onChange={(event) => { setGhostResult(undefined); setJobId(event.target.value); }}>
              <option value="">Select a job…</option>
              {archive.map(({ job }) => (
                <option key={job.id} value={job.id}>{job.title} — {job.company}{job.location ? ` (${job.location})` : ''}</option>
              ))}
            </select>
            {jobId && !selectedEvidence && <p role="status">Loading listing evidence…</p>}
            {selectedEvidence?.error && <p role="alert">{selectedEvidence.error}</p>}
            {selectedEvidence?.assessment && <GhostDetails assessment={selectedEvidence.assessment} />}
          </>
        )}
      </section>
    </section>
  );
}
