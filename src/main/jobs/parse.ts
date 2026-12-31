import { createHash } from "node:crypto";
import { load, type CheerioAPI } from "cheerio";
import { jobSchema, type Job } from "../../core/jobs.js";
import { publicUrl } from "./http.js";

export type RecordValue = Record<string, unknown>;
export const record = (value: unknown): RecordValue =>
  value && typeof value === "object" && !Array.isArray(value) ? value as RecordValue : {};
export const array = (value: unknown): unknown[] => Array.isArray(value) ? value : value == null ? [] : [value];
export const string = (value: unknown): string => typeof value === "string" ? value.trim() : "";
export const number = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value) ? value
    : typeof value === "string" && /^\d+(?:\.\d+)?$/.test(value.trim()) && Number.isFinite(Number(value)) ? Number(value) : undefined;
export const identifier = (value: unknown): string | undefined =>
  string(value) || (typeof value === "number" && Number.isSafeInteger(value) ? String(value) : undefined);

export function plainText(html: string): string {
  const $ = load(html, {}, false);
  $("script,style,noscript,template,svg,iframe").remove();
  $("br").replaceWith("\n");
  $("p,li,div,section,blockquote,h1,h2,h3,h4,dd,dt,tr").append("\n");
  return $.root().text().split(/\r?\n/).map(line => line.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n");
}

export function date(value: unknown): string | undefined {
  const candidate = string(value);
  const match = /^\d{4}-\d{2}-\d{2}(?=$|T)/.exec(candidate);
  if (!match || !/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2}))?$/.test(candidate)) return;
  const midnight = new Date(match[0]);
  if (!Number.isFinite(+midnight) || midnight.toISOString().slice(0, 10) !== match[0] || !Number.isFinite(Date.parse(candidate))) return;
  return candidate;
}

export function salary(currency: unknown, unit: unknown, low: unknown, high: unknown): Job["salary"] {
  const code = string(currency).toUpperCase();
  const period = string(unit).toLowerCase();
  const min = number(low);
  const max = number(high);
  if ((code !== "USD" && code !== "CAD") || min === undefined || max === undefined || min < 0 || min > max) return;
  if (["hour", "hourly", "hr", "per hour", "per-hour-wage"].includes(period)) return { min, max, currency: code, unit: "hour" };
  if (["year", "yearly", "annual", "annually", "yr", "per year", "per-year-salary"].includes(period)) return { min, max, currency: code, unit: "year" };
}

export function countryCode(value: unknown): Job["country"] {
  const country = (typeof value === "string" ? value : string(record(value).name)).trim().toLowerCase().replace(/\./g, "");
  if (["us", "usa", "united states", "united states of america"].includes(country)) return "US";
  if (["ca", "can", "canada"].includes(country)) return "CA";
}

export function countryFromLocation(location: string): Job["country"] {
  // Don't turn the bare abbreviation "CA" into Canada (it can mean California).
  const us = /\bunited states\b|\busa\b/i.test(location) || /(?:^|[\s,;/(-])U\.?S\.?(?=$|[\s,;/)-])/.test(location)
    || /\b(?:San Francisco|New York|Seattle|Chicago|Washington, D\.?C\.?)\b/i.test(location)
    || /,\s*(?:AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|IA|ID|IL|IN|KS|KY|LA|MA|MD|ME|MI|MN|MO|MS|MT|NC|ND|NE|NH|NJ|NM|NV|NY|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VA|VT|WA|WI|WV|WY)(?=$|[;)/])/.test(location);
  const ca = /\bcanada\b|\b(?:Toronto|Vancouver, BC|Montr[eé]al|Ottawa|Calgary|Edmonton|Winnipeg)\b/i.test(location)
    || /,\s*(?:AB|BC|MB|NB|NL|NS|NT|NU|ON|PE|QC|SK|YT)(?=$|[;)/])/.test(location);
  return us === ca ? undefined : us ? "US" : "CA";
}

