import { describe, expect, it, vi } from "vitest";
import { jobSchema } from "../src/core/jobs";
import { defaultSources, sourceSchema } from "../src/main/jobs";
import { boardPosting, fetchBoard, parseBoardJob } from "../src/main/jobs/boards";
import { discoverPublicJobs, importPublicJob } from "../src/main/jobs/discovery";
import { createPublicFetcher, isPublicAddress, pinPublicHost, PublicFetchError, publicUrl } from "../src/main/jobs/http";
import { parseLearningPage, searchLearning } from "../src/main/jobs/learning";
import { parseEmployerPage } from "../src/main/jobs/parse";
import { robotsAllows } from "../src/main/jobs/robots";

const publicAnswers = async () => [{ address: "8.8.8.8", family: 4 }];
const ok = (url: string | URL, text: string) => ({ url: new URL(url), status: 200, text, headers: new Headers() });
const gh = {
  id: 901, company_name: "Affirm", title: "Platform Engineer", location: { name: "Remote Canada" },
  content: "&lt;p&gt;Maintain data platforms and &amp;lt;guardrail&amp;gt; systems.&lt;/p&gt;",
  first_published: "2026-03-01T10:00:00-05:00", application_deadline: "2027-01-15",
  requisition_id: "R-42", absolute_url: "https://job-boards.greenhouse.io/affirm/jobs/901?gh_src=tracking",
};
const leverId = "6ed76ce8-4156-4b60-b120-403538bd66cd";
const structured = (item: unknown) => `<script type="application/ld+json">${JSON.stringify(item).replace(/</g, "\\u003c")}</script>`;
const posting = {
  "@type": "JobPosting", title: "Backend Developer", hiringOrganization: { name: "Example Employer" },
  description: "<p>Build services for our product.</p><script>doNotUse()</script>",
  datePosted: "2026-11-12", validThrough: "2027-05-01", identifier: { value: "REQ-2" },
  jobLocation: { address: { addressCountry: "CA", addressLocality: "Toronto", addressRegion: "ON" } },
  baseSalary: { currency: "CAD", value: { minValue: 80_000, maxValue: 120_000, unitText: "YEAR" } },
  skills: ["SQL", "TypeScript"],
};

describe("public ATS sources", () => {
  it("uses source IDs, employer canonical links, and actual Greenhouse dates", () => {
    const job = parseBoardJob("greenhouse", "affirm", gh);
    expect(jobSchema.parse(job)).toMatchObject({
      id: "greenhouse:affirm:901", company: "Affirm", title: "Platform Engineer", description: "Maintain data platforms and <guardrail> systems.",
      official: true, country: "CA", postedAt: gh.first_published, validThrough: gh.application_deadline, requisitionId: "R-42",
      url: "https://job-boards.greenhouse.io/affirm/jobs/901",
    });
    expect(parseBoardJob("greenhouse", "affirm", { ...gh, first_published: null, updated_at: "2026-05-01" })?.postedAt).toBeUndefined();
    expect(boardPosting(new URL("https://boards.greenhouse.io/embed/job_app?for=affirm&token=901"))?.id).toBe("901");
    expect(boardPosting(new URL("https://greenhouse.io.evil.example.com/affirm/jobs/901"))).toBeUndefined();
  });

  it("maps Lever details and uses its correct EU endpoint for manual imports", async () => {
    const lever = { id: leverId, text: "Developer", descriptionPlain: "Work on APIs", country: "US", categories: { location: "Remote US" },
      lists: [{ text: "Responsibilities", content: "<li>Ship features</li>" }], createdAt: 1_767_225_600_000,
      salaryRange: { min: 40, max: 50, currency: "USD", interval: "per hour" } };
    const wire = vi.fn(async (url: string | URL) => ok(url, JSON.stringify(lever)));
    const job = await importPublicJob(wire, `https://jobs.eu.lever.co/palantir/${leverId}/apply`);
    expect(String(wire.mock.calls[0][0])).toBe(`https://api.eu.lever.co/v0/postings/palantir/${leverId}?mode=json`);
    expect(job).toMatchObject({ id: `lever:palantir:${leverId}`, country: "US", official: true,
      salary: { min: 40, max: 50, currency: "USD", unit: "hour" }, description: "Work on APIs\n\nResponsibilities\nShip features" });
    expect(job.url).toBe(`https://jobs.eu.lever.co/palantir/${leverId}`);
  });

  it("skips disabled seeds and reads documented board endpoints", async () => {
    const wire = vi.fn(async (url: string | URL) => ok(url, JSON.stringify({ jobs: [gh, { id: 902 }, gh] })));
    expect(defaultSources.every(source => sourceSchema.safeParse(source).success)).toBe(true);
    expect(new Set(defaultSources.map(source => source.kind))).toEqual(new Set(["greenhouse", "lever"]));
    await expect(fetchBoard(wire, { ...defaultSources[0], enabled: false })).resolves.toEqual([]);
    expect(wire).not.toHaveBeenCalled();
    await expect(fetchBoard(wire, defaultSources[0])).resolves.toHaveLength(1);
    expect(String(wire.mock.calls[0][0])).toBe("https://boards-api.greenhouse.io/v1/boards/affirm/jobs?content=true");
  });

  it("fails an oversized Lever board rather than passing a partial snapshot to reconciliation", async () => {
    const fullPage = Array.from({ length: 100 }, () => ({ id: leverId, text: "Developer", descriptionPlain: "Build APIs" }));
    const fetch = vi.fn(async (url: string | URL) => ok(url, JSON.stringify(fullPage)));
    await expect(fetchBoard(fetch, defaultSources.find(source => source.kind === "lever")!)).rejects.toThrow("pagination limit");
    expect(new URL(fetch.mock.calls[6][0]).searchParams.get("skip")).toBe("600");
  });
});

