# Job Monitor

## Official posting check

Enter a job URL, or paste the company and job title or requisition ID. Include the location and requisition ID when available. LinkedIn, Indeed, Glassdoor and other restricted pages are not read. If import fails, paste the details and check again. Readable fields take precedence over pasted values. The check uses static public import rules, never the manual Chromium fallback.

BestMe checks matching enabled Greenhouse and Lever boards. With a Brave key it also searches the US and Canada using company, title, location and requisition ID, not your résumé or the original URL. Only independently read, recognized employer routes and supported ATS postings count as evidence. A directly supplied official posting can be checked without web discovery. Checks do not save a match or schedule a search.

- **Verified official posting:** the employer and title agree, backed by a matching requisition ID, exact location when no ID was supplied, or a directly read official posting.
- **Possible match:** the employer and title or requisition ID agree but identifying details are incomplete or different. Conflicting requisition IDs exclude a candidate.
- **Stale:** an official candidate lists a deadline that has passed. Age alone is not proof of closure.
- **Unverified:** no qualifying official evidence was read. This can reflect unavailable pages, incomplete coverage or missing details, not a fake posting.

Review the matching fields, date and source link. Even a verified posting does not establish that the company intends to hire or is accepting applications.

## Manual URL import in Match a role

Walmart US English job pages (`https://careers.walmart.com/us/en/jobs/R-…`) are also supported in Official posting check. The role details must match the requisition ID and show an active Apply now control. The parser excludes navigation and related jobs.

Glassdoor company overview links describe an employer, not a single vacancy.
For Glassdoor, LinkedIn and Indeed use the direct employer posting URL when available,
or open the original in your browser and paste a specific job description.

Paste a single employer posting URL and choose **Import job**. BestMe first uses supported Greenhouse/Lever APIs or parses JobPosting JSON-LD and job-specific HTML. Review the title and description before matching. Employment type, work mode and pay appear when available. **Edit** creates a manual copy for matching, separate from the original posting and its source history.

Both **Import job** and **Official posting check** recognize public Greenhouse and Lever posting links, including Lever EU and application links. An employer page can also identify a posting through an embedded job frame, a single unambiguous ATS link on a job detail page, or a job ID in the path or query (such as `gh_jid` or `lever-job-id`) paired with an explicit board embed or matching link. BestMe checks the employer page against `robots.txt` and reads the exact posting from the public ATS API, without loading the third-party frames or scripts. The official evidence is the ATS posting, not an endorsement of the linking site. A homepage, a board name alone or conflicting links without a unique match cannot select a role. If the page doesn't identify the board, use the direct posting link or paste the description.

Only manual imports can try an isolated Chromium window after static parsing fails. This is limited to eligible public HTTPS job detail pages with scripts. The temporary window receives the checked document, has no BestMe preload or shared login, and may request only bounded same-origin GET scripts and JSON through the public fetcher and robots checks. The render times out after 12 seconds. Sites requiring sign-in, verification, third-party scripts or other unsupported resources may still need manual paste. Scheduled monitoring never launches this renderer.

Run `npm exec -- electron scripts/render-smoke.mjs` from the source checkout to test a simulated dynamic posting without contacting a publisher.

## Keyword monitoring

Save a role query, country or countries, optional location, resume version and interval (1–168 hours). In **Keywords**, enter one term or comma-separated alternatives, for example `cloud engineer, data analyst`. Each group requires all its meaningful terms in the title or description, in any order. Location filters apply to every group. Use separate saved searches for different schedules.

Job Monitor runs while BestMe is open or in the tray. **Run now** uses the same discovery settings and works for paused searches. **Monitor results** combines background postings across searches even if scoring fails or the score is below your notification threshold. It shows the posting link, employer, location, pay when disclosed, dates, provenance and latest status. Deleting a search keeps its results. Manual match history is separate.

## What each search covers

- **Any company (Web + enabled company boards)** is the default for new and existing saved searches. BestMe reads enabled company boards for the selected markets. With a Brave Search API key in Settings, it also searches the public web for individual job pages, including employers outside the monitored list. Without a key, the run uses company boards only and reports that in its saved status. A web search outage does not block company boards.
- **Only monitored companies** reads the eligible enabled company boards and skips web discovery. It does not need a Brave key. It uses the same query and location filters, results list, and scoring workflow.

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
