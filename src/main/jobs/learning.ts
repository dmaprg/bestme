import { load } from "cheerio";
import type { LearningKind, LearningPrice, LearningResource } from "../../core/jobs.js";
import { boundedMap, braveLinks } from "./brave.js";
import type { PublicFetch } from "./http.js";
import { array, canonicalPage, date, htmlTypes, linkedData, number, plainText, record, string, typeIs } from "./parse.js";
import { createRobotsGate } from "./robots.js";

type CuratedLink = [aliases: string, title: string, url: string, provider: string, kind: LearningKind, outcome: string];
const curatedLinks: CuratedLink[] = [
  ["typescript|ts", "The TypeScript Handbook", "https://www.typescriptlang.org/docs/handbook/intro.html", "TypeScript", "documentation", "covers the type system with runnable examples"],
  ["javascript|js|ecmascript", "JavaScript Guide", "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide", "MDN", "documentation", "walks through JavaScript language features"],
  ["python|python3", "The Python Tutorial", "https://docs.python.org/3/tutorial/", "Python", "tutorial", "teaches core Python with examples"],
  ["sql|postgres|postgresql", "The PostgreSQL SQL Tutorial", "https://www.postgresql.org/docs/current/tutorial-sql.html", "PostgreSQL", "tutorial", "practices queries, joins and aggregates using PostgreSQL"],
  ["react|react.js|reactjs", "Learn React", "https://react.dev/learn", "React", "tutorial", "uses interactive examples to teach components and state"],
  ["git|version control", "Pro Git", "https://git-scm.com/book/en/v2", "Git", "documentation", "covers version control, branches, and collaboration"],
  ["docker|containers", "Get started with Docker", "https://docs.docker.com/learn/", "Docker", "tutorial", "teaches practical container workflows"],
  ["excel|microsoft excel|spreadsheets", "Excel Help and Learning", "https://support.microsoft.com/en-us/excel/", "Microsoft", "tutorial", "covers Excel formulas, formatting, and data analysis"],
  ["aws|amazon web services", "Overview of Amazon Web Services", "https://docs.aws.amazon.com/whitepapers/latest/aws-overview/introduction.html", "AWS", "documentation", "introduces AWS services and concepts"],
  ["azure|microsoft azure", "Azure on Microsoft Learn", "https://learn.microsoft.com/en-us/training/azure/", "Microsoft Learn", "tutorial", "organizes Azure training into modules and learning paths"],
  ["power bi|powerbi", "Power BI learning", "https://learn.microsoft.com/en-us/training/powerplatform/power-bi", "Microsoft Learn", "tutorial", "teaches modeling, reporting and analysis in Power BI"],
  ["node|node.js|nodejs", "Introduction to Node.js", "https://nodejs.org/learn/getting-started/introduction-to-nodejs", "Node.js", "tutorial", "introduces the Node.js runtime with runnable examples"],
  ["go|golang", "A Tour of Go", "https://go.dev/tour/welcome/1", "Go", "tutorial", "teaches Go with executable examples and exercises"],
  ["rust", "The Rust Programming Language", "https://doc.rust-lang.org/book/", "Rust", "documentation", "builds from fundamentals to practical Rust projects"],
  ["k8s|kubernetes", "Learn Kubernetes Basics", "https://kubernetes.io/docs/tutorials/kubernetes-basics/", "Kubernetes", "tutorial", "walks through deploying and scaling an application"],
  ["pandas", "pandas Getting Started Tutorials", "https://pandas.pydata.org/docs/getting_started/intro_tutorials/", "pandas", "tutorial", "demonstrates tabular data manipulation"],
  ["linux|command line", "The Linux Command Line for Beginners", "https://ubuntu.com/tutorials/command-line-for-beginners", "Ubuntu", "tutorial", "demonstrates common command-line tasks"],
  ["html|html5", "Structuring Content with HTML", "https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Structuring_content", "MDN", "tutorial", "teaches semantic HTML structure with exercises"],
  ["css|css3", "CSS Styling Basics", "https://developer.mozilla.org/en-US/docs/Learn_web_development/Core/Styling_basics", "MDN", "tutorial", "introduces CSS rules, selectors and the box model"],
  ["java", "The Java Language Basics", "https://dev.java/learn/language-basics/", "Java", "tutorial", "introduces syntax and core language concepts"],
  ["c#|c sharp|csharp", "Get Started with C#", "https://learn.microsoft.com/en-us/training/paths/get-started-c-sharp-part-1/", "Microsoft Learn", "tutorial", "teaches C# syntax through short lessons and exercises"],
  ["terraform|hashicorp terraform", "Terraform Tutorials", "https://developer.hashicorp.com/terraform/tutorials", "HashiCorp", "tutorial", "walks through infrastructure configuration with Terraform"],
  ["r|r programming|r language", "An Introduction to R", "https://cran.r-project.org/doc/manuals/r-release/R-intro.html", "R Project", "documentation", "introduces data types, functions, and statistical modeling in R"],
];

