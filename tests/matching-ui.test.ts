import { createElement, type ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { LearningResource } from '../src/core/jobs'
import type { MatchItem, MatchResult } from '../src/core/matching'
import { MatchingScreen } from '../src/renderer/src/features/matching'
import { lookupLearning, safeUrl } from '../src/renderer/src/features/matching/learning'

const resource: LearningResource = {
  title: 'The Rust Programming Language',
  url: 'https://doc.rust-lang.org/book/',
  provider: 'Rust',
  kind: 'documentation',
  price: 'free',
  checkedAt: '2026-12-12',
  reason: 'Official reference',
  language: 'en',
  verification: 'curated'
}

describe('matching screen', () => {
  it('renders the saved score, both citation origins, and a distinct learning action', () => {
    const supported: MatchItem = {
      id: 'requirement-1', requirement: 'TypeScript required', category: 'skill', priority: 'required',
      status: 'met', jobEvidence: { origin: 'job', path: 'description', quote: 'TypeScript required' },
      resumeEvidence: [{ origin: 'resume', path: 'skills[0]', quote: 'TypeScript' }],
      reason: 'Resume evidence supports the requirement.',
      suggestion: { kind: 'presentation', text: 'Highlight your existing evidence.' }, weight: 3, earnedWeight: 3
    }
    const missing: MatchItem = {
      ...supported, id: 'requirement-2', requirement: 'Rust preferred', priority: 'preferred', status: 'missing',
      jobEvidence: { origin: 'job', path: 'description', quote: 'Rust preferred' },
      resumeEvidence: [], reason: 'Nothing in the resume verifies this requirement.',
      suggestion: { kind: 'learning', skill: 'Rust', text: 'Try a hands-on Rust project.' }, weight: 1, earnedWeight: 0
    }
    const conflict: MatchItem = { ...missing, id: 'requirement-3', status: 'contradicted',
      jobEvidence: { origin: 'job', path: 'description', quote: 'Five years preferred' },
      resumeEvidence: [{ origin: 'resume', path: 'summary', quote: 'Two years' }], suggestion: undefined }
    const match: MatchResult = { score: 60, ruleVersion: 'weighted-evidence-v1', items: [supported, missing, conflict] }
    const api: ComponentProps<typeof MatchingScreen>['api'] = {
      getSettings: vi.fn(), readJobClipboard: vi.fn(),
      listResumes: vi.fn().mockResolvedValue([]), importJob: vi.fn(),
      openMatch: vi.fn(), draftMatch: vi.fn(), saveMatch: vi.fn(), matchHistory: vi.fn(), deleteMatches: vi.fn(),
      match: vi.fn().mockResolvedValue(match), findLearning: vi.fn().mockResolvedValue([resource])
    }
    const html = renderToStaticMarkup(createElement(MatchingScreen, { api, initialMatch: match }))
    expect(html).toContain('Match score 60 out of 100')
    expect(html.match(/class="evidence-group /g)).toHaveLength(2)
    expect(html.match(/Missing evidence does not mean/g)).toHaveLength(1)
    expect(html).toContain('Conflicting evidence')
    expect(html).toContain('Two years')
    expect(html).toContain('3/3 weight')
    expect(html.match(/0\/1 weight/g)).toHaveLength(2)
    expect(html).toContain('weighted-evidence-v1')
    expect(html).toContain('Job posting')
    expect(html).toContain('skills[0]')
    expect(html).toContain('Presentation')
    expect(html).toContain('Not evidenced')
    expect(html.match(/Find learning resources/g)).toHaveLength(1)
    expect(api.findLearning).not.toHaveBeenCalled()
  })

  it('falls back offline on failed or unusable lookups and only accepts safe web links', async () => {
    const find = vi.fn<(skill: string) => Promise<LearningResource[]>>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce([{ ...resource, url: 'javascript:void(0)' }])
      .mockResolvedValueOnce([resource, { ...resource, url: 'file:///local/document' }])
    await expect(lookupLearning('Rust', find)).resolves.toEqual({ status: 'offline' })
    await expect(lookupLearning('Rust', find)).resolves.toEqual({ status: 'offline' })
    await expect(lookupLearning('Rust', find)).resolves.toEqual({ status: 'ready', resources: [resource] })
    expect(find).toHaveBeenLastCalledWith('Rust')
    expect(safeUrl('https://name:secret@example.com')).toBeUndefined()
    expect(safeUrl('https://example.com/careers')).toBe('https://example.com/careers')
  })
})
