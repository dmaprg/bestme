import { safeStorage } from 'electron'
import type { Store } from './database'
import {
  aiConfigSchema, defaultAiConfig, defaultAiProfiles, providers, usesAiKey,
  type AiProfiles, type Provider, type Settings, type SettingsInput
} from '../core/settings'
import { providerUrl } from './ai/endpoint'
import { braveLinks } from './jobs/brave'
import { fetchPublic, PublicFetchError } from './jobs/http'

const aiStatePreference = 'aiProfiles:v1'
type AiState = AiProfiles & { activeProvider: Provider; encryptedKeys: Record<string, string> }
export type BraveSearchStatus = { state: 'not-configured' | 'connected' | 'unavailable'; detail: string }

function encrypt(value: string) {
  if (!value) return ''
  if (!safeStorage.isEncryptionAvailable() || (process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text')) {
    throw new Error('Secure system key storage is unavailable. The key was not saved.')
  }
  return safeStorage.encryptString(value).toString('base64')
}

function decrypt(encrypted?: string): string | undefined {
  if (!encrypted) return undefined
  try { return safeStorage.decryptString(Buffer.from(encrypted, 'base64')) } catch {
    throw new Error('BestMe could not unlock the saved key. Replace it in Settings.')
  }
}

export class Preferences {
  constructor(private readonly store: Store) {}

  private aiState(): AiState {
    const saved = this.store.preference<AiState | undefined>(aiStatePreference, undefined)
    if (saved) return saved
    const legacy = aiConfigSchema.safeParse(this.store.preference('ai', defaultAiConfig)).data ?? defaultAiConfig
    const encryptedKeys: Record<string, string> = {}
    for (const provider of providers.filter(usesAiKey)) {
      const encrypted = this.store.preference(`encrypted:${provider}`, '')
      if (encrypted) encryptedKeys[provider] = encrypted
    }
    return { ...defaultAiProfiles(legacy), activeProvider: legacy.provider, encryptedKeys }
  }

  get(): Settings {
    const { profiles, selected, activeProvider, encryptedKeys } = this.aiState()
    const ai = aiConfigSchema.parse(profiles.find(profile => profile.id === selected[activeProvider]))
    return {
      ai, aiProfiles: { profiles, selected }, keepRunning: this.store.preference('keepRunning', true),
      personalProfile: this.store.preference('personalProfile', {}),
      resumeLanguage: this.store.preference('resumeLanguage', 'en'),
      matchLanguage: this.store.preference('matchLanguage', undefined),
      paperSize: this.store.preference('paperSize', 'Letter'),
      pageLayout: this.store.preference('pageLayout', 'Normal'),
      optimization: this.store.preference('optimization', undefined),
      extraPrompt: this.store.preference('extraPrompt', ''),
      apiKeyConfigured: Boolean(encryptedKeys[selected[activeProvider]]),
      configuredAiProfileIds: Object.keys(encryptedKeys),
      searchKeyConfigured: Boolean(this.store.preference('encrypted:search', ''))
    }
  }

  key(name: string): string | undefined {
    if (name === 'search') return decrypt(this.store.preference('encrypted:search', ''))
    if (name === 'openai' || name === 'anthropic') {
      const { selected, encryptedKeys } = this.aiState()
      return decrypt(encryptedKeys[selected[name]])
    }
    return undefined
  }

  save(input: SettingsInput): Settings {
    const previous = this.aiState()
    const activeProvider = input.ai.provider
    const { selected, profiles } = input.aiProfiles ?? {
      selected: previous.selected,
      profiles: previous.profiles.map(profile =>
        profile.id === previous.selected[activeProvider] ? { ...profile, ...input.ai } : profile)
    }
    const updates = { ...input.apiKeyUpdates }
    if (input.apiKey !== undefined && usesAiKey(activeProvider)) updates[selected[activeProvider]] = input.apiKey
    for (const id of Object.keys(updates)) {
      if (!profiles.some(profile => profile.id === id && usesAiKey(profile.provider))) {
        throw new Error('An API key update refers to an invalid AI profile.')
      }
    }
    const encryptedKeys: Record<string, string> = {}
    const previousById = new Map(previous.profiles.map(profile => [profile.id, profile]))
    for (const profile of profiles) {
      if (profile.provider === 'copilot') continue
      const url = providerUrl(profile)
      const before = previousById.get(profile.id)
      if (before && before.provider !== profile.provider) throw new Error('Create a new profile to change providers.')
      if (!usesAiKey(profile.provider)) continue
      const update = updates[profile.id]
      if (update !== undefined) {
        const encrypted = encrypt(update)
        if (encrypted) encryptedKeys[profile.id] = encrypted
      } else if (before && previous.encryptedKeys[profile.id] && providerUrl(before).origin === url.origin) {
        encryptedKeys[profile.id] = previous.encryptedKeys[profile.id]
      }
    }
    // Validate and encrypt all changes before writing anything. Store AI state and its
    // encrypted keys together so a partial write cannot misassociate a key and endpoint.
    const searchKey = input.searchKey === undefined ? undefined : encrypt(input.searchKey)
    this.store.setPreference(aiStatePreference, { profiles, selected, activeProvider, encryptedKeys } satisfies AiState)
    for (const provider of providers.filter(usesAiKey)) {
      if (this.store.preference(`encrypted:${provider}`, '')) this.store.setPreference(`encrypted:${provider}`, '')
    }
    if (searchKey !== undefined) this.store.setPreference('encrypted:search', searchKey)
    this.store.setPreference('keepRunning', input.keepRunning)
    if (input.personalProfile) this.store.setPreference('personalProfile', input.personalProfile)
    if (input.resumeLanguage) this.store.setPreference('resumeLanguage', input.resumeLanguage)
    if (input.matchLanguage) this.store.setPreference('matchLanguage', input.matchLanguage)
    if (input.paperSize) this.store.setPreference('paperSize', input.paperSize)
    if (input.pageLayout) this.store.setPreference('pageLayout', input.pageLayout)
    if (input.optimization) this.store.setPreference('optimization', input.optimization)
    if (input.extraPrompt !== undefined) this.store.setPreference('extraPrompt', input.extraPrompt)
    return this.get()
  }

  async checkBraveSearch(): Promise<BraveSearchStatus> {
    try {
      const key = this.key('search')
      if (!key) return { state: 'not-configured', detail: 'No Brave Search key is saved.' }
      await braveLinks(fetchPublic, key, 'Brave Search API')
      return { state: 'connected', detail: 'Brave Search accepted the test request.' }
    } catch (error) {
      const code = error instanceof PublicFetchError ? error.status : undefined
      const detail = code === 401 || code === 403
        ? 'Brave Search rejected the key. Check your API subscription and replace the key if needed.'
        : code === 429
          ? 'Brave Search limited the request. Check your API quota and try again later.'
          : 'Brave Search is unavailable. Check your connection, API key and plan, then retry.'
      return { state: 'unavailable', detail }
    }
  }
}
