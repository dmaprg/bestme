import { contextBridge, ipcRenderer } from 'electron'
import { channel, methods, type BestMeApi } from '../shared/api'

const api = Object.fromEntries(methods.map(name => [
  name, (...args: unknown[]) => ipcRenderer.invoke(channel(name), ...args)
])) as unknown as BestMeApi
contextBridge.exposeInMainWorld('bestme', api)
