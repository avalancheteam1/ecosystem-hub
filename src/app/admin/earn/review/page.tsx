import type { Metadata } from 'next'
import Link from 'next/link'
import { DataTable } from '@/components/data-table'
import { FilterChip } from '@/components/filter-chip'
import { PageHeader } from '@/components/layout/page-header'
import { Pager } from '@/components/layout/pager'
import { SearchForm } from '@/components/layout/search-form'
import { StatusPill } from '@/components/status-pill'
import { formatUtc } from '@/lib/dates'
import { requirePermission } from '@/lib/guards'
import { pageParam, sortParams, textParam, withFrom } from '@/lib/params'
import { EARN_PAGE_SIZE } from '@/app/(site)/earn/_lib/rules'
import { bountyIdSchema } from '@/app/(site)/earn/_lib/schemas'
import { submissionLabels } from '@/app/(site)/earn/_lib/stage-rules'
import { EARN_REVIEW_SORTS, listReviewQueue } from '@/app/(site)/earn/_lib/workflow-queries'
import { ReviewStatusFilter } from '@/components/review-status-filter'

export const metadata: Metadata = { title: 'Earn review queue' }

const filters = {
  open: 'Open reviews', pending: 'Pending review', needs_review: 'Needs review',
  changes_requested: submissionLabels.changes_requested, approved: submissionLabels.approved,
  rejected: submissionLabels.rejected, withdrawn: submissionLabels.withdrawn,
} as const
const filterKeys = Object.keys(filters) as (keyof typeof filters)[]

export default async function ReviewQueue({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePermission('earn.review')
  const input = await searchParams
  const page = pageParam(input.page)
  const id = bountyIdSchema.safeParse(textParam(input.bounty))
  const bounty = id.success ? id.data : undefined
  const q = textParam(input.q)
  const requestedStatus = textParam(input.status)
  const filter = filterKeys.find((item) => item === requestedStatus) ?? 'open'
  const status = filter === 'open' ? undefined : filter
  const sort = sortParams(input, EARN_REVIEW_SORTS, { key: 'updated', dir: 'asc' })
  const { rows, total, hasMore } = await listReviewQueue({ page, status, bountyId: bounty, q, sort })
  const keep: Record<string, string> = {
    ...(input.sort ? { sort: sort.key, dir: sort.dir } : {}),
    ...(status ? { status } : {}),
    ...(bounty ? { bounty } : {}),
  }
  const params = { q, status, bounty, ...keep }
  const listParams = { ...params, page: page > 1 ? String(page) : undefined }
  const href = (next: Record<string, string | undefined>) => {
    const query = new URLSearchParams(Object.entries({ ...params, ...next }).filter((entry): entry is [string, string] => !!entry[1]))
    return query.size ? `/admin/earn/review?${query}` : '/admin/earn/review'
  }
  return (
    <>
      <PageHeader title="Earn review queue" description="Review work for a specific submission revision." />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchForm q={q} placeholder="Search contributor, bounty or stage" keep={keep} className="mb-0 flex-1 basis-56" />
        <ReviewStatusFilter label={filters[filter]} ariaLabel={`Filter by status: ${filters[filter]}`} scroll={false} options={filterKeys.map((item) => ({
          label: filters[item], active: item === filter, href: href({ status: item === 'open' ? undefined : item }),
        }))} />
        {bounty && <FilterChip href={href({ bounty: undefined })} active={false}>Clear bounty filter</FilterChip>}
      </div>
      <DataTable
        id="admin-earn-review"
        total={total}
        noun={['submission', 'submissions']}
        sort={sort}
        empty={page > 1 ? 'Nothing on this page.' : q || status || bounty ? 'No matching submissions.' : 'No open reviews.'}
        columns={[
          { key: 'contributor', label: 'Contributor', sortable: true, hideable: false },
          { key: 'bounty', label: 'Bounty', sortable: true },
          { key: 'stage', label: 'Stage', sortable: true },
          { key: 'revision', label: 'Revision', sortable: true, className: 'text-right tabular-nums' },
          { key: 'status', label: 'Status', sortable: true },
          { key: 'updated', label: 'Updated (UTC)', sortable: true, className: 'whitespace-nowrap' },
        ]}
        rows={rows.map((entry) => ({
          id: entry.id,
          label: `${entry.contributor.name}, ${entry.stage.bounty.title}, ${entry.stage.title}, revision ${entry.revision}`,
          cells: {
            contributor: <Link href={withFrom(`/admin/earn/review/${entry.id}`, listParams)} className="inline-flex min-h-11 items-center text-fg-heading hover:underline">{entry.contributor.name}</Link>,
            bounty: entry.stage.bounty.title,
            stage: entry.stage.title,
            revision: entry.revision,
            status: <StatusPill>{submissionLabels[entry.status]}</StatusPill>,
            updated: formatUtc(entry.updatedAt),
          },
        }))}
      />
      <div className="[&_a]:min-h-11"><Pager page={page} hasMore={hasMore} params={params} total={total} pageSize={EARN_PAGE_SIZE} empty={!rows.length} /></div>
    </>
  )
}
