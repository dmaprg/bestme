import { load } from 'cheerio'
import type { LearningResource } from '../../core/jobs'
import { boundedMap, braveLinks } from './brave'
import { type PublicFetch, publicUrl } from './http'
import { array, date, linkedData, number, record, string, typeIs } from './parse'
import { createRobotsGate } from './robots'

const fold = (value: string) => value.normalize('NFKC').toLowerCase().replace(/[\s_-]+/g, ' ').trim()
const videoId = (url: URL) => {
  const host = url.hostname.replace(/^(?:www\.|m\.)/, '')
  const id = host === 'youtu.be' ? url.pathname.slice(1)
    : host === 'youtube.com' ? url.pathname === '/watch' ? url.searchParams.get('v')
      : /^\/(?:live|shorts)\/([a-zA-Z0-9_-]+)$/.exec(url.pathname)?.[1] : undefined
  return id && /^[-_a-zA-Z0-9]{11}$/.test(id) ? id : undefined
}

async function videos(fetch: PublicFetch, skill: string, key: string): Promise<LearningResource[]> {
  const endpoint = new URL('https://api.search.brave.com/res/v1/videos/search')
  endpoint.searchParams.set('q', `${skill} tutorial training course`.slice(0, 170))
  endpoint.searchParams.set('count', '12')
  endpoint.searchParams.set('safesearch', 'moderate')
  const response = await fetch(endpoint, { allowed: url => url.origin === endpoint.origin && url.pathname === endpoint.pathname,
    types: ['application/json'], headers: { 'X-Subscription-Token': key, 'cache-control': 'no-store' },
    maxBytes: 512_000, timeoutMs: 14_000 })
  const ids = new Map<string, { views?: number; date?: string }>()
  for (const raw of array(record(JSON.parse(response.text)).results)) {
    try {
      const item = record(raw)
      const id = videoId(publicUrl(string(item.url)))
      if (!id) continue
      const views = number(record(item.video).views)
      ids.set(id, { views: views !== undefined && Number.isSafeInteger(views) && views > 0 ? views : undefined,
        date: date(item.page_age) })
    } catch { /* No malformed video references. */ }
  }
  const candidates = [...ids].sort((a, b) => (b[1].views ?? 0) - (a[1].views ?? 0)).slice(0, 8)
  const checkedAt = new Date().toISOString()
  const verified = await boundedMap(candidates, 3, async ([id, metadata]): Promise<LearningResource | undefined> => {
    const url = `https://www.youtube.com/watch?v=${id}`
    const embed = new URL('https://www.youtube.com/oembed')
    embed.searchParams.set('url', url)
    embed.searchParams.set('format', 'json')
    try {
      const page = await fetch(embed, {
        allowed: candidate => candidate.origin === embed.origin && candidate.pathname === embed.pathname
          && candidate.search === embed.search,
        types: ['application/json'], maxBytes: 80_000, timeoutMs: 9_000
      })
      const source = record(JSON.parse(page.text))
      const title = string(source.title).slice(0, 200)
      const publisher = string(source.author_name).slice(0, 120)
      if (!title || !publisher || !related(title, skill)) return undefined
      return {
        title, url, provider: `YouTube · ${publisher}`, kind: 'video', price: 'unknown', checkedAt,
        verification: 'live', language: 'unknown', sourceDate: metadata.date,
        reason: `The publisher confirmed this video and its title covers ${skill}. Playback terms and instructional quality were not independently assessed.`,
        popularity: metadata.views === undefined ? undefined : `${metadata.views.toLocaleString('en')} views reported by search`
      }
    } catch { return undefined }
  })
  return verified.filter((resource): resource is LearningResource => Boolean(resource)).slice(0, 4)
}

