import { formatDay } from '@/lib/dates'
import { fromParam, pageParam, textParam } from '@/lib/params'
import { GRANT_STATUSES } from './rules'

export const GRANT_REVIEW_STATUSES = GRANT_STATUSES.filter((status) => status !== 'DRAFT')

export const GRANT_REVIEW_STAGES = ['applications', 'shortlist', 'winners'] as const
export type GrantReviewStage = (typeof GRANT_REVIEW_STAGES)[number]
export const grantReviewStageLabels: Record<GrantReviewStage, string> = {
  applications: 'Applications', shortlist: 'Shortlist', winners: 'Winners',
}

export type ReviewParams = Partial<Record<'stage' | 'status' | 'q' | 'page' | 'batch', string | string[]>>

export function grantReviewFrom(value?: string | string[]) {
  // Percent encoding can use nine characters per search code unit, plus the other filters.
  return fromParam(value, 1024)
}

export const UNASSIGNED_GRANT_BATCH = 'unassigned'
export const UNASSIGNED_GRANT_BATCH_OPTION = 'Unassigned (no batch)'
export const grantBatchIdPattern = /^(?:c[a-z0-9]{24}|(?!0000)[0-9]{4}-Q[1-4])$/

export function grantReviewBatch(batch: { id: string; name: string } | null) {
  return batch ? { value: batch.id, label: batch.name } : { value: UNASSIGNED_GRANT_BATCH, label: 'Unassigned' }
}

/** The end date in the form is included. Store the following midnight as the cutoff. */
export function grantBatchWindow(firstDay: string, lastDay: string) {
  return {
    startsAt: new Date(`${firstDay}T00:00:00.000Z`),
    endsAt: new Date(Date.parse(`${lastDay}T00:00:00.000Z`) + 86_400_000),
  }
}

export function grantBatchDays({ startsAt, endsAt }: { startsAt: Date; endsAt: Date }) {
  return {
    firstDay: startsAt.toISOString().slice(0, 10),
    lastDay: new Date(endsAt.getTime() - 86_400_000).toISOString().slice(0, 10),
  }
}

export function grantReviewBatchOption(batch: { id: string; name: string; startsAt: Date; endsAt: Date }) {
  const { firstDay, lastDay } = grantBatchDays(batch)
  return { value: batch.id, label: `${batch.name} (${formatDay(firstDay)} to ${formatDay(lastDay)} UTC)` }
}

/** An older app can change status or pin a new submission without updating the marker. */
export function currentGrantShortlist(grant: { status: string; shortlistedAt: Date | null; shortlistSubmissionAt: Date | null; submittedAt: Date | null }) {
  return (grant.status === 'SUBMITTED' || grant.status === 'CHANGES_REQUESTED') &&
    grant.submittedAt && grant.shortlistSubmissionAt?.getTime() === grant.submittedAt.getTime()
    ? grant.shortlistedAt : null
}

export function grantReviewParams(query: ReviewParams) {
  const stage = GRANT_REVIEW_STAGES.find((value) => value === textParam(query.stage)) ?? 'applications'
  const batch = textParam(query.batch)
  return {
    stage,
    status: stage === 'applications' ? GRANT_REVIEW_STATUSES.find((status) => status === textParam(query.status)) : undefined,
    q: textParam(query.q),
    page: pageParam(query.page),
    batch: batch === UNASSIGNED_GRANT_BATCH || (batch && grantBatchIdPattern.test(batch)) ? batch : undefined,
  }
}

export function grantXHref(value: string) {
  const match = /^(?:https?:\/\/(?:www\.)?(?:x|twitter)\.com\/)?@?([A-Za-z0-9_]{1,15})\/?$/i.exec(value.trim())
  return match ? `https://x.com/${match[1]}` : null
}
