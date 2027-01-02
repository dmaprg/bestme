import { z } from 'zod'
import type { Job } from './jobs'

export const verificationSchema = z.object({
  url: z.string().trim().max(2048).optional(),
  company: z.string().trim().max(150).optional(),
  title: z.string().trim().max(250).optional(),
  location: z.string().trim().max(150).optional(),
  requisitionId: z.string().trim().max(100).optional(),
  description: z.string().trim().max(60_000).optional()
})

export type VerificationInput = z.infer<typeof verificationSchema>
/** Why the posting got its status. */
export type VerificationReason = 'own-site' | 'found' | 'closed' | 'removed' | 'differs' | 'similar' | 'not-found' | 'no-details'
export type VerificationResult = {
  status: 'verified' | 'unverified' | 'stale'
  reason: VerificationReason
  checkedAt: string
  unreadable: boolean
  /** The site shows the posting only after the user signs in or passes a check. */
  needsUser: boolean
  details: Omit<VerificationInput, 'url' | 'description'>
  boardsRead: number
  web: 'off' | 'checked' | 'incomplete'
  evidence: {
    job: Job
    matched: Array<'Company' | 'Job title' | 'Location' | 'Job ID' | 'Job description'>
    status: 'verified' | 'possible' | 'stale'
  }[]
}

export const closedPosting = /no longer accepting applications|(?:this|the) (?:job|position|role|posting|opportunity|opening|requisition|vacancy|listing)[^.\n]{0,40} (?:no longer (?:available|open|active|posted|exists)|(?:has (?:been )?|is |was )(?:already )?(?:filled|closed|expired|removed|cancell?ed))|(?:job|posting|listing) (?:has )?expired|applications? (?:are|have|has) (?:now )?(?:been )?closed/i

export function isExpired(job: Job, at: string): boolean {
  if (!job.validThrough) return false
  const hasTime = job.validThrough.includes('T')
  const end = Date.parse(hasTime ? job.validThrough : `${job.validThrough}T23:59:59Z`)
  return Number.isFinite(end) && end < Date.parse(at)
}
