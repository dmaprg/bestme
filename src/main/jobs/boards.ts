import { boardSlugPattern as slugPattern, jobSchema, sourceSchema, type BoardSource, type Job } from "../../core/jobs.js";
import { publicUrl, type PublicFetch } from "./http.js";
import { array, countryCode, countryFromLocation, date, identifier, number, plainText, record, salary, string } from "./parse.js";

const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const greenhouseId = /^\d{1,20}$/;
const greenhouseHosts = new Set(["boards.greenhouse.io", "job-boards.greenhouse.io", "boards-api.greenhouse.io"]);
const leverHosts = new Set(["jobs.lever.co", "jobs.eu.lever.co", "api.lever.co", "api.eu.lever.co"]);
export type BoardPosting = { kind: BoardSource["kind"]; slug: string; id: string; eu?: boolean };

export const defaultSources: BoardSource[] = [
  { id: "greenhouse:affirm", kind: "greenhouse", slug: "affirm", company: "Affirm", country: "both", enabled: true },
  { id: "greenhouse:figma", kind: "greenhouse", slug: "figma", company: "Figma", country: "US", enabled: true },
  { id: "lever:palantir", kind: "lever", slug: "palantir", company: "Palantir", country: "US", enabled: true },
  { id: "lever:omnidian", kind: "lever", slug: "omnidian", company: "Omnidian", country: "US", enabled: true },
];

export function boardPosting(url: URL): BoardPosting | undefined {
  const { hostname, pathname, searchParams } = url;
  const path = pathname.split("/").filter(Boolean);
  if (greenhouseHosts.has(hostname)) {
    let slug: string | null = null;
    let id: string | null = null;
    if (path[0] === "embed" && path[1] === "job_app" && path.length === 2) {
      ({ slug, id } = { slug: searchParams.get("for"), id: searchParams.get("token") });
    } else if (hostname === "boards-api.greenhouse.io") {
      if (path.length === 5 && path[0] === "v1" && path[1] === "boards" && path[3] === "jobs") [, , slug, , id] = path;
    } else if (path.length === 3 && path[1] === "jobs") {
      [slug, , id] = path;
    }
    if (slug && id && slugPattern.test(slug) && greenhouseId.test(id)) return { kind: "greenhouse", slug: slug.toLowerCase(), id };
  }
  if (leverHosts.has(hostname)) {
    const api = hostname.startsWith("api.");
    if (api && !(path.length === 4 && path[0] === "v0" && path[1] === "postings")) return;
    if (!api && !(path.length === 2 || (path.length === 3 && path[2] === "apply"))) return;
    const [slug, id] = api ? path.slice(2) : path;
    if (slugPattern.test(slug) && uuid.test(id)) return {
      kind: "lever", slug: slug.toLowerCase(), id: id.toLowerCase(), eu: hostname.includes(".eu."),
    };
  }
}

function endpoint(kind: BoardSource["kind"], slug: string, id?: string, eu?: boolean): URL {
  return kind === "greenhouse"
    ? new URL(`https://boards-api.greenhouse.io/v1/boards/${slug}/jobs${id ? `/${id}?pay_transparency=true` : ""}`)
    : new URL(`https://api.${eu ? "eu." : ""}lever.co/v0/postings/${slug}${id ? `/${id}` : ""}?mode=json`);
}

function hosted(posting: BoardPosting): URL {
  const { kind, slug, id, eu } = posting;
  return kind === "greenhouse"
    ? new URL(`https://job-boards.greenhouse.io/${slug}/jobs/${id}`)
    : new URL(`https://jobs.${eu ? "eu." : ""}lever.co/${slug}/${id}`);
}

function fallbackCompany(slug: string): string {
  return slug.split(/[-_]/).filter(Boolean).map(part => part[0].toUpperCase() + part.slice(1)).join(" ");
}

function samePosting(url: string, posting: BoardPosting): URL | undefined {
  try {
    const candidate = publicUrl(url);
    const match = boardPosting(candidate);
    if (candidate.protocol === "https:" && match?.kind === posting.kind && match.slug === posting.slug && match.id === posting.id
      && !!match.eu === !!posting.eu && !candidate.hostname.startsWith("api.") && candidate.hostname !== "boards-api.greenhouse.io") {
      candidate.search = "";
      candidate.pathname = candidate.pathname.replace(/\/apply\/?$/, "");
      // Embed URLs need their query parameters, so use the canonical hosted job instead.
      if (!candidate.pathname.startsWith("/embed/")) return candidate;
    }
  } catch { /* The API's external URLs aren't used unless independently identified. */ }
}

