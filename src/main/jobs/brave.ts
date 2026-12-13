import { type PublicFetch, publicUrl } from "./http.js";
import { array, record, string } from "./parse.js";

export async function braveLinks(fetch: PublicFetch, key: string, query: string, country?: "US" | "CA", count = 15): Promise<URL[]> {
  const token = key.trim();
  if (!token || /[\r\n]/.test(token)) throw new Error("Provide a valid Brave Search API key");
  const endpoint = new URL("https://api.search.brave.com/res/v1/web/search");
  endpoint.searchParams.set("q", query.replace(/\s+/g, " ").trim().slice(0, 380).split(" ").slice(0, 45).join(" "));
  const limit = Math.max(1, Math.min(20, count));
  endpoint.searchParams.set("count", String(limit));
  endpoint.searchParams.set("result_filter", "web");
  endpoint.searchParams.set("safesearch", "moderate");
  if (country) endpoint.searchParams.set("country", country);
  const result = await fetch(endpoint, {
    allowed: url => url.origin === endpoint.origin && url.pathname === endpoint.pathname,
    types: ["application/json"],
    headers: { "X-Subscription-Token": token, "cache-control": "no-store" },
    maxBytes: 512_000,
  });
  const results = array(record(record(JSON.parse(result.text)).web).results);
  const links = new Map<string, URL>();
  for (const result of results.slice(0, limit)) {
    try {
      // The response's URL is only a hint. Titles, snippets and metadata never feed
      // job or resource fields, and the search response has no durable consumer.
      const url = publicUrl(string(record(result).url));
      links.set(url.href, url);
    } catch { /* Skip malformed or unsafe candidates. */ }
  }
  return [...links.values()];
}

export async function boundedMap<T, R>(items: readonly T[], limit: number, work: (item: T) => Promise<R>): Promise<R[]> {
  let next = 0;
  const results: R[] = [];
  await Promise.all(Array.from({ length: Math.min(items.length, limit) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await work(items[index]);
    }
  }));
  return results;
}
