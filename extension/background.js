importScripts('content.js')

// The registered top-level observer discovers frames, even on existing tabs.
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.type !== 'applicationFrame' || sender.frameId !== 0 || !sender.tab) return
  async function inject() {
    const tabId = sender.tab.id
    const { automaticHttps } = await chrome.storage.local.get('automaticHttps')
    if (automaticHttps !== true || !await chrome.permissions.contains({ origins: ['https://*/*'] })) return
    const id = await applicationDocument(tabId, sender.url, message.src)
    if (!id) return
    await chrome.scripting.executeScript({
      target: { tabId, documentIds: [id] }, files: ['fields.js', 'content.js', 'automatic.js']
    })
    return true
  }
  inject().then(respond, () => respond(false))
  return true
})

// Revoking site access must also stop observers in already loaded tabs.
chrome.permissions.onRemoved.addListener(async () => {
  if (await chrome.permissions.contains({ origins: ['https://*/*'] })) return
  await chrome.storage.local.remove('automaticHttps')
  await chrome.scripting.unregisterContentScripts()
})
