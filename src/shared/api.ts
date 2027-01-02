import type { BoardSource, ClipboardJob, Job, LearningGap, LearningPlan, LearningRequest, SkillSelection } from '../core/jobs'
import type { GhostAssessment, MarketReport } from '../core/insights'
import type { MatchResult } from '../core/matching'
import type { ResumeReview } from '../main/ai/review'
import type { PdfTemplate, Resume, ResumeVersion } from '../core/resume'
import type { Revision, RevisionChange } from '../core/resumeRevision'
import type { ImportAnalysis } from '../core/resumeImport'
import type { PromptChoice, PromptConflict } from '../core/promptConflicts'
import type { AiStatus, SavedSearch, SearchInput, Settings, SettingsInput } from '../core/settings'
import type { ArchiveEntry } from '../main/database'
import type { BraveSearchStatus } from '../main/preferences'

export type MatchInput = { resumeVersionId: string; job?: Job; description?: string; title?: string; deepReview?: boolean; language?: string }
export type ManualMatchResult = (MatchResult & { review?: ResumeReview; reviewError?: string }) | { review: ResumeReview; evidenceError: string }
export type MatchSession = {
  id: string
  job: Job
  resumeVersionId: string
  result: ManualMatchResult
  answers: string[]
  draft?: string
  generated?: Resume
  /** What the draft changed and why. */
  notes?: string[]
  language?: string
}
export type HistoryRow = { id: string; savedAt: string; title: string; company: string; location: string; pay: string; score: number | null }
export type BrowseMode = 'hidden' | 'visible' | 'choose' | 'signin'
export type BrowseResult = { job: ClipboardJob; page: string; closed?: boolean } | { reason: 'signin' | 'unreadable' | 'closed' }
export type BrowserLabels = Record<'hint' | 'import' | 'back' | 'clear' | 'failed', string>
export interface BestMeApi {
  getSettings(): Promise<Settings>
  copyProfile(profile: NonNullable<SettingsInput['personalProfile']>): Promise<void>
  readJobClipboard(): Promise<import('../core/jobs').ClipboardJob>
  saveSettings(input: SettingsInput): Promise<Settings>
  checkAi(): Promise<AiStatus>
  openCopilotLogin(): Promise<void>
  checkBraveSearch(): Promise<BraveSearchStatus>
  listResumes(): Promise<ResumeVersion[]>
  listPhotos(): Promise<string[]>
  savePhotos(photos: string[]): Promise<string[]>
  listPdfTemplates(): Promise<PdfTemplate[]>
  importPdfTemplate(): Promise<PdfTemplate | null>
  savePdfTemplate(template: PdfTemplate): Promise<PdfTemplate[]>
  saveResume(input: { resumeId?: string; resume: Resume }): Promise<ResumeVersion>
  importResume(): Promise<Resume | null>
  analyzeImport(text: string): Promise<ImportAnalysis>
  exportResume(resume: Resume): Promise<boolean>
  previewResume(resume: Resume): Promise<Uint8Array>
  exportWord(resume: Resume): Promise<boolean>
  renameResumeVersion(id: string, displayName: string): Promise<void>
  deleteResumeVersion(id: string, confirmedSearches?: string[]): Promise<void>
  suggestResume(resume: Resume): Promise<string>
  reviseResume(request: Revision): Promise<RevisionChange[]>
  suggestSkills(title: string, language: Resume['language']): Promise<string[]>
  importJob(url: string): Promise<Job>
  browseJob(url: string, labels: BrowserLabels, mode: BrowseMode): Promise<BrowseResult>
  /** visible: the user may sign in or complete a check for the given address. */
  verifyPosting(input: VerificationInput, labels: BrowserLabels, visible?: boolean): Promise<VerificationResult>
  match(input: MatchInput): Promise<MatchSession>
  choosePromptFile(): Promise<string | null>
  /** Returns conflicts instead of a draft until the user has settled them. */
  draftMatch(id: string, answers: string[], choices?: Record<string, PromptChoice>): Promise<{ draft: string; generated: Resume; notes: string[] } | { conflicts: PromptConflict[] }>
  saveMatch(id: string, answers: string[]): Promise<HistoryRow[]>
  matchHistory(): Promise<HistoryRow[]>
  deleteMatches(ids: string[]): Promise<HistoryRow[]>
  openMatch(id: string): Promise<MatchSession>
  selectSkills(input: { title: string; gaps: LearningGap[] }): Promise<SkillSelection>
  planLearning(request: LearningRequest): Promise<LearningPlan>
  listSources(): Promise<BoardSource[]>
  saveSources(sources: BoardSource[]): Promise<BoardSource[]>
  listSearches(): Promise<SavedSearch[]>
  saveSearch(input: SearchInput): Promise<SavedSearch>
  deleteSearch(id: string): Promise<void>
  runSearch(id: string): Promise<void>
  listArchive(): Promise<ArchiveEntry[]>
  getReports(): Promise<MarketReport[]>
  refreshReport(): Promise<MarketReport>
  getGhost(jobId: string): Promise<GhostAssessment>
  openExternal(url: string): Promise<void>
}

export const methods = [
  'getSettings', 'saveSettings', 'copyProfile', 'readJobClipboard', 'checkAi', 'openCopilotLogin', 'checkBraveSearch',
  'listResumes', 'saveResume', 'importResume', 'analyzeImport', 'previewResume', 'exportResume', 'exportWord', 'renameResumeVersion', 'deleteResumeVersion',
  'listPdfTemplates', 'importPdfTemplate', 'savePdfTemplate', 'listPhotos', 'savePhotos',
  'choosePromptFile', 'draftMatch', 'saveMatch', 'matchHistory', 'openMatch', 'deleteMatches',
  'suggestResume', 'reviseResume', 'suggestSkills', 'importJob', 'browseJob', 'verifyPosting', 'match', 'selectSkills', 'planLearning', 'listSources', 'saveSources', 'listSearches',
  'saveSearch', 'deleteSearch', 'runSearch', 'listArchive', 'getReports', 'refreshReport', 'getGhost', 'openExternal'
] as const satisfies readonly (keyof BestMeApi)[]
export const channel = (name: keyof BestMeApi) => `bestme:${name}`
import type { VerificationInput, VerificationResult } from '../core/verification'
