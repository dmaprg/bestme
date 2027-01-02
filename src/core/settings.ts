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
export const resumeLanguageSchema = z.enum(['en', 'zh', 'es', 'ja', 'ar', 'fr', 'de'])
export const regions = [
  'Alabama','Alaska','Arizona','Arkansas','California','Colorado','Connecticut','Delaware','District of Columbia',
  'Florida','Georgia','Hawaii','Idaho','Illinois','Indiana','Iowa','Kansas','Kentucky','Louisiana','Maine','Maryland',
  'Massachusetts','Michigan','Minnesota','Mississippi','Missouri','Montana','Nebraska','Nevada','New Hampshire',
  'New Jersey','New Mexico','New York','North Carolina','North Dakota','Ohio','Oklahoma','Oregon','Pennsylvania',
  'Rhode Island','South Carolina','South Dakota','Tennessee','Texas','Utah','Vermont','Virginia','Washington',
  'West Virginia','Wisconsin','Wyoming','Alberta','British Columbia','Manitoba','New Brunswick','Newfoundland and Labrador',
  'Northwest Territories','Nova Scotia','Nunavut','Ontario','Prince Edward Island','Quebec','Saskatchewan','Yukon'
]
export const paperSizeSchema = z.enum(['Letter', 'A4', 'B5', 'A5', 'Legal'])
export const optimizationFocus = z.enum([
  'Precise action verbs', 'Highlight proven outcomes', 'Clarify personal contributions',
  'Remove repetition', 'Consistent tense and structure', 'Natural industry terminology'
])
export type PaperSize = z.infer<typeof paperSizeSchema>
export const paperDimensions: Record<PaperSize, [number, number]> = {
  Letter: [215.9, 279.4], A4: [210, 297], B5: [176, 250], A5: [148, 210], Legal: [215.9, 355.6]
}
// Top/bottom and side margins in millimetres. Compact is the layout used before 1.3.0.
export const pageLayoutSchema = z.enum(['Normal', 'Moderate', 'Compact', 'Narrow'])
export type PageLayout = z.infer<typeof pageLayoutSchema>
export const pageMargins: Record<PageLayout, [number, number]> = {
  Normal: [25.4, 25.4], Moderate: [25.4, 19], Compact: [15, 17], Narrow: [12.7, 12.7]
}
export const linkedInPrefix = 'https://www.linkedin.com/in/'
export const profileChoices = {
  suffix: ['Jr.', 'Sr.', 'II', 'III', 'IV', 'V'],
  residency: ['U.S. Citizen', 'Permanent Resident', 'Other'],
  age18: ['Yes', 'No'],
  gender: ['Male', 'Female', 'Non-binary', 'I decline to answer'],
  race: ['Hispanic or Latino', 'White (Not Hispanic or Latino)', 'Black or African American (Not Hispanic or Latino)',
    'Native Hawaiian or Other Pacific Islander (Not Hispanic or Latino)', 'Asian (Not Hispanic or Latino)',
    'American Indian or Alaska Native (Not Hispanic or Latino)', 'Two or More Races (Not Hispanic or Latino)', 'Decline to self-identify'],
  disability: ['Yes, I have a disability, or have had one in the past', 'No, I do not have a disability and have not had one in the past',
    'I do not want to answer'],
  veteran: ['I am a protected veteran', 'I am not a protected veteran', 'I decline to answer'],
  authorized: ['Yes', 'No'],
  sponsorship: ['Yes', 'No']
} as const
const contactText = z.string().trim().max(400).regex(/^[^\r\n]*$/)
export const personalProfileSchema = z.object({
  firstName: contactText, lastName: contactText, email: contactText, phone: contactText,
  preferredName: contactText,
  phoneCode: z.string().regex(/^\+[1-9]\d{0,2}$/),
  street: contactText, city: contactText, county: contactText, state: contactText, postalCode: contactText,
  linkedin: contactText.transform(value => value === linkedInPrefix ? '' : value),
  suffix: z.enum(profileChoices.suffix).or(z.literal('')),
  residency: z.enum(profileChoices.residency).or(z.literal('')),
  age18: z.enum(profileChoices.age18).or(z.literal('')),
  gender: z.enum(profileChoices.gender).or(z.literal('')),
  race: z.enum(profileChoices.race).or(z.literal('')),
  disability: z.enum(profileChoices.disability).or(z.literal('')),
  veteran: z.enum(profileChoices.veteran).or(z.literal('')),
  authorized: z.enum(profileChoices.authorized).or(z.literal('')),
  sponsorship: z.enum(profileChoices.sponsorship).or(z.literal(''))
}).partial()
export type PersonalProfile = z.infer<typeof personalProfileSchema>

// Names must match the degree choices in extension/fields.js.
const degreeLevels: [string, RegExp][] = [
  ['Doctor of Philosophy (Ph.D.)', /\bph\.?\s?d\b|doctor of philosophy|doctorate|博士/iu],
  ['Doctor of Medicine (M.D.)', /doctor of medicine|\bm\.?d\b/iu], ['Juris Doctor (J.D.)', /juris doctor|\bj\.?d\b/iu],
  ['Master of Business Administration (M.B.A.)', /\bm\.?b\.?a\b|master of business administration/iu],
  ["Master's Degree", /\bmaster|\bm\.?(?:s|a|sc|eng)\b|硕士/iu], ["Bachelor's Degree", /\bbachelor|\bb\.?(?:s|a|sc|eng|tech|ba|fa)\b|学士|本科/iu],
  ["Associate's Degree", /\bassociate/iu], ['High School', /high school|高中/iu]
]

/** Application answers that a saved resume states directly, so the profile does not ask for them again. */
export function answersFromResume(resume: {
  experience: { role: string; company: string }[]; education: { degree: string; major?: string; school: string }[]
}): Partial<Record<'company' | 'jobTitle' | 'school' | 'major' | 'degree', string>> {
  const ranked = resume.education.map(entry => ({ entry, level: degreeLevels.findIndex(([, pattern]) => pattern.test(entry.degree)) }))
    .sort((a, b) => (a.level < 0 ? 99 : a.level) - (b.level < 0 ? 99 : b.level))[0]
  const found = { company: resume.experience[0]?.company, jobTitle: resume.experience[0]?.role,
    school: ranked?.entry.school, major: ranked?.entry.major, degree: degreeLevels[ranked?.level ?? -1]?.[0] }
  return Object.fromEntries(Object.entries(found).flatMap(([key, value]) => {
    const text = value?.replace(/\s+/g, ' ').trim().slice(0, 400)
    return text ? [[key, text]] : []
  }))
}

export function formatPhone(value: string, code = '+1') {
  if (code !== '+1' || !/^[+\d\s().-]+$/.test(value)) return value
  const digits = value.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '')
  return digits.length === 10 ? `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}` : value
}

export const settingsInputSchema = z.object({
  personalProfile: personalProfileSchema.optional(),
  resumeLanguage: resumeLanguageSchema.optional(),
  matchLanguage: resumeLanguageSchema.optional(),
  paperSize: paperSizeSchema.optional(),
  pageLayout: pageLayoutSchema.optional(),
  optimization: z.array(optimizationFocus).min(1).optional(),
  // Windows "Copy as path" adds quotes.
  extraPrompt: z.string().trim().max(1000).transform(path => path.replace(/^"(.*)"$/, '$1')).optional(),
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
