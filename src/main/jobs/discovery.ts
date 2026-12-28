import { isIP } from "node:net";
import { load, type CheerioAPI } from "cheerio";
import type { Job } from "../../core/jobs.js";
import { boardPosting, fetchBoardPosting, isBoardHost, postingQuery, postingSelector, type BoardPosting } from "./boards.js";
import { boundedMap, braveLinks } from "./brave.js";
import { PublicFetchError, publicUrl, type PublicFetch } from "./http.js";
import { countryFromLocation, htmlTypes, linkedData, needsRendering, pageUrl, parseEmployerPage, restrictedPage, typeIs } from "./parse.js";
import type { RenderPosting } from "./render.js";
import { createRobotsGate } from "./robots.js";

export type DiscoveryCriteria = { query: string; country: "US" | "CA" | "both"; location: string; mode?: "keywords" | "semantic" };
export type WebCoverage = { regions: number; issues: string[]; checked: number; published: number };

// Recognized employer/ATS routes get the official label; discovery isn't restricted to them.
const employers: Array<[string, RegExp]> = [
  ["amazon.jobs", /^\/(?:en|fr)\/jobs\/\d+(?:\/[a-z\d-]+)?\/?$/i],
  ["www.amazon.jobs", /^\/(?:en|fr)\/jobs\/\d+(?:\/[a-z\d-]+)?\/?$/i],
  ["careers.walmart.com", /^\/us\/en\/jobs\/R-\d+\/?$/],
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

function officialEmployerPage(url: URL): boolean {
  return url.protocol === "https:" && employers.some(([host, path]) => host === url.hostname && path.test(url.pathname));
}

// A label match covers localized platform domains and subdomains, without
// using the result's title/snippet or visiting these sites to find other links.
const excludedHostLabels = new Set([
  "linkedin", "lnkd", "licdn", "indeed", "indeedapply", "simplyhired", "glassdoor", "ziprecruiter", "careerbuilder", "monster",
  "jooble", "adzuna", "jobrapido", "snagajob", "jobget", "lensa", "jobillico", "workopolis",
  "jobbank", "guichetemplois", "dice", "zippia", "theladders", "jobleads", "jobcase", "jobs2careers", "joblift",
  "learn4good", "remotive", "remoteok", "weworkremotely", "builtin",
]);
const accountRoute = /^(?:log-?in|log-?out|sign-?in|sign-?out|sign-?up|register|account|accounts|oauth2?|auth|sso|candidate-portal|myworkday)$/i;
const credentials = /^(?:access[_-]?token|id[_-]?token|session(?:id)?|password|signature|x-amz-signature|auth(?:orization)?|api[_-]?key)$/i;
const detailArea = /^(?:jobs?|careers?|positions?|openings?|vacanc(?:y|ies)|requisitions?|opportunit(?:y|ies)|job[-_](?:posting|detail|opening)s?|jobdetails|jobsearch|stellenangebote|emplois|postes)$/i;
const listRoute = /^(?:search(?:[-_]results?)?|results?|list(?:ing)?s?|all(?:[-_]jobs)?|categories|departments|teams|locations|browse|index(?:\.html?)?|home|about|join|talent[-_]community|apply|share|redirect|api|assets|static)$/i;
const tracking = /^(utm_.+|fbclid|gclid|gh_src|lever-source)$/i;

function segments(url: URL): string[] | undefined {
  try { return url.pathname.split("/").filter(Boolean).map(part => decodeURIComponent(part)); }
  catch { return undefined; }
}

function acceptablePublicPage(url: URL): boolean {
  const path = segments(url);
  return url.href.length <= 2048 && !isIP(url.hostname.replace(/^\[|\]$/g, "")) && !!path
    && !/(?:^|\.)talent\.com$/.test(url.hostname)
    && !url.hostname.split(".").some(label => excludedHostLabels.has(label) || accountRoute.test(label))
    && !path.some(part => accountRoute.test(part) || /[/\\\u0000-\u001f\u007f]/.test(part))
    && ![...url.searchParams.keys()].some(key => credentials.test(key));
}

function possibleJobDetail(url: URL): boolean {
  if (!acceptablePublicPage(url) || isBoardHost(url)) return false;
  if (officialEmployerPage(url)) return true;
  const path = segments(url)!;
  const last = path.at(-1) ?? "";
  const careerHost = url.hostname.split(".").some(label => /^(?:careers?|jobs?|recruiting|recruitment|talent|careers-jobs)(?:-\d+)?$/i.test(label));
  const careerPath = path.some(part => detailArea.test(part));
  if (!careerHost && !careerPath) return false;
  if ([...url.searchParams].some(([key, value]) => postingQuery.test(key) && /^[a-z\d_-]{2,100}$/i.test(value))) return true;
  return !path.some(part => /^(?:api|redirect|assets|static|search(?:[-_]results?)?|browse)$/i.test(part))
    && last.length >= 2 && !detailArea.test(last) && !listRoute.test(last)
    && !/\.(?:pdf|xml|json|zip|png|jpe?g|svg|txt|css|js)$/i.test(last)
    && (careerHost || path.slice(0, -1).some(part => detailArea.test(part)));
}

function samePublisher(first: URL, other: URL): boolean {
  return first.hostname.replace(/^www\./, "") === other.hostname.replace(/^www\./, "");
}

function homepage(url: URL): boolean {
  return /^\/(?:home|index\.html?)?\/?$/i.test(url.pathname) && !postingSelector(url);
}

function wrapperPosting($: CheerioAPI, original: URL, url: URL): BoardPosting | undefined {
  const requested = postingSelector(original, true);
  const observed = postingSelector(url, true);
  if (requested === null || observed === null || (requested && observed && requested !== observed) || restrictedPage($)) return;
  const id = requested ?? observed;
  const postings = linkedData($).filter(item => typeIs(item, "JobPosting"));
  if (!id && ($(".job-list, [data-job-list], [itemtype$='/ItemList']").length || postings.length > 1)) return;
  const detail = possibleJobDetail(url);

  // Read only identifiers, never the embedded documents or scripts. A board
  // embed without its own posting ID requires an exact ID from the wrapper.
  let match: BoardPosting | undefined;
  let explicit = false;
  for (const node of $("a[href], iframe[src], iframe[data-src], script[src]").toArray()) {
    const element = $(node);
    if (element.closest("nav, aside, footer, template, [hidden], .related-jobs, [data-related-jobs]").length) continue;
    const link = element.is("a");
    for (const attr of link ? ["href"] : ["src", "data-src"]) {
      const target = pageUrl(element.attr(attr) ?? "", url);
      if (!target || target.protocol !== "https:" || !isBoardHost(target) || !acceptablePublicPage(target)) continue;
      if (element.is("script") && !/^\/embed\/(?:job_app|job_board)\/js\/?$/.test(target.pathname)) continue;
      const posting = boardPosting(target, link ? undefined : id);
      if (!posting || (id && posting.id !== id)) continue;
      if (match && (match.kind !== posting.kind || match.slug !== posting.slug || match.id !== posting.id || match.eu !== posting.eu)) return;
      match = posting;
      explicit ||= !link || !!id || (detail && (!postings.length || /\bapply\b/i.test(element.text())));
    }
  }
  return explicit ? match : undefined;
}

export async function importPublicJob(fetch: PublicFetch, input: string | URL, discovery = false,
  robots = createRobotsGate(fetch), render?: RenderPosting): Promise<Job> {
  const url = publicUrl(input);
  if (!acceptablePublicPage(url)) {
    const platform = url.hostname.split(".").some(label => excludedHostLabels.has(label)) || /(?:^|\.)talent\.com$/.test(url.hostname);
    throw new Error(platform
      ? "Automatic import is not supported for this job platform. Use the employer’s public posting URL or paste the job description."
      : "Use a public job detail URL without sign-in paths, private parameters or IP addresses, or paste the job description.");
  }
  const board = boardPosting(url);
  if (board) return fetchBoardPosting(fetch, board);
  if (isBoardHost(url) || homepage(url)) throw new Error("Use a single job detail URL, not a homepage or board.");
  const scope = (target: URL) => samePublisher(url, target) && !homepage(target) && (discovery
    ? possibleJobDetail(target)
    : acceptablePublicPage(target) && !isBoardHost(target));
  const allowed = async (target: URL) => {
    if (!scope(target)) return false;
    if (!await robots(target)) throw new PublicFetchError("Destination is outside the permitted source: robots.txt disallows access or could not be verified.");
    return true;
  };
  const acceptsApplication = (target: URL) => acceptablePublicPage(target)
    && (url.protocol !== "https:" || target.protocol === "https:")
    && (samePublisher(url, target) || !!boardPosting(target));
  const parse = (text: string | CheerioAPI, fetched: URL, allowCanonical = scope) => {
    const official = officialEmployerPage(fetched);
    return parseEmployerPage(text, fetched, allowCanonical, official, { acceptsApplication, requirePublisherUrl: discovery && !official });
  };
  const page = await fetch(url, { allowed, types: htmlTypes });
  const document = load(page.text);
  if (!discovery) {
    const target = wrapperPosting(document, url, page.url);
    if (target) return fetchBoardPosting(fetch, target);
  }
  let job = parse(document, page.url);
  if (!job && !discovery && render && page.url.protocol === "https:" && possibleJobDetail(page.url) && needsRendering(page.text)) {
    const resourceAllowed = (target: URL) => target.origin === page.url.origin && acceptablePublicPage(target)
      && !segments(target)!.some(part => /^(?:apply|application|submit|redirect)$/i.test(part)) && robots(target);
    const rendered = await render(page, (target, types) => fetch(target, {
      allowed: resourceAllowed, types, maxBytes: 2_000_000, timeoutMs: 6_000,
    }));
    // Dynamic content is evidence only for the page we actually rendered.
    job = parse(rendered, page.url, candidate => candidate.href === page.url.href);
  }
  if (!job) throw new Error("No individual public job posting could be verified. Use a single job detail page with a title, employer and description.");
  if (job.url !== page.url.href) {
    const canonical = new URL(job.url);
    // Drop tracking parameters without an additional request. For a different
    // canonical job path, confirm the destination actually publishes this job.
    if (canonical.pathname !== page.url.pathname || [...canonical.searchParams].some(([key, value]) => !page.url.searchParams.getAll(key).includes(value))
      || [...page.url.searchParams.keys()].some(key => !canonical.searchParams.has(key) && !tracking.test(key))) {
      try {
        const verified = await fetch(canonical, { allowed, types: htmlTypes });
        const other = parse(verified.text, verified.url);
        if (other?.title === job.title && other.company === job.company && other.url === job.url
          && (!job.requisitionId || !other.requisitionId || other.requisitionId === job.requisitionId)) return other;
      } catch { /* Use the independently fetched page if its claimed canonical doesn't verify. */ }
      const observed = parse(page.text, page.url, candidate => candidate.href === page.url.href);
      if (observed) return observed;
      throw new Error("The publisher's canonical job URL could not be verified");
    }
  }
  return job;
}

function countryMatches(job: Job, desired: DiscoveryCriteria["country"]): boolean {
  if (job.country) return desired === "both" || desired === job.country;
  const evidence = job.location.split(/[;|/]/).map(countryFromLocation).filter(Boolean);
  return desired === "both" ? !!evidence.length : evidence.includes(desired);
}

function locationMatches(job: Job, location: string): boolean {
  const fold = (value: string) => value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const wanted = location.split(/[,;]/).map(fold).filter(part => part && !/^(?:us|usa|united states|canada|anywhere|any)$/.test(part));
  const parts = new Set(fold(job.location).split(" "));
  return wanted.every(part => part.split(" ").every(word => parts.has(word)));
}

export function matchesJobGeography(job: Job, criteria: Pick<DiscoveryCriteria, "country" | "location">): boolean {
  return countryMatches(job, criteria.country) && locationMatches(job, criteria.location);
}

export async function discoverPublicJobs(fetch: PublicFetch, criteria: DiscoveryCriteria, key: string,
  report?: (coverage: WebCoverage) => void, purpose: "monitor" | "verification" = "monitor"): Promise<Job[]> {
  const query = criteria.mode === "keywords"
    ? criteria.query.split(/[,，;；]/).map(group => group.trim()).filter(Boolean).join(" OR ")
    : criteria.query.trim();
  if (!query) throw new Error("Enter a job-search query");
  const regions: ("US" | "CA")[] = criteria.country === "both" ? ["US", "CA"] : [criteria.country];
  const searches = await Promise.allSettled(regions.map(region => braveLinks(fetch, key,
    `${query.slice(0, 240)} ${criteria.location.trim().slice(0, 60)} ${region === "US" ? "United States" : "Canada"} careers jobs apply`, region, 20)));
  if (searches.every(search => search.status === "rejected")) {
    throw (searches[0] as PromiseRejectedResult).reason;
  }
  const matches = new Map<string, URL>();
  const publishers = new Map<string, number>();
  const issues = searches.flatMap((result, index) => result.status === "rejected"
    ? [`${regions[index]}: ${result.reason instanceof Error ? result.reason.message.slice(0, 150) : "Search unavailable"}`] : []);
  const links = searches.flatMap(result => result.status === "fulfilled" ? [result.value] : []);
  // Interleave regions and cap the total checks as well as each publisher's share.
  for (let rank = 0; rank < 20 && matches.size < 24; rank++) {
    for (const batch of links) {
      const url = batch[rank];
      if (!url || matches.size >= 24 || !acceptablePublicPage(url)) continue;
      const posting = boardPosting(url);
      if (purpose === "verification" && !posting && !officialEmployerPage(url)) continue;
      if (!posting && !possibleJobDetail(url)) continue;
      const publisher = posting ? `${posting.kind}:${posting.slug}:${!!posting.eu}` : url.hostname.replace(/^www\./, "");
      if ((publishers.get(publisher) ?? 0) >= 4) continue;
      const normalized = new URL(url);
      for (const key of [...normalized.searchParams.keys()]) if (tracking.test(key)) normalized.searchParams.delete(key);
      normalized.searchParams.sort();
      const identity = posting ? `${publisher}:${posting.id}` : normalized.href;
      if (matches.has(identity)) continue;
      matches.set(identity, url);
      publishers.set(publisher, (publishers.get(publisher) ?? 0) + 1);
    }
  }
  const robots = createRobotsGate(fetch);
  const results = await boundedMap([...matches.values()], 4, async url => {
    try { return await importPublicJob(fetch, url, true, robots); } catch { return undefined; }
  });
  const unique = new Map<string, Job>();
  let published = 0;
  for (const job of results) {
    if (!job) continue;
    published++;
    if (purpose === "verification" ? job.official : matchesJobGeography(job, criteria)) unique.set(job.id, job);
  }
  report?.({ regions: links.length, issues, checked: matches.size, published });
  return [...unique.values()];
}