export function typeIs(value: RecordValue, ...types: string[]): boolean {
  return array(value["@type"]).some(type => types.includes(string(type).split(/[\/#:]/).at(-1) ?? ""));
}

export function linkedData($: CheerioAPI): RecordValue[] {
  const records: RecordValue[] = [];
  $("script[type='application/ld+json' i]").each((_index, tag) => {
    try {
      const walk = (value: unknown, depth: number) => {
        if (depth > 20 || records.length >= 1_000 || !value || typeof value !== "object") return;
        if (Array.isArray(value)) {
          for (const element of value) walk(element, depth + 1);
        } else {
          const item = record(value);
          if (item["@type"]) records.push(item);
          for (const child of Object.values(item)) walk(child, depth + 1);
        }
      };
      walk(JSON.parse($(tag).text().replace(/^\uFEFF/, "").trim()), 0);
    } catch { /* Invalid metadata isn't job or learning evidence. */ }
  });
  return records;
}

export const htmlTypes = ["text/html", "application/xhtml+xml"] as const;

export function pageUrl(value: string, base: URL): URL | undefined {
  if (!value) return;
  try { return publicUrl(new URL(value, base)); } catch { return; }
}

export function canonicalPage($: CheerioAPI, fetched: URL, authorized: (url: URL) => boolean, candidate = ""): URL {
  const canonical = pageUrl(string($("link[rel~='canonical' i]").first().attr("href")) || candidate, fetched);
  // Metadata cannot turn an independently fetched page into an arbitrary external URL.
  const url = new URL(canonical && canonical.origin === fetched.origin && authorized(canonical) ? canonical : fetched);
  for (const key of [...url.searchParams.keys()]) {
    if (/^(utm_.+|fbclid|gclid|gh_src|lever-source)$/i.test(key)) url.searchParams.delete(key);
  }
  return url;
}

function jobLocation(item: RecordValue): { location: string; country?: Job["country"] } {
  const places = array(item.jobLocation).map(location => {
    const data = record(location);
    const address = record(data.address);
    const rawCountry = string(address.addressCountry) || string(record(address.addressCountry).name);
    const fields = [string(address.addressLocality), string(address.addressRegion), rawCountry].filter(Boolean);
    const label = fields.join(", ") || string(data.address) || string(data.name);
    return { label, code: rawCountry ? countryCode(rawCountry) : countryFromLocation(label) };
  });
  const isRemote = array(item.jobLocationType).some(value => string(value).toUpperCase() === "TELECOMMUTE");
  const applicants = array(item.applicantLocationRequirements).map(entry => {
    const location = record(entry);
    return { label: string(entry) || string(location.name), code: countryCode(entry) || countryCode(record(location.address).addressCountry) };
  });
  const evidence = isRemote && applicants.length ? applicants : places;
  const labels = [...new Set(evidence.map(place => place.label).filter(Boolean))];
  const first = evidence[0]?.code;
  return {
    location: isRemote ? `Remote${labels.length ? ` (${labels.join("; ")})` : ""}` : labels.join("; "),
    country: first && evidence.every(place => place.code === first) ? first : undefined,
  };
}

function validJob(data: Job): Job | undefined {
  const result = jobSchema.safeParse(data);
  return result.success ? result.data : undefined;
}

export function restrictedPage($: CheerioAPI) {
  return /^(?:just a moment|access denied|request blocked|verify (?:that )?you are human|sign[ -]?in|log[ -]?in|captcha|security check|attention required)(?:\b|…)/i.test($("title").first().text().trim())
    || !!$("input[type=password], #challenge-form, iframe[src*='captcha' i]").length;
}

export function needsRendering(html: string): boolean {
  const $ = load(html);
  return !restrictedPage($) && !!$("script:not([type]), script[type='module'], script[type$='javascript']").length
    && !$(".job-list, [data-job-list], [itemtype$='/ItemList']").length
    && linkedData($).filter(item => typeIs(item, "JobPosting")).length <= 1;
}

function usableDescription(text: string) {
  return text.length >= 20 && !/^(?:loading\b|please (?:enable|turn on) javascript|you need to enable javascript)/i.test(text);
}

function walmartPosting($: CheerioAPI, url: URL, requisitionId: string, verifiedEmployer: boolean) {
  const details = $("#RoleDetails");
  const body = details.find(".dangerousHtmlContent");
  const heading = details.find("h1");
  if (details.length !== 1 || body.length !== 1 || heading.length !== 1
    || !$("button:not([disabled]), a[href]").toArray().some(node => /^apply now$/i.test($(node).text().trim()))) return;
  const description = plainText(body.html() ?? "");
  const title = heading.text().trim();
  const fields = plainText(details.clone().find(".dangerousHtmlContent").remove().end().html() ?? "").split("\n");
  if (!title || !fields.includes(requisitionId) || !usableDescription(description)) return;
  const location = fields.find(line => /,\s*[A-Z]{2}\s+\d{5}\b/.test(line)) ?? "";
  const range = /\$([\d,.]+)\s*[-–]\s*\$([\d,.]+)\s*\/(yr|hr)\b/i.exec(fields.join(" "));
  return validJob({
    id: `web:${createHash("sha256").update(url.href).digest("hex")}`,
    company: "Walmart", title, location, country: "US", description, requisitionId, source: "web",
    url: url.href, official: verifiedEmployer ? true : undefined,
    salary: range ? salary("USD", range[3], range[1].replaceAll(",", ""), range[2].replaceAll(",", "")) : undefined,
  });
}

export function parseEmployerPage(html: string | CheerioAPI, fetched: URL, authorized: (url: URL) => boolean, verifiedEmployer: boolean,
  policy?: { acceptsApplication: (url: URL) => boolean; requirePublisherUrl: boolean }): Job | undefined {
  const $ = typeof html === "string" ? load(html) : html;
  if (restrictedPage($)) return;
  const postings = linkedData($).filter(item => typeIs(item, "JobPosting"));
  const samePage = postings.filter(item => {
    const url = pageUrl(string(item.url), fetched);
    return url?.origin === fetched.origin && url.pathname === fetched.pathname;
  });
  if (postings.length > 1 && samePage.length !== 1) return;
  const item = samePage[0] ?? postings[0];
  if (item) {
    const declaredUrl = string(item.url);
    if (declaredUrl && policy?.requirePublisherUrl) {
      const target = pageUrl(declaredUrl, fetched);
      if (!target || target.origin !== fetched.origin || !authorized(target)) return;
    }
    const title = plainText(string(item.title) || string(item.name));
    const company = plainText(string(record(item.hiringOrganization).name) || string(item.hiringOrganization));
    let description = plainText(string(item.description));
    for (const key of ["responsibilities", "qualifications", "experienceRequirements", "educationRequirements"]) {
      for (const value of array(item[key])) {
        const text = plainText(string(value) || string(record(value).description));
        if (text && !description.includes(text)) description = [description, text].filter(Boolean).join("\n");
      }
    }
    if (title && company && usableDescription(description)) {
      const url = canonicalPage($, fetched, authorized, declaredUrl);
      const pay = record(item.baseSalary);
      const values = record(pay.value);
      const amount = salary(pay.currency, values.unitText, values.minValue ?? values.value, values.maxValue ?? values.value);
      const skills = array(item.skills).map(skill => plainText(string(skill) || string(record(skill).name))).filter(Boolean);
      return validJob({
        id: `web:${createHash("sha256").update(url.href).digest("hex")}`,
        title, company, description, url: url.href, source: "web",
        employmentType: array(item.employmentType).map(string).filter(Boolean).join(", ") || undefined,
        workMode: string(item.jobLocationType) || undefined,
        ...jobLocation(item),
        salary: amount,
        postedAt: date(item.datePosted),
        validThrough: date(item.validThrough),
        requisitionId: identifier(record(item.identifier).value ?? item.identifier),
        official: verifiedEmployer ? true : undefined,
        skills: skills.length ? skills : undefined,
      });
    }
  }

  const walmartId = /^\/us\/en\/jobs\/(R-\d+)\/?$/.exec(fetched.pathname)?.[1];
  if (fetched.origin === "https://careers.walmart.com" && walmartId) {
    return walmartPosting($, fetched, walmartId, verifiedEmployer);
  }

  // No generic headings, generic descriptions or search snippets: the page must
  // identify individual job fields and offer an actual application link/control.
  const detail = $("[itemscope][itemtype$='/JobPosting'], [data-job-detail], [data-job-posting], article.job-posting, main.job-detail, main:has([data-automation-id='jobPostingDescription']), main:has(.job-description), main:has([data-job-description])")
    .filter((_index, node) => !$(node).find("[itemscope][itemtype$='/JobPosting'], [data-job-detail], [data-job-posting], article.job-posting").length);
  if (detail.length !== 1) return;
  detail.find("nav, aside, footer, [hidden], .related-jobs, [data-related-jobs]").remove();
  if (detail.find("[data-job-description], .job-description, [data-automation-id='jobPostingDescription']").length > 1) return;
  const field = (selectors: string) => {
    const node = detail.find(selectors).first();
    return plainText(string(node.attr("content")) || node.html() || "");
  };
  const title = field("[itemprop='title'], [data-job-title], h1.job-title, [data-automation-id='jobPostingHeader']") || field("h1");
  const company = field("[itemprop='hiringOrganization'] [itemprop='name'], [itemprop='hiringOrganization'], [data-job-company], .job-company, [data-automation-id='companyName']")
    || string($("meta[property='og:site_name']").attr("content"));
  const description = field("[itemprop='description'], [data-job-description], .job-description, [data-automation-id='jobPostingDescription']");
  const location = field("[itemprop='jobLocation'], [data-job-location], .job-location, [data-automation-id='locations']");
  const links = detail.find("a[href], form[action], button[formaction]").toArray().filter(node => {
    const element = $(node);
    return element.is("[data-apply]") || /\bapply\b/i.test(`${element.text()} ${element.attr("aria-label") ?? ""}`)
      || /\bapply\b/i.test(element.attr("action") ?? "") || /\bapply\b/i.test(element.attr("formaction") ?? "");
  });
  const hasApplication = links.some(node => {
    const element = $(node);
    const target = pageUrl(string(element.attr("href") || element.attr("action") || element.attr("formaction")), fetched);
    return target && (!policy || policy.acceptsApplication(target))
      && (target.href !== fetched.href || !!element.attr("action") || !!element.attr("formaction"));
  });
  if (!title || !company || description.length < 60 || !usableDescription(description) || !hasApplication) return;
  const url = canonicalPage($, fetched, authorized);
  return validJob({
    id: `web:${createHash("sha256").update(url.href).digest("hex")}`,
    title, company, description, url: url.href, source: "web", location,
    employmentType: field("[itemprop='employmentType'], [data-automation-id='timeType']") || undefined,
    workMode: field("[itemprop='jobLocationType'], [data-automation-id='remoteType']") || undefined,
    country: countryFromLocation(location),
    postedAt: date(detail.find("[itemprop='datePosted']").first().attr("datetime") ?? field("[itemprop='datePosted']")),
    validThrough: date(detail.find("[itemprop='validThrough']").first().attr("datetime") ?? field("[itemprop='validThrough']")),
    official: verifiedEmployer ? true : undefined,
  });
}
