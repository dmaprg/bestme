import { afterEach, describe, expect, it, vi } from 'vitest'
import { defaultAiConfig } from '../src/core/settings'
import { AiService, parseModelJson, providerUrl } from '../src/main/ai'
import { AiUnavailableError } from '../src/main/ai/endpoint'

vi.mock('electron', () => ({ app: { isPackaged: false, getAppPath: () => '.' } }))
vi.mock('@github/copilot-sdk', () => ({ CopilotClient: vi.fn() }))
afterEach(() => vi.unstubAllGlobals())

describe('AI provider boundaries', () => {
  it('distinguishes service unavailability from configuration errors without exposing the response body', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('private data', {
      status: 503, headers: { 'Retry-After': '30' }
    })))
    const session = new AiService().session({ ...defaultAiConfig, model: 'fixture' }, undefined, 'manual')
    const request = session.generate('Test', {})
    await expect(request).rejects.toBeInstanceOf(AiUnavailableError)
    await expect(request).rejects.toMatchObject({ retryAfter: '30', message: expect.stringContaining('503') })
    await expect(request).rejects.not.toThrow('private data')
  })

  it('requires separate cloud approval for each usage mode and does not send anything without it', () => {
    const request = vi.fn()
    vi.stubGlobal('fetch', request)
    const service = new AiService()
    const config = { ...defaultAiConfig, provider: 'openai' as const, model: 'text', endpoint: 'https://api.example.com/v1' }
    expect(() => service.session(config, 'key', 'manual')).toThrow('Allow manual')
    expect(() => service.session({ ...config, cloudManual: true }, 'key', 'background')).toThrow('Allow background')
    expect(() => service.session({ ...config, cloudBackground: true }, 'key', 'manual')).toThrow('Allow manual')
    expect(request).not.toHaveBeenCalled()
  })

  it('sends an Anthropic Messages request to the configured path with its own API headers', async () => {
    const request = vi.fn((_url: URL, _init: RequestInit) => Promise.resolve(new Response(JSON.stringify({
      content: [{ type: 'text', text: '{"result":"ok"}' }]
    }))))
    vi.stubGlobal('fetch', request)
    const service = new AiService()
    const config = { ...defaultAiConfig, provider: 'anthropic' as const,
      endpoint: 'https://custom.example.com/anthropic/v1/', model: 'text', cloudManual: true }
    await expect(service.session(config, 'fixture-key', 'manual').generate('Test', { skill: 'SQL' })).resolves.toEqual({ result: 'ok' })
    const [url, options] = request.mock.calls[0]
    expect(url.href).toBe('https://custom.example.com/anthropic/v1/messages')
    expect(options.headers).toMatchObject({ 'x-api-key': 'fixture-key', 'anthropic-version': expect.any(String) })
    expect(options.redirect).toBe('error')
    expect(JSON.parse(String(options.body))).toMatchObject({ messages: [{ role: 'user', content: '{"skill":"SQL"}' }] })
  })

  it('rejects unsafe cloud URLs and can normalize a JSON code fence', () => {
    expect(() => providerUrl({ ...defaultAiConfig, provider: 'openai' })).toThrow('HTTPS')
    expect(() => providerUrl({ ...defaultAiConfig, endpoint: 'http://user:pass@127.0.0.1:11434/' })).toThrow()
    expect(parseModelJson('```json\n{"score":0}\n```')).toEqual({ score: 0 })
  })
})
