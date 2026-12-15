import { lookup } from "node:dns/promises";
import { isIP, type LookupFunction } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import ipaddr from "ipaddr.js";

type Address = { address: string; family: number };
type Resolve = (hostname: string) => Promise<Address[]>;
type HeadersLike = { get(name: string): string | null };
export type RequestOptions = {
  allowed?: (url: URL) => boolean | Promise<boolean>;
  headers?: Record<string, string>;
  types?: readonly string[];
  maxBytes?: number;
  timeoutMs?: number;
};
export type PublicResponse = { url: URL; status: number; headers: HeadersLike; text: string };
export type PublicFetch = (input: string | URL, options?: RequestOptions) => Promise<PublicResponse>;

export class PublicFetchError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = "PublicFetchError";
  }
}

function hostname(url: URL): string {
  return url.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "").toLowerCase();
}

export function publicUrl(input: string | URL): URL {
  const url = new URL(input);
  const host = hostname(url);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.port
    || (!isIP(host) && (!host.includes(".") || /(?:^|\.)(?:localhost|local|internal|test|invalid|example|onion|home\.arpa)$/.test(host)))) {
    throw new PublicFetchError("Only ordinary public HTTP(S) URLs are supported");
  }
  if (isIP(host) && !isPublicAddress(host)) throw new PublicFetchError("Destination is not a public IP address");
  if (!isIP(host)) url.hostname = host;
  url.hash = "";
  return url;
}

const ipv6Global = ipaddr.IPv6.parse("2000::");
const excludedV6 = ["2001::/23", "2001:db8::/32", "2002::/16", "3fff::/20"].map(net => ipaddr.IPv6.parseCIDR(net));
const excludedV4 = ["192.0.0.0/24", "192.88.99.0/24"].map(net => ipaddr.IPv4.parseCIDR(net));

export function isPublicAddress(address: string): boolean {
  if (!isIP(address) || address.includes("%")) return false;
  if (isIP(address) === 4) {
    const ip = ipaddr.IPv4.parse(address);
    return ip.range() === "unicast" && !excludedV4.some(([network, prefix]) => ip.match(network, prefix));
  }
  const ip = ipaddr.IPv6.parse(address);
  return ip.range() === "unicast" && ip.match(ipv6Global, 3)
    && !excludedV6.some(([network, prefix]) => ip.match(network, prefix));
}

function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) abort();
    void promise.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}

const resolveHost: Resolve = (host) => lookup(host, { all: true, order: "verbatim" });

// The TLS/HTTP authority remains the original host. Node's socket lookup gets only the
// addresses that this exact request checked, never a second lookup after validation.
export async function pinPublicHost(url: URL, resolve: Resolve, signal: AbortSignal): Promise<LookupFunction> {
  const host = hostname(url);
  signal.throwIfAborted();
  const family = isIP(host);
  const answers = family ? [{ address: host, family }] : await abortable(resolve(host), signal);
  if (!answers.length || !answers.every((answer) => isIP(answer.address) === answer.family && isPublicAddress(answer.address))) {
    throw new PublicFetchError("Destination did not resolve exclusively to public IP addresses");
  }
  const pinned = answers.map(({ address, family }) => ({ address, family }));
  return (requested, options, callback) => {
    const candidates = requested.toLowerCase().replace(/\.$/, "") === host
      ? pinned.filter((entry) => !options.family || entry.family === options.family)
      : [];
    if (!candidates.length) {
      callback(Object.assign(new Error("No validated address for this connection"), { code: "ENOTFOUND" }), "", 0);
    } else if (options.all) {
      callback(null, candidates.map((entry) => ({ ...entry })));
    } else {
      callback(null, candidates[0].address, candidates[0].family);
    }
  };
}

type WireResponse = {
  status: number;
  headers: HeadersLike;
  body: { getReader(): { read(): Promise<ReadableStreamReadResult<Uint8Array>>; cancel(): Promise<void> } } | null;
};
type Transport = (url: URL, signal: AbortSignal, headers: Record<string, string>, pinned: LookupFunction) =>
  Promise<{ response: WireResponse; dispose: () => Promise<void> }>;

