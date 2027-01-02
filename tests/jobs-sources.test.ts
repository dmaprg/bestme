import { describe, expect, it, vi } from "vitest";
import { jobSchema, jobSearchLinks } from "../src/core/jobs";
import { defaultSources, sourceSchema } from "../src/main/jobs";
import { boardPosting, fetchBoard, parseBoardJob } from "../src/main/jobs/boards";
import { discoverPublicJobs, importPublicJob } from "../src/main/jobs/discovery";
import { createPublicFetcher, isPublicAddress, pinPublicHost, PublicFetchError, publicUrl } from "../src/main/jobs/http";
import { parseLearningPage, searchLearning } from "../src/main/jobs/learning";
import { parseEmployerPage } from "../src/main/jobs/parse";
import { robotsAllows } from "../src/main/jobs/robots";
import { employerSite } from "../src/main/jobs/employer";
import { verifyPosting } from "../src/main/jobs/verification";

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

describe("official posting check", () => {
  const board = { ...defaultSources[0], company: "Affirm", slug: "affirm" };
  const fields = { company: "Affirm Inc.", title: gh.title, requisitionId: "r-42" };
  const active = { ...gh, application_deadline: "2099-01-01" };

  it("uses pasted fields for excluded URLs without requesting the site; distinguishes weak, conflicting and expired evidence", async () => {
    const wire = vi.fn(async (url: string | URL) => ok(url, JSON.stringify({ jobs: [active] })));
    const url = "https://www.linkedin.com/jobs/view/1";
    expect(await verifyPosting(wire, { url }, [board])).toMatchObject({ unreadable: true, status: "unverified" });
    expect(wire).not.toHaveBeenCalled();
    expect(await verifyPosting(wire, { url, ...fields }, [board])).toMatchObject({
      unreadable: true, status: "verified", boardsRead: 1,
      reason: "found", evidence: [{ matched: ["Company", "Job title", "Job ID"], job: { official: true } }],
    });
    expect(wire.mock.calls.map(([target]) => new URL(target).hostname)).toEqual(["boards-api.greenhouse.io", "api.lever.co"]);
    expect(await verifyPosting(wire, { ...fields, requisitionId: "" }, [board])).toMatchObject({ status: "unverified", reason: "similar", evidence: [{ status: "possible" }] });
    expect((await verifyPosting(wire, { ...fields, requisitionId: "R-777" }, [board])).status).toBe("unverified");
    const stale = async (url: string | URL) => ok(url, JSON.stringify({ jobs: [{ ...gh, application_deadline: "2000-01-01" }] }));
    expect((await verifyPosting(stale, fields, [board])).status).toBe("stale");
  });

  it("compares independent employer evidence with a readable publisher and ignores search snippets and unrelated publishers", async () => {
    const source = "https://example.com/jobs/123";
    const requests: URL[] = [];
    const respond = (url: URL) => {
      requests.push(url);
      if (url.pathname === "/robots.txt") return new Response("User-agent: *\nAllow: /");
      if (url.href === source) return new Response(structured({ ...posting, title: gh.title, hiringOrganization: { name: "Affirm" },
        identifier: { value: "R-42" } }), { headers: { "content-type": "text/html" } });
      if (url.hostname === "api.search.brave.com") return Response.json({ web: { results: [
        { url: "https://other.com/jobs/123", title: gh.title },
        { url: "https://indeed.com/jobs/123" }, { url: gh.absolute_url },
      ] } });
      if (url.hostname === "boards-api.greenhouse.io") return Response.json(active);
      throw new Error("Unexpected URL");
    };
    const fetch = createPublicFetcher(publicAnswers, async url => ({ response: respond(url), dispose: async () => {} }), 0);
    const result = await verifyPosting(fetch, { url: source }, [], "key");
    expect(result).toMatchObject({ status: "verified", web: "checked", evidence: [{ job: { company: "Affirm", source: "greenhouse" } }] });
    expect(requests.some(url => ["indeed.com", "other.com"].includes(url.hostname))).toBe(false);
    expect(requests.find(url => url.hostname === "api.search.brave.com")?.searchParams.get("q")).toContain("Affirm R-42 Platform Engineer");
  });

  it("respects robots on the input and official candidates and never treats a Brave snippet as proof", async () => {
    const requests: URL[] = [];
    const fetch = createPublicFetcher(publicAnswers, async url => {
      requests.push(url);
      const response = url.hostname === "api.search.brave.com"
        ? Response.json({ web: { results: [{ url: "https://jobs.apple.com/en-us/details/123", title: gh.title }] } })
        : new Response("User-agent: *\nDisallow: /");
      return { response, dispose: async () => {} };
    }, 0);
    expect(await verifyPosting(fetch, { ...fields, company: "Apple", url: "https://example.com/jobs/123" }, [], "key"))
      .toMatchObject({ status: "unverified", unreadable: true, evidence: [] });
    expect([...new Set(requests.filter(url => ["example.com", "jobs.apple.com"].includes(url.hostname)).map(url => url.pathname))]).toEqual(["/robots.txt"]);
  });

  const text = "You will design and run the payment services that our customers rely on every day. Requirements: five years with Go, PostgreSQL and Kubernetes.";
  const page = (changes = {}, extra = "") => structured({ ...posting, title: "AI Engineer", hiringOrganization: { name: "Stripe" }, description: text, validThrough: "2099-01-01", ...changes }) + extra;
  const serve = (pages: Record<string, string | number>) => createPublicFetcher(publicAnswers, async url => {
    const found = url.pathname === "/robots.txt" ? "User-agent: *\nAllow: /" : pages[url.origin + url.pathname];
    return { response: typeof found === "string" ? new Response(found, { headers: { "content-type": url.pathname === "/robots.txt" ? "text/plain" : /^[[{]/.test(found) ? "application/json" : "text/html" } })
      : new Response("", { status: found ?? 404 }), dispose: async () => {} };
  }, 0);

  it("verifies an open page on the employer's own site, and reports closed, removed and changed pages", async () => {
    const url = "https://stripe.com/careers/listing/ai-engineer/8144196";
    const check = (html: string | number, more = {}) => verifyPosting(serve({ [url]: html }), { url, ...more }, []);
    expect(await check(page())).toMatchObject({ status: "verified", reason: "own-site", unreadable: false, evidence: [{ job: { url, official: true } }] });
    expect(await check(page(), { description: text })).toMatchObject({ status: "verified" });
    expect(await check(page(), { description: "Lead a bakery team, plan the morning shifts, order flour and keep the shop clean and friendly." })).toMatchObject({ status: "unverified", reason: "differs" });
    expect(await check(page({}, "<body><p>This job is no longer available.</p></body>"))).toMatchObject({ status: "stale", reason: "closed" });
    expect(await check(page({}, "<body><p hidden>This job is no longer available.</p></body>"))).toMatchObject({ status: "verified" });
    expect(await check(page({ validThrough: "2020-01-01" }))).toMatchObject({ status: "stale", reason: "closed" });
    expect(await check(404)).toMatchObject({ status: "stale", reason: "removed", unreadable: false });
  });

  it("tells an employer's own address from job platforms and unrelated sites", () => {
    const own = (url: string, company: string) => employerSite(new URL(url), company);
    for (const [url, company] of [
      ["https://jobs.nvidia.com/careers/job?pid=1", "NVIDIA"], ["https://join.disneycareers.com/job/1", "The Walt Disney Company"],
      ["https://nvidia.wd5.myworkdayjobs.com/en-US/External/job/1", "NVIDIA Corporation"], ["https://jobs.ashbyhq.com/linear/1", "Linear"],
      ["https://careers.acme.co.uk/jobs/1", "Acme Ltd"],
    ]) expect(own(url, company), url).toBe(true);
    for (const [url, company] of [
      ["https://www.linkedin.com/jobs/view/1", "LinkedIn"], ["https://www.jobleads.com/us/job/1", "Jobleads"], ["https://stripe-payroll.com/jobs/1", "Stripe"],
      ["https://evil.wd5.myworkdayjobs.com/External/job/1", "NVIDIA"], ["https://technology.com/jobs/1", "Acme Technology"], ["http://stripe.com/jobs/1", "Stripe"],
    ]) expect(own(url, company), url).toBe(false);
  });

  it("verifies a posting from a job platform only when the same text is open at the employer", async () => {
    const url = "https://www.linkedin.com/jobs/view/77/";
    const browse = (job = {}) => vi.fn(async () => ({ page: url, job: { title: "AI Engineer", company: "Stripe", location: "Kirkland, WA", description: text, url, ...job } }));
    const board = (content: string) => serve({ "https://boards-api.greenhouse.io/v1/boards/stripe/jobs": JSON.stringify({ jobs: [{ ...active, id: 8144196, company_name: "Stripe", title: "AI Engineer", requisition_id: "JR1",
      content, location: { name: "Seattle" }, absolute_url: "https://job-boards.greenhouse.io/stripe/jobs/8144196" }] }) });
    const open = browse();
    expect(await verifyPosting(board(`<p>${text}</p>`), { url: "https://www.linkedin.com/jobs/search/?currentJobId=77&trk=x" }, [], undefined, open))
      .toMatchObject({ status: "verified", reason: "found", unreadable: false, evidence: [{ job: { source: "greenhouse" }, matched: ["Company", "Job title", "Job description"] }] });
    expect(open).toHaveBeenCalledWith(url, true);
    expect(await verifyPosting(board("<p>Help shops choose the right card reader and train their teams on site.</p>"), { url }, [], undefined, browse()))
      .toMatchObject({ status: "unverified", reason: "similar" });
    expect(await verifyPosting(board("<p>x</p>"), { url }, [], undefined, browse({ company: "Unheard Of Labs" }))).toMatchObject({ status: "unverified", reason: "not-found" });
    expect(await verifyPosting(board("<p>x</p>"), { url }, [], undefined, async () => ({ reason: "signin" as const })))
      .toMatchObject({ status: "unverified", unreadable: true, needsUser: true, reason: "no-details" });
  });

  it("finds a posting on the employer's Eightfold careers site without a search key, and fills in its job number", async () => {
    const api = "https://jobs.nvidia.com/api/pcsx/";
    const requests: string[] = [];
    const positions = [{ id: 893398503905, name: "AI Engineer" }, { id: 893398806259, name: "AI Engineer" }, { id: 893398806000, name: "Other role" }];
    const fetch = createPublicFetcher(publicAnswers, async url => {
      requests.push(url.hostname + url.pathname);
      const id = url.searchParams.get("position_id");
      const response = url.pathname === "/robots.txt" ? new Response("User-agent: *\nDisallow: /\nAllow: /careers\nAllow: /api/pcsx", { headers: { "content-type": "text/plain" } })
        : url.href.startsWith(api + "search") ? Response.json({ data: { positions } })
        : id ? Response.json({ data: { name: "AI Engineer", displayJobId: id === "893398806259" ? "JR2030272" : "JR1", jobDescription: `<p>${text}</p>`, standardizedLocations: [id === "893398806259" ? "Santa Clara, CA, US" : "Pune, MH, IN"] } })
        : url.pathname === "/careers/job/893398806259" ? new Response(page({ hiringOrganization: { name: "NVIDIA Corporation" }, identifier: undefined }), { headers: { "content-type": "text/html" } })
        : new Response("", { status: 404 });
      return { response, dispose: async () => {} };
    }, 0);
    const linkedin = "https://www.linkedin.com/jobs/view/senior-ai-engineer-at-nvidia-77/";
    const browse = async () => ({ page: linkedin, job: { title: "AI Engineer", company: "NVIDIA", location: "Santa Clara, CA", description: text, url: linkedin } });
    expect(await verifyPosting(fetch, { url: linkedin }, [], undefined, browse)).toMatchObject({ status: "verified", reason: "found",
      evidence: [{ job: { url: "https://jobs.nvidia.com/careers/job/893398806259", requisitionId: "JR2030272" }, matched: ["Company", "Job title", "Location", "Job description"] }, {}] });
    expect(requests.some(request => request.includes("myworkdayjobs"))).toBe(false);
    expect(await verifyPosting(fetch, { url: "https://jobs.nvidia.com/careers/job/893398806259" }, [])).toMatchObject({ status: "verified", reason: "own-site", details: { requisitionId: "JR2030272" }, evidence: [{ job: { requisitionId: "JR2030272" } }] });
  });

  it("reads script-built employer pages in the browser and names the employer after the site", async () => {
    const url = "https://jobs.nvidia.com/careers/job?pid=893398806259";
    const browse = vi.fn(async () => ({ page: url, closed: false, job: { title: "Developer", description: `NVIDIA builds chips. At NVIDIA, ${text}`, url } }));
    const fetch = serve({ "https://jobs.nvidia.com/careers/job": "<div id=app></div><script src=/a.js></script>" });
    expect(await verifyPosting(fetch, { url }, [], undefined, browse)).toMatchObject({ status: "verified", reason: "own-site", details: { company: "NVIDIA" } });
  });
});

describe("public ATS sources", () => {
  const ghEndpoint = "https://boards-api.greenhouse.io/v1/boards/affirm/jobs/901?pay_transparency=true";
  const leverEndpoint = `https://api.eu.lever.co/v0/postings/palantir/${leverId}?mode=json`;
  const leverJob = { id: leverId, text: "Developer", descriptionPlain: "Work on public APIs" };

  function fixture(html: string, robots = "User-agent: *\nAllow: /") {
    const requests: string[] = [];
    const fetch = createPublicFetcher(publicAnswers, async url => {
      requests.push(url.href);
      const response = url.href === ghEndpoint ? Response.json({ ...gh, application_deadline: "2099-01-01" })
        : url.href === leverEndpoint ? Response.json(leverJob)
        : url.hostname === "example.com" && url.pathname === "/robots.txt" ? new Response(robots)
        : url.hostname === "example.com" ? new Response(html, { headers: { "content-type": "text/html" } })
        : undefined;
      if (!response) throw new Error("Unexpected destination");
      return { response, dispose: async () => {} };
    }, 0);
    return { fetch, requests };
  }

  it("uses exact API endpoints for query-based hosted jobs and retains a posting-specific canonical", async () => {
    const { fetch, requests } = fixture("");
    await expect(importPublicJob(fetch, "https://boards.greenhouse.io/Affirm?gh_jid=901&utm_source=a"))
      .resolves.toMatchObject({ id: "greenhouse:affirm:901" });
    await expect(importPublicJob(fetch, `https://jobs.eu.lever.co/palantir/?lever-job-id=${leverId}`))
      .resolves.toMatchObject({ id: `lever:palantir:${leverId}` });
    expect(requests).toEqual([ghEndpoint, leverEndpoint]);
    expect(parseBoardJob("greenhouse", "affirm", { ...gh, absolute_url: "https://boards.greenhouse.io/affirm?gh_jid=901" })?.url)
      .toBe("https://job-boards.greenhouse.io/affirm/jobs/901");
  });

  it.each([
    ["/careers?gh_jid=901", '<script src="//boards.greenhouse.io/embed/job_board/js?for=affirm"></script>'],
    ["/jobs/901", '<iframe src="https://job-boards.greenhouse.io/embed/job_board?for=affirm"></iframe>'],
    ["/jobs/engineer", '<iframe data-src="//boards.greenhouse.io/embed/job_app?for=affirm&amp;token=901"></iframe>'],
    ["/openings?jobId=901", `<a href="${gh.absolute_url}">A</a><a href="https://boards.greenhouse.io/affirm/jobs/902">B</a>`],
    ["/jobs/engineer", `<a href="${gh.absolute_url}">Role</a><a href="https://boards.greenhouse.io/affirm/jobs/901#app">Apply</a>`],
  ])("resolves an exact Greenhouse wrapper at %s without loading embeds", async (path, html) => {
    const { fetch, requests } = fixture(html);
    const url = `https://example.com${path}`;
    await expect(importPublicJob(fetch, url)).resolves.toMatchObject({ id: "greenhouse:affirm:901", official: true });
    expect(requests).toEqual(["https://example.com/robots.txt", url, ghEndpoint]);
  });

  it("verifies an EU Lever wrapper directly without search, rendering or third-party page requests", async () => {
    const { fetch, requests } = fixture(`<iframe src="https://other.com/apply"></iframe>
      <a href="https://jobs.eu.lever.co/palantir/${leverId}/apply?lever-source=web">Apply</a>`);
    const url = `https://example.com/careers?lever-job-id=${leverId}`;
    await expect(verifyPosting(fetch, { url }, [], "key")).resolves.toMatchObject({
      status: "verified", unreadable: false, evidence: [{ job: { id: `lever:palantir:${leverId}`, title: "Developer" } }],
    });
    expect(requests).toEqual(["https://example.com/robots.txt", url, leverEndpoint]);
  });

  it("does not guess a board or job, import homepages, or follow restricted or unauthorised embeds", async () => {
    const anchor = `<a href="${gh.absolute_url}">Role</a>`;
    for (const [path, html] of [
      ["/", anchor + structured(posting)], ["/jobs/902", anchor], ["/jobs?gh_jid=901", "<p>Affirm</p>"],
      ["/jobs/role?gh_jid=901&gh_jid=902", anchor], ["/jobs/role", `<title>Access denied</title>${anchor}`],
      ["/jobs/role", `${anchor}<iframe src="https://jobs.eu.lever.co/palantir/${leverId}"></iframe>`],
      ["/jobs/role", `<iframe src="https://boards.greenhouse.io.evil.com/affirm/jobs/901"></iframe>
        <a href="https://boards.greenhouse.io/affirm/jobs/901?access_token=secret">Role</a>`],
    ]) {
      const { fetch, requests } = fixture(html);
      await expect(importPublicJob(fetch, `https://example.com${path}`)).rejects.toThrow(/single job|No individual/);
      expect(requests.every(request => new URL(request).hostname === "example.com")).toBe(true);
    }
    const { fetch, requests } = fixture(anchor, "User-agent: *\nDisallow: /jobs");
    await expect(importPublicJob(fetch, "https://example.com/jobs/role")).rejects.toThrow("robots.txt");
    expect(requests).toEqual(["https://example.com/robots.txt"]);
  });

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
    const source = { id: "greenhouse:affirm", kind: "greenhouse", slug: "affirm", company: "Affirm", country: "both", enabled: true } as const;
    await expect(fetchBoard(wire, { ...source, enabled: false })).resolves.toEqual([]);
    expect(wire).not.toHaveBeenCalled();
    await expect(fetchBoard(wire, source)).resolves.toHaveLength(1);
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

describe("public publisher discovery", () => {
  it("imports only matching active Walmart role details and excludes other page content", async () => {
    const url = "https://careers.walmart.com/us/en/jobs/R-2561862";
    const html = `<div id="RoleDetails"><h1>Process Engineer</h1><div>Eastvale, CA 91752</div>
      <div>R-2561862</div><div>$88,000 - $132,000/yr</div>
      <div class="dangerousHtmlContent"><h2>Position Summary</h2><p>Improve distribution processes.</p></div></div>
      <button>Apply now</button><footer>Similar jobs</footer>`;
    await expect(importPublicJob(async input => ok(input, html), url, false, async () => true)).resolves.toMatchObject({
      company: "Walmart", title: "Process Engineer", requisitionId: "R-2561862", location: "Eastvale, CA 91752", official: true,
      salary: { min: 88000, max: 132000, unit: "year" }, description: "Position Summary\nImprove distribution processes.",
    });
    for (const invalid of [html.replace("R-2561862", "R-111"), html.replace("Apply now", "Closed")]) {
      expect(parseEmployerPage(invalid, new URL(url), () => true, false)).toBeUndefined();
    }
  });
  it("imports explicit job metadata and supplemental qualifications without running scripts", async () => {
    const url = "https://careers.example.com/jobs/engineer";
    const html = structured({ ...posting, qualifications: ["Use SQL", "Use SQL"], employmentType: ["FULL_TIME"],
      jobLocationType: "TELECOMMUTE" }) + "<script src='/app.js'></script>";
    const render = vi.fn();
    const job = await importPublicJob(async input => ok(input, html), url, false, async () => true, render);
    expect(job).toMatchObject({ description: "Build services for our product.\nUse SQL", employmentType: "FULL_TIME", workMode: "TELECOMMUTE" });
    expect(render).not.toHaveBeenCalled();
  });

  it("renders only permitted interactive job details and checks resource access", async () => {
    const url = "https://careers.example.com/jobs/engineer";
    const shell = "<main></main><script src='/app.js'></script>";
    const fetch = createPublicFetcher(publicAnswers, async target => ({
      response: new Response(target.pathname.endsWith(".js") ? "void 0" : shell,
        { headers: { "content-type": target.pathname.endsWith(".js") ? "text/javascript" : "text/html" } }),
      dispose: async () => undefined,
    }), 0);
    const robots = async (target: URL) => !target.pathname.startsWith("/private");
    const render = vi.fn<import("../src/main/jobs/render").RenderPosting>(async (page, resource) => {
      expect(page.text).toBe(shell);
      await expect(resource(new URL("/app.js", url), ["text/javascript"])).resolves.toMatchObject({ text: "void 0" });
      for (const path of ["/private.js", "/apply", "https://other.example.com/app.js"]) {
        await expect(resource(new URL(path, url), ["text/javascript"])).rejects.toThrow("outside the permitted source");
      }
      return structured(posting);
    });
    await expect(importPublicJob(fetch, url, false, robots, render)).resolves.toMatchObject({ title: posting.title, url });
    await expect(importPublicJob(fetch, url, true, robots, render)).rejects.toThrow("No individual");
    await expect(importPublicJob(fetch, url, false, async () => false, render)).rejects.toThrow("robots.txt");
    await expect(importPublicJob(async input => ok(input, `<title>Access denied</title>${shell}`), url, false, robots, render))
      .rejects.toThrow("No individual");
    expect(render).toHaveBeenCalledTimes(1);
  });

  it("extracts one marked detail without navigation or related roles and refuses lists", () => {
    const url = new URL("https://careers.example.com/jobs/123");
    const content = `<main><h1 data-automation-id="jobPostingHeader">Analyst</h1>
      <span data-job-company>Example</span><div data-automation-id="jobPostingDescription">
      Review business requirements and present monthly results to the product teams.
      <aside>Other roles</aside></div><a href="/apply">Apply</a></main>`;
    expect(parseEmployerPage(content, url, () => true, false)).toMatchObject({
      title: "Analyst", description: "Review business requirements and present monthly results to the product teams.",
    });
    expect(parseEmployerPage(content.repeat(2), url, () => true, false)).toBeUndefined();
  });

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

  it("skips non-job hints, rechecks canonical routes and doesn't reuse search results", async () => {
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

  it("reads a new publisher independently and never visits restricted platforms, aggregators, or an HTML ATS listing", async () => {
    const newcomer = "https://example-retail.com/careers/openings/backend-engineer";
    const atsHint = `https://jobs.lever.co/other-retailer/${leverId}/apply`;
    const excluded = [
      "https://ca.linkedin.com/jobs/view/123", "https://jobs.indeed.co.uk/jobs/123", "https://ca.indeed.com/viewjob?jk=123",
      "https://lnkd.in/d12345", "https://www.glassdoor.ca/jobs/backend-developer",
      "https://www.talent.com/jobs/backend-developer", "https://jobs.lever.co/other-retailer",
      "https://example-retail.com/careers/log-in", "https://example-retail.com/careers/jobs?search=backend",
      "https://example-retail.com/careers/openings/123?access_token=secret",
    ];
    const transport = vi.fn(async (url: URL) => {
      const brave = url.hostname === "api.search.brave.com";
      const ats = url.hostname === "api.lever.co";
      const robots = url.pathname === "/robots.txt";
      const text = brave ? JSON.stringify({ web: { results: [...excluded, newcomer, atsHint].map(href => ({
        url: href, title: "Not trusted", description: "Not trusted", location: "Not trusted", salary: "Not trusted",
      })) } }) : ats ? JSON.stringify({
        id: leverId, text: "Backend Developer", descriptionPlain: "Build and test our service.",
        categories: { location: "Toronto, ON" },
      }) : robots ? "User-agent: *\nAllow: /" : structured({ ...posting, url: newcomer });
      return { response: new Response(text, { headers: { "content-type": brave || ats ? "application/json" : robots ? "text/plain" : "text/html" } }),
        dispose: async () => undefined };
    });
    const fetch = createPublicFetcher(publicAnswers, transport, 0);
    const coverage = vi.fn();
    await expect(discoverPublicJobs(fetch, { query: "Backend Developer", country: "CA", location: "Toronto" }, "key", coverage))
      .resolves.toEqual([
        expect.objectContaining({ title: posting.title, company: "Example Employer", url: newcomer, source: "web",
          official: undefined, description: "Build services for our product.", salary: expect.objectContaining({ currency: "CAD" }) }),
        expect.objectContaining({ title: "Backend Developer", official: true, source: "lever" }),
      ]);
    expect(coverage).toHaveBeenCalledWith({ regions: 1, issues: [], checked: 2, published: 2 });
    expect(transport.mock.calls.map(([url]) => [url.hostname, url.pathname])).toEqual(expect.arrayContaining([
      ["example-retail.com", "/robots.txt"], ["example-retail.com", "/careers/openings/backend-engineer"],
      ["api.lever.co", `/v0/postings/other-retailer/${leverId}`],
    ]));
    expect(transport).toHaveBeenCalledTimes(4);
    await expect(importPublicJob(fetch, excluded[0])).rejects.toThrow("paste the job description");
    await expect(importPublicJob(fetch, excluded[2])).rejects.toThrow("paste the job description");
    expect(transport).toHaveBeenCalledTimes(4);
  });

  it("defends against cross-publisher redirects, fake canonical links, and application links to blocked sites", async () => {
    const base = "https://jobs.new-publisher.com";
    const detail = `<main data-job-detail><h1 data-job-title>Platform Engineer</h1><p data-job-company>New Publisher</p>
      <p data-job-location>Toronto, Canada</p><p data-job-description>Build a robust platform that supports hundreds of customers and maintain the deployment process.</p>
      <a href="https://ca.indeed.com/apply?job=5">Apply now</a></main>`;
    const transport = vi.fn(async (url: URL) => {
      const robots = url.pathname === "/robots.txt";
      let response = new Response(robots ? "User-agent: *\nAllow: /" : detail, {
        headers: { "content-type": robots ? "text/plain" : "text/html" },
      });
      if (url.pathname === "/jobs/redirecting") response = new Response(null,
        { status: 302, headers: { location: "https://www.linkedin.com/jobs/view/5" } });
      if (url.pathname === "/jobs/fake-canonical") response = new Response(structured({ ...posting, url: `${base}/jobs/nonexistent` }),
        { headers: { "content-type": "text/html" } });
      if (url.pathname === "/jobs/nonexistent") response = new Response(null, { status: 404 });
      return { response, dispose: async () => undefined };
    });
    const fetch = createPublicFetcher(publicAnswers, transport, 0);
    await expect(importPublicJob(fetch, `${base}/jobs/redirecting`, true)).rejects.toThrow("outside the permitted source");
    await expect(importPublicJob(fetch, `${base}/jobs/fake-canonical`, true)).rejects.toThrow("canonical job URL");
    await expect(importPublicJob(fetch, `${base}/jobs/platform-engineer`, true)).rejects.toThrow("No individual public job posting");
    expect(transport.mock.calls.every(([url]) => url.hostname === "jobs.new-publisher.com")).toBe(true);
  });

  it("bounds and balances the URLs checked for two markets", async () => {
    const fetch = vi.fn(async (input: string | URL) => {
      const url = new URL(input);
      if (url.hostname === "api.search.brave.com") {
        const region = url.searchParams.get("country")!.toLowerCase();
        return ok(input, JSON.stringify({ web: { results: Array.from({ length: 28 }, (_, index) => ({
          url: `https://${index < 7 ? "repeat" : `publisher-${index}`}-${region}.example.com/jobs/backend-${index}`,
        })) } }));
      }
      if (url.pathname === "/robots.txt") return ok(input, "User-agent: *\nAllow: /");
      return ok(input, "<h1>Not a posting</h1>");
    });
    const guarded = async (input: string | URL, options?: Parameters<ReturnType<typeof createPublicFetcher>>[1]) => {
      if (options?.allowed && !await options.allowed(new URL(input))) throw new Error("Not permitted");
      return fetch(input);
    };
    const coverage = vi.fn();
    await expect(discoverPublicJobs(guarded, { query: "Backend", country: "both", location: "" }, "key", coverage)).resolves.toEqual([]);
    expect(coverage).toHaveBeenCalledWith({ regions: 2, issues: [], checked: 24, published: 0 });
    const pages = fetch.mock.calls.map(([url]) => new URL(url)).filter(url => url.pathname.startsWith("/jobs/"));
    expect(pages.filter(url => url.hostname.endsWith("-ca.example.com"))).toHaveLength(12);
    expect(pages.filter(url => url.hostname.startsWith("repeat-us."))).toHaveLength(4);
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

describe("manual browser search links", () => {
  it("encodes the current query and returns separate links for the selected markets", () => {
    const links = jobSearchLinks({ query: "C++ & Québec", location: "Montréal", country: "both" });
    expect(links.map(link => link.region)).toEqual(["US", "CA"]);
    expect(links.map(link => new URL(link.indeed).hostname)).toEqual(["www.indeed.com", "ca.indeed.com"]);
    expect(new URL(links[1].indeed).searchParams.get("q")).toBe("C++ & Québec");
    expect(new URL(links[1].linkedin).searchParams.get("location")).toBe("Montréal, Canada");
    expect(new URL(links[0].linkedin).searchParams.get("keywords")).toBe("C++ & Québec");
    expect(jobSearchLinks({ query: "Platform Engineer", location: "", country: "CA" }).map(link => link.region)).toEqual(["CA"]);
  });

  it("keeps long multi-byte searches openable on Windows without damaging characters or the location", () => {
    const [link] = jobSearchLinks({ query: "工具😀".repeat(100), location: `${"臺".repeat(130)}, Canada`, country: "CA" });
    expect(link.shortened).toBe(true);
    for (const [href, key] of [[link.linkedin, "keywords"], [link.indeed, "q"]]) {
      expect(href.length).toBeLessThanOrEqual(2048);
      expect(new URL(href).searchParams.get(key)).toMatch(/^[工具😀]+$/u);
    }
    expect(new URL(link.linkedin).searchParams.get("location")).toBe(`${"臺".repeat(130)}, Canada`);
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
