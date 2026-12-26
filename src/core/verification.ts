import { z } from 'zod'
import type { Job } from './jobs'

export const verificationSchema = z.object({
  url: z.string().trim().max(2048).optional(),
  company: z.string().trim().max(150).optional(),
  title: z.string().trim().max(200).optional(),
  location: z.string().trim().max(150).optional(),
  requisitionId: z.string().trim().max(100).optional()
})

export type VerificationInput = z.infer<typeof verificationSchema>
export type VerificationResult = {
  status: 'verified' | 'possible' | 'unverified' | 'stale'
  checkedAt: string
  unreadable: boolean
  details: Omit<VerificationInput, 'url'>
  boardsRead: number
  web: 'off' | 'checked' | 'incomplete'
  evidence: {
    job: Job
    matched: Array<'Company' | 'Job title' | 'Location' | 'Requisition ID'>
    status: 'verified' | 'possible' | 'stale'
  }[]
}

export function isExpired(job: Job, at: string): boolean {
  if (!job.validThrough) return false
  const hasTime = job.validThrough.includes('T')
  const end = Date.parse(hasTime ? job.validThrough : `${job.validThrough}T23:59:59Z`)
  return Number.isFinite(end) && end < Date.parse(at)
}