const request: Transport = async (url, signal, headers, pinned) => {
  const { Agent, fetch } = await import("undici");
  signal.throwIfAborted();
  // Don't inherit proxy or global dispatcher configuration: the socket must use our pin.
  const dispatcher = new Agent({ connect: { lookup: pinned }, connections: 1 });
  try {
    const response = await fetch(url, { signal, redirect: "manual", dispatcher, headers });
    return { response, dispose: () => dispatcher.destroy() };
  } catch (error) {
    await dispatcher.destroy();
    throw error;
  }
};

function retryAfter(value: string | null, now: number): number {
  if (!value) return 0;
  return /^\d+$/.test(value) ? Number(value) * 1000 : Math.max(0, Date.parse(value) - now) || 0;
}

async function readBody(response: WireResponse, limit: number, signal: AbortSignal): Promise<string> {
  if (Number(response.headers.get("content-length")) > limit) throw new PublicFetchError("Response exceeds size limit");
  const reader = response.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  const chunks: string[] = [];
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await abortable(reader.read(), signal);
      if (done) return chunks.join("") + decoder.decode();
      bytes += value.byteLength;
      if (bytes > limit) throw new PublicFetchError("Response exceeds size limit");
      chunks.push(decoder.decode(value, { stream: true }));
    }
  } finally {
    void reader.cancel().catch(() => undefined);
  }
}

export function createPublicFetcher(resolve = resolveHost, transport = request, spacingMs = 450): PublicFetch {
  const limits = new Map<string, { next: number; blockedUntil: number; failures: number }>();
  const redirects = new Set([301, 302, 303, 307, 308]);
  return async (input, options = {}) => {
    let url = publicUrl(input);
    const origin = url.origin;
    const signal = AbortSignal.timeout(options.timeoutMs ?? 12_000);
    for (let hop = 0; hop <= 3; hop++) {
      if (options.allowed && !await abortable(Promise.resolve(options.allowed(url)), signal)) {
        throw new PublicFetchError("Destination is outside the permitted source");
      }
      const host = hostname(url);
      let now = Date.now();
      for (const [key, state] of limits) {
        if (state.next < now && state.blockedUntil < now - 60_000) limits.delete(key);
      }
      const state = limits.get(host) ?? { next: 0, blockedUntil: 0, failures: 0 };
      limits.set(host, state);
      if (state.blockedUntil > now) throw new PublicFetchError("Source is temporarily cooling down");
      const start = Math.max(now, state.next);
      state.next = start + (host === "api.search.brave.com" ? Math.max(1_100, spacingMs) : spacingMs);
      if (start > now) await delay(start - now, undefined, { signal });
      if (state.blockedUntil > Date.now()) throw new PublicFetchError("Source is temporarily cooling down");

      const pinned = await pinPublicHost(url, resolve, signal);
      const { response, dispose } = await transport(url, signal, {
        "user-agent": "BestMe/0.1 (public job and learning links)",
        accept: options.types?.join(", ") || "*/*",
        // Never forward caller headers (including Brave credentials) to another origin.
        ...(url.origin === origin ? options.headers : undefined),
      }, pinned);
      try {
        const { status, headers } = response;
        if ([429, 502, 503, 504].includes(status)) {
          now = Date.now();
          state.failures++;
          state.blockedUntil = now + Math.max(Math.min(60_000, 2_500 * 2 ** Math.min(state.failures, 5)),
            retryAfter(headers.get("retry-after"), now));
        } else if (status >= 200 && status < 300) {
          state.failures = 0;
        }
        if (redirects.has(status)) {
          const next = headers.get("location");
          if (!next || hop === 3) throw new PublicFetchError("Invalid or excessive redirects", status);
          const target = publicUrl(new URL(next, url));
          if (url.protocol === "https:" && target.protocol !== "https:") throw new PublicFetchError("Unsafe protocol downgrade");
          url = target;
          continue;
        }
        if (status < 200 || status >= 300) throw new PublicFetchError(`Source returned HTTP ${status}`, status);
        const media = headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
        if (options.types?.length && (!media || !options.types.includes(media))) {
          throw new PublicFetchError("Unexpected response type", status);
        }
        return { url, status, headers, text: await readBody(response, options.maxBytes ?? 2_500_000, signal) };
      } finally {
        await dispose();
      }
    }
    throw new PublicFetchError("Too many redirects");
  };
}

export const fetchPublic = createPublicFetcher();
