import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { createHash } from 'node:crypto'
import { constants, createWriteStream } from 'node:fs'
import { access, chmod, mkdir, readdir, rename, rm } from 'node:fs/promises'
import { delimiter, dirname, isAbsolute, join } from 'node:path'
import { Readable, Transform } from 'node:stream'
import type { ReadableStream as NodeReadableStream } from 'node:stream/web'
import { pipeline } from 'node:stream/promises'
import { setTimeout as wait } from 'node:timers/promises'
import { promisify } from 'node:util'
import { ollamaOrigin, type LocalAiStatus, type LocalModel } from '../../core/ollama'

// Official SHA-256 values from the pinned Ollama release's sha256sum.txt.
const version = 'v0.33.1'
const archives = {
  'win32-x64': ['ollama-windows-amd64.zip', '321bf63e36871fb31ee44cf4987150d770c679ac3e233115540d83468d675b06'],
  'win32-arm64': ['ollama-windows-arm64.zip', 'bcaba70b98b90ef8b6914358c8f737e5d5caa6c48d778fcc95d36729eb58237f'],
  darwin: ['ollama-darwin.tgz', '6c4ff73ee47b1d8971cf80df3b7db4fc4284cfcdffdfe09c014e12cd72bacf83']
} as const
const executableName = process.platform === 'win32' ? 'ollama.exe' : 'ollama'
const downloadLimit = 6 * 1024 ** 3
const executableExists = async (path: string) => access(path, constants.X_OK).then(() => true, () => false)
const message = (error: unknown) => error instanceof Error ? error.message : String(error)

function pullError(model: LocalModel, detail: string): Error {
  if (/\b403\b|\bforbidden\b/i.test(detail)) {
    return new Error('Ollama’s model registry denied the download (HTTP 403). Check whether your network permits registry.ollama.ai, or choose an already downloaded model.')
  }
  const firstLine = detail.split(/\r?\n/, 1)[0].split('<', 1)[0].trim().slice(0, 200)
  return new Error(`Ollama could not download ${model}.${firstLine ? ` ${firstLine}` : ' Check your connection and free disk space, then retry.'}`)
}

async function findExtractedExecutable(folder: string): Promise<string | undefined> {
  const pending = [folder]
  while (pending.length) {
    const directory = pending.shift()!
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name)
      if (entry.isFile() && entry.name.toLowerCase() === executableName) return path
      if (entry.isDirectory()) pending.push(path)
    }
  }
}