describe("guarded outbound requests", () => {
  it("rejects unsafe URLs and special address ranges, including alternate encodings", () => {
    for (const url of ["https://127.1", "http://0x7f000001", "http://169.254.169.254", "http://[::ffff:127.0.0.1]",
      "http://[fc00::1]", "http://localhost.", "file:///test", "http://8.8.8.8:8080", "https://u:p@somehost.com"]) {
      expect(() => publicUrl(url)).toThrow();
    }
    expect(isPublicAddress("100.64.0.1")).toBe(false);
    expect(isPublicAddress("192.0.2.1")).toBe(false);
    expect(isPublicAddress("2001:4860:4860::8888")).toBe(true);
  });

  it("pins the validated addresses for the socket and rejects mixed DNS answers", async () => {
    const url = new URL("https://career.example.com");
    const resolve = vi.fn().mockResolvedValueOnce(await publicAnswers()).mockResolvedValueOnce([{ address: "127.0.0.1", family: 4 }]);
    const signal = AbortSignal.timeout(1_000);
    const pin = await pinPublicHost(url, resolve, signal);
    const connect = vi.fn();
    pin(url.hostname, { all: true }, connect);
    expect(connect).toHaveBeenCalledWith(null, await publicAnswers());
    pin("different.example.com", {}, connect);
    expect(connect).toHaveBeenLastCalledWith(expect.objectContaining({ code: "ENOTFOUND" }), "", 0);
    expect(resolve).toHaveBeenCalledTimes(1);
    await expect(pinPublicHost(url, resolve, signal)).rejects.toThrow("public IP");
    await expect(pinPublicHost(url, async () => [...await publicAnswers(), { address: "10.0.0.1", family: 4 }], signal))
      .rejects.toThrow("public IP");
  });

  it("validates redirect hops before transport and doesn't forward credentials across origins", async () => {
    const sender = vi.fn(async (url: URL, _signal: AbortSignal, _headers: Record<string, string>) => ({
      response: url.hostname === "careers.example.com" ? new Response(null, { status: 302, headers: { location: "https://next.example.com/jobs/1" } })
        : new Response("OK"), dispose: async () => undefined,
    }));
    const network = createPublicFetcher(async host => host.startsWith("next") ? [{ address: "192.168.0.1", family: 4 }] : publicAnswers(), sender, 0);
    await expect(network("https://careers.example.com/jobs/1")).rejects.toThrow("public IP");
    expect(sender).toHaveBeenCalledTimes(1);
    sender.mockClear();
    await expect(createPublicFetcher(publicAnswers, sender, 0)("https://careers.example.com/jobs/1", {
      headers: { "X-Subscription-Token": "token" },
    })).resolves.toMatchObject({ text: "OK" });
    expect(sender.mock.calls[0][2]["X-Subscription-Token"]).toBe("token");
    expect(sender.mock.calls[1][2]["X-Subscription-Token"]).toBeUndefined();
  });

  it("limits response bytes and DNS wait, and backs off after a Retry-After response", async () => {
    const response = vi.fn(async () => ({ response: new Response("too many bytes"), dispose: async () => undefined }));
    await expect(createPublicFetcher(publicAnswers, response, 0)("https://career.example.com", { maxBytes: 3 })).rejects.toThrow("size limit");
    await expect(createPublicFetcher(async () => new Promise(() => undefined), response, 0)("https://career.example.com", { timeoutMs: 15 }))
      .rejects.toHaveProperty("name", "TimeoutError");
    response.mockClear().mockImplementation(async () => ({
      response: new Response(null, { status: 429, headers: { "Retry-After": "30" } }), dispose: async () => undefined,
    }));
    const fetch = createPublicFetcher(publicAnswers, response, 0);
    await expect(fetch("https://career.example.com")).rejects.toThrow("429");
    await expect(fetch("https://career.example.com")).rejects.toThrow("cooling down");
    expect(response).toHaveBeenCalledTimes(1);
  });
});