function related(text: string, skill: string) {
  const hay = ` ${fold(text).replace(/[^\p{L}\d+#.]+/gu, ' ')} `
  const needle = fold(skill).replace(/[^\p{L}\d+#.]+/gu, ' ').trim()
  return Boolean(needle) && (hay.includes(` ${needle} `) || /[\u3400-\u9fff]/u.test(needle) && hay.includes(needle))
}

function publicTrainingUrl(url: URL) {
  if (url.protocol !== 'https:') return false
  const host = url.hostname.replace(/^www\./, '')
  if (/^eventbrite\.(?:com|ca)$/.test(host)) return /^\/e\/[a-z\d-]+$/i.test(url.pathname)
  if (host === 'meetup.com') return /^\/[^/]+\/events\/\d+\/?$/.test(url.pathname)
  return /(?:^|\.)edu$/.test(host) && /(?:event|workshop|training|course)/i.test(url.pathname)
}

export function verifiedInPerson(html: string, url: URL, skill: string, location: string, asOf: string): LearningResource | undefined {
  const city = location.trim().split(',')[0].trim()
  if (!city || !publicTrainingUrl(url)) return undefined
  for (const event of linkedData(load(html))) {
    if (!typeIs(event, 'Event', 'EducationEvent', 'CourseInstance') || /cancelled|postponed|movedonline/i.test(string(event.eventStatus))) continue
    const venue = record(event.location)
    const address = record(venue.address)
    const locality = string(address.addressLocality)
    const start = date(event.startDate)
    const title = string(event.name).slice(0, 200)
    if (!locality || fold(locality) !== fold(city) || !start || Date.parse(start) < Date.parse(asOf) - 86_400_000
      || !title || !related(`${title} ${string(event.description)}`, skill)
      || !/(?:training|course|class|workshop|boot\s?camp|tutorial)/i.test(`${title} ${string(event.description)}`)
      || /onlineeventattendancemode/i.test(string(event.eventAttendanceMode))) continue
    const offers = array(event.offers).flatMap(offer => {
      const price = number(record(offer).price)
      return price === undefined ? [] : [price]
    })
    const price = event.isAccessibleForFree === true || offers.length > 0 && offers.every(value => value === 0)
      ? 'free' : offers.length > 0 && offers.every(value => value > 0) ? 'paid' : 'unknown'
    const provider = string(record(event.organizer).name) || url.hostname
    return {
      title, url: url.href, provider, kind: 'course', verification: 'live', price,
      checkedAt: asOf, language: string(event.inLanguage) || 'unknown', sourceDate: start,
      reason: `In-person training in ${locality} on ${start.slice(0, 10)}. The provider publishes a physical venue and a relevant training description.`,
      quality: 'The event and venue are publisher-reported; instructional quality and seat availability were not independently assessed.'
    }
  }
}

export async function extraLearning(fetch: PublicFetch, skill: string, key?: string, location?: string): Promise<LearningResource[]> {
  if (!key || !skill.trim()) return []
  const city = location?.trim().slice(0, 100)
  const attempts = await Promise.allSettled([
    videos(fetch, skill, key),
    city && !/^(?:remote|hybrid|anywhere|united states|canada|us|ca)\b/i.test(city)
      ? (async () => {
        const urls = (await braveLinks(fetch, key, `${skill} workshop in-person training ${city}`)).filter(publicTrainingUrl).slice(0, 6)
        const robots = createRobotsGate(fetch)
        const found = await boundedMap(urls, 2, async url => {
          try {
            const page = await fetch(url, { allowed: async candidate => publicTrainingUrl(candidate) && await robots(candidate),
              types: ['text/html', 'application/xhtml+xml'], maxBytes: 2_500_000, timeoutMs: 12_000 })
            return verifiedInPerson(page.text, page.url, skill, city, new Date().toISOString())
          } catch { return undefined }
        })
        return found.filter((item): item is LearningResource => Boolean(item))
      })() : Promise.resolve([])
  ])
  return attempts.flatMap(result => result.status === 'fulfilled' ? result.value : [])
}
