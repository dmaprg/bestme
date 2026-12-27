import { z } from 'zod'

export const providers = ['local', 'openai', 'anthropic', 'copilot'] as const
export type Provider = (typeof providers)[number]

export const defaultAiEndpoints: Record<Provider, string> = {
  local: 'http://127.0.0.1:11434/v1',
  openai: 'https://api.openai.com/v1',
  anthropic: 'https://api.anthropic.com/v1',
  copilot: ''
}

export const aiConfigSchema = z.object({
  provider: z.enum(providers),
  endpoint: z.string().trim().max(512),
  model: z.string().trim().max(200),
  cloudManual: z.boolean(),
  cloudBackground: z.boolean()
})
export type AiConfig = z.infer<typeof aiConfigSchema>
export function newAiConfig(provider: Provider): AiConfig {
  return { provider, endpoint: defaultAiEndpoints[provider], model: '', cloudManual: false, cloudBackground: false }
}
export const defaultAiConfig = newAiConfig('local')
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
      ...(legacy.provider === provider ? legacy : newAiConfig(provider)), id: provider, name: 'Default'
    })),
    selected: { local: 'local', openai: 'openai', anthropic: 'anthropic', copilot: 'copilot' }
  }
}

const apiKeySchema = z.string().trim().max(4096)
const contactText = z.string().trim().max(400)
export const personalProfileSchema = z.object({
  firstName: contactText, lastName: contactText, email: contactText, phone: contactText,
  city: contactText, state: contactText, linkedin: contactText
}).partial()

export const settingsInputSchema = z.object({
  personalProfile: personalProfileSchema.optional(),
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
