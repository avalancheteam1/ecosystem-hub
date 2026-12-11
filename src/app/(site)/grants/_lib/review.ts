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

const quarterKey = /^(?!0000)(\d{4})-Q([1-4])$/
const quarterMonths = ['01', '04', '07', '10']

export function grantReviewBatchStart(batch?: string): Date | null | undefined {
  if (batch === 'unassigned') return null
  const match = batch && quarterKey.exec(batch)
  if (!match) return undefined
  return new Date(`${match[1]}-${quarterMonths[Number(match[2]) - 1]}-01T00:00:00.000Z`)
}

export function grantReviewBatch(start: Date | null) {
  if (!start) return { value: 'unassigned', label: 'Unassigned' }
  const year = start.toISOString().slice(0, 4)
  const quarter = `Q${Math.floor(start.getUTCMonth() / 3) + 1}`
  return { value: `${year}-${quarter}`, label: `${quarter} ${year}` }
}

export function grantReviewParams(query: ReviewParams) {
  const stage = GRANT_REVIEW_STAGES.find((value) => value === textParam(query.stage)) ?? 'applications'
  const batch = textParam(query.batch)
  return {
    stage,
    status: stage === 'applications' ? GRANT_REVIEW_STATUSES.find((status) => status === textParam(query.status)) : undefined,
    q: textParam(query.q),
    page: pageParam(query.page),
    ...(grantReviewBatchStart(batch) !== undefined && { batch }),
  }
}

export function grantXHref(value: string) {
  const match = /^(?:https?:\/\/(?:www\.)?(?:x|twitter)\.com\/)?@?([A-Za-z0-9_]{1,15})\/?$/i.exec(value.trim())
  return match ? `https://x.com/${match[1]}` : null
}
