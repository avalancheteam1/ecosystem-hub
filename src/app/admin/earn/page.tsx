import type { Metadata } from 'next'
import Link from 'next/link'
import { EARN_PUBLISH_FILTERS, EARN_PUBLISH_SORTS, listBountiesForPublishing } from '@/app/(site)/earn/_lib/queries'
import { EARN_PAGE_SIZE } from '@/app/(site)/earn/_lib/rules'
import { isEarnDeadlineSet } from '@/app/(site)/earn/_lib/schemas'
import { DataTable } from '@/components/data-table'
import { FilterChip } from '@/components/filter-chip'
import { PageHeader } from '@/components/layout/page-header'
import { Pager } from '@/components/layout/pager'
import { SearchForm } from '@/components/layout/search-form'
import { StatusPill } from '@/components/status-pill'
import { Button } from '@/components/ui/button'
import { formatUtc } from '@/lib/dates'
import { requirePermission } from '@/lib/guards'
import { pageParam, sortParams, textParam, withFrom } from '@/lib/params'

export const metadata: Metadata = { title: 'Earn publishing' }

const statusLabels = { draft: 'Draft', public: 'Public', cancelled: 'Cancelled' }
const path = '/admin/earn'

export default async function EarnAdminPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePermission('earn.publish')
  const input = await searchParams
  const page = pageParam(input.page)
  const q = textParam(input.q)
  const status = EARN_PUBLISH_FILTERS.find((filter) => filter === textParam(input.status))
  const sort = sortParams(input, EARN_PUBLISH_SORTS, { key: 'updated', dir: 'desc' })
  const { rows, total, hasMore } = await listBountiesForPublishing({ page, q, status, sort })
  const keepSort: Record<string, string> = input.sort ? { sort: sort.key, dir: sort.dir } : {}
  const params = { q, status, ...keepSort }
  const href = (nextStatus?: typeof status) => {
    const query = new URLSearchParams({ ...(q ? { q } : {}), ...(nextStatus ? { status: nextStatus } : {}), ...keepSort })
    return query.size ? `${path}?${query}` : path
  }
  return (
    <>
      <PageHeader title="Earn publishing" description="Draft and publish public team1 bounties.">
        <Button asChild><Link href="/admin/earn/new">New bounty</Link></Button>
      </PageHeader>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchForm q={q} placeholder="Search bounty title" keep={{ ...(status ? { status } : {}), ...keepSort }} className="mb-0 flex-1 basis-56" />
        <nav aria-label="Filter by status" className="flex flex-wrap gap-2">
          <FilterChip href={href()} active={!status}>All</FilterChip>
          {EARN_PUBLISH_FILTERS.map((filter) => <FilterChip key={filter} href={href(filter)} active={status === filter}>{statusLabels[filter]}</FilterChip>)}
        </nav>
      </div>
      <DataTable
        id="admin-earn-publishing"
        noun={['bounty', 'bounties']}
        total={total}
        sort={sort}
        empty={page > 1 ? 'No bounties on this page.' : q || status ? 'No bounties match this view.' : 'No bounties yet. New bounties start as private drafts.'}
        columns={[
          { key: 'title', label: 'Bounty', sortable: true, hideable: false },
          { key: 'status', label: 'Status' },
          { key: 'deadline', label: 'Deadline (UTC)', sortable: true, className: 'whitespace-nowrap' },
          { key: 'updated', label: 'Updated (UTC)', sortable: true, firstDir: 'desc', className: 'whitespace-nowrap' },
        ]}
        rows={rows.map((row) => ({
          id: row.id,
          cells: {
            title: <Link href={withFrom(`${path}/${row.id}`, { ...params, page: page > 1 ? String(page) : undefined })} className="inline-flex min-h-11 items-center text-fg-heading hover:underline">{row.title || 'Untitled draft'}</Link>,
            status: <StatusPill tone={row.publishedAt && !row.cancelledAt ? 'success' : 'neutral'}>{row.cancelledAt ? 'Cancelled' : row.publishedAt ? 'Public' : 'Draft'}</StatusPill>,
            deadline: isEarnDeadlineSet(row.deadline) ? formatUtc(row.deadline) : 'Not set',
            updated: formatUtc(row.updatedAt),
          },
        }))}
      />
      <div className="[&_a]:min-h-11"><Pager page={page} hasMore={hasMore} params={params} total={total} pageSize={EARN_PAGE_SIZE} empty={rows.length === 0} /></div>
    </>
  )
}
