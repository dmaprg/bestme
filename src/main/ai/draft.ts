import { z } from 'zod'
import type { Job } from '../../core/jobs'
import type { MatchItem } from '../../core/matching'
import { resumeSources } from '../../core/matching/sources'
import { mentionedTechnologies } from '../../core/market-data'
import type { DraftRule } from '../../core/promptConflicts'
import { draftText, emptyResume, resumeSchema, type Resume } from '../../core/resume'
import type { AiSession } from './index'
import method from './resume-draft.txt?raw'
import { reviewInput, type ResumeReview } from './review'

const draftSchema = z.object({
  plan: z.array(z.string().trim().min(1)).catch([]),
  technologies: z.array(z.string().trim().min(1).max(150)),
  draft: resumeSchema.pick({ title: true, summary: true, skills: true, experience: true, education: true, other: true })
    .refine(value => Boolean(value.summary.trim() || value.skills.length || value.experience.length || value.education.length || value.other?.trim()))
})

const fixed = (text: string): DraftRule => ({ text, fixed: true })
const flexible = (text: string): DraftRule => ({ text, fixed: false })

/** Fixed rules protect facts, language and contact details. The user's own prompt file may replace the others. */
export const draftRules = (language: Resume['language'] = 'en', goals: string[] = []): DraftRule[] => [
  fixed(`Write the resume in the language with BCP 47 code ${language}.`),
  fixed('Use ONLY explicit facts from resumeSources and affirmative, specific confirmations. Questions, suggestions, match findings and job requirements are NOT evidence. Do not infer skills from silence, a bare yes, negative or uncertain answers.'),
  fixed('Requirements in match.unsupported have no evidence. Never state or imply them. Use them only to decide which true, related experience deserves emphasis, under its real name.'),
  fixed('Do not swap a skill for a similar one: using product A, a base platform or a language does not prove product B, a product built on it or its frameworks. Never present transferable ability as direct experience.'),
  fixed('Never create, estimate or derive numbers, scale or results. Without a figure, describe a result in words only when the facts support that result.'),
  fixed('Keep the level of responsibility exactly: assisted, participated, supported, developed, implemented, designed, architected, led, owned and managed are different. Mentoring or coordination is not people management, and team results are not individual achievements.'),
  fixed('Preserve employers, actual roles, dates, education and credentials. When a fact is unclear, word it conservatively.'),
  fixed('No placeholders, contact details, personal identifiers, ratings or commentary in the resume.'),
  flexible('Give the candidate one clear position that fits the real duties of the job. The title may describe that position but must not claim a level or role the experience does not show.'),
  flexible('Summary: three to five sentences on direction, seniority and the strongest proven abilities for this job. State nothing there that the experience does not support.'),
  flexible('Skills: short names only, most relevant first and related ones next to each other. Drop irrelevant ones. Core skills should also appear in the experience. No keyword stuffing.'),
  flexible('Experience: reverse chronological order. Keep every employer so that no gap appears. Give the most recent and most relevant roles four to seven strong bullets, and shorten older or less relevant ones without losing evidence this job needs.'),
  flexible('Each bullet starts with a precise, truthful action verb and follows action, scope or method, then outcome. Without a stated outcome, give the purpose the facts support. Never describe the same achievement twice.'),
  flexible('Use the terms of the posting where the facts show the same thing, with the full name and the common abbreviation once. A key term needs evidence in the experience, not only in the skills.'),
  flexible('Show collaboration, technical leadership, mentoring and communication through described work, not as claims.'),
  flexible('Present tense for current duties, past tense for finished work and earlier roles. No first person.'),
  flexible('Keep the tone professional, clear and credible. No unproven "expert", absolutes, slogans or self-praise.'),
  flexible('Put certifications that the facts state, and technical highlights, in other. Keep them separate from education.'),
  ...goals.map(flexible)
]

const fold = (text = '') => text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

