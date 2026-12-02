import type { Metadata } from 'next'
import Link from 'next/link'
import { GrantStatusPill } from '@/app/(site)/grants/_components/grant-status'
import { GRANT_REVIEW_PAGE_SIZE, listReviewGrants } from '@/app/(site)/grants/_lib/queries'
import { GRANT_REVIEW_STATUSES, grantReviewParams, grantUtcTime } from '@/app/(site)/grants/_lib/review'
import { grantStatusLabels } from '@/app/(site)/grants/_lib/rules'
import { DataTable } from '@/components/data-table'
import { FilterChip } from '@/components/filter-chip'
import { PageHeader } from '@/components/layout/page-header'
import { Pager } from '@/components/layout/pager'
import { SearchForm } from '@/components/layout/search-form'
import { requirePermission } from '@/lib/guards'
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

  return (
    <>
      <PageHeader title="Grants" description="Review submitted Mini Grant applications and evidence for approved milestones." />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchForm q={q} placeholder="Search project or applicant" keep={status ? { status } : undefined} className="mb-0 flex-1 basis-56" />
        <nav aria-label="Filter by application status" className="flex flex-wrap items-center gap-2">
          <FilterChip href={filterHref()} active={!status}>All</FilterChip>
          {GRANT_REVIEW_STATUSES.map((filter) => <FilterChip key={filter} href={filterHref(filter)} active={filter === status}>{grantStatusLabels[filter]}</FilterChip>)}
        </nav>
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
            submitted: grant.submittedAt ? <time dateTime={grant.submittedAt.toISOString()}>{grantUtcTime(grant.submittedAt)}</time> : '-',
          },
        }))}
      />
      <Pager page={page} hasMore={page * GRANT_REVIEW_PAGE_SIZE < total} params={{ status, q }} total={total} pageSize={GRANT_REVIEW_PAGE_SIZE} empty={rows.length === 0} />
    </>
  )
}
