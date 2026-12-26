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
