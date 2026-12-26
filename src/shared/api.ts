import type { BoardSource, Job, LearningResource } from '../core/jobs'
import type { GhostAssessment, MarketReport } from '../core/insights'
import type { MatchResult } from '../core/matching'
import type { ResumeReview } from '../main/ai/review'
import type { PdfTemplate, Resume, ResumeVersion } from '../core/resume'
import type { AiStatus, SavedSearch, SearchInput, Settings, SettingsInput } from '../core/settings'
import type { ArchiveEntry } from '../main/database'
import type { BraveSearchStatus } from '../main/preferences'

export type MatchInput = { resumeVersionId: string; job?: Job; description?: string; title?: string; deepReview?: boolean }
export type ManualMatchResult = (MatchResult & { review?: ResumeReview; reviewError?: string }) | { review: ResumeReview; evidenceError: string }
export interface BestMeApi {
  getSettings(): Promise<Settings>
  saveSettings(input: SettingsInput): Promise<Settings>
  checkAi(): Promise<AiStatus>
  openCopilotLogin(): Promise<void>
  checkBraveSearch(): Promise<BraveSearchStatus>
  listResumes(): Promise<ResumeVersion[]>
  listPdfTemplates(): Promise<PdfTemplate[]>
  importPdfTemplate(): Promise<PdfTemplate | null>
  savePdfTemplate(template: PdfTemplate): Promise<PdfTemplate[]>
  saveResume(input: { resumeId?: string; resume: Resume }): Promise<ResumeVersion>
  importResume(): Promise<Resume | null>
  exportResume(resume: Resume): Promise<boolean>
  exportWord(resume: Resume): Promise<boolean>
  renameResumeVersion(id: string, displayName: string): Promise<void>
  deleteResumeVersion(id: string): Promise<void>
  suggestResume(resume: Resume): Promise<string>
  suggestSkills(title: string, language: Resume['language']): Promise<string[]>
  importJob(url: string): Promise<Job>
  match(input: MatchInput): Promise<ManualMatchResult>
  findLearning(skill: string, trainingCity?: string): Promise<LearningResource[]>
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
  'getSettings', 'saveSettings', 'checkAi', 'openCopilotLogin', 'checkBraveSearch',
  'listResumes', 'saveResume', 'importResume', 'exportResume', 'exportWord', 'renameResumeVersion', 'deleteResumeVersion',
  'listPdfTemplates', 'importPdfTemplate', 'savePdfTemplate',
  'suggestResume', 'suggestSkills', 'importJob', 'match', 'findLearning', 'listSources', 'saveSources', 'listSearches',
  'saveSearch', 'deleteSearch', 'runSearch', 'listArchive', 'getReports', 'refreshReport', 'getGhost', 'openExternal'
] as const satisfies readonly (keyof BestMeApi)[]
export const channel = (name: keyof BestMeApi) => `bestme:${name}`
