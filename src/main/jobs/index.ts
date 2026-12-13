import type { BoardSource, Job, LearningResource } from "../../core/jobs.js";
import { fetchBoard } from "./boards.js";
import { discoverPublicJobs, importPublicJob, type DiscoveryCriteria, type WebCoverage } from "./discovery.js";
import { fetchPublic } from "./http.js";
import { searchLearning } from "./learning.js";

export { defaultSources } from "./boards.js";
export { sourceSchema } from "../../core/jobs.js";
export type { BoardSource, LearningKind, LearningPrice, LearningResource } from "../../core/jobs.js";

export function importJob(url: string): Promise<Job> {
  return importPublicJob(fetchPublic, url);
}

export function discoverBoard(source: BoardSource): Promise<Job[]> {
  return fetchBoard(fetchPublic, source);
}

export function discoverWeb(criteria: DiscoveryCriteria, key: string, report?: (coverage: WebCoverage) => void): Promise<Job[]> {
  return discoverPublicJobs(fetchPublic, criteria, key, report);
}

export function findLearning(skill: string, key?: string): Promise<LearningResource[]> {
  return searchLearning(fetchPublic, skill, key);
}
