import { z } from "zod";

export const clipboardJob = z.object({
  title: z.string().trim().min(1).max(250), description: z.string().trim().min(20).max(60_000),
  url: z.string().max(2048).refine(value => {
    const url = URL.parse(value)
    return url?.protocol === 'https:' && !url.username && !url.password &&
      (!/[?#]/.test(value) || /^https:\/\/jobs\.nvidia\.com\/careers\/job\?pid=\d{1,20}$/.test(value)
        // Only a parameter that identifies the job. See postingAddress in extension/selection.js.
        || /^https:\/\/[^?#]+\?(?:jk|jl|gh_jid|job_?id|jobseqno|req(?:uisition)?_?id)=[\w-]{1,64}$/i.test(value))
  }),
  company: z.string().trim().max(250).optional(), location: z.string().trim().max(500).optional(),
  workMode: z.string().trim().max(100).optional(), payText: z.string().trim().max(160).optional()
})
export type ClipboardJob = z.infer<typeof clipboardJob>
export const jobPrefix = 'BestMe-Job: '
export function parseClipboardJob(text: string): ClipboardJob {
  if (text.startsWith(jobPrefix) && text.length <= 512_000) {
    try {
      const result = clipboardJob.safeParse(JSON.parse(text.slice(jobPrefix.length)))
      if (result.success) return result.data
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error
    }
  }
  throw new Error('Invalid job data on the clipboard.')
}

export const jobSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  company: z.string().min(1),
  description: z.string().min(1),
  url: z.url({ protocol: /^https?$/ }),
  source: z.string().min(1),
  location: z.string(),
  employmentType: z.string().optional(),
  workMode: z.string().optional(),
  country: z.enum(["US", "CA"]).optional(),
  salary: z.object({
    min: z.number().nonnegative(),
    max: z.number().nonnegative(),
    currency: z.enum(["USD", "CAD"]),
    unit: z.enum(["hour", "year"]),
  }).refine(({ min, max }) => min <= max, { message: "Invalid salary range" }).optional(),
  payText: z.string().optional(),
  postedAt: z.string().optional(),
  validThrough: z.string().optional(),
  requisitionId: z.string().optional(),
  official: z.boolean().optional(),
  skills: z.array(z.string()).optional(),
});

export type Job = z.infer<typeof jobSchema>;
export const manualJobSchema = jobSchema.extend({ url: z.literal(""), source: z.literal("manual") });

export const boardSlugPattern = /^[a-z\d][a-z\d_-]{0,79}$/i;
export const sourceSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(["greenhouse", "lever"]),
  slug: z.string().regex(boardSlugPattern).transform(slug => slug.toLowerCase()),
  company: z.string().trim().min(1),
  country: z.enum(["US", "CA", "both"]),
  enabled: z.boolean(),
});

export type BoardSource = z.infer<typeof sourceSchema>;

const legacyDefaultSources: BoardSource[] = [
  { id: "greenhouse:affirm", kind: "greenhouse", slug: "affirm", company: "Affirm", country: "both", enabled: true },
  { id: "greenhouse:figma", kind: "greenhouse", slug: "figma", company: "Figma", country: "US", enabled: true },
  { id: "lever:palantir", kind: "lever", slug: "palantir", company: "Palantir", country: "US", enabled: true },
  { id: "lever:omnidian", kind: "lever", slug: "omnidian", company: "Omnidian", country: "US", enabled: true },
];

export const defaultSources: BoardSource[] = [
  { id: "greenhouse:stripe", kind: "greenhouse", slug: "stripe", company: "Stripe", country: "both", enabled: true },
  { id: "greenhouse:airbnb", kind: "greenhouse", slug: "airbnb", company: "Airbnb", country: "both", enabled: true },
  { id: "lever:hermeus", kind: "lever", slug: "hermeus", company: "Hermeus", country: "US", enabled: true },
  { id: "greenhouse:glossier", kind: "greenhouse", slug: "glossier", company: "Glossier", country: "both", enabled: true },
];

export function migrateDefaultSources(saved: BoardSource[]): BoardSource[] {
  if (saved.length !== legacyDefaultSources.length || !legacyDefaultSources.every(expected => saved.some(source =>
    Object.keys(source).length === Object.keys(expected).length &&
    source.id === expected.id && source.kind === expected.kind && source.slug === expected.slug &&
    source.company === expected.company && source.country === expected.country && typeof source.enabled === "boolean"))) return saved;
  return saved.map(source => ({
    ...defaultSources[legacyDefaultSources.findIndex(legacy => legacy.id === source.id)], enabled: source.enabled
  }));
}

export const careerShortcuts = [
  { name: "Google", url: "https://www.google.com/about/careers/applications/jobs/results/" },
  { name: "Chase", url: "https://careers.jpmorgan.com/us/en/chase" },
  { name: "Walmart", url: "https://careers.walmart.com/" },
  { name: "Boeing", url: "https://jobs.boeing.com/" },
];

function setBrowserKeywords(url: URL, key: string, query: string): boolean {
  url.searchParams.set(key, query);
  if (url.href.length <= 2048) return false;
  // Electron's Windows external-link handling has a roughly 2 KB URL limit.
  // Keep the location and market intact, and never split a Unicode code point.
  const points = Array.from(query);
  let low = 0;
  let high = points.length - 1;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    url.searchParams.set(key, points.slice(0, mid).join("").trimEnd());
    if (url.href.length <= 2048) low = mid;
    else high = mid - 1;
  }
  url.searchParams.set(key, points.slice(0, low).join("").trimEnd());
  return true;
}

export function jobSearchLinks({ query, location, country }: { query: string; location: string; country: BoardSource["country"] }) {
  const keywords = query.trim();
  if (!keywords) return [];
  const regions = country === "both" ? ["US", "CA"] as const : [country];
  return regions.map(region => {
    const market = region === "US" ? "United States" : "Canada";
    const place = location.trim().replace(/(?:^|,\s*)(?:Canada|United States(?: of America)?|U\.?S\.?A?\.?)$/i, "").trim();
    const linkedin = new URL("https://www.linkedin.com/jobs/search/");
    linkedin.searchParams.set("location", place ? `${place}, ${market}` : market);
    const indeed = new URL(`https://${region === "US" ? "www" : "ca"}.indeed.com/jobs`);
    indeed.searchParams.set("l", place || market);
    const linkedinShortened = setBrowserKeywords(linkedin, "keywords", keywords);
    const indeedShortened = setBrowserKeywords(indeed, "q", keywords);
    return { region, linkedin: linkedin.href, indeed: indeed.href, shortened: linkedinShortened || indeedShortened };
  });
}

export type LearningKind = "documentation" | "course" | "tutorial" | "video" | "practice" | "article";
export type LearningPrice = "free" | "paid" | "unknown";
export type LearningGap = { requirement: string; quote: string; category: string };
/** whole: indexes of learnable requirements that were split, to offer training for the original text too. */
export type SkillSelection = { skills: { name: string; index: number }[]; whole: number[]; evaluated: boolean; note?: string };
export type LearningRequest = { requirement: string; context?: string; mode: "resources" | "training"; whole?: boolean; city?: string; language: string };
export type LearningPlan = { topic: string; resources: LearningResource[]; evaluated: boolean; note?: string };
export type LearningResource = {
  title: string;
  url: string;
  provider: string;
  kind: LearningKind;
  price: LearningPrice;
  checkedAt: string;
  reason: string;
  language: string;
  verification: "live" | "curated";
  sourceDate?: string;
  quality?: string;
  popularity?: string;
};
