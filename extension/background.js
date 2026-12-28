// Revoking site access must also stop observers in already loaded tabs.
chrome.permissions.onRemoved.addListener(async () => {
  if (await chrome.permissions.contains({ origins: ['https://*/*'] })) return
  await chrome.storage.local.remove('automaticHttps')
  await chrome.scripting.unregisterContentScripts()
})
