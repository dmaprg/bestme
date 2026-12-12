import { PublicFetchError, type PublicFetch } from "./http.js";

type Rule = { allow: boolean; path: string };
type Group = { agents: string[]; rules: Rule[]; sawRule: boolean; hasCrawlDelay: boolean };

export function robotsAllows(text: string, url: URL): boolean {
  const groups: Group[] = [];
  let group: Group | undefined;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.split("#", 1)[0].trim();
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    if (key === "user-agent" && value) {
      if (!group || group.sawRule) {
        group = { agents: [], rules: [], sawRule: false, hasCrawlDelay: false };
        groups.push(group);
      }
      group.agents.push(value.toLowerCase());
    } else if (group && (key === "allow" || key === "disallow")) {
      group.sawRule = true;
      if (value.startsWith("/")) group.rules.push({ allow: key === "allow", path: value });
    } else if (group && key === "crawl-delay") {
      // Disallow automated access if this application can't honor a more restrictive delay.
      group.sawRule = true;
      if (Number(value) > 0) group.hasCrawlDelay = true;
    }
  }
  const specific = groups.filter(({ agents }) => agents.includes("bestme"));
  const applicable = specific.length ? specific : groups.filter(({ agents }) => agents.includes("*"));
  if (applicable.some(item => item.hasCrawlDelay)) return false;
  const decodeUnreserved = (value: string) => value.replace(/%[a-f0-9]{2}/gi, (encoded) => {
    const character = String.fromCharCode(Number.parseInt(encoded.slice(1), 16));
    return /[a-z0-9._~-]/i.test(character) ? character : encoded.toUpperCase();
  });
  const path = decodeUnreserved(url.pathname + url.search);
  let longest = -1;
  let allowed = true;
  for (const rule of applicable.flatMap(({ rules }) => rules)) {
    const end = rule.path.endsWith("$");
    const pattern = decodeUnreserved(end ? rule.path.slice(0, -1) : rule.path);
    // Match wildcard segments without regex backtracking on untrusted robots files.
    const chunks = pattern.split("*");
    if (!path.startsWith(chunks[0])) continue;
    let position = chunks[0].length;
    let matched = true;
    for (let index = 1; index < chunks.length; index++) {
      const chunk = chunks[index];
      const last = index === chunks.length - 1;
      const next = last && end ? path.length - chunk.length : path.indexOf(chunk, position);
      if (next < position || !path.startsWith(chunk, next)) { matched = false; break; }
      position = next + chunk.length;
    }
    if (!matched || (end && position !== path.length)) continue;
    const length = pattern.replace(/\*/g, "").length;
    if (length > longest || (length === longest && rule.allow)) {
      longest = length;
      allowed = rule.allow;
    }
  }
  return allowed;
}

// Scope the policy memo to one caller operation; never cache Brave or page results.
export function createRobotsGate(fetch: PublicFetch): (url: URL) => Promise<boolean> {
  const policies = new Map<string, Promise<string | null>>();
  return async (url) => {
    let policy = policies.get(url.origin);
    if (!policy) {
      policy = fetch(new URL("/robots.txt", url), {
        allowed: candidate => candidate.origin === url.origin && candidate.pathname === "/robots.txt",
        types: ["text/plain"],
        maxBytes: 512_000,
        timeoutMs: 5_000,
      }).then(({ text }) => text).catch((error: unknown) =>
        error instanceof PublicFetchError && [404, 410].includes(error.status ?? 0) ? "" : null);
      policies.set(url.origin, policy);
    }
    const text = await policy;
    return text !== null && robotsAllows(text, url);
  };
}
