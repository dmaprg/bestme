import { useLanguage } from '../../i18n'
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
  const { t } = useLanguage()
  return (
    <div className="bestme-insights__sample">
      <h4>{title}</h4>
      <p className="bestme-insights__muted">{t("After")} {dateTime(window.startExclusive)} {t("through")} {dateTime(window.endInclusive)}</p>
      <p>{window.observedJobs} {t("distinct checked ·")} {window.activeJobs} {t("active in the sample")}</p>
      {window.newlyObservedJobs !== undefined && <p>{window.newlyObservedJobs} {t("first seen in this window")}</p>}
      <p>{window.salaryDisclosedJobs} / {window.activeJobs} {t("active listings disclosed pay ·")} {window.skillDataJobs} {t("with skill data")}</p>
      {window.countries.length > 0 && (
        <p>{t("Active by reported country:")} {window.countries.map(({ country, activeJobs }) => (
          `${country === 'unknown' ? t('unknown') : country} ${activeJobs}`
        )).join(' · ')}</p>
      )}
      {window.sources.length > 0 ? (
        <details>
          <summary>{window.sources.length} {t("sources represented")}</summary>
          <ul>
            {window.sources.map((source) => (
              <li key={source.sourceId}>{source.sourceId}: {source.observedJobs} {t("checked,")} {source.activeJobs} {t('active')}</li>
            ))}
          </ul>
          <p className="bestme-insights__muted">{t("A listing can appear in more than one source count. Sources without archived observations are not represented.")}</p>
        </details>
      ) : <p>{t("No source observations in this window.")}</p>}
    </div>
  );
}

function salaryLabel(sample: SalaryBand['current'], t: (key: string) => string): string {
  if (!sample.jobs) return t('None disclosed');
  return sample.medianMin === null || sample.medianMax === null
    ? `${sample.jobs} ${t('disclosed; too few to summarize')}`
    : `${money.format(sample.medianMin)}–${money.format(sample.medianMax)} (${sample.jobs} ${t('disclosed')})`;
}

function skillLabel(sample: SkillTrend['current']): string {
  const count = `${sample.jobs} / ${sample.sampleSize}`;
  return sample.percentage === null ? count : `${number.format(sample.percentage)}% (${count})`;
}

