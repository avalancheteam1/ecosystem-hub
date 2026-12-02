import { pageParam, textParam } from '@/lib/params'
import { GRANT_STATUSES } from './rules'

export const GRANT_REVIEW_STATUSES = GRANT_STATUSES.filter((status) => status !== 'DRAFT')

type ReviewParams = Partial<Record<'status' | 'q' | 'page', string | string[]>>

export function grantReviewParams(query: ReviewParams) {
  return {
    status: GRANT_REVIEW_STATUSES.find((status) => status === textParam(query.status)),
    q: textParam(query.q),
    page: pageParam(query.page),
  }
}

export function grantExternalHref(value: string) {
  if (!/^https?:\/\//i.test(value)) return null
  const url = URL.parse(value)
  return url && !url.username && !url.password ? url.href : null
}

export function grantXHref(value: string) {
  const match = /^(?:https?:\/\/(?:www\.)?(?:x|twitter)\.com\/)?@?([A-Za-z0-9_]{1,15})\/?$/i.exec(value.trim())
  return match ? `https://x.com/${match[1]}` : null
}

export function grantUtcTime(date: Date) {
  return `${date.toISOString().slice(0, 16).replace('T', ' ')} UTC`
}
