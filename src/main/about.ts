import { app, BrowserWindow, nativeImage } from 'electron'
import { randomInt } from 'node:crypto'

const encouragements = [
  '我是最棒的！我会找到最棒的工作。',
  '今天心情很好，一切会顺利起来的！',
  '每向前一步，我就离理想的工作更近一点。',
  '我的经验和努力，值得被看见。',
  '不必一次做到完美，今天比昨天进步一点就很好。',
  '我有自己的节奏，也有属于自己的机会。'
]

let about: BrowserWindow | null = null
let lastQuote = -1

function nextQuote(): string {
  const index = randomInt(encouragements.length - (lastQuote < 0 ? 0 : 1))
  lastQuote = lastQuote >= 0 && index >= lastQuote ? index + 1 : index
  return encouragements[lastQuote]
}

function escapeHtml(text: string): string {
  return text.replace(/[<>&"']/g, char => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' })[char]!)
}

export function showAbout(parent: BrowserWindow | null, iconPath: string) {
  if (about && !about.isDestroyed()) {
    if (about.isVisible()) about.focus()
    return
  }
  const panel = new BrowserWindow({
    width: 410, height: 325, resizable: false, maximizable: false, minimizable: false,
    title: 'About BestMe', backgroundColor: '#f5f4ed', show: false, icon: iconPath,
    ...(parent ? { parent, modal: true } : {}),
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false }
  })
  about = panel
  panel.setMenu(null)
  panel.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  panel.webContents.on('will-navigate', event => event.preventDefault())
  panel.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'Escape') { event.preventDefault(); panel.close() }
  })
  panel.once('ready-to-show', () => panel.show())
  panel.once('closed', () => { if (about === panel) about = null })

  const icon = nativeImage.createFromPath(iconPath).resize({ width: 144 }).toDataURL()
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
<title>About BestMe</title><style>
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f5f4ed;color:#1b3128;font:14px "Segoe UI","Microsoft YaHei","PingFang SC",sans-serif;text-align:center}
main{width:100%;padding:20px 24px}
img{display:block;width:76px;height:76px;margin:0 auto 10px}
h1{font-size:30px;margin:0}
p{margin:7px 0;color:#516258}
blockquote{margin:20px 0 0;padding:13px;border-radius:10px;background:#e4eee1;color:#245c43;line-height:1.55}
</style></head><body><main>
<img src="${icon}" alt="BestMe icon"><h1>BestMe</h1><p>Version ${escapeHtml(app.getVersion())}</p>
<blockquote lang="zh-CN">${escapeHtml(nextQuote())}</blockquote></main></body></html>`
  const url = `data:text/html;charset=utf-8;base64,${Buffer.from(html).toString('base64')}`
  void panel.loadURL(url).catch(() => { if (!panel.isDestroyed()) panel.destroy() })
}
