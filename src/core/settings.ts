import { z } from 'zod'
import { ollamaEndpoint } from './ollama'

export const providers = ['local', 'openai', 'anthropic', 'copilot'] as const
export type Provider = (typeof providers)[number]

export const providerNames: Record<Provider, string> = {
  local: 'Local AI / Ollama', openai: 'OpenAI-compatible API', anthropic: 'Anthropic API', copilot: 'GitHub Copilot'
}

export const defaultAiEndpoints: Record<Provider, string> = {
  local: ollamaEndpoint,
  openai: 'https://api.openai.com/v1',
  anthropic: 'https://api.anthropic.com/v1',
  copilot: ''
}

export const aiConfigSchema = z.object({
  provider: z.enum(providers),
  endpoint: z.string().trim().max(512),
  model: z.string().trim().max(200),
  cloudManual: z.boolean(),
  cloudBackground: z.boolean(),
  copilotLogin: z.enum(['auto', 'cli', 'bestme']).optional(),
  managedLocal: z.boolean().optional()
})
export type AiConfig = z.infer<typeof aiConfigSchema>
export function newAiConfig(provider: Provider): AiConfig {
  return { provider, endpoint: defaultAiEndpoints[provider], model: '', cloudManual: false, cloudBackground: false }
}
export const defaultAiConfig = newAiConfig('local')
export const isManagedLocal = (config: AiConfig) => config.provider === 'local'
  && config.managedLocal === true && config.endpoint.replace(/\/+$/, '') === ollamaEndpoint
export const usesAiKey = (provider: Provider): boolean => provider === 'openai' || provider === 'anthropic'

const profileId = z.union([z.enum(providers), z.uuid()])
export const aiProfileSchema = aiConfigSchema.extend({
  id: profileId,
  name: z.string().trim().min(1).max(80)
})
export type AiProfile = z.infer<typeof aiProfileSchema>
export const maxAiProfiles = 24
export const aiProfilesSchema = z.object({
  profiles: z.array(aiProfileSchema).min(providers.length).max(maxAiProfiles),
  selected: z.object({ local: profileId, openai: profileId, anthropic: profileId, copilot: profileId })
}).superRefine(({ profiles, selected }, context) => {
  const byId = new Map(profiles.map(profile => [profile.id, profile]))
  if (byId.size !== profiles.length || providers.some(provider =>
    byId.get(provider)?.provider !== provider || byId.get(selected[provider])?.provider !== provider
  )) context.addIssue({ code: 'custom', message: 'Invalid AI profile IDs or selections.' })
})
export type AiProfiles = z.infer<typeof aiProfilesSchema>

export function defaultAiProfiles(legacy: AiConfig = defaultAiConfig): AiProfiles {
  return {
    profiles: providers.map(provider => ({
      ...(legacy.provider === provider ? legacy : newAiConfig(provider)), id: provider, name: providerNames[provider]
    })),
    selected: { local: 'local', openai: 'openai', anthropic: 'anthropic', copilot: 'copilot' }
  }
}

const apiKeySchema = z.string().trim().max(4096)
export const settingsInputSchema = z.object({
  ai: aiConfigSchema,
  aiProfiles: aiProfilesSchema.optional(),
  apiKey: apiKeySchema.optional(),
  apiKeyUpdates: z.partialRecord(profileId, apiKeySchema).refine(keys => Object.keys(keys).length <= maxAiProfiles).optional(),
  searchKey: z.string().trim().max(4096).optional(),
  keepRunning: z.boolean()
})
export type SettingsInput = z.infer<typeof settingsInputSchema>
export type Settings = Omit<SettingsInput, 'apiKey' | 'apiKeyUpdates' | 'searchKey'> & {
  apiKeyConfigured: boolean
  configuredAiProfileIds?: string[]
  searchKeyConfigured: boolean
}
export function activeAiProfile(settings: Settings): AiProfile {
  const { ai } = settings
  const selected = settings.aiProfiles?.selected[ai.provider]
  return settings.aiProfiles?.profiles.find(profile => profile.id === selected)
    ?? { ...ai, id: ai.provider, name: providerNames[ai.provider] }
}

export const modelSelectionSchema = z.object({ profileId, model: z.string().trim().min(1).max(200) })
export type ModelSelection = z.infer<typeof modelSelectionSchema>
export type AiStatus = { connected: boolean; models: string[]; detail: string; selectedModelAvailable?: boolean }

export const searchScopeSchema = z.enum(['any-company', 'monitored-only'])
export const defaultSearchScope = 'any-company' as const
export const searchInputSchema = z.object({
  id: z.string().uuid().optional(),
  query: z.string().trim().min(2).max(400),
  mode: z.enum(['keywords', 'semantic']),
  scope: searchScopeSchema.default(defaultSearchScope),
  country: z.enum(['US', 'CA', 'both']),
  location: z.string().trim().max(150),
  resumeVersionId: z.string().uuid(),
  hours: z.number().int().min(1).max(168),
  threshold: z.number().int().min(0).max(100),
  enabled: z.boolean()
})
export type SearchInput = z.input<typeof searchInputSchema>
export type SavedSearch = Omit<z.output<typeof searchInputSchema>, 'id'> & {
  id: string
  nextRunAt: string
  lastRunAt?: string
  detail?: string
}