function Report({ report }: { report: MarketReport }) {
  const { t } = useLanguage()
  const salaryBands = [...report.salaryBands, ...(report.regionalSalaryBands ?? [])];
  return (
    <>
      <p>{t("Two adjacent")} {report.windowDays}{t("-day windows. These figures describe BestMe’s sampled listings, including those with low or no match score. They do not measure the wider job market.")}</p>
      <p className="bestme-insights__muted">{t("Each listing is counted once per window. Active counts use the latest recorded status in that window; pay and skills use that record.")}</p>
      <div className="bestme-insights__windows">
        <SampleSummary title={t("Current window")} window={report.current} />
        <SampleSummary title={t("Previous window")} window={report.previous} />
      </div>
      <h4>{t("Disclosed salary ranges")}</h4>
      <p className="bestme-insights__muted">
        {t("Endpoints are medians of disclosed lower and upper bounds. Each region, currency and pay period needs at least")} {report.minimumSampleSize} {t("disclosures. No currency or pay-period conversions.")}
      </p>
      {salaryBands.length === 0 ? <p>{t("No usable salary ranges were disclosed in these windows.")}</p> : (
        <div className="bestme-insights__scroll">
          <table aria-label={t("Disclosed salary ranges")}>
            <thead><tr><th scope="col">{t("Region, currency and pay period")}</th><th scope="col">{t("Current")}</th><th scope="col">{t("Previous")}</th></tr></thead>
            <tbody>{salaryBands.map((band) => (
              <tr key={`${band.region ?? ''}:${band.currency}:${band.unit}`}>
                <th scope="row">{band.region ?? t("All sampled regions")} · {band.currency} / {t(band.unit)}</th>
                <td>{salaryLabel(band.current, t)}</td>
                <td>{salaryLabel(band.previous, t)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      <h4>{t("Skill prevalence")}</h4>
      <p className="bestme-insights__muted">
        {t("Share of distinct active listings with usable skill data that mention each skill. Counts include explicit skills and recognized technology names in the description; a mention need not be a requirement.")}
      </p>
      {report.skillComparison === 'small-sample' && <p>{t("Changes need at least")} {report.minimumSampleSize} {t("listings with skill data in each window.")}</p>}
      {report.skillComparison === 'different-sources' && <p>{t("Changes are withheld because the windows do not have the same known sources contributing skill data.")}</p>}
      {report.skills.length === 0 ? <p>{t("No usable skill data in these windows yet.")}</p> : (
        <div className="bestme-insights__scroll">
          <table aria-label={t("Skill prevalence in current and previous sample windows")}>
            <thead><tr><th scope="col">{t("Skill")}</th><th scope="col">{t("Current")}</th><th scope="col">{t("Previous")}</th><th scope="col">{t("Change")}</th></tr></thead>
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
  const { t } = useLanguage()
  const signals = {
    'repeated-posting': t("Repeated changes: verify the role before relying on this listing."),
    'verify-current-status': t("Verify the current status with the employer."),
    'no-warning-observed': t("No repeat-posting warning in the checks so far; hiring intent is unknown."),
    'insufficient-evidence': t("Not enough evidence for a ghost-job signal.")
  };
  return (
    <div>
      <h4>{t(GHOST_LABELS[assessment.status])}</h4>
      <p>{assessment.explanation}</p>
      <p><strong>{signals[assessment.reviewSignal]}</strong></p>
      <dl className="bestme-insights__facts">
        <div><dt>{t("First recorded check")}</dt><dd>{assessment.firstObservedAt ? dateTime(assessment.firstObservedAt) : t("Not recorded")}</dd></div>
        <div><dt>{t("Last recorded check")}</dt><dd>{assessment.lastObservedAt ? dateTime(assessment.lastObservedAt) : t("Not recorded")}</dd></div>
        <div><dt>{t("Latest official check")}</dt><dd>{assessment.latestOfficialCheckAt ? dateTime(assessment.latestOfficialCheckAt) : t("Not recorded")}</dd></div>
        <div><dt>{t("Earliest stated publication date")}</dt><dd>{assessment.earliestReportedPublication ?? t("Not reported")}</dd></div>
      </dl>
      {assessment.publicationAdvances.length > 0 ? (
        <p>{t("Newer publication dates appeared on subsequent checks of the same source:")} {assessment.publicationAdvances.join(', ')}{t(". These may be reposts or date corrections.")}</p>
      ) : assessment.evidence.length > 0 && <p>{t("No later publication-date changes were recorded on repeat checks of the same source.")}</p>}
      {assessment.officialReappearances.length > 0 && <p>
        {t("Returned to the same official source after a recorded removal:")} {assessment.officialReappearances.map(dateTime).join(', ')}.
      </p>}
      <p className="bestme-insights__muted">{assessment.limitation}</p>
      {assessment.evidence.length > 0 ? (
        <details open>
          <summary>{t('Evidence timeline')} ({t('Checks')}: {assessment.evidence.length} · {t('Sources')}: {assessment.sources.length})</summary>
          <ol className="bestme-insights__timeline">
            {[...assessment.evidence].reverse().map((event, index) => (
              <li key={`${event.observedAt}:${event.sourceId}:${index}`}>
                <time dateTime={event.observedAt}>{dateTime(event.observedAt)}</time>
                {' · '}{event.sourceId}{event.publisher && ` · ${event.publisher}`} ({t(event.official ? 'official' : 'unofficial')})
                <p>{event.explanation}</p>
                {(event.publishedOn || event.validThrough) && (
                  <p className="bestme-insights__muted">
                    {[event.publishedOn && `${t('Stated publication')}: ${event.publishedOn}`, event.validThrough && `${t('Recorded deadline')}: ${event.validThrough}`]
                      .filter(Boolean).join(' · ')}
                  </p>
                )}
              </li>
            ))}
          </ol>
        </details>
      ) : <p>{t("No archived checks for this listing yet.")}</p>}
    </div>
  );
}

export function InsightsScreen({ api }: InsightsScreenProps) {
  const { t, language } = useLanguage()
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
      () => { if (current) setReportError(t("Could not load saved snapshots.")); },
    );
    api.listArchive().then(
      (data) => { if (current) { setArchive([...new Map(data.map((entry) => [entry.job.id, entry])).values()]); setArchiveError(''); } },
      () => { if (current) setArchiveError(t("Could not load the job archive.")); },
    );
    return () => { current = false; };
  }, [api]);

  useEffect(() => {
    if (!jobId) return;
    let current = true;
    api.getGhost(jobId).then(
      (assessment) => { if (current) setGhostResult({ jobId, assessment }); },
      () => { if (current) setGhostResult({ jobId, error: t("Could not load listing evidence.") }); },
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
      setReportError(t("Could not generate an updated snapshot."));
    } finally {
      setRefreshing(false);
    }
  }

  const selectedReport = (snapshot ? reports?.find((report) => report.asOf === snapshot) : undefined) ?? reports?.[0];
  const selectedEvidence = ghostResult?.jobId === jobId ? ghostResult : undefined;

  return (
    <section className="bestme-insights" lang={language} dir={language === 'ar' ? 'rtl' : 'ltr'} aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>{t("Insights")}</h2>
      <section className="bestme-insights__card" aria-labelledby={`${id}-trends`}>
        <div className="bestme-insights__heading">
          <h3 id={`${id}-trends`}>{t("Job trends snapshots")}</h3>
          <button type="button" disabled={refreshing || (!reports && !reportError)} onClick={() => void refresh()}>
            {refreshing ? t("Generating…") : t("Generate snapshot")}
          </button>
        </div>
        {reportError && <p role="alert">{reportError}</p>}
        {!reports && !reportError && !refreshing && <p role="status">{t("Loading snapshots…")}</p>}
        {reports?.length === 0 && <p>{t("No snapshots yet. Run job discovery to collect observations, then generate a snapshot or wait for the next scheduled one.")}</p>}
        {selectedReport && (
          <>
            <label htmlFor={`${id}-snapshot`}>{t("Saved snapshot")}</label>
            <select id={`${id}-snapshot`} value={selectedReport.asOf} onChange={(event) => setSnapshot(event.target.value)}>
              {reports?.map((report) => <option key={report.asOf} value={report.asOf}>{dateTime(report.asOf)}</option>)}
            </select>
            {!selectedReport.current.observedJobs && (
              <p>{t("No checks have been recorded in this snapshot’s current window. Run job discovery for new observations.")}</p>
            )}
            <Report report={selectedReport} />
          </>
        )}
      </section>
      <section className="bestme-insights__card" aria-labelledby={`${id}-ghost`}>
        <h3 id={`${id}-ghost`}>{t("Ghost-listing signals")}</h3>
        <p>{t("Review recorded listing and application checks for an archived job.")}</p>
        {archiveError && <p role="alert">{archiveError}</p>}
        {!archive && !archiveError && <p role="status">{t("Loading job archive…")}</p>}
        {archive?.length === 0 && <p>{t("No archived jobs yet. Run job discovery to start collecting listing history.")}</p>}
        {archive && archive.length > 0 && (
          <>
            <label htmlFor={`${id}-job`}>{t("Archived job")}</label>
            <select id={`${id}-job`} value={jobId} onChange={(event) => { setGhostResult(undefined); setJobId(event.target.value); }}>
              <option value="">{t("Select a job…")}</option>
              {archive.map(({ job }) => (
                <option key={job.id} value={job.id}>{job.title} — {job.company}{job.location ? ` (${job.location})` : ''}</option>
              ))}
            </select>
            {jobId && !selectedEvidence && <p role="status">{t("Loading listing evidence…")}</p>}
            {selectedEvidence?.error && <p role="alert">{selectedEvidence.error}</p>}
            {selectedEvidence?.assessment && <GhostDetails assessment={selectedEvidence.assessment} />}
          </>
        )}
      </section>
    </section>
  );
}