function systemPaths(): string[] {
  const windows = process.platform === 'win32'
  const directories = [
    ...(process.env.PATH ?? '').split(delimiter).map(path => path.replace(/^"(.*)"$/, '$1')),
    ...(windows
      ? [process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Programs', 'Ollama')]
      : ['/Applications/Ollama.app/Contents/Resources', '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin'])
  ]
  return directories.flatMap(path => path && isAbsolute(path) ? [join(path, executableName)] : [])
}

const initialStatus: LocalAiStatus = { phase: 'idle', running: false, installed: [], detail: 'Ollama is not running.' }

export class OllamaRuntime {
  private readonly root: string
  private readonly runtime: string
  private readonly shutdown = new AbortController()
  private owned?: ChildProcess
  private starting?: Promise<string[]>
  private preparing?: { model: LocalModel; operation: Promise<LocalAiStatus> }
  private current = initialStatus

  constructor(userData: string, private readonly request: typeof fetch = fetch) {
    this.root = join(userData, 'local-ai')
    this.runtime = join(this.root, `ollama-${version}`)
  }

  private update(patch: Partial<LocalAiStatus>): LocalAiStatus {
    this.current = { ...this.current, ...patch }
    return this.current
  }

  private async tags(): Promise<string[] | undefined> {
    try {
      const response = await this.request(`${ollamaOrigin}/api/tags`, {
        signal: AbortSignal.any([this.shutdown.signal, AbortSignal.timeout(2200)]), redirect: 'error'
      })
      if (!response.ok) { await response.body?.cancel(); return }
      const data = await response.json() as { models?: { name?: unknown; model?: unknown }[] }
      if (!Array.isArray(data.models)) return
      return data.models.flatMap(entry => {
        const name = entry?.name ?? entry?.model
        return typeof name === 'string' ? [name] : []
      })
    } catch { return undefined }
  }

  async status(): Promise<LocalAiStatus> {
    if (this.preparing || this.starting) return this.current
    const previous = this.current
    const installed = await this.tags()
    // A setup may have started while this status request was awaiting I/O.
    if (this.current !== previous || this.preparing || this.starting) return this.current
    return this.update({
      running: !!installed, installed: installed ?? [],
      ...((previous.phase === 'error') ? {} : {
        phase: installed ? 'ready' : 'idle', model: undefined, progress: undefined,
        detail: installed ? 'Ollama is running on this computer.' : 'Ollama is not running. Choose a model to set it up.'
      })
    })
  }

  async ensureRunning(): Promise<void> {
    // A different model can be downloading while an already installed model
    // is in use. Only wait for the service, not for the pull to finish.
    await this.startOnce(false)
  }

  prepare(model: LocalModel): Promise<LocalAiStatus> {
    if (this.preparing?.model === model) return this.preparing.operation
    if (this.preparing) throw new Error('Another Ollama model is already being set up.')
    this.update({ phase: 'starting', model, detail: 'Checking for an existing Ollama service…', progress: undefined })
    const operation = this.setup(model).catch(error => {
      this.update({ phase: 'error', detail: message(error), progress: undefined })
      throw error
    }).finally(() => { this.preparing = undefined })
    this.preparing = { model, operation }
    return operation
  }

  private async setup(model: LocalModel): Promise<LocalAiStatus> {
    if (this.starting) await this.starting.catch(() => undefined)
    let installed = await this.startOnce(true)
    if (!installed.includes(model)) {
      await this.pull(model)
      installed = (await this.tags()) ?? []
      if (!installed.includes(model)) throw new Error(`Ollama did not report ${model} as installed. Retry setup.`)
    }
    return this.update({ phase: 'ready', running: true, installed, model, progress: undefined, detail: `${model} is ready to use.` })
  }

  private startOnce(allowDownload: boolean): Promise<string[]> {
    if (!this.starting) {
      this.starting = this.start(allowDownload)
        .catch(error => {
          this.update({ phase: 'error', running: false, detail: message(error), progress: undefined })
          throw error
        }).finally(() => { this.starting = undefined })
    }
    return this.starting
  }

  private async start(allowDownload: boolean): Promise<string[]> {
    const running = await this.tags()
    if (running) return running
    this.shutdown.signal.throwIfAborted()
    let path = await findExtractedExecutable(this.runtime).catch(() => undefined)
    let appOwned = !!path
    if (!path) {
      for (const candidate of systemPaths()) {
        if (await executableExists(candidate)) { path = candidate; break }
      }
    }
    if (!path && allowDownload) { path = await this.downloadRuntime(); appOwned = true }
    if (!path) throw new Error('No Ollama runtime found. Open Settings to set up a local model.')
    this.update({ phase: 'starting', running: false, detail: 'Starting Ollama on this computer…', progress: undefined })
    const modelFolder = join(this.root, 'models')
    if (appOwned) await mkdir(modelFolder, { recursive: true })
    this.shutdown.signal.throwIfAborted()
    let startupError: string | undefined
    const child = spawn(path, ['serve'], {
      cwd: dirname(path), stdio: 'ignore', windowsHide: true,
      env: {
        ...process.env, OLLAMA_HOST: new URL(ollamaOrigin).host, OLLAMA_NO_CLOUD: '1', OLLAMA_CONTEXT_LENGTH: '8192',
        ...(appOwned ? { OLLAMA_MODELS: modelFolder } : {})
      }
    })
    this.owned = child
    const stopped = () => { if (this.owned === child) this.owned = undefined }
    child.once('error', error => { startupError = message(error); stopped() })
    child.once('exit', code => { startupError = `Ollama exited (${code ?? 'stopped'}).`; stopped() })
    try {
      const deadline = Date.now() + 30_000
      do {
        const installed = await this.tags()
        if (installed) {
          this.update({ phase: 'ready', running: true, installed, detail: 'Ollama is running on this computer.' })
          return installed
        }
        if (startupError) throw new Error(startupError)
        await wait(400, undefined, { signal: this.shutdown.signal })
      } while (Date.now() < deadline)
      throw new Error('Ollama did not start. Check whether port 11434 is already in use and retry.')
    } catch (error) {
      if (this.owned === child) { child.kill(); this.owned = undefined }
      throw error
    }
  }

  private async downloadRuntime(): Promise<string> {
    const asset = process.platform === 'darwin' ? archives.darwin
      : process.arch === 'arm64' ? archives['win32-arm64'] : archives['win32-x64']
    if (!['darwin', 'win32'].includes(process.platform)) {
      throw new Error('Automatic Ollama installation is available on Windows and macOS. Install Ollama yourself on this platform.')
    }
    const [filename, checksum] = asset
    const work = join(this.root, 'runtime-staging')
    await rm(work, { recursive: true, force: true })
    await mkdir(work, { recursive: true })
    const archive = join(work, filename)
    const extracted = join(work, 'extracted')
    const signal = AbortSignal.any([this.shutdown.signal, AbortSignal.timeout(2 * 60 * 60 * 1000)])
    this.update({ phase: 'runtime', detail: 'Downloading and verifying the official Ollama runtime…', progress: 0 })
    try {
      const response = await this.request(`https://github.com/ollama/ollama/releases/download/${version}/${filename}`, { signal })
      if (!response.ok || !response.body) {
        await response.body?.cancel()
        throw new Error(`Ollama download failed (HTTP ${response.status}).`)
      }
      const total = Number(response.headers.get('content-length'))
      const hash = createHash('sha256')
      let downloaded = 0
      let updated = 0
      const track = new Transform({
        transform: (chunk: Buffer, _encoding, callback) => {
          downloaded += chunk.length
          if (downloaded > downloadLimit) { callback(new Error('The Ollama download exceeded its size limit.')); return }
          hash.update(chunk)
          if (Date.now() - updated > 250) {
            updated = Date.now()
            this.update({ progress: total > 0 ? Math.min(1, downloaded / total) : undefined })
          }
          callback(null, chunk)
        }
      })
      await pipeline(Readable.fromWeb(response.body as NodeReadableStream<Uint8Array>), track,
        createWriteStream(archive, { flags: 'wx' }), { signal })
      if (hash.digest('hex') !== checksum) throw new Error('Ollama download failed its SHA-256 integrity check.')
      this.update({ phase: 'extracting', detail: 'Extracting the verified Ollama runtime…', progress: undefined })
      await mkdir(extracted)
      const tar = process.platform === 'win32' ? join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : '/usr/bin/tar'
      await promisify(execFile)(tar, ['-xf', archive, '-C', extracted], { signal, windowsHide: true })
      const binary = await findExtractedExecutable(extracted)
      if (!binary) throw new Error('The verified archive did not include an Ollama executable.')
      if (process.platform !== 'win32') await chmod(binary, 0o755)
      // The versioned runtime only becomes visible after complete extraction.
      await rm(this.runtime, { recursive: true, force: true })
      await rename(extracted, this.runtime)
      return join(this.runtime, binary.slice(extracted.length + 1))
    } finally { await rm(work, { recursive: true, force: true, maxRetries: 4 }).catch(() => undefined) }
  }

  private async pull(model: LocalModel) {
    this.update({ phase: 'model', running: true, detail: `Downloading ${model}…`, progress: undefined })
    const response = await this.request(`${ollamaOrigin}/api/pull`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, redirect: 'error',
      signal: AbortSignal.any([this.shutdown.signal, AbortSignal.timeout(3 * 60 * 60 * 1000)]),
      body: JSON.stringify({ model, stream: true })
    })
    if (!response.ok || !response.body) {
      await response.body?.cancel()
      throw pullError(model, `HTTP ${response.status}`)
    }
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    const layers = new Map<string, { completed: number; total: number }>()
    let pending = ''
    let succeeded = false
    try {
      for (;;) {
        const { value, done } = await reader.read()
        const lines = (pending + decoder.decode(value, { stream: !done })).split('\n')
        pending = lines.pop() ?? ''
        if (done) lines.push(pending)
        if (pending.length > 65_536) throw new Error('Ollama sent an invalid download status.')
        for (const line of lines) {
          if (!line.trim()) continue
          const item = JSON.parse(line) as { status?: string; digest?: string; total?: number; completed?: number; error?: string }
          if (item.error) throw pullError(model, item.error)
          if (item.status === 'success') succeeded = true
          if (item.digest && item.total && item.total > 0) {
            layers.set(item.digest, { total: item.total, completed: Math.max(0, Math.min(item.total, item.completed ?? 0)) })
          }
          const progress = [...layers.values()].reduce((sum, layer) => ({
            total: sum.total + layer.total, completed: sum.completed + layer.completed
          }), { total: 0, completed: 0 })
          this.update({ detail: `${model} · ${item.status?.slice(0, 120) ?? 'Downloading'}`,
            progress: progress.total ? progress.completed / progress.total : undefined })
        }
        if (done) break
      }
    } finally { await reader.cancel().catch(() => undefined) }
    if (!succeeded) throw new Error(`Download of ${model} ended before completion. Retry to finish.`)
  }

  close() {
    this.shutdown.abort()
    this.owned?.kill()
  }
}
