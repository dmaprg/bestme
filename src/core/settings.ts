import { z } from 'zod'

export const providers = ['local', 'openai', 'anthropic', 'copilot'] as const
export type Provider = (typeof providers)[number]

export const aiConfigSchema = z.object({
  provider: z.enum(providers),
  endpoint: z.string().trim().max(512),
  model: z.string().trim().max(200),
  cloudManual: z.boolean(),
  cloudBackground: z.boolean()
})
export type AiConfig = z.infer<typeof aiConfigSchema>
export const defaultAiConfig: AiConfig = {
  provider: 'local', endpoint: 'http://127.0.0.1:11434/v1', model: '',
  cloudManual: false, cloudBackground: false
}

export const settingsInputSchema = z.object({
  ai: aiConfigSchema,
  apiKey: z.string().trim().max(4096).optional(),
  searchKey: z.string().trim().max(4096).optional(),
  keepRunning: z.boolean()
})
export type SettingsInput = z.infer<typeof settingsInputSchema>
export type Settings = Omit<SettingsInput, 'apiKey' | 'searchKey'> & {
  apiKeyConfigured: boolean
  searchKeyConfigured: boolean
}
export type AiStatus = { connected: boolean; models: string[]; detail: string }

export const searchInputSchema = z.object({
  id: z.string().uuid().optional(),
  query: z.string().trim().min(2).max(400),
  mode: z.enum(['keywords', 'semantic']),
  country: z.enum(['US', 'CA', 'both']),
  location: z.string().trim().max(150),
  resumeVersionId: z.string().uuid(),
  hours: z.number().int().min(1).max(168),
  threshold: z.number().int().min(0).max(100),
  enabled: z.boolean()
})
export type SearchInput = z.infer<typeof searchInputSchema>
export type SavedSearch = Omit<SearchInput, 'id'> & {
  id: string
  nextRunAt: string
  lastRunAt?: string
  detail?: string
}
