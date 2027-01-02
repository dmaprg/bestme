import type { Job } from '../../core/jobs.js'
import { boundedMap } from './brave.js'
import { employer, fold } from './employer.js'
import { type PublicFetch } from './http.js'
import { array, countryFromLocation, identifier, plainText, record, string } from './parse.js'
import { createRobotsGate } from './robots.js'

// Eightfold careers sites, such as jobs.nvidia.com, offer a public job search that their robots.txt allows.
const positionPath = /^\/careers\/job\/(\d{6,20})(?:-[^/]*)?\/?$/

async function read(fetch: PublicFetch, robots: (url: URL) => Promise<boolean>, url: URL) {
  const page = await fetch(url, { allowed: target => target.origin === url.origin && target.pathname === url.pathname && robots(target),
    types: ['application/json'], maxBytes: 2_000_000, timeoutMs: 10_000 })
  return record(record(JSON.parse(page.text)).data)
}

function details(origin: string, domain: string, id: string) {
  const url = new URL('/api/pcsx/position_details', origin)
  for (const [key, value] of [['position_id', id], ['domain', domain], ['hl', 'en']]) url.searchParams.set(key, value)
  return url
}

const siteDomain = (host: string) => host.split('.').slice(-2).join('.')

/** The employer's job number for a careers page that leaves it out of its structured data. */
export async function eightfoldJobId(fetch: PublicFetch, page: URL): Promise<string | undefined> {
  const id = positionPath.exec(page.pathname)?.[1] ?? (/^\/careers\/job\/?$/.test(page.pathname) ? /^\d{6,20}$/.exec(page.searchParams.get('pid') ?? '')?.[0] : undefined)
  if (!id || page.hostname.endsWith('.eightfold.ai')) return
  const item = await read(fetch, createRobotsGate(fetch), details(page.origin, siteDomain(page.hostname), id)).catch(() => undefined)
  return item && identifier(item.displayJobId)
}

/** Looks for a job title on the employer's own careers site. Undefined when no such site answers. */
export async function searchEightfold(fetch: PublicFetch, company: string, title: string): Promise<Job[] | undefined> {
  const slug = employer(company).replace(/[^a-z0-9]/g, '')
  if (slug.length < 2 || slug.length > 40 || !fold(title)) return
  const robots = createRobotsGate(fetch)
  for (const host of [`jobs.${slug}.com`, `careers.${slug}.com`, `${slug}.eightfold.ai`]) {
    const domain = `${slug}.com`
    const search = new URL(`https://${host}/api/pcsx/search`)
    for (const [key, value] of [['domain', domain], ['query', title.slice(0, 200)], ['location', ''], ['start', '0']]) search.searchParams.set(key, value)
    const found = await read(fetch, robots, search).catch(() => undefined)
    if (!Array.isArray(found?.positions)) continue
    const same = array(found.positions).map(record).filter(item => fold(string(item.name)) === fold(title)).slice(0, 5)
    const jobs = await boundedMap(same, 2, async (item): Promise<Job | undefined> => {
      const id = identifier(item.id)
      if (!id) return
      const full = await read(fetch, robots, details(`https://${host}`, domain, id)).catch(() => undefined)
      const description = plainText(string(full?.jobDescription))
      const location = array(full?.standardizedLocations ?? full?.locations).map(string).filter(Boolean).join('; ')
      return full && description ? { id: `eightfold:${host}:${id}`, title: string(full.name) || title, company, description, source: 'web', location,
        country: countryFromLocation(location), url: `https://${host}/careers/job/${id}`, requisitionId: identifier(full.displayJobId), official: true } : undefined
    })
    return jobs.filter(job => job !== undefined)
  }
}
