import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultAiConfig, newAiConfig, settingsInputSchema, type Settings } from '../src/core/settings'
import { Store } from '../src/main/database'
import { Preferences } from '../src/main/preferences'

const storage = vi.hoisted(() => ({
  isEncryptionAvailable: vi.fn(() => true),
  getSelectedStorageBackend: vi.fn(() => 'fixture'),
  encryptString: vi.fn((secret: string) => Buffer.from(`fixture:${secret}`)),
  decryptString: vi.fn((ciphertext: Buffer) => ciphertext.toString().slice('fixture:'.length))
}))
const brave = vi.hoisted(() => vi.fn())
vi.mock('electron', () => ({ app: { isPackaged: false }, safeStorage: storage }))
vi.mock('../src/main/jobs/brave', () => ({ braveLinks: brave }))

const encrypted = (value: string) => Buffer.from(`fixture:${value}`).toString('base64')
const secondary = 'c0d0e002-0000-4000-8000-000000000001'
const submit = (prefs: Preferences, settings: Settings, apiKeyUpdates?: Record<string, string>) =>
  prefs.save(settingsInputSchema.parse({ ...settings, apiKeyUpdates }))

describe('SQLite AI preferences', () => {
  let store: Store
  let prefs: Preferences
  beforeEach(() => {
    store = new Store(':memory:')
    prefs = new Preferences(store)
    vi.clearAllMocks()
    storage.isEncryptionAvailable.mockReturnValue(true)
  })
  afterEach(() => store.close())

  it('migrates the previous active configuration and both encrypted provider keys without reading their plaintext', () => {
    const ai = { ...newAiConfig('anthropic'), endpoint: 'https://proxy.example/claude/v1', model: 'existing', cloudBackground: true }
    store.setPreference('ai', ai)
    store.setPreference('encrypted:anthropic', encrypted('anthropic-secret'))
    store.setPreference('encrypted:openai', encrypted('openai-secret'))
    store.setPreference('encrypted:search', encrypted('brave-secret'))
    const settings = prefs.get()
    expect(settings.ai).toEqual(ai)
    expect(settings.configuredAiProfileIds).toEqual(['openai', 'anthropic'])
    expect(JSON.stringify(settings)).not.toContain('secret')
    expect(storage.decryptString).not.toHaveBeenCalled()
    submit(prefs, settings)
    expect(store.preference('encrypted:anthropic', 'missing')).toBe('')
    expect(storage.encryptString).not.toHaveBeenCalled()
    const read = new Preferences(store)
    expect(read.get().ai).toEqual(ai)
    expect(read.key('anthropic')).toBe('anthropic-secret')
    expect(read.key('openai')).toBe('openai-secret')
    expect(read.key('search')).toBe('brave-secret')
  })

  it('keeps named profile models, consent and credentials independent through switching and deletion', () => {
    const start = prefs.get()
    expect(start.ai).toEqual(defaultAiConfig)
    const baseProfile = { ...newAiConfig('openai'), model: 'base-model', cloudManual: true }
    prefs.save({ ...start, aiProfiles: undefined, ai: baseProfile, apiKey: 'base-key' })
    const settings = prefs.get()
    const custom = {
      ...newAiConfig('openai'), name: 'Custom provider', id: secondary,
      endpoint: 'https://other.example/v1', model: 'custom-model', cloudBackground: true
    }
    settings.aiProfiles!.profiles.push(custom)
    settings.aiProfiles!.selected.openai = secondary
    let updated = submit(prefs, settings, { [secondary]: 'custom-key' })
    expect(prefs.key('openai')).toBe('custom-key')
    expect(updated.ai).toMatchObject({ model: 'custom-model', cloudManual: false, cloudBackground: true })
    expect(updated.configuredAiProfileIds).toEqual(['openai', secondary])
    updated.aiProfiles!.selected.openai = 'openai'
    updated = submit(prefs, updated)
    expect(prefs.key('openai')).toBe('base-key')
    expect(updated.ai).toEqual(baseProfile)
    updated.aiProfiles!.profiles = updated.aiProfiles!.profiles.filter(profile => profile.id !== secondary)
    expect(submit(prefs, updated).configuredAiProfileIds).toEqual(['openai'])
    expect(store.preference<{ encryptedKeys: Record<string, string> }>('aiProfiles:v1', { encryptedKeys: {} })
      .encryptedKeys).not.toHaveProperty(secondary)
  })

  it('forgets a cloud key when the origin changes and validates encryption before saving changes', () => {
    const first = { ...prefs.get(), aiProfiles: undefined, ai: { ...newAiConfig('openai'), model: 'saved' } }
    const saved = prefs.save({ ...first, apiKey: 'original-key' })
    const openai = saved.aiProfiles!.profiles.find(profile => profile.id === 'openai')!
    openai.endpoint = 'https://custom.example/v1'
    storage.isEncryptionAvailable.mockReturnValue(false)
    expect(() => submit(prefs, saved, { openai: 'new-key' })).toThrow('Secure system key storage')
    expect(prefs.key('openai')).toBe('original-key')
    expect(prefs.get().ai.endpoint).toBe(first.ai.endpoint)
    expect(submit(prefs, saved).apiKeyConfigured).toBe(false)
    expect(prefs.key('openai')).toBeUndefined()
    expect(prefs.get().ai.endpoint).toBe(openai.endpoint)
  })

  it('updates just the active profile model and leaves keys and consent alone', () => {
    const saved = prefs.save({ ...prefs.get(), aiProfiles: undefined,
      ai: { ...newAiConfig('anthropic'), model: 'old', cloudManual: true }, apiKey: 'fixture-key' })
    expect(() => prefs.selectAiModel({ profileId: 'local', model: 'wrong-profile' })).toThrow('active AI connection changed')
    const updated = prefs.selectAiModel({ profileId: 'anthropic', model: 'new' })
    expect(updated.ai).toEqual({ ...saved.ai, model: 'new' })
    expect(updated.configuredAiProfileIds).toEqual(['anthropic'])
    expect(prefs.key('anthropic')).toBe('fixture-key')
  })

  it('checks Brave independently with a fixed non-personal query only when configured', async () => {
    await expect(prefs.checkBraveSearch()).resolves.toMatchObject({ state: 'not-configured' })
    expect(brave).not.toHaveBeenCalled()
    prefs.save({ ...prefs.get(), searchKey: 'fixture-key' })
    brave.mockResolvedValueOnce([])
    await expect(prefs.checkBraveSearch()).resolves.toMatchObject({ state: 'connected' })
    expect(brave).toHaveBeenCalledWith(expect.any(Function), 'fixture-key', 'Brave Search API')
    brave.mockRejectedValueOnce(new Error('offline'))
    await expect(prefs.checkBraveSearch()).resolves.toMatchObject({ state: 'unavailable' })
  })
})
