import { createElement, type ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { MatchItem, MatchResult } from '../src/core/matching'
import { MatchingScreen } from '../src/renderer/src/features/matching'
import { safeUrl } from '../src/renderer/src/features/matching/learning'
import { learningGoals } from '../src/renderer/src/features/matching/LearnScreen'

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
      listResumes: vi.fn().mockResolvedValue([]), importJob: vi.fn(), browseJob: vi.fn(),
      openMatch: vi.fn(), draftMatch: vi.fn(), saveMatch: vi.fn(), matchHistory: vi.fn(), deleteMatches: vi.fn(),
      match: vi.fn().mockResolvedValue(match)
    }
    const html = renderToStaticMarkup(createElement(MatchingScreen, { api, initialMatch: match, onImprove: vi.fn() }))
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
    expect(html.match(/Improve with learning and practice/g)).toHaveLength(1)
    expect(learningGoals({ ...match, items: [...match.items, { ...missing, id: 'requirement-4' }] }, 'Engineer').gaps).toEqual([
      { requirement: 'Rust preferred', quote: 'Rust preferred', category: 'skill' }, { requirement: 'Rust preferred', quote: 'Five years preferred', category: 'skill' }
    ])
  })

  it('only accepts safe web links', () => {
    expect(safeUrl('javascript:void(0)')).toBeUndefined()
    expect(safeUrl('file:///local/document')).toBeUndefined()
    expect(safeUrl('https://name:secret@example.com')).toBeUndefined()
    expect(safeUrl('https://example.com/careers')).toBe('https://example.com/careers')
  })
})
