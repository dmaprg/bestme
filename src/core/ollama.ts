import { z } from 'zod'

export const ollamaOrigin = 'http://127.0.0.1:11434'
export const ollamaEndpoint = `${ollamaOrigin}/v1`

export const localModels = [
  { id: 'qwen3-vl:4b-instruct', size: '≈3.3 GB', description: 'Recommended balanced model for resume drafts and matching.' },
  { id: 'qwen3-vl:2b-instruct', size: '≈1.9 GB', description: 'Lightweight option for computers with less memory.' },
  { id: 'gemma3:4b', size: '≈3.3 GB', description: 'Alternative multilingual model from Google.' },
  { id: 'qwen3-vl:4b', size: '≈3.3 GB', description: 'Reasoning variant. Responses can take longer.' }
] as const

export const localModelSchema = z.enum(localModels.map(model => model.id))
export type LocalModel = z.infer<typeof localModelSchema>
export type LocalAiStatus = {
  phase: 'idle' | 'runtime' | 'extracting' | 'starting' | 'model' | 'ready' | 'error'
  running: boolean
  installed: string[]
  detail: string
  model?: LocalModel
  progress?: number
}

export const localAiBusy = (status: LocalAiStatus) => ['runtime', 'extracting', 'starting', 'model'].includes(status.phase)
