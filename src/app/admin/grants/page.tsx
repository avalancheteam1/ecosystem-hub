import type { Metadata } from 'next'
import Link from 'next/link'
import { GrantStatusPill } from '@/app/(site)/grants/_components/grant-status'
import { GRANT_REVIEW_PAGE_SIZE, listReviewGrants } from '@/app/(site)/grants/_lib/queries'
import { GRANT_REVIEW_STATUSES, grantReviewParams } from '@/app/(site)/grants/_lib/review'
import { grantStatusLabels } from '@/app/(site)/grants/_lib/rules'
import { DataTable } from '@/components/data-table'
import { FilterChip } from '@/components/filter-chip'
import { PageHeader } from '@/components/layout/page-header'
import { Pager } from '@/components/layout/pager'
import { SearchForm } from '@/components/layout/search-form'
import { ReviewStatusFilter } from '@/components/review-status-filter'
import { requirePermission } from '@/lib/guards'
import { formatUtc } from '@/lib/dates'
import { withFrom } from '@/lib/params'

export const metadata: Metadata = { title: 'Grants' }

export default async function StaffGrantList({ searchParams }: { searchParams: Promise<{ status?: string | string[]; q?: string | string[]; page?: string | string[] }> }) {
  await requirePermission('grants.review')
  const { status, q, page } = grantReviewParams(await searchParams)
  const { rows, total } = await listReviewGrants({ status, q, page })
  const params = { status, q, page: page > 1 ? String(page) : undefined }
  function filterHref(filter?: string) {
    const query = new URLSearchParams()
    if (q) query.set('q', q)
    if (filter) query.set('status', filter)
    return query.size ? `/admin/grants?${query}` : '/admin/grants'
  }
  const filters = [undefined, ...GRANT_REVIEW_STATUSES].map((filter) => ({
    label: filter ? grantStatusLabels[filter] : 'All',
    href: filterHref(filter),
    active: filter === status,
  }))

  return (
    <>
      <PageHeader title="Grants" description="Review submitted Mini Grant applications and deliveries on approved milestones." />
      <div className="@container mb-4">
        <div className="flex items-center gap-2 sm:gap-3">
          <SearchForm q={q} placeholder="Search project or applicant" keep={status ? { status } : undefined} className="mb-0 min-w-0 flex-1 max-w-none" />
          <nav aria-label="Filter by application status" className="hidden shrink-0 items-center gap-2 whitespace-nowrap @min-[56rem]:flex">
            {filters.map(({ href, label, active }) => <FilterChip key={href} href={href} active={active}>{label}</FilterChip>)}
          </nav>
          <div className="max-w-[45%] shrink-0 @min-[56rem]:hidden">
            <ReviewStatusFilter label={`Status: ${status ? grantStatusLabels[status] : 'All'}`} options={filters} compact />
          </div>
        </div>
      </div>
      <DataTable
        id="admin-grants"
        total={total}
        noun={['application', 'applications']}
        empty={total > 0 ? 'No applications on this page.' : q || status ? 'No applications match these filters.' : 'No submitted applications yet.'}
        columns={[
          { key: 'project', label: 'Project', hideable: false },
          { key: 'applicant', label: 'Applicant' },
          { key: 'status', label: 'Status' },
          { key: 'submitted', label: 'Submitted (UTC)' },
        ]}
        rows={rows.map((grant) => ({
          id: grant.id,
          label: grant.projectName,
          cells: {
            project: <Link href={withFrom(`/admin/grants/applications/${grant.id}`, params)} className="text-fg-heading hover:underline">{grant.projectName}</Link>,
            applicant: grant.applicantName,
            status: <GrantStatusPill status={grant.status} />,
            submitted: grant.submittedAt ? <time dateTime={grant.submittedAt.toISOString()}>{formatUtc(grant.submittedAt)}</time> : '-',
          },
        }))}
      />
      <Pager page={page} hasMore={page * GRANT_REVIEW_PAGE_SIZE < total} params={{ status, q }} total={total} pageSize={GRANT_REVIEW_PAGE_SIZE} empty={rows.length === 0} />
    </>
  )
}
