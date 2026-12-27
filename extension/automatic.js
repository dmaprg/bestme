(() => {
  const touched = new WeakSet()
  function remember(event) {
    if (event.isTrusted) touched.add(event.target)
  }
  document.addEventListener('input', remember, true)
  document.addEventListener('change', remember, true)
  let timer
  let profile
  function fill() {
    if (profile && postingMode(new URL(location.href)) === 'application') {
      fillApplication(location.href, fields, profile.answers, false, false, touched)
    }
  }
  const observer = new MutationObserver(() => {
    if (!timer) timer = setTimeout(() => {
      timer = null
      fill()
    }, 150)
  })
  function update(next) {
    observer.disconnect()
    profile = next?.enabled === true && next.answers ? next : null
    if (!profile) return
    observer.observe(document.body, {
      subtree: true, childList: true, attributes: true,
      attributeFilter: ['hidden', 'disabled', 'readonly', 'aria-hidden', 'style', 'class']
    })
    fill()
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.profile) update(changes.profile.newValue)
  })
  chrome.storage.local.get('profile').then(({ profile }) => update(profile))
})()
