function postingMode(url) {
  const { protocol, port, hostname, pathname, searchParams } = url
  if (protocol !== 'https:' || port) return
  if (/^(boards|job-boards(?:\.eu)?)\.greenhouse\.io$/.test(hostname) &&
      /^\/[\w-]+\/jobs\/\d+\/?$/.test(pathname)) return 'application'
  if (/^jobs\.(eu\.)?lever\.co$/.test(hostname) &&
      /^\/[\w-]+\/[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}(?:\/apply)?\/?$/i.test(pathname)) return 'application'
  if (/^(?:(?:www|[a-z]{2})\.)?indeed\.com$/.test(hostname) &&
      ((/^\/(?:m\/)?viewjob\/?$/.test(pathname) && searchParams.get('jk')) ||
       (/^\/jobs\/?$/.test(pathname) && searchParams.get('vjk')))) return 'selection'
  if (/^(?:(?:www|[a-z]{2})\.)?linkedin\.com$/.test(hostname) &&
      (/^\/jobs\/view\/(?:[^/]+-)?\d+\/?$/.test(pathname) ||
       (/^\/jobs\/(?:search|collections\/[\w-]+)\/?$/.test(pathname) &&
         /^\d+$/.test(searchParams.get('currentJobId'))))) return 'selection'
  if (/^(?:www\.)?glassdoor\.(?:com|ca|co\.uk)$/.test(hostname) &&
      (/^\/job-listing\/[^/]+\.htm$/i.test(pathname) ||
       (/^\/Job\/[^/]+\.htm$/i.test(pathname) && searchParams.get('jl')) ||
       (pathname === '/partner/jobListing.htm' && searchParams.get('jobListingId')))) return 'selection'
}

// Serialized by executeScript. Check for navigation before touching the selection.
function readSelection(expectedUrl, includeHeading) {
  if (location.href !== expectedUrl) return null
  const selection = window.getSelection()
  if (selection?.rangeCount !== 1 || selection.isCollapsed) return null
  const range = selection.getRangeAt(0)
  const root = range.commonAncestorContainer
  const container = root.nodeType === Node.TEXT_NODE ? root.parentElement : root
  const exclude = 'form, input, textarea, select, [contenteditable]:not([contenteditable=false]), [hidden], [aria-hidden=true], [inert]'
  if (!container?.closest || container.closest(exclude) ||
      [...container.querySelectorAll(exclude)].some(node => range.intersectsNode(node))) return null
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!range.intersectsNode(node) || !node.textContent.trim()) continue
    if (!node.parentElement.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return null
  }
  const description = selection.toString().trim()
  if (description.length < 20 || description.length > 60000) return null
  const title = includeHeading
    ? (document.querySelector('.posting-headline h2, h1, .app-title')?.innerText || document.title).trim().slice(0, 250)
    : ''
  return { title, description, url: location.origin + location.pathname }
}

async function currentPosting(tab) {
  if (!tab?.id || !tab.url) return null
  const mode = postingMode(new URL(tab.url))
  if (!mode) return null
  const [frame] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: readSelection,
    args: [tab.url, mode === 'application']
  })
  return frame?.result
}

// Restores only the parameter that identifies the job, never tracking data.
function postingAddress(url, page) {
  const source = new URL(page)
  if (url !== source.origin + source.pathname) return url
  const id = source.searchParams.get('currentJobId')
  if (/(^|\.)linkedin\.com$/.test(source.hostname) && /^\d+$/.test(id)) return `https://www.linkedin.com/jobs/view/${id}/`
  const key = source.searchParams.get('jk') ?? source.searchParams.get('vjk')
  if (/(^|\.)indeed\.com$/.test(source.hostname) && /^[\w-]{1,64}$/.test(key ?? '')) return `${source.origin}/viewjob?jk=${key}`
  const [name, value] = [...source.searchParams].find(([key, value]) =>
    /^(?:jl|gh_jid|job_?id|jobseqno|req(?:uisition)?_?id)$/i.test(key) && /^[\w-]{1,64}$/.test(value)) || []
  return name ? `${url}?${name}=${value}` : url
}

