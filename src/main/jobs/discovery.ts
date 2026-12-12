import type { Job } from "../../core/jobs.js";
import { boardPosting, fetchBoardPosting } from "./boards.js";
import { boundedMap, braveLinks } from "./brave.js";
import { publicUrl, type PublicFetch } from "./http.js";
import { countryFromLocation, htmlTypes, parseEmployerPage } from "./parse.js";
import { createRobotsGate } from "./robots.js";

type Criteria = { query: string; country: "US" | "CA" | "both"; location: string };

// Broad search can suggest any URL, but it can only initiate reads on these
// constrained job-detail routes or the documented Greenhouse/Lever public APIs.
const employers: Array<[string, RegExp]> = [
  ["amazon.jobs", /^\/(?:en|fr)\/jobs\/\d+(?:\/[a-z\d-]+)?\/?$/i],
  ["www.amazon.jobs", /^\/(?:en|fr)\/jobs\/\d+(?:\/[a-z\d-]+)?\/?$/i],
  ["jobs.apple.com", /^\/[a-z-]+\/details\/\d+(?:\/[a-z\d-]+)?\/?$/i],
  ["www.google.com", /^\/about\/careers\/applications\/jobs\/results\/\d+(?:-[a-z\d-]+)?\/?$/i],
  ["careers.google.com", /^\/jobs\/results\/\d+(?:-[a-z\d-]+)?\/?$/i],
  ["jobs.careers.microsoft.com", /^\/(?:global\/[a-z-]+\/)?job\/\d+(?:\/[a-z\d-]+)?\/?$/i],
  ["careers.microsoft.com", /^\/(?:[a-z-]+\/)?(?:job|jobs)\/\d+(?:\/[a-z\d-]+)?\/?$/i],
  ["stripe.com", /^\/jobs\/listing\/[^/]+\/\d+\/?$/i],
  ["www.shopify.com", /^\/careers\/[^/]+\/?$/i],
  ["jobs.ashbyhq.com", /^\/[a-z\d_-]+\/[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}\/?$/i],
  ["jobs.smartrecruiters.com", /^\/[a-z\d_-]+\/\d+(?:-[^/]+)?\/?$/i],
  ["apply.workable.com", /^\/[a-z\d_-]+\/j\/[a-z\d]+\/?$/i],
];

export function authorizedEmployerPage(url: URL): boolean {
  return url.protocol === "https:" && employers.some(([host, path]) => host === url.hostname && path.test(url.pathname));
}

function acceptableManualPage(url: URL): boolean {
  return !/(?:^|\/)(?:log-?in|sign-?in|account|oauth2?|auth|sso)(?:\/|$)/i.test(url.pathname)
    && ![...url.searchParams.keys()].some(key => /^(?:access_token|id_token|session|sessionid|password|signature|x-amz-signature)$/i.test(key));
}

export async function importPublicJob(fetch: PublicFetch, input: string | URL, discovery = false,
  robots = createRobotsGate(fetch)): Promise<Job> {
  const url = publicUrl(input);
  const board = boardPosting(url);
  if (board) return fetchBoardPosting(fetch, board);
  const scope = discovery ? authorizedEmployerPage : acceptableManualPage;
  const allowed = async (target: URL) => scope(target) && await robots(target);
  const page = await fetch(url, { allowed, types: htmlTypes });
  const job = parseEmployerPage(page.text, page.url, scope, authorizedEmployerPage(page.url));
  if (!job) throw new Error("No individual public job posting could be verified at this URL");
  if (job.url !== page.url.href) {
    const canonical = new URL(job.url);
    // Drop tracking parameters without an additional request. For a different
    // canonical job path, confirm the destination actually publishes this job.
    if (canonical.pathname !== page.url.pathname || [...canonical.searchParams].some(([key, value]) => !page.url.searchParams.getAll(key).includes(value))
      || [...page.url.searchParams.keys()].some(key => !canonical.searchParams.has(key) && !/^(utm_.+|fbclid|gclid|gh_src|lever-source)$/i.test(key))) {
      try {
        const verified = await fetch(canonical, { allowed, types: htmlTypes });
        const other = parseEmployerPage(verified.text, verified.url, scope, authorizedEmployerPage(verified.url));
        if (other?.title === job.title && other.company === job.company && other.url === job.url) return other;
      } catch { /* Use the independently fetched page if its claimed canonical doesn't verify. */ }
      const observed = parseEmployerPage(page.text, page.url, candidate => candidate.href === page.url.href, authorizedEmployerPage(page.url));
      if (observed) return observed;
    }
  }
  return job;
}

function countryMatches(job: Job, desired: Criteria["country"]): boolean {
  if (job.country) return desired === "both" || desired === job.country;
  const evidence = job.location.split(/[;|/]/).map(countryFromLocation).filter(Boolean);
  return desired === "both" ? !!evidence.length : evidence.includes(desired);
}

function locationMatches(job: Job, location: string): boolean {
  const fold = (value: string) => value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const words = fold(location.split(",")[0]);
  // The regional criterion already handles country-only locations.
  if (!words || /^(?:us|usa|united states|ca|canada|anywhere|any)$/.test(words)) return true;
  return ` ${fold(job.location)} `.includes(` ${words} `);
}

export async function discoverPublicJobs(fetch: PublicFetch, criteria: Criteria, key: string): Promise<Job[]> {
  const query = criteria.query.trim();
  if (!query) throw new Error("Enter a job-search query");
  const regions: ("US" | "CA")[] = criteria.country === "both" ? ["US", "CA"] : [criteria.country];
  const searches = await Promise.allSettled(regions.map(region => braveLinks(fetch, key,
    `${query.slice(0, 250)} ${criteria.location.trim().slice(0, 60)} ${region === "US" ? "United States" : "Canada"} careers jobs apply`, region)));
  if (searches.every(search => search.status === "rejected")) {
    throw (searches[0] as PromiseRejectedResult).reason;
  }
  const matches = new Map<string, URL>();
  for (const result of searches) {
    if (result.status !== "fulfilled") continue;
    for (const url of result.value) {
      const posting = boardPosting(url);
      if (posting) matches.set(`${posting.kind}:${posting.slug}:${posting.id}`, url);
      else if (authorizedEmployerPage(url)) matches.set(url.origin + url.pathname + url.search, url);
    }
  }
  const robots = createRobotsGate(fetch);
  const results = await boundedMap([...matches.values()].slice(0, 12), 3, async url => {
    try { return await importPublicJob(fetch, url, true, robots); } catch { return undefined; }
  });
  const unique = new Map<string, Job>();
  for (const job of results) {
    if (job && countryMatches(job, criteria.country) && locationMatches(job, criteria.location)) unique.set(job.id, job);
  }
  return [...unique.values()];
}
