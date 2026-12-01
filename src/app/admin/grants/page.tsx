import type { Metadata } from 'next'
import Link from 'next/link'
import { GrantStatusPill } from '@/app/(site)/grants/_components/grant-status'
import { GRANT_REVIEW_PAGE_SIZE, listReviewGrants } from '@/app/(site)/grants/_lib/queries'
import { GRANT_STATUSES, grantStatusLabels } from '@/app/(site)/grants/_lib/rules'
import { DataTable } from '@/components/data-table'
import { FilterChip } from '@/components/filter-chip'
import { PageHeader } from '@/components/layout/page-header'
import { Pager } from '@/components/layout/pager'
import { requirePermission } from '@/lib/guards'
import { pageParam, textParam, withFrom } from '@/lib/params'

export const metadata: Metadata = { title: 'Grants' }

const filters = GRANT_STATUSES.filter((status) => status !== 'DRAFT')

export default async function StaffGrantList({ searchParams }: { searchParams: Promise<{ status?: string | string[]; page?: string | string[] }> }) {
  await requirePermission('grants.review')
  const query = await searchParams
  const page = pageParam(query.page)
  const status = filters.find((filter) => filter === textParam(query.status))
  const { rows, total } = await listReviewGrants({ status, page })
  const params = { status, page: page > 1 ? String(page) : undefined }

  return (
    <>
      <PageHeader title="Grants" description="Review submitted Mini Grant applications and evidence for approved milestones." />
      <nav aria-label="Filter by application status" className="mb-4 flex flex-wrap items-center gap-2">
        <FilterChip href="/admin/grants" active={!status}>All</FilterChip>
        {filters.map((filter) => <FilterChip key={filter} href={`/admin/grants?status=${filter}`} active={filter === status}>{grantStatusLabels[filter]}</FilterChip>)}
      </nav>
      <DataTable
        id="admin-grants"
        total={total}
        noun={['application', 'applications']}
        empty={status ? 'No applications with this status.' : 'No applications on this page.'}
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
            submitted: grant.submittedAt?.toISOString().slice(0, 10) ?? '-',
          },
        }))}
      />
      <Pager page={page} hasMore={page * GRANT_REVIEW_PAGE_SIZE < total} params={{ status }} total={total} pageSize={GRANT_REVIEW_PAGE_SIZE} empty={rows.length === 0} />
    </>
  )
}