export function parseBoardJob(kind: BoardSource["kind"], slug: string, raw: unknown, company?: string, eu?: boolean): Job | undefined {
  const item = record(raw);
  const value = identifier(item.id);
  if (!value || !(kind === "greenhouse" ? greenhouseId : uuid).test(value)) return;
  const id = value.toLowerCase();
  const posting = { kind, slug, id, eu };
  const url = samePosting(string(kind === "greenhouse" ? item.absolute_url : item.hostedUrl), posting) ?? hosted(posting);
  const categories = record(item.categories);
  const places = array(categories.allLocations).map(string).filter(Boolean);
  const leverLocation = [...new Set(places.length ? places : [string(categories.location)].filter(Boolean))].join("; ");
  const location = kind === "greenhouse" ? string(record(item.location).name)
    : item.workplaceType === "remote" && !/\bremote\b/i.test(leverLocation)
      ? leverLocation ? `Remote (${leverLocation})` : "Remote"
      : leverLocation;
  const actual = string(item.country);
  const inferred = countryFromLocation(location);
  const country = actual ? countryCode(actual) : inferred;
  const compensation = record(item.salaryRange);
  const greenhouseRanges = array(item.pay_input_ranges);
  const greenhousePay = greenhouseRanges.length === 1 ? record(greenhouseRanges[0]) : {};
  const minCents = number(greenhousePay.min_cents);
  const maxCents = number(greenhousePay.max_cents);
  const html = string(item.content);
  // Greenhouse's API escape-encodes the HTML string; don't unescape ordinary job text.
  const description = kind === "greenhouse" ? plainText(/^&lt;(?:\/?[a-z]|!)/i.test(html) ? plainText(html) : html)
    : [
      string(item.descriptionPlain) || plainText(string(item.description)),
      ...array(item.lists).map(list => {
        const row = record(list);
        return [plainText(string(row.text)), plainText(string(row.content))].filter(Boolean).join("\n");
      }),
      string(item.additionalPlain) || plainText(string(item.additional)),
    ].filter(Boolean).join("\n\n");
  const posted = typeof item.createdAt === "number" && Number.isFinite(+new Date(item.createdAt))
    ? new Date(item.createdAt).toISOString() : undefined;
  const valid = jobSchema.safeParse({
    id: `${kind}:${slug}:${id}`,
    title: plainText(string(kind === "greenhouse" ? item.title : item.text)),
    company: string(item.company_name) || company || defaultSources.find(source => source.kind === kind && source.slug === slug)?.company || fallbackCompany(slug),
    description, url: url.href, source: kind, location, country,
    salary: kind === "lever" ? salary(compensation.currency, compensation.interval, compensation.min, compensation.max)
      : minCents !== undefined && maxCents !== undefined
        ? salary(greenhousePay.currency_type, greenhousePay.interval, minCents / 100, maxCents / 100)
        : undefined,
    postedAt: kind === "greenhouse" ? date(item.first_published) : posted,
    validThrough: date(item.application_deadline),
    requisitionId: identifier(item.requisition_id),
    official: true,
  });
  return valid.success ? valid.data : undefined;
}

async function getJSON(fetch: PublicFetch, url: URL, maxBytes: number): Promise<unknown> {
  const result = await fetch(url, {
    allowed: candidate => candidate.origin === url.origin && candidate.pathname === url.pathname,
    types: ["application/json"],
    maxBytes,
    timeoutMs: 16_000,
  });
  return JSON.parse(result.text);
}

export async function fetchBoardPosting(fetch: PublicFetch, target: BoardPosting): Promise<Job> {
  const item = await getJSON(fetch, endpoint(target.kind, target.slug, target.id, target.eu), 1_500_000);
  const job = parseBoardJob(target.kind, target.slug, item, undefined, target.eu);
  if (!job || job.id !== `${target.kind}:${target.slug}:${target.id}`) throw new Error("The public board did not return this job");
  return job;
}

export async function fetchBoard(fetch: PublicFetch, input: BoardSource): Promise<Job[]> {
  const source = sourceSchema.parse(input);
  if (!source.enabled) return [];
  const url = endpoint(source.kind, source.slug);
  const jobs = new Map<string, Job>();
  const add = (items: unknown[]) => {
    for (const item of items) {
      const job = parseBoardJob(source.kind, source.slug, item, source.company);
      if (job) jobs.set(job.id, job);
    }
  };
  if (source.kind === "greenhouse") {
    url.searchParams.set("content", "true");
    const payload = record(await getJSON(fetch, url, 12_000_000));
    if (!Array.isArray(payload.jobs)) throw new Error("Unexpected Greenhouse board response");
    add(payload.jobs);
  } else {
    const perPage = 100;
    url.searchParams.set("limit", String(perPage));
    for (let page = 0; page <= 6; page++) {
      url.searchParams.set("skip", String(page * perPage));
      const payload = await getJSON(fetch, url, 7_000_000);
      if (!Array.isArray(payload)) throw new Error("Unexpected Lever board response");
      if (page === 6 && payload.length) throw new Error("Lever board exceeds the safe pagination limit");
      add(payload);
      if (payload.length < perPage) break;
    }
  }
  return [...jobs.values()];
}
