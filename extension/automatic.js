(() => {
  if (globalThis.bestMeAutomatic) return
  globalThis.bestMeAutomatic = true
  const touched = new WeakSet()
  function remember(event) {
    if (event.isTrusted) touched.add(event.target)
  }
  document.addEventListener('input', remember, true)
  document.addEventListener('change', remember, true)
  let timer
  let profile
  function fill() {
    if (profile) {
      fillApplication(location.href, fields, profile.answers, false, false, touched)
    }
  }
  const observer = new MutationObserver(() => {
    if (!timer) timer = setTimeout(() => {
      timer = null
      fill()
    }, 150)
  })
  async function update() {
    observer.disconnect()
    profile = null
    const { profile: next, automaticHttps } = await chrome.storage.local.get(['profile', 'automaticHttps'])
    profile = automaticHttps === true && next?.answers ? next : null
    if (!profile) return
    observer.observe(document.body, {
      subtree: true, childList: true, attributes: true,
      attributeFilter: ['hidden', 'disabled', 'readonly', 'aria-hidden', 'style', 'class']
    })
    fill()
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && (changes.profile || changes.automaticHttps)) update()
  })
  update()
})()