function containsTerm(text: string, term: string) {
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(?<![a-z0-9])${escaped}(?![a-z0-9])`, 'iu').test(text)
}

/** Technologies in the draft that neither the resume nor the answers mention. */
function unsupportedTerms(facts: string, declared: string[], draft: string) {
  const known = new Set(mentionedTechnologies(facts))
  const unproven = declared.filter(term => {
    const names = mentionedTechnologies(term)
    return !containsTerm(facts, term) && !(names.length && names.every(name => known.has(name)))
  })
  return [...new Set([...unproven, ...mentionedTechnologies(draft).filter(name => !known.has(name) && !containsTerm(facts, name))])]
}

/** Places are not sent to the model, so copy them from the same job or school of the saved resume. */
function restorePlaces(generated: Resume, source: Resume) {
  for (const entry of generated.experience) {
    const same = source.experience.filter(item => fold(item.company) === fold(entry.company))
    entry.location = (same.find(item => fold(item.role) === fold(entry.role) || fold(item.startDate) === fold(entry.startDate)) ?? same[0])?.location ?? entry.location
  }
  for (const entry of generated.education) {
    entry.location = source.education.find(item => fold(item.school) === fold(entry.school))?.location ?? entry.location
  }
}

/** What the comparison found. Answers from the personal profile are left out because they stay on this device. */
function matchFindings(review: ResumeReview, items: MatchItem[]) {
  const sent = items.filter(item => !item.basis?.includes('profile') && ![item.jobEvidence, ...item.resumeEvidence].some(evidence => evidence.origin === 'profile'))
  return {
    employerNeeds: review.employerNeeds, candidateProfile: review.candidateProfile, ats: review.ats, priorities: review.priorities,
    ratings: review.breakdown?.map(({ key, score, reason }) => ({ area: key, score, reason })),
    supported: sent.filter(item => item.status === 'met').map(item => ({ requirement: item.requirement, priority: item.priority,
      evidence: item.resumeEvidence.map(evidence => evidence.quote), ...(item.basis && { inferred: true }) })),
    unsupported: sent.filter(item => item.status !== 'met').map(item => ({ requirement: item.requirement, priority: item.priority,
      ...(item.status === 'contradicted' && { conflict: item.resumeEvidence.map(evidence => evidence.quote) }) }))
  }
}

export type DraftRequest = {
  resume: Resume; job: Job; review: ResumeReview; answers: string[]; items?: MatchItem[]; goals?: string[]
  language?: Resume['language']; notesLanguage?: string
  /** The user's own instructions, already checked for conflicts. */
  extra?: string
}

export async function draftResume(request: DraftRequest, generate: AiSession['generate']) {
  const { resume, job, review, answers, items = [], goals = [], language = 'en', notesLanguage = language, extra = '' } = request
  const input = reviewInput(resume, job)
  const confirmations = review.questions.flatMap((question, index) => {
    const answer = answers[index]?.trim()
    if (!answer) return []
    const filtered = resumeSources({ ...resume, summary: answer }, true).filter(source => source.path === 'summary')
    if (!filtered.length) throw new Error('Remove contact details and instructions from your answers.')
    return [{ question, answer: filtered.map(source => source.text).join('\n') }]
  })
  const system = `${method.trim()}
${draftRules(language, goals).map(rule => `- ${rule.text}`).join('\n')}
${extra && `\n${extra}`}
Return only {"plan":["what changed, where and why"],"technologies":["every technology or tool used in the draft, exactly as spelled in the facts"],"draft":{"title":"","summary":"","skills":[""],"experience":[{"role":"","company":"","location":"","startDate":"","endDate":"","highlights":[""]}],"education":[{"degree":"","major":"","school":"","location":"","startDate":"","endDate":"","details":[""]}],"other":""}}.
plan: 4 to 10 short points in the language with BCP 47 code ${notesLanguage}, on the most important changes and on gaps the candidate should confirm. Such gaps must not appear in the draft.
All fields are required. Use empty strings and empty arrays for missing facts. No markdown.`
  const facts = [...resumeSources(resume, true).map(source => source.text), ...confirmations.map(item => item.answer)].join('\n')
  let rejected: string[] = []
  for (let attempt = 0; attempt < 2; attempt++) {
    const correction = rejected.length ? `\nAn earlier draft mentioned these terms, which the facts do not contain: ${rejected.join(', ')}. Leave them out of the draft.` : ''
    const result = draftSchema.safeParse(await generate(system + correction, { ...input, match: matchFindings(review, items), confirmations }))
    if (!result.success) throw new Error('The model returned an incomplete draft. Try another model.')
    const generated = { ...emptyResume(), ...result.data.draft, language, template: resume.template, pdfLayout: resume.pdfLayout }
    const draft = draftText(generated)
    rejected = unsupportedTerms(facts, result.data.technologies, draft)
    if (rejected.length) continue
    restorePlaces(generated, resume)
    const text = draftText(generated)
    if (text.length > 60000) throw new Error('The model returned an incomplete draft. Try another model.')
    return { draft: text, generated, notes: result.data.plan.slice(0, 12).map(point => point.slice(0, 800)) }
  }
  throw new Error(`Unverified technologies: ${rejected.join(', ')}`)
}
