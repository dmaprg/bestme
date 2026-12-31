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
  const exclude = 'form, input, textarea, select, [contenteditable], [hidden], [aria-hidden=true], [inert]'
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

// Runs in the active tab only after an explicit extraction request.
function extractPosting(expectedUrl) {
  if (location.href !== expectedUrl || location.protocol !== 'https:') return null
  const excluded = 'form,input,textarea,select,button,[role=button],[contenteditable],nav,aside,footer,[hidden],[inert],[aria-hidden=true],.last-section-apply,.posting-btn-submit,a.postings-btn'
  const visible = node => !node.closest(excluded) && node.checkVisibility({ opacityProperty: true, visibilityProperty: true })
  const all = (root, selector) => [...root.querySelectorAll(selector)].filter(visible)
  function text(root) {
    const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    const lines = []
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.data.trim() || !visible(node.parentElement) || node.parentElement.closest('style,script,noscript')) continue
      const link = node.parentElement.closest('a')
      if (link && /^apply(?: now| for this job)?$/i.test(link.innerText.trim())) continue
      const block = node.parentElement.closest('p,li,div,h1,h2,h3,h4,section')
      if (lines.at(-1)?.block === block && lines.length) lines.at(-1).value += ' ' + node.data.trim()
      else lines.push({ block, value: node.data.trim() })
    }
    return lines.map(line => line.value).join('\n')
  }
  const bodySelector = '[data-automation-id="jobPostingDescription"],.job__description,.job-description,.jobDescription,#jobDescriptionText,#job-description,[itemprop="description"],.jobs-description__content,.jobs-description-content__text,#job-details,.description__text .show-more-less-html__markup,[class*="JobDetails_jobDescription"],[data-test="jobDescriptionContent"],.careers-listing-details__body,#RoleDetails .dangerousHtmlContent'
  const titleSelector = '[data-automation-id="jobPostingHeader"],.posting-headline h2,.app-title,.job__title h1,.job-title,.jobs-unified-top-card__job-title,.job-details-jobs-unified-top-card__job-title,.top-card-layout__title,[data-test="job-title"],[data-testid="jobsearch-JobInfoHeader-title"],[itemprop="title"]'
  const jobs = []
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
    const titles = headings.length ? headings : all(root, dialogs.length ? 'h1,h2' : 'h1').filter(h => !bodies.some(body => body.contains(h)))
    const title = titles.length === 1 ? titles[0].innerText.trim() : ''
    const description = bodies.map(text).join('\n').trim()
    if (description.length >= 20 && description.length <= 60000 && title && title.length <= 250) {
      const company = first('[itemprop=hiringOrganization],.job-company,.company-name,.topcard__org-name-link,.job-details-jobs-unified-top-card__company-name,[data-testid=inlineHeader-companyName]')?.slice(0, 150)
        || (source.hostname === 'careers.walmart.com' ? 'Walmart' : source.hostname === 'stripe.com' ? 'Stripe' : '')
      const location = first('[data-automation-id=locations],.posting-categories .location,.job__location,.job-location,.topcard__flavor--bullet,[data-testid=inlineHeader-companyLocation]')?.slice(0, 150)
      jobs.push({ title, description, url, ...(company && { company }), ...(location && { location }) })
    } else if (!bodies.length && !dialogs.length && !doc.querySelector('input[type=password]')) {
      const postings = []
      for (const script of doc.querySelectorAll('script[type="application/ld+json"]')) {
        if (script.textContent.length > 500000) continue
        let data
        try { data = JSON.parse(script.textContent) }
        catch (error) { if (error instanceof SyntaxError) continue; throw error }
        for (const entry of [data].flat()) {
          for (const item of [entry, ...Array.isArray(entry?.['@graph']) ? entry['@graph'] : []]) {
            if ([item?.['@type']].flat().includes('JobPosting')) postings.push(item)
          }
        }
      }
      const item = postings[0]
      if (postings.length === 1 && typeof item.title === 'string' && typeof item.description === 'string') {
        const template = doc.createElement('template')
        template.innerHTML = item.description
        template.content.querySelectorAll('script,style,form,[hidden]').forEach(node => node.remove())
        template.content.querySelectorAll('br,p,li,div,h2,h3').forEach(node => node.after('\n'))
        const description = template.content.textContent.trim()
        const normalize = text => text.replace(/\s+/g, ' ').toLowerCase()
        const page = normalize(doc.body.innerText)
        if (item.title.trim() && item.title.length <= 250 && page.includes(normalize(item.title)) &&
            description.length >= 20 && description.length <= 60000 && page.includes(normalize(description).slice(0, 60))) {
          const company = item.hiringOrganization?.name
          jobs.push({ title: item.title, description, url, ...(typeof company === 'string' && { company: company.slice(0, 150) }) })
        }
      }
    }
    for (const frame of all(root, 'iframe')) {
      if (doc === document && frame.contentDocument?.location.protocol === 'https:') scan(frame.contentDocument)
    }
  }
  scan(document)
  if (jobs.length === 1) return jobs[0]
  if (jobs.length) return null
  const frames = all(document, 'iframe[src]').map(frame => URL.parse(frame.src)).filter(url =>
    url?.protocol === 'https:' && !url.username && !url.password && !url.port &&
    (/^(boards|job-boards(?:\.eu)?)\.greenhouse\.io$/.test(url.hostname) ||
      /^jobs\.(eu\.)?lever\.co$/.test(url.hostname)))
  return frames.length === 1 ? { frameUrl: frames[0].href } : null
}
