import type { BoardSource, Job, LearningResource } from '../core/jobs'
import type { GhostAssessment, MarketReport } from '../core/insights'
import type { MatchResult } from '../core/matching'
import type { Resume, ResumeVersion } from '../core/resume'
import type { AiStatus, SavedSearch, SearchInput, Settings, SettingsInput } from '../core/settings'
import type { ArchiveEntry } from '../main/database'
import type { BraveSearchStatus } from '../main/preferences'

export type MatchInput = { resumeVersionId: string; job?: Job; description?: string; title?: string }
export interface BestMeApi {
  getSettings(): Promise<Settings>
  saveSettings(input: SettingsInput): Promise<Settings>
  checkAi(): Promise<AiStatus>
  openCopilotLogin(): Promise<void>
  checkBraveSearch(): Promise<BraveSearchStatus>
  listResumes(): Promise<ResumeVersion[]>
  saveResume(input: { resumeId?: string; resume: Resume }): Promise<ResumeVersion>
  importResume(): Promise<Resume | null>
  exportResume(resume: Resume): Promise<boolean>
  saveTemplateSample(template: Resume['template']): Promise<boolean>
  suggestResume(resume: Resume): Promise<string>
  importJob(url: string): Promise<Job>
  match(input: MatchInput): Promise<MatchResult>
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
  'listResumes', 'saveResume', 'importResume', 'exportResume', 'saveTemplateSample',
  'suggestResume', 'importJob', 'match', 'findLearning', 'listSources', 'saveSources', 'listSearches',
  'saveSearch', 'deleteSearch', 'runSearch', 'listArchive', 'getReports', 'refreshReport', 'getGhost', 'openExternal'
] as const satisfies readonly (keyof BestMeApi)[]
export const channel = (name: keyof BestMeApi) => `bestme:${name}`
