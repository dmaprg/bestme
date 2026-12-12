import { safeStorage } from 'electron'
import type { Store } from './database'
import { defaultAiConfig, type Settings, type SettingsInput } from '../core/settings'
import { providerUrl } from './ai'

export class Preferences {
  constructor(private readonly store: Store) {}

  get(): Settings {
    const ai = this.store.preference('ai', defaultAiConfig)
    return {
      ai, keepRunning: this.store.preference('keepRunning', true),
      apiKeyConfigured: Boolean(this.store.preference(`encrypted:${ai.provider}`, '')),
      searchKeyConfigured: Boolean(this.store.preference('encrypted:search', ''))
    }
  }

  key(name: string): string | undefined {
    const encrypted = this.store.preference(`encrypted:${name}`, '')
    if (!encrypted) return undefined
    try { return safeStorage.decryptString(Buffer.from(encrypted, 'base64')) } catch {
      throw new Error('BestMe could not unlock the saved key. Replace it in Settings.')
    }
  }

  save(input: SettingsInput): Settings {
    if (input.ai.provider !== 'copilot') providerUrl(input.ai)
    if (input.ai.cloudBackground && !input.ai.cloudManual) {
      // The approvals are independent rather than one approval enabling both modes.
      input = { ...input, ai: { ...input.ai, cloudManual: false } }
    }
    const pairs = [[input.ai.provider, input.apiKey], ['search', input.searchKey]] as const
    const encrypted = pairs.flatMap(([name, value]) => {
      if (value === undefined) return []
      if (value === '') return [[name, '']] as const
      if (!safeStorage.isEncryptionAvailable() || (process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text')) {
        throw new Error('Secure system key storage is unavailable. The key was not saved.')
      }
      return [[name, safeStorage.encryptString(value).toString('base64')]] as const
    })
    for (const [name, value] of encrypted) this.store.setPreference(`encrypted:${name}`, value)
    this.store.setPreference('ai', input.ai)
    this.store.setPreference('keepRunning', input.keepRunning)
    return this.get()
  }
}
