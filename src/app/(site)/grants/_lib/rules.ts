export const GRANT_STATUSES = ['DRAFT', 'SUBMITTED', 'CHANGES_REQUESTED', 'APPROVED', 'REJECTED', 'WITHDRAWN'] as const
export type GrantStatus = (typeof GRANT_STATUSES)[number]

export const grantStatusLabels: Record<GrantStatus, string> = {
  DRAFT: 'Draft',
  SUBMITTED: 'In review',
  CHANGES_REQUESTED: 'Changes requested',
  APPROVED: 'Approved',
  REJECTED: 'Not approved',
  WITHDRAWN: 'Withdrawn',
}

export const GRANT_OUTCOMES = ['APPROVED', 'REJECTED', 'CHANGES_REQUESTED'] as const
export const DELIVERY_OUTCOMES = ['VERIFIED', 'RETURNED'] as const
export const GRANT_SEAL_NOTE = 'Submitted for a Mini Grant'

export const canEditGrant = (status: GrantStatus) => status === 'DRAFT' || status === 'CHANGES_REQUESTED' || status === 'WITHDRAWN'
export const canWithdrawGrant = (status: GrantStatus) => status === 'SUBMITTED' || status === 'CHANGES_REQUESTED'
export const canReviewGrant = (status: GrantStatus) => status === 'SUBMITTED'
export const canSubmitDelivery = (status: GrantStatus, milestone: string) => status === 'APPROVED' && (milestone === 'PENDING' || milestone === 'RETURNED')

export const canActOnGrant = (applicantId: string, reviewerId: string, isProjectMember: boolean) =>
  applicantId !== reviewerId && !isProjectMember
