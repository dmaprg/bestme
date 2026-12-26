# Job Monitor

## Manual URL import in Match a role

Glassdoor company overview links describe an employer, not a single vacancy.
For Glassdoor, LinkedIn and Indeed use the direct employer posting URL when available,
or open the original in your browser and paste a specific job description.

Paste a single employer posting URL and choose **Import job**. BestMe first uses supported Greenhouse/Lever APIs or parses JobPosting JSON-LD and job-specific HTML. Review the title and description before matching. Employment type, work mode and pay appear when available. **Edit** creates a manual copy for matching, separate from the original posting and its source history.

Only manual imports can try an isolated Chromium window after static parsing fails. This is limited to eligible public HTTPS job detail pages with scripts. The temporary window receives the checked document, has no BestMe preload or shared login, and may request only bounded same-origin GET scripts and JSON through the public fetcher and robots checks. The render times out after 12 seconds. Sites requiring sign-in, verification, third-party scripts or other unsupported resources may still need manual paste. Scheduled monitoring never launches this renderer.

Run `npm exec -- electron scripts/render-smoke.mjs` from the source checkout to test a simulated dynamic posting without contacting a publisher.

Save a role query, country or countries, optional location, and a resume version. Job Monitor runs on your schedule while BestMe is open or in the tray. **Run now** uses the same discovery settings and works for paused searches. Matching postings go to the archive even if scoring fails or the score is below your notification threshold.

## What each search covers

- **Any company (Web + enabled company boards)** is the default for new and existing saved searches. BestMe reads enabled company boards for the selected markets. With a Brave Search API key in Settings, it also searches the public web for individual job pages, including employers outside the monitored list. Without a key, the run uses company boards only and reports that in its saved status. A web search outage does not block company boards.
- **Only monitored companies** reads the eligible enabled company boards and skips web discovery. It does not need a Brave key. It uses the same query and location filters, archive, and scoring workflow.

Each run reports eligible boards read, postings read, active matches, and web coverage or the reason web discovery ran only partially or did not run. The total is deduplicated across sources. A partial region or unavailable feed can be retried; an absent Brave key is a normal board-only run.

## Default company boards

Google, Chase (JPMorganChase), Walmart, and Boeing are available as **career-site shortcuts** in Job Monitor. BestMe does not substitute invented Greenhouse or Lever feeds for these companies. It ships these four verified public ATS feeds so scheduled monitoring starts with a working mix of industries:

- **Stripe** (payments), [Greenhouse board API](https://boards-api.greenhouse.io/v1/boards/stripe/jobs?content=true), US and Canada.
- **Airbnb** (travel), [Greenhouse board API](https://boards-api.greenhouse.io/v1/boards/airbnb/jobs?content=true), US and Canada.
- **Hermeus** (aerospace), [Lever board API](https://api.lever.co/v0/postings/hermeus?mode=json), US.
- **Glossier** (beauty retail), [Greenhouse board API](https://boards-api.greenhouse.io/v1/boards/glossier/jobs?content=true), US and Canada.

If an existing list still matches the four v1.0 defaults aside from enabled switches or ordering, BestMe updates the defaults and preserves each slot's enabled setting and position. A list with additions, removals, renamed companies, or changed markets is left intact. The archive is not cleared. Manage Company Job Sources lets you enable, remove, or add public Greenhouse and Lever boards.

## Which sources are usable?

**Greenhouse and Lever** are employer applicant tracking systems (ATS), not broad job search indexes. BestMe uses their documented public posting APIs and uses the exact posting API when search returns a matching ATS job URL. An employer-operated feed or recognized official careers route gives better provenance; it does not guarantee a current vacancy, a genuine hiring effort, or a response.

**Brave Search** supplies candidate URLs, never job titles, descriptions, salaries, or other archived fields. BestMe independently reads public publisher pages that look like individual job postings, or reads the exact ATS API. Ordinary web pages must pass public HTTP(S), DNS address validation and pinning, redirect and `robots.txt` checks. Candidate, per-publisher, and concurrent request limits keep each run bounded. BestMe skips known aggregators, blocked or sign-in routes, and pages that do not yield an individual posting. It does not sign in, follow application links, or use browser automation. Unknown publisher pages are marked **Public publisher (unverified)** even when a posting can be read; they are not treated as verified employer feeds.

**LinkedIn and Indeed** are usable in your browser. The form and each saved search offer US and/or Canada links built from that query and location. Open the link, review the result in your browser, and copy the description. In BestMe, open **Match a role**, choose **Paste job description**, paste the text, and run the match. This is a manual review, not an official observation. Search-engine listings from these platforms can be hints; BestMe never fetches pages on them automatically, including when a platform URL is entered for import. Direct API automation would require appropriate partner or search permissions; no such integration is configured here.
