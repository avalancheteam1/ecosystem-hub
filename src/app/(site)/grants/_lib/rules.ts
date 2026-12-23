export const GRANT_STATUSES = ['DRAFT', 'SUBMITTED', 'CHANGES_REQUESTED', 'APPROVED', 'REJECTED', 'WITHDRAWN'] as const
export type GrantStatus = (typeof GRANT_STATUSES)[number]

export const grantStatusLabels: Record<GrantStatus, string> = {
  DRAFT: 'Draft',
  SUBMITTED: 'In review',
  CHANGES_REQUESTED: 'Clarification requested',
  APPROVED: 'Approved',
  REJECTED: 'Not approved',
  WITHDRAWN: 'Withdrawn',
}

/** Applications that hold their project (one per project) and its milestones. Drafts, withdrawn and rejected ones don't. */
export { OPEN_GRANT_STATUSES } from '@/lib/project-milestones'

export const GRANT_OUTCOMES = ['APPROVED', 'REJECTED', 'CHANGES_REQUESTED'] as const
export const DELIVERY_OUTCOMES = ['VERIFIED', 'RETURNED'] as const
export const GRANT_SEAL_NOTE = 'Submitted for a Mini Grant'

export const canEditGrant = (status: GrantStatus) => status === 'DRAFT' || status === 'CHANGES_REQUESTED' || status === 'WITHDRAWN'
export const canWithdrawGrant = (status: GrantStatus) => status === 'SUBMITTED' || status === 'CHANGES_REQUESTED'
export const canReviewGrant = (status: GrantStatus) => status === 'SUBMITTED'
export const canFundGrantMilestone = (status: string) => status === 'planned' || status === 'in_progress'
// Legacy milestones have no explicit funding selection and remain eligible for delivery review.
export const canReviewGrantMilestoneDelivery = (fundingRequested: boolean | null) => fundingRequested !== false
/** An award or rejection in a review batch waits for the batch's release. Without a batch nothing would release it, so it counts right away. */
export const holdsGrantDecision = (outcome: (typeof GRANT_OUTCOMES)[number], inBatch: boolean) => outcome !== 'CHANGES_REQUESTED' && inBatch
/** While in review the applicant can send the project's newer version (like updating a hackathon submission). Answers stay as submitted. */
export const canUpdateGrantVersion = (status: GrantStatus) => status === 'SUBMITTED'

/**
 * Where an approved milestone stands, from the project milestone's latest evidence and this application's latest review
 * of it. Evidence lives on the project; a review answers the evidence that was newest when it was made.
 */
export type GrantMilestoneState = 'PENDING' | 'SUBMITTED' | 'VERIFIED' | 'RETURNED'
export function grantMilestoneState(latestReview: { status: string; evidenceId: string } | undefined, latestEvidence: { id: string } | undefined, done: boolean): GrantMilestoneState {
  if (latestReview?.status === 'VERIFIED') return 'VERIFIED'
  // Waiting for review: the project milestone is done and its latest delivery link hasn't been answered yet.
  if (done && latestEvidence && latestEvidence.id !== latestReview?.evidenceId) return 'SUBMITTED'
  return latestReview ? 'RETURNED' : 'PENDING'
}

/** The submitted terms differ from the live project milestone (edited on the project since). */
type Terms = { title: string; description: string; deliverable: string; targetDate: string | null }
export const milestoneChanged = (terms: Terms, live: { title: string; description: string | null; deliverable: string | null; targetDate: string }) =>
  terms.title !== live.title || terms.description !== (live.description ?? '') || terms.deliverable !== (live.deliverable ?? '') || terms.targetDate !== live.targetDate

export const canActOnGrant = (applicantId: string, reviewerId: string, isProjectMember: boolean) =>
  applicantId !== reviewerId && !isProjectMember
