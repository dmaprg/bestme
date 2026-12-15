import type { BoardSource, Job, LearningResource } from '../core/jobs'
import type { GhostAssessment, MarketReport } from '../core/insights'
import type { MatchResult } from '../core/matching'
import type { LocalAiStatus, LocalModel } from '../core/ollama'
import type { Resume, ResumeSuggestionInput, ResumeVersion, TemplateCard, TemplateSample } from '../core/resume'
import type { AiStatus, ModelSelection, SavedSearch, SearchInput, Settings, SettingsInput } from '../core/settings'
import type { ArchiveEntry } from '../main/database'
import type { BraveSearchStatus } from '../main/preferences'

export type MatchInput = { resumeVersionId: string; job?: Job; description?: string; title?: string }
export const viewItems = ['sidebar', 'templates', 'statusBar'] as const
export type ViewItem = (typeof viewItems)[number]
export type ViewVisibility = Record<ViewItem, boolean>
export const defaultVisibility: ViewVisibility = { sidebar: true, templates: true, statusBar: true }

export interface BestMeApi {
  getSettings(): Promise<Settings>
  saveSettings(input: SettingsInput): Promise<Settings>
  checkAi(): Promise<AiStatus>
  getLocalAiStatus(): Promise<LocalAiStatus>
  prepareLocalModel(model: LocalModel): Promise<LocalAiStatus>
  selectAiModel(input: ModelSelection): Promise<Settings>
  getViewVisibility(): Promise<ViewVisibility>
  setViewVisibility(item: ViewItem, visible: boolean): Promise<void>
  onViewVisibilityChanged(listener: (visible: ViewVisibility) => void): () => void
  openCopilotLogin(): Promise<void>
  checkBraveSearch(): Promise<BraveSearchStatus>
  listResumes(): Promise<ResumeVersion[]>
  saveResume(input: { resumeId?: string; resume: Resume }): Promise<ResumeVersion>
  importResume(): Promise<Resume | null>
  exportResume(resume: Resume): Promise<boolean>
  saveTemplateSample(template: TemplateSample): Promise<boolean>
  listTemplates(): Promise<TemplateCard[]>
  importTemplate(label: string): Promise<TemplateCard | null>
  deleteTemplate(id: string): Promise<TemplateCard[]>
  suggestResume(input: ResumeSuggestionInput): Promise<string>
  suggestSkills(input: ResumeSuggestionInput): Promise<string[]>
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
  'getSettings', 'saveSettings', 'checkAi', 'getLocalAiStatus', 'prepareLocalModel',
  'selectAiModel', 'getViewVisibility', 'setViewVisibility', 'openCopilotLogin', 'checkBraveSearch',
  'listResumes', 'saveResume', 'importResume', 'exportResume', 'saveTemplateSample',
  'listTemplates', 'importTemplate', 'deleteTemplate',
  'suggestResume', 'suggestSkills', 'importJob', 'match', 'findLearning', 'listSources', 'saveSources', 'listSearches',
  'saveSearch', 'deleteSearch', 'runSearch', 'listArchive', 'getReports', 'refreshReport', 'getGhost', 'openExternal'
] as const satisfies readonly (keyof BestMeApi)[]
export const channel = (name: keyof BestMeApi) => `bestme:${name}`
export const viewVisibilityEvent = 'bestme:view-visibility'