describe("verified employer discovery", () => {
  it("reads JSON-LD graphs, preserves explicit facts, and ignores foreign canonicals", () => {
    const url = new URL("https://careers.example.com/backend?utm_campaign=x&utm_medium=y");
    const job = parseEmployerPage(`<link rel=canonical href="https://elsewhere.com/fake">${structured({ "@graph": [posting] })}`, url, () => true, false);
    expect(job).toMatchObject({
      title: posting.title, description: "Build services for our product.", company: "Example Employer", country: "CA",
      salary: { min: 80_000, max: 120_000, currency: "CAD", unit: "year" }, requisitionId: "REQ-2", skills: ["SQL", "TypeScript"],
      url: "https://careers.example.com/backend",
    });
    expect(job?.official).toBeUndefined();
    expect(parseEmployerPage(structured({ "@graph": [posting, { ...posting, title: "Another job" }] }), url, () => true, false)).toBeUndefined();
  });

  it("requires job-specific markup plus an apply control for the HTML fallback", () => {
    const url = new URL("https://careers.example.com/backend");
    const content = `<main data-job-detail><h1 data-job-title>Platform Engineer</h1><p data-job-company>Employer</p>
      <p data-job-location>Toronto, Canada</p><p data-job-description>Build a robust platform that supports hundreds of customers and maintain the deployment process.</p>
      <a href="/backend/apply">Apply now</a></main>`;
    expect(parseEmployerPage(content, url, () => true, false)).toMatchObject({ title: "Platform Engineer", country: "CA" });
    expect(parseEmployerPage(content.replace("Apply now", "Read more"), url, () => true, false)).toBeUndefined();
    expect(parseEmployerPage("<h1>Platform Engineer</h1><a href='/apply'>Apply now</a>", url, () => true, false)).toBeUndefined();
  });

  it("never fetches unapproved Brave results, rechecks canonical job paths and doesn't reuse search results", async () => {
    const hint = "https://www.amazon.jobs/en/jobs/91/backend?utm_source=brave";
    const canonical = "https://www.amazon.jobs/en/jobs/91/backend-developer";
    const forbidden = "https://aggregator.com/imaginary-job";
    const fetch = vi.fn(async (input: string | URL) => {
      const url = String(input);
      if (url.startsWith("https://api.search.brave.com/")) return ok(input, JSON.stringify({
        web: { results: [{ url: forbidden, title: "Fake job" }, { url: hint, title: "Fake title", description: "Fake description" }] },
      }));
      if (url === "https://www.amazon.jobs/robots.txt") throw new PublicFetchError("Not found", 404);
      if (url === hint || url === canonical) return ok(input, `<link rel="canonical" href="${canonical}">${structured(posting)}`);
      throw new Error("Unapproved URL");
    });
    // Apply the fetch-layer scope to the fixture transport too.
    const guarded = async (input: string | URL, options?: Parameters<ReturnType<typeof createPublicFetcher>>[1]) => {
      if (options?.allowed && !await options.allowed(new URL(input))) throw new Error("Not permitted");
      return fetch(input);
    };
    for (let count = 0; count < 2; count++) {
      await expect(discoverPublicJobs(guarded, { query: "Backend Developer", country: "CA", location: "Toronto" }, "key"))
        .resolves.toEqual([expect.objectContaining({ title: posting.title, url: canonical, official: true })]);
    }
    expect(fetch.mock.calls.filter(([url]) => String(url).includes("api.search.brave.com"))).toHaveLength(2);
    expect(fetch.mock.calls.filter(([url]) => String(url) === canonical)).toHaveLength(2);
    expect(fetch.mock.calls.some(([url]) => String(url) === forbidden)).toBe(false);
  });

  it("allows deliberate manual import on a new employer site but obeys its robots policy", async () => {
    expect(robotsAllows("User-agent: *\nDisallow: /jobs\nAllow: /jobs/public$\n", new URL("https://company.com/jobs/public"))).toBe(true);
    expect(robotsAllows("User-agent: *\nDisallow: /jobs/*/internal$\n", new URL("https://company.com/jobs/33/internal"))).toBe(false);
    const touched = vi.fn();
    const fetch = createPublicFetcher(publicAnswers, async url => {
      touched(url.pathname);
      const robots = url.pathname === "/robots.txt";
      return { response: new Response(robots ? "User-agent: *\nDisallow: /jobs/private" : structured(posting),
        { headers: { "content-type": robots ? "text/plain" : "text/html" } }), dispose: async () => undefined };
    }, 0);
    await expect(importPublicJob(fetch, "https://company.com/jobs/public")).resolves.toMatchObject({ title: posting.title });
    await expect(importPublicJob(fetch, "https://company.com/jobs/private")).rejects.toThrow("outside the permitted source");
    expect(touched).not.toHaveBeenCalledWith("/jobs/private");
  });
});