// Runs in the active tab only after an explicit extraction request.
// loose: 1 also accepts unfamiliar pages that read like one job posting, 2 accepts any main text.
function extractPosting(expectedUrl, loose = 0) {
  if (location.href !== expectedUrl || location.protocol !== 'https:') return null
  // contenteditable=false marks fixed text, such as pay statements inserted by an employer's editor.
  const excluded = 'form,input,textarea,select,button,[role=button],[contenteditable]:not([contenteditable=false]),nav,aside,footer,[hidden],[inert],[aria-hidden=true],.last-section-apply,.posting-btn-submit,a.postings-btn'
  const visible = node => !node.closest(excluded) && node.checkVisibility({ opacityProperty: true, visibilityProperty: true })
  const all = (root, selector) => [...root.querySelectorAll(selector)].filter(visible)
  function text(root) {
    const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
    const lines = []
    let broken = false
    let gap = false
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.nodeType === Node.ELEMENT_NODE) {
        if (node.tagName === 'BR') broken = true
        continue
      }
      if (!node.data.trim()) {
        gap = true
        continue
      }
      if (!visible(node.parentElement) || node.parentElement.closest('style,script,noscript')) continue
      const link = node.parentElement.closest('a')
      if (link && /^apply(?: now| for this job)?$/i.test(link.innerText.trim())) continue
      const block = node.parentElement.closest('p,li,div,h1,h2,h3,h4,section')
      // Keep the page's own spacing around inline emphasis. Parts laid out separately still need a space.
      gap ||= /^\s/.test(node.data) || (node.parentElement !== block && getComputedStyle(node.parentElement).display !== 'inline')
      const words = node.data.trim().replace(/\s+/g, ' ')
      if (lines.at(-1)?.block === block && !broken) lines.at(-1).value += (gap ? ' ' : '') + words
      else lines.push({ block, value: words })
      broken = false
      gap = /\s$/.test(node.data)
    }
    return lines.map(line => line.value).join('\n')
  }
  const bodySelector = '[data-automation-id="jobPostingDescription"],.job__description,.job-description,.jobDescription,#jobDescriptionText,#job-description,[itemprop="description"],.jobs-description__content,.jobs-description-content__text,#job-details,.description__text .show-more-less-html__markup,[class*="JobDetails_jobDescription"],[data-test="jobDescriptionContent"],.phw-job-description,.careers-listing-details__body,#RoleDetails .dangerousHtmlContent'
  const titleSelector = '[data-automation-id="jobPostingHeader"],.posting-headline h2,.app-title,.job__title h1,.job-title,.jobs-unified-top-card__job-title,.job-details-jobs-unified-top-card__job-title,.top-card-layout__title,[data-test="job-details-header"] h1,[data-testid="jobsearch-JobInfoHeader-title"],[itemprop="title"]'
  const jobs = []
  function postings(doc) {
    const found = []
    for (const script of doc.querySelectorAll('script[type="application/ld+json"]')) {
      if (script.textContent.length > 500000) continue
      let data
      try { data = JSON.parse(script.textContent) }
      catch (error) { if (error instanceof SyntaxError) continue; throw error }
      for (const entry of [data].flat()) {
        for (const item of [entry, ...Array.isArray(entry?.['@graph']) ? entry['@graph'] : []]) {
          if ([item?.['@type']].flat().includes('JobPosting')) found.push(item)
        }
      }
    }
    return found
  }
  // Employer, place and pay stated in the page's own job data.
  function facts(doc, title) {
    const same = postings(doc).filter(item => typeof item.title === 'string' && item.title.trim().toLowerCase() === title.trim().toLowerCase())
    if (same.length !== 1) return {}
    const [item] = same
    const text = value => typeof value === 'string' ? value.trim() : typeof value?.name === 'string' ? value.name.trim() : ''
    const places = [item.jobLocation].flat().map(place => {
      const address = place?.address
      return typeof address === 'string' ? address : [address?.addressLocality, address?.addressRegion, address?.addressCountry].map(text).filter(Boolean).join(', ')
    }).filter(Boolean)
    const pay = item.baseSalary?.value
    const amounts = [pay?.minValue ?? pay?.value, pay?.maxValue].map(Number).filter(value => value > 0).map(value => value.toLocaleString('en-US'))
    const company = text(item.hiringOrganization).slice(0, 150)
    const location = [...new Set(places)].join('; ').slice(0, 400)
    return {
      ...(company && { company }), ...(location && { location }),
      ...([item.jobLocationType].flat().includes('TELECOMMUTE') && { workMode: 'Remote' }),
      ...(amounts.length && { payText: [text(item.baseSalary.currency), amounts.join(' - '), text(pay.unitText) && '/ ' + text(pay.unitText).toLowerCase()].filter(Boolean).join(' ').slice(0, 150) })
    }
  }
  // The main text of an unfamiliar page, without menus and forms.
  function pageText() {
    if ([...document.querySelectorAll('input[type=password]')].some(node => node.checkVisibility())) return null
    if (loose < 2 && /(^|\.)(linkedin|indeed|glassdoor)\./i.test(location.hostname)) return null
    const heading = all(document, 'h1').find(node => node.innerText.trim())
    const title = (heading?.innerText || document.title.split(' | ')[0]).trim().slice(0, 250)
    let root = all(document, 'main,article,[role=main]').sort((a, b) => b.innerText.length - a.innerText.length)[0] || document.body
    for (let next = root; next; next = [...root.children].find(node => node instanceof HTMLElement && node.checkVisibility() && node.innerText.length > root.innerText.length * .85)) root = next
    let description = root.innerText
    for (const extra of root.querySelectorAll('nav,footer,aside,form')) if (extra.innerText?.trim()) description = description.replace(extra.innerText, '')
    description = description.replace(/\n{3,}/g, '\n\n').trim().slice(0, 60000)
    const signs = [/responsibilit|what you.{0,3}ll do|duties/i, /qualification|requirement|who you are|what you.{0,3}ll (need|bring)/i, /experience/i,
      /about (the|this) (role|job|position|team)|job (description|summary)|overview/i, /salary|compensation|pay range|benefits/i, /\u804c\u8d23|\u5c97\u4f4d/, /\u8981\u6c42|\u8d44\u683c/]
    if (loose < 2 && (description.length < 400 || signs.filter(sign => sign.test(description)).length < 3)) return null
    return { title, description, url: location.origin + location.pathname, ...facts(document, title) }
  }
  // Signed-in LinkedIn pages have no stable names in their code, so the posting is cut out between the page's own headings.
  function linkedIn() {
    if (!/(^|\.)linkedin\.com$/.test(location.hostname)) return
    const id = /^\/jobs\/view\/(?:[^/]*-)?(\d+)/.exec(location.pathname)?.[1] ?? /^\d+$/.exec(new URLSearchParams(location.search).get('currentJobId') ?? '')?.[0]
    const lines = document.body.innerText.split('\n').map(line => line.trim())
    const start = lines.findIndex(line => /^about the job$/i.test(line))
    if (!id || start < 0) return
    const toggle = /^(?:(?:\u2026|\.\.\.)\s*(?:see |show )?more|(?:see|show) (?:more|less))$/i
    const ends = /^(?:set alert for similar jobs|more jobs|similar jobs|people also viewed|people you can reach out to|meet the hiring team|looking for talent\?|interested in working with us in the future\?|see how you compare.*|use ai to assess how you fit|company photos|trending employee content|accessibility|linkedin corporation.*)$/i
    const tidy = part => part.filter(line => !toggle.test(line)).map(line => line.replace(/\s*\u2026\s*(?:see |show )?more$/i, '')).join('\n')
      .replace(/\n{3,}/g, '\n\n').trim()
    const rest = lines.slice(start + 1)
    // Premium offers can sit inside the posting. Each runs from its heading to the trial terms.
    const offer = /^(?:job search \S+ with premium|.*members use premium|claim premium.*|\S+ free trial\. easy to cancel.*|see jobs where you.d be a top applicant|message hiring managers with inmail|get personalized cover letter.*|plus! get insider access.*)$/i
    for (let from = rest.findIndex(line => /^job search \S+ with premium$/i.test(line)); from >= 0; from = rest.findIndex(line => /^job search \S+ with premium$/i.test(line))) {
      const length = rest.slice(from, from + 40).findLastIndex(line => offer.test(line)) + 1
      rest.splice(from, length)
    }
    for (let index = rest.length - 1; index >= 0; index--) if (/^(?:.*members use premium|claim premium.*|\S+ free trial\. easy to cancel.*)$/i.test(rest[index])) rest.splice(index, 1)
    // An employer may use the same heading in its text. LinkedIn's own company card also counts followers.
    const card = rest.findIndex((line, index) => /^about the company$/i.test(line) &&
      rest.slice(index + 1, index + 15).some(next => /^[\d.,]+[KM]? followers$/i.test(next)))
    const stop = rest.findIndex((line, index) => index === card || ends.test(line))
    let description = tidy(rest.slice(0, stop < 0 ? rest.length : stop))
    if (card >= 0) {
      const about = rest.slice(card + 1)
      const from = about.findIndex(line => / on linkedin$/i.test(line))
      const to = about.findIndex((line, index) => index > from && (ends.test(line) || toggle.test(line)))
      const profile = from >= 0 && to > from ? tidy(about.slice(from + 1, to)) : ''
      if (profile) description += `\n\nAbout the company\n${profile}`
    }
    const head = lines.slice(0, start).filter(Boolean)
    const posted = /^(.+?) \u00b7 (?:reposted )?(?:\d+|an?) (?:second|minute|hour|day|week|month|year)s? ago\b/i
    const at = head.findLastIndex(line => posted.test(line))
    const named = /^(?:\(\d+\+?\) )?(.+) \| ([^|]+) \| LinkedIn$/.exec(document.title)
    // The tab title can still name the job that was open before.
    const current = named && head.includes(named[1].trim())
    const title = (current ? named[1] : head[at - 1] ?? '').trim()
    if (!title || title.length > 250 || description.length < 20 || description.length > 60000) return
    const near = head.slice(Math.max(0, at - 6), at)
    const company = current ? named[2].trim() : [...document.querySelectorAll('a[href*="/company/"]')].map(link => link.innerText.trim()).find(name => name && near.includes(name))
    const extras = at < 0 ? [] : head.slice(at + 1)
    const workMode = extras.find(line => /^(?:remote|hybrid|on-site)$/i.test(line))
    const payText = extras.find(line => /^(?:[A-Z]{2,3})?\$\s?\d[\d,.]*K?\s?(?:\/|per|-|\u2013)/i.test(line))
    return { title, description, url: `https://www.linkedin.com/jobs/view/${id}/`, ...(company && { company: company.slice(0, 150) }),
      ...(at >= 0 && { location: posted.exec(head[at])[1].slice(0, 150) }), ...(workMode && { workMode }), ...(payText && { payText: payText.slice(0, 150) }) }
  }
  function scan(doc) {
    // Cookie and privacy banners are dialogs too, but not posting containers.
    const dialogs = all(doc, 'dialog[open],[role=dialog],[aria-modal=true]')
      .filter(node => all(node, bodySelector).length)
    if (dialogs.length > 1) return
    const root = dialogs[0] || doc
    const source = new URL(doc.location.href)
    const pid = source.searchParams.get('pid')
    const keepPid = source.origin === 'https://jobs.nvidia.com' && source.pathname === '/careers/job' && /^\d{1,20}$/.test(pid)
    const url = source.origin + source.pathname + (keepPid ? `?pid=${pid}` : '')
    const greenhouse = /^(boards|job-boards(?:\.eu)?)\.greenhouse\.io$/.test(doc.location.hostname)
    const lever = /^jobs\.(eu\.)?lever\.co$/.test(doc.location.hostname)
    const selector = lever ? '.posting-page .content .section-wrapper:not(.accent-section), .posting-page .posting-description, .posting-page .content > .section' :
      greenhouse ? `${bodySelector},#content` : bodySelector
    let bodies = all(root, selector)
    if (lever && !bodies.length) bodies = all(root, '.posting-page .content, .posting-description')
    bodies = bodies.filter(node => !bodies.some(other => other !== node && other.contains(node)))
    const stripe = source.hostname === 'stripe.com' && /^\/(?:careers|jobs)\/listing\/[^/]+\/\d+\/?$/.test(source.pathname)
      && all(root, 'h1.careers-detail-hero__title').length === 1
    if (bodies.length > 1 && !lever && !(stripe && bodies.every(node => node.matches('.careers-listing-details__body')))) return
    const first = selector => all(root, selector)[0]?.innerText.trim()
    const headings = all(root, stripe ? 'h1.careers-detail-hero__title'
      : source.hostname === 'careers.walmart.com' ? '#RoleDetails h1' : titleSelector)
    const main = headings.filter(node => node.matches('h1'))
    const titles = headings.length ? (headings.length > 1 && main.length === 1 ? main : headings) : all(root, dialogs.length ? 'h1,h2' : 'h1').filter(h => !bodies.some(body => body.contains(h)))
    const title = titles.length === 1 ? titles[0].innerText.trim() : ''
    const description = bodies.map(text).join('\n').trim()
    if (description.length >= 20 && description.length <= 60000 && title && title.length <= 250) {
      const company = first('[itemprop=hiringOrganization],.job-company,.company-name,.topcard__org-name-link,.job-details-jobs-unified-top-card__company-name,[data-testid=inlineHeader-companyName],[data-test=job-details-header] h4')?.slice(0, 150)
        || (source.hostname === 'careers.walmart.com' ? 'Walmart' : source.hostname === 'stripe.com' ? 'Stripe' : '')
      const payText = first('[data-test=detailSalary],#salaryInfoAndJobType,.salary.compensation__salary,.job-details-fit-level-preferences,.jobs-unified-top-card__job-insight')?.match(/^[^\n]*\$\s?\d[^\n]*/m)?.[0].trim().slice(0, 150)
      const location = first('[data-automation-id=locations],.posting-categories .location,.job__location,.job-location,.topcard__flavor--bullet,[data-testid=inlineHeader-companyLocation],[data-test=job-details-header] [data-test=location]')?.slice(0, 150)
      jobs.push({ title, description, url, ...facts(doc, title), ...(company && { company }), ...(location && { location }), ...(payText && { payText }) })
    } else if (!bodies.length && !dialogs.length && !doc.querySelector('input[type=password]')) {
      const found = postings(doc)
      const item = found[0]
      if (found.length === 1 && typeof item.title === 'string' && typeof item.description === 'string') {
        const template = doc.createElement('template')
        template.innerHTML = item.description
        template.content.querySelectorAll('script,style,form,[hidden]').forEach(node => node.remove())
        template.content.querySelectorAll('br,p,li,div,h2,h3').forEach(node => node.after('\n'))
        const description = template.content.textContent.trim()
        const normalize = text => text.replace(/\s+/g, ' ').toLowerCase()
        const page = normalize(doc.body.innerText)
        if (item.title.trim() && item.title.length <= 250 && page.includes(normalize(item.title)) &&
            description.length >= 20 && description.length <= 60000 && page.includes(normalize(description).slice(0, 60))) {
          jobs.push({ title: item.title, description, url, ...facts(doc, item.title) })
        }
      }
    }
    for (const frame of all(root, 'iframe')) {
      if (doc === document && frame.contentDocument?.location.protocol === 'https:') scan(frame.contentDocument)
    }
  }
  scan(document)
  if (jobs.length > 1) return null
  const own = linkedIn()
  if (own || jobs.length) return { ...own, ...jobs[0] }
  const frames = all(document, 'iframe[src]').map(frame => URL.parse(frame.src)).filter(url =>
    url?.protocol === 'https:' && !url.username && !url.password && !url.port &&
    (/^(boards|job-boards(?:\.eu)?)\.greenhouse\.io$/.test(url.hostname) ||
      /^jobs\.(eu\.)?lever\.co$/.test(url.hostname)))
  return frames.length === 1 ? { frameUrl: frames[0].href } : loose ? pageText() : null
}
