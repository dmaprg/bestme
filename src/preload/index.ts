import { contextBridge, ipcRenderer } from 'electron'
import { channel, methods, viewVisibilityEvent, type BestMeApi, type ViewVisibility } from '../shared/api'

const api = {
  ...Object.fromEntries(methods.map(name => [
    name, (...args: unknown[]) => ipcRenderer.invoke(channel(name), ...args)
  ])),
  onViewVisibilityChanged(listener: (visible: ViewVisibility) => void) {
    const handler = (_event: Electron.IpcRendererEvent, visible: ViewVisibility) => listener(visible)
    ipcRenderer.on(viewVisibilityEvent, handler)
    return () => { ipcRenderer.removeListener(viewVisibilityEvent, handler) }
  }
} as BestMeApi
contextBridge.exposeInMainWorld('bestme', api)
