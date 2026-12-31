import { pageParam, textParam } from '@/lib/params'

export const EARN_PAGE_SIZE = 12

export const earnTypeLabels = { all: 'All types', standard: 'Standard', feature: 'Hub feature' } as const
export const earnStatusLabels = { open: 'Accepting submissions', closed: 'Submissions closed', announced: 'Results announced', all: 'All statuses' } as const

export function earnCatalogFilters(input: Record<string, string | string[] | undefined>) {
  const status = textParam(input.status)
  const type = textParam(input.type)
  return {
    q: textParam(input.q, 120) ?? '',
    status: status === 'closed' || status === 'announced' || status === 'all' ? status : 'open',
    type: type === 'feature' || type === 'standard' ? type : 'all',
    page: pageParam(input.page),
  } as const
}

export type EarnFilters = Omit<ReturnType<typeof earnCatalogFilters>, 'page'>

export function earnCatalogView(value: string | string[] | undefined) {
  return textParam(value) === 'list' ? 'list' : 'grid'
}

export type EarnView = ReturnType<typeof earnCatalogView>

export function earnFilterHref({ q, status, type }: EarnFilters, next: Partial<EarnFilters>, view: EarnView = 'grid', page = 1) {
  const filters = { q, status, type, ...next }
  const params = new URLSearchParams(filters)
  if (!filters.q) params.delete('q')
  if (view === 'list') params.set('view', view)
  if (page > 1) params.set('page', String(page))
  return `/earn?${params}`
}

export function escapeSearchTerm(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&')
}

export function publicationError(publishedAt: Date | null, deadline: Date, publish: boolean, now = new Date()) {
  if (Boolean(publishedAt) === publish) return publish ? 'This bounty is already public.' : 'This bounty is already a draft.'
  if (publish && deadline <= now) return 'Choose a future deadline before publishing.'
  return null
}
