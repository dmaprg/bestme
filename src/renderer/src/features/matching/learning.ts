import type { LearningResource } from '../../../../core/jobs'

export type LearningState =
  | { status: 'loading' }
  | { status: 'ready'; resources: LearningResource[] }
  | { status: 'offline' }

export function safeUrl(value: string) {
  try {
    const url = new URL(value)
    if ((url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password) return url.href
  } catch {
    // Not a usable external link.
  }
  return undefined
}

export async function lookupLearning(
  skill: string,
  find: (skill: string) => Promise<LearningResource[]>
): Promise<Exclude<LearningState, { status: 'loading' }>> {
  try {
    const resources = (await find(skill)).filter((resource) => safeUrl(resource.url))
    if (resources.length) return { status: 'ready', resources }
  } catch {
    // The local practice plan works even when search is not configured.
  }
  return { status: 'offline' }
}