type Provider = { name: string; path: RegExp; official: boolean; free?: boolean; kind?: LearningKind };
const providers: Record<string, Provider> = {
  "developer.mozilla.org": { name: "MDN", path: /^\/[a-z-]+\/docs\/(?:Web|Learn_web_development)\//i, official: true, free: true, kind: "documentation" },
  "learn.microsoft.com": { name: "Microsoft Learn", path: /^\/[a-z-]+\/(?:training|dotnet|azure|windows|power-bi)\//i, official: true, free: true, kind: "tutorial" },
  "www.typescriptlang.org": { name: "TypeScript", path: /^\/docs\/handbook\//, official: true, free: true, kind: "documentation" },
  "docs.python.org": { name: "Python", path: /^\/(?:[a-z-]+\/)?3(?:\.\d+)?\/(?:tutorial|library)\//, official: true, free: true, kind: "documentation" },
  "react.dev": { name: "React", path: /^\/(?:learn|reference)\//, official: true, free: true, kind: "documentation" },
  "www.postgresql.org": { name: "PostgreSQL", path: /^\/docs\/[^/]+\//, official: true, free: true, kind: "documentation" },
  "docs.aws.amazon.com": { name: "AWS", path: /^\/[^/]+\/[^/]+\/.+/, official: true, free: true, kind: "documentation" },
  "docs.docker.com": { name: "Docker", path: /^\/(?:learn|get-started|manuals)\//, official: true, free: true, kind: "documentation" },
  "kubernetes.io": { name: "Kubernetes", path: /^\/docs\//, official: true, free: true, kind: "documentation" },
  "developer.hashicorp.com": { name: "HashiCorp", path: /^\/terraform\/(?:tutorials|language)\//, official: true, free: true, kind: "documentation" },
  "www.freecodecamp.org": { name: "freeCodeCamp", path: /^\/(?:learn|news)\/[^/]+/, official: false, free: true, kind: "tutorial" },
  "www.khanacademy.org": { name: "Khan Academy", path: /^\/(?:computing|math|economics-finance-domain)\/[^/]+/, official: false, free: true, kind: "tutorial" },
  "www.coursera.org": { name: "Coursera", path: /^\/(?:learn|specializations|professional-certificates)\/[a-z\d-]+\/?$/, official: false },
  "www.edx.org": { name: "edX", path: /^\/learn\/[a-z\d-]+\/[a-z\d-]+\/?$/, official: false },
  "www.udemy.com": { name: "Udemy", path: /^\/course\/[a-z\d-]+\/?$/, official: false },
};

const fold = (value: string) => value.normalize("NFKC").toLowerCase().replace(/[^a-z0-9+#.]+/g, " ").trim();
const phrase = (text: string, keyword: string) => ` ${fold(text).replace(/\.(?= |$)/g, "")} `.includes(` ${keyword} `);

function related(text: string, skill: string): boolean {
  return phrase(text, skill) || curatedLinks.some(([aliases]) => {
    const names = aliases.split("|");
    return names.includes(skill) && names.some(alias => alias.length >= 2 && phrase(text, alias));
  });
}

function curated(skill: string): LearningResource[] {
  return curatedLinks.filter(([aliases]) => aliases.split("|").some(alias =>
    skill === alias || (alias.length >= 3 && phrase(skill, alias))))
    .map(([, title, url, provider, kind, outcome]) => ({
      title, url, provider, kind, price: "free", language: "en", verification: "curated",
      checkedAt: "2026-12-12",
      reason: `Official English learning material; ${outcome}. Link checked when curated; current availability is not checked offline.`,
      quality: "Maintainer- or publisher-authored reference or tutorial.",
    }));
}

export function offerPrice(item: ReturnType<typeof record>): LearningPrice {
  if (item.isAccessibleForFree === true || item.isAccessibleForFree === "true") return "free";
  const prices = array(item.offers).flatMap(row => {
    const offer = record(row);
    return [offer.price, offer.lowPrice, offer.highPrice, record(offer.priceSpecification).price].map(number).filter((value): value is number => value !== undefined);
  });
  if (prices.length && prices.every(price => price > 0)) return "paid";
  if (prices.length && prices.every(price => price === 0)) return "free";
  if (item.isAccessibleForFree === false || item.isAccessibleForFree === "false") return "paid";
  return "unknown";
}

function popularity(item: ReturnType<typeof record>): LearningResource["popularity"] {
  const ratings = number(record(item.aggregateRating).ratingCount);
  if (ratings !== undefined && Number.isSafeInteger(ratings) && ratings >= 0) {
    return `${ratings.toLocaleString("en")} ratings (provider-reported)`;
  }
  for (const value of array(item.interactionStatistic)) {
    const statistic = record(value);
    const type = string(statistic.interactionType) || string(record(statistic.interactionType)["@type"]);
    const views = number(statistic.userInteractionCount);
    if (/(?:^|\/)WatchAction$/i.test(type) && views !== undefined && Number.isSafeInteger(views) && views >= 0) {
      return `${views.toLocaleString("en")} views (provider-reported)`;
    }
  }
}

function providerFor(url: URL): Provider | undefined {
  const provider = Object.hasOwn(providers, url.hostname) ? providers[url.hostname] : undefined;
  if (url.protocol === "https:" && provider?.path.test(url.pathname)) return provider;
}

export function parseLearningPage(html: string, fetched: URL, skill: string, checkedAt = new Date().toISOString()): LearningResource | undefined {
  const provider = providerFor(fetched);
  if (!provider) return;
  const $ = load(html);
  const records = linkedData($);
  const material = records.find(item => typeIs(item, "Course", "LearningResource", "HowTo", "TechArticle", "Article")) ?? {};
  const heading = string($("main h1, article h1, h1").first().text());
  const title = plainText(string(material.name) || string(material.headline) || heading);
  const description = plainText(string(material.description) || string($("meta[name='description' i]").first().attr("content")));
  const mainText = $("main, article, [role='main']").first().text().trim();
  if (!heading && !material["@type"]) return;
  if (!title || /^(?:(?:just a moment|access denied|log ?in|sign ?in|captcha|page not found|404)\b)/i.test(title)
    || !related(`${title} ${description}`, fold(skill))) return;
  if (!material["@type"] && (mainText.length < 60 || !provider.kind)) return;
  const kind = typeIs(material, "Course") ? "course"
    : typeIs(material, "HowTo", "LearningResource") ? "tutorial" : provider.kind ?? "article";
  const rawLanguage = string(material.inLanguage) || string(record(material.inLanguage).alternateName)
    || string($("html").attr("lang"));
  const language = /^[a-z]{2,3}(?:[-_][a-z0-9]{2,8})*$/i.test(rawLanguage) ? rawLanguage.replace(/_/g, "-") : "unknown";
  const price = offerPrice(material);
  return {
    title, url: canonicalPage($, fetched, url => providerFor(url) === provider && url.pathname === fetched.pathname).href,
    provider: provider.name, kind, language, price: price === "unknown" && provider.free ? "free" : price,
    checkedAt, verification: "live",
    sourceDate: date(material.dateModified) ?? date(material.datePublished),
    reason: `The provider page directly covers ${skill}; price, language and popularity are reported only when supported by the source or established public documentation access.`,
    quality: provider.official ? "Published by the product or documentation maintainer."
      : typeIs(material, "Course") ? "The provider identifies this resource as a course; instructional quality was not independently assessed." : undefined,
    popularity: popularity(material),
  };
}

export async function searchLearning(fetch: PublicFetch, input: string, key?: string): Promise<LearningResource[]> {
  const skill = fold(input).slice(0, 100);
  if (!skill) return [];
  const offline = curated(skill);
  if (!key?.trim()) return offline;
  try {
    const links = (await braveLinks(fetch, key, `${skill} learn tutorial training official course`)).filter(providerFor).slice(0, 8);
    const robots = createRobotsGate(fetch);
    const resources = await boundedMap(links, 3, async url => {
      try {
        const provider = providerFor(url);
        const page = await fetch(url, {
          types: htmlTypes, allowed: async target => providerFor(target) === provider && await robots(target),
        });
        return parseLearningPage(page.text, page.url, skill);
      } catch { return undefined; }
    });
    const byUrl = new Map(offline.map(resource => [resource.url, resource]));
    for (const item of resources) if (item) byUrl.set(item.url, item);
    return [...byUrl.values()].sort((a, b) => Number(b.verification === "live") - Number(a.verification === "live"));
  } catch {
    // Curated evidence is intentionally marked separately, even if a key was provided.
    return offline;
  }
}
