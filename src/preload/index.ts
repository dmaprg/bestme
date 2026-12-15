import { contextBridge, ipcRenderer, webFrame } from 'electron'
import { channel, methods, type BestMeApi } from '../shared/api'

const api = Object.fromEntries(methods.map(name => [
  name, (...args: unknown[]) => ipcRenderer.invoke(channel(name), ...args)
])) as unknown as BestMeApi
contextBridge.exposeInMainWorld('bestme', api)
window.addEventListener('keydown', event => {
  if (event.altKey || !(event.ctrlKey || event.metaKey)) return
  const more = ['+', '='].includes(event.key) || ['Equal', 'NumpadAdd'].includes(event.code)
  const less = event.key === '-' || ['Minus', 'NumpadSubtract'].includes(event.code)
  if (!more && !less && event.key !== '0') return
  event.preventDefault()
  const next = webFrame.getZoomLevel() + (more ? 1 : -1)
  webFrame.setZoomLevel(event.key === '0' ? 0 : Math.max(-5, Math.min(8, next)))
}, true)
ipcRenderer.on('bestme:settings-changed', () => window.dispatchEvent(new Event('bestme:settings-changed')))
ipcRenderer.on('bestme:about', (_event, version: string) => {
  window.dispatchEvent(new CustomEvent('bestme:about', { detail: version }))
})
