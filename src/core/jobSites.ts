export type JobSite = { site: 'LinkedIn' | 'Indeed' | 'Glassdoor'; link: string; overview?: boolean; list?: boolean }

/** Sites that are read in BestMe's own browser, with the address of the job that is open in a result list. */
export function jobSite(value: string): JobSite | undefined {
  const url = URL.parse(value)
  if (!url || !/^https?:$/.test(url.protocol) || url.username || url.password || url.port) return
  const link = url.href
  if (/(^|\.)glassdoor\.(com|ca)$/i.test(url.hostname)) {
    return { site: 'Glassdoor', link, overview: /^\/Overview\//i.test(url.pathname),
      list: /^\/Job\//i.test(url.pathname) && !url.searchParams.has('jl') }
  }
  if (/(^|\.)linkedin\.com$/i.test(url.hostname)) {
    const id = /^\/jobs\/view\/(?:[^/]*-)?(\d+)\/?$/i.exec(url.pathname)?.[1]
      ?? (url.pathname.startsWith('/jobs/') ? /^\d+$/.exec(url.searchParams.get('currentJobId') ?? '')?.[0] : undefined)
    return { site: 'LinkedIn', link: id ? `https://www.linkedin.com/jobs/view/${id}/` : link, list: !id && /^\/jobs(?:\/|$)/.test(url.pathname) }
  }
  // Indeed's home and search pages keep the open job in vjk.
  const key = url.searchParams.get('jk') ?? url.searchParams.get('vjk')
  if (!/^(?:(?:www|[a-z]{2})\.)?indeed\.(?:com|ca)$/i.test(url.hostname)) return
  if (!key || !/^[a-z0-9_-]{1,64}$/i.test(key)) return { site: 'Indeed', link, list: true }
  return { site: 'Indeed', link: `https://${url.hostname}/viewjob?jk=${key}` }
}
