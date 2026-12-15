import { describe, expect, it, vi } from 'vitest'
import { EventEmitter } from 'node:events'
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { localModelSchema, localModels, ollamaEndpoint } from '../src/core/ollama'
import { isManagedLocal, newAiConfig } from '../src/core/settings'
import { OllamaRuntime } from '../src/main/ai/ollama'

const chosen = localModels[0].id
const tags = (...names: string[]) => Response.json({ models: names.map(name => ({ name })) })
const fixtureRoot = join(tmpdir(), 'bestme-ollama-unit-unused')
const { spawn, execFile } = vi.hoisted(() => ({ spawn: vi.fn(), execFile: vi.fn() }))
vi.mock('node:fs/promises', async (original) => ({
  ...await original<typeof import('node:fs/promises')>(),
  access: vi.fn().mockRejectedValue(new Error('No external runtime available in test'))
}))
vi.mock('node:child_process', async (original) => ({ ...await original<typeof import('node:child_process')>(), spawn, execFile }))

describe('managed Ollama setup', () => {
  it('only accepts the four recommended model tags and only manages the fixed loopback endpoint', () => {
    expect(localModels).toHaveLength(4)
    expect(localModelSchema.safeParse('custom:cloud').success).toBe(false)
    expect(isManagedLocal(newAiConfig('local'))).toBe(false)
    expect(isManagedLocal({ ...newAiConfig('local'), managedLocal: true, endpoint: ollamaEndpoint })).toBe(true)
    expect(isManagedLocal({ ...newAiConfig('local'), managedLocal: true, endpoint: 'http://127.0.0.1:8080/v1' })).toBe(false)
  })

  it('uses a running Ollama and streams progress for a missing model without reinstalling the service', async () => {
    let installed = false
    const request = vi.fn<typeof fetch>(async (url, init) => {
      if (String(url).endsWith('/api/tags')) return installed ? tags(chosen, 'other') : tags('other')
      expect(url).toBe('http://127.0.0.1:11434/api/pull')
      expect(init?.method).toBe('POST')
      expect(JSON.parse(String(init?.body))).toEqual({ model: chosen, stream: true })
      const encode = new TextEncoder()
      return new Response(new ReadableStream({
        start(controller) {
          controller.enqueue(encode.encode('{"status":"pulling","digest":"sha256:one","total":10,'))
          controller.enqueue(encode.encode('"completed":4}\n{"status":"success"}'))
          installed = true
          controller.close()
        }
      }))
    })
    const runtime = new OllamaRuntime(fixtureRoot, request)
    const preparation = runtime.prepare(chosen)
    expect(runtime.prepare(chosen)).toBe(preparation)
    expect(() => runtime.prepare(localModels[1].id)).toThrow('Another Ollama model')
    await expect(preparation).resolves.toMatchObject({ phase: 'ready', running: true, installed: [chosen, 'other'] })
    await runtime.prepare(chosen)
    expect(request.mock.calls.filter(([url]) => String(url).endsWith('/api/pull'))).toHaveLength(1)
    runtime.close()
  })

  it('reports an interrupted download and can retry', async () => {
    let attempts = 0
    let installed = false
    const request: typeof fetch = async url => {
      if (String(url).endsWith('/api/tags')) return installed ? tags(chosen) : tags()
      if (++attempts === 1) return new Response('{"status":"downloading"}\n')
      installed = true
      return new Response('{"status":"success"}\n')
    }
    const runtime = new OllamaRuntime(fixtureRoot, request)
    await expect(runtime.prepare(chosen)).rejects.toThrow('ended before completion')
    await expect(runtime.status()).resolves.toMatchObject({ phase: 'error' })
    await expect(runtime.prepare(chosen)).resolves.toMatchObject({ phase: 'ready' })
    runtime.close()
  })

  it('explains an upstream 403 without displaying the proxy’s HTML', async () => {
    const request: typeof fetch = async url => String(url).endsWith('/api/tags') ? tags()
      : new Response(`${JSON.stringify({ error: 'pull model manifest: 403: <html>network block page</html>' })}\n`)
    const runtime = new OllamaRuntime(fixtureRoot, request)
    await expect(runtime.prepare(chosen)).rejects.toThrow('registry.ollama.ai')
    await expect(runtime.status()).resolves.toMatchObject({ phase: 'error', detail: expect.not.stringContaining('<html>') })
    runtime.close()
  })

  it('restarts an installed app runtime on loopback and only stops the process it started', async () => {
    const root = await mkdtemp(join(tmpdir(), 'bestme-ollama-restart-'))
    const folder = join(root, 'local-ai', 'ollama-v0.33.1')
    const path = join(folder, process.platform === 'win32' ? 'ollama.exe' : 'ollama')
    const child = Object.assign(new EventEmitter(), { kill: vi.fn() })
    spawn.mockReturnValueOnce(child)
    const request = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('', { status: 503 }))
      .mockResolvedValueOnce(tags(chosen))
    const runtime = new OllamaRuntime(root, request)
    try {
      await mkdir(folder, { recursive: true })
      await writeFile(path, 'fixture', { mode: 0o700 })
      await Promise.all([runtime.ensureRunning(), runtime.ensureRunning()])
      expect(spawn).toHaveBeenCalledOnce()
      expect(spawn).toHaveBeenCalledWith(path, ['serve'], expect.objectContaining({
        env: expect.objectContaining({ OLLAMA_HOST: '127.0.0.1:11434', OLLAMA_MODELS: join(root, 'local-ai', 'models') })
      }))
      expect(request.mock.calls.every(([url]) => url === 'http://127.0.0.1:11434/api/tags')).toBe(true)
    } finally { runtime.close(); await rm(root, { recursive: true, force: true }) }
    expect(child.kill).toHaveBeenCalledOnce()
  })

  it.skipIf(!['win32', 'darwin'].includes(process.platform))('does not extract an unverified runtime and clears its temporary download', async () => {
    const root = await mkdtemp(join(tmpdir(), 'bestme-ollama-checksum-'))
    const request = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('', { status: 503 }))
      .mockResolvedValueOnce(new Response('this is not the official Ollama archive'))
    const runtime = new OllamaRuntime(root, request)
    try {
      await expect(runtime.prepare(chosen)).rejects.toThrow('SHA-256 integrity check')
      expect(request.mock.calls[1][0]).toMatch(/^https:\/\/github\.com\/ollama\/ollama\/releases\/download\/v/)
      expect(execFile).not.toHaveBeenCalled()
      expect(await readdir(join(root, 'local-ai'))).toEqual([])
    } finally { runtime.close(); await rm(root, { recursive: true, force: true }) }
  })
})