describe("learning resources", () => {
  it("needs no network for relevant, explicitly curated official resources", async () => {
    const fetch = vi.fn();
    await expect(searchLearning(fetch, "C#")).resolves.toEqual([
      expect.objectContaining({ provider: "Microsoft Learn", price: "free", verification: "curated", language: "en" }),
    ]);
    await expect(searchLearning(fetch, "Cabinetmaking")).resolves.toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("reads pricing, language and popularity only from the resource page and preserves unknowns", () => {
    const url = new URL("https://www.coursera.org/learn/example-sql");
    const material = { "@type": "Course", name: "Learning SQL", inLanguage: "fr-CA",
      offers: { price: 39 }, aggregateRating: { ratingCount: 123 }, datePublished: "2025-11-10" };
    expect(parseLearningPage(structured(material), url, "sql", "2026-01-02")).toMatchObject({
      kind: "course", title: "Learning SQL", price: "paid", language: "fr-CA", sourceDate: "2025-11-10",
      checkedAt: "2026-01-02", popularity: "123 ratings (provider-reported)", verification: "live",
    });
    expect(parseLearningPage(structured({ "@type": "Course", name: "Learning SQL" }), url, "sql"))
      .toMatchObject({ price: "unknown", language: "unknown", popularity: undefined });
    expect(parseLearningPage(structured(material), url, "python")).toBeUndefined();
  });

  it("uses only freshly verified resource content and falls back to relevant curated links", async () => {
    const live = "https://www.coursera.org/learn/example-sql";
    const calls: string[] = [];
    const fetch = createPublicFetcher(publicAnswers, async url => {
      calls.push(url.href);
      const brave = url.hostname === "api.search.brave.com";
      const robots = url.pathname === "/robots.txt";
      const payload = brave ? JSON.stringify({ web: { results: [
        { url: "https://not-approved.com/sql", title: "SQL syllabus" },
        { url: live, title: "Misleading search title", description: "Free, 121 views" },
      ] } }) : robots ? "User-agent: *\nAllow: /" : structured({ "@type": "Course", name: "Practical SQL" });
      return {
        response: new Response(payload, { headers: { "content-type": brave ? "application/json" : robots ? "text/plain" : "text/html" } }),
        dispose: async () => undefined,
      };
    }, 0);
    await expect(searchLearning(fetch, "sql", "key")).resolves.toEqual([
      expect.objectContaining({ title: "Practical SQL", url: live, price: "unknown", popularity: undefined, verification: "live" }),
      expect.objectContaining({ provider: "PostgreSQL", verification: "curated" }),
    ]);
    expect(calls.some(url => url.includes("not-approved.com"))).toBe(false);
    await expect(searchLearning(async () => { throw new PublicFetchError("Source returned HTTP 429", 429); }, "sql", "key"))
      .resolves.toEqual([expect.objectContaining({ verification: "curated" })]);
  });
});
