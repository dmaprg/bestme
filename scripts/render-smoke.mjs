import assert from 'node:assert/strict'
import { app, BrowserWindow } from 'electron'

app.on('window-all-closed', () => { /* Assertions run after the hidden window closes. */ })
app.whenReady().then(async () => {
  const { renderPosting } = await import('../src/main/jobs/render.ts')
  const url = new URL('https://careers.example.com/jobs/123')
  const page = {
    url, status: 200, headers: new Headers(),
    text: `<script type="application/ld+json">{"@type":"Organization","name":"Example employer recruiting team"}</script>
      <main></main><script src="/app.js"></script><script src="https://other.example.com/ignore.js"></script>`
  }
  const seen = []
  const html = await renderPosting(page, async target => {
    seen.push(target.href)
    const script = target.pathname === '/app.js'
    return {
      url: target, status: 200, headers: new Headers({ 'content-type': script ? 'text/javascript' : 'application/json' }),
      text: script ? `
        fetch('/data').then(r => r.json()).then(job => {
          const node = document.createElement('script')
          node.type = 'application/ld+json'
          node.textContent = JSON.stringify({...job, isolated: !window.require && !window.bestme})
          setTimeout(() => document.head.append(node), 300)
        })` : JSON.stringify({ '@type': 'JobPosting', title: 'Platform Engineer', description: 'Maintain production systems.' })
    }
  })
  assert.deepEqual(seen, [new URL('/app.js', url).href, new URL('/data', url).href])
  assert(html.includes('"isolated":true'))
  assert.equal(BrowserWindow.getAllWindows().length, 0)
  console.log('Isolated Chromium rendered the simulated job and closed.')
  app.exit(0)
}).catch(error => {
  console.error(error)
  app.exit(1)
})
