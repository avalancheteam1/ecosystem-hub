import type { Metadata } from 'next'
import Link from 'next/link'
import { Check, ChevronDown } from 'lucide-react'
import { grantSuggestedRevisions } from '@/app/(site)/grants/_lib/ai-review-queries'
import { GrantBulkReviewTable } from '@/app/(site)/grants/_components/grant-bulk-review-table'
import { GrantStatusPill } from '@/app/(site)/grants/_components/grant-status'
import { rejectGrants } from '@/app/(site)/grants/_lib/actions'
import { getGrantReviewStageCounts, GRANT_REVIEW_PAGE_SIZE, listReviewGrants } from '@/app/(site)/grants/_lib/queries'
import { GRANT_REVIEW_STAGES, GRANT_REVIEW_STATUSES, UNASSIGNED_GRANT_BATCH, UNASSIGNED_GRANT_BATCH_OPTION, grantReviewBatchOption, grantReviewParams, grantReviewStageLabels, type ReviewParams } from '@/app/(site)/grants/_lib/review'
import { grantStatusLabels } from '@/app/(site)/grants/_lib/rules'
import { FilterChip } from '@/components/filter-chip'
import { PageHeader } from '@/components/layout/page-header'
import { Pager } from '@/components/layout/pager'
import { SearchForm } from '@/components/layout/search-form'
import { StatusPill } from '@/components/status-pill'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { requirePermission } from '@/lib/guards'
import { formatUtc } from '@/lib/dates'
import { can } from '@/lib/permissions'
import { listGrantReviewBatches } from '@/app/(site)/grants/_lib/review-batches'
import { withFrom } from '@/lib/params'
import { cn } from '@/lib/utils'

export const metadata: Metadata = { title: 'Grants' }

export default async function StaffGrantList({ searchParams }: { searchParams: Promise<ReviewParams> }) {
  const reviewer = await requirePermission('grants.review')
  const { stage, status, q, batch, page, suggested } = grantReviewParams(await searchParams)
  const suggestedRevisions = suggested ? await grantSuggestedRevisions(reviewer.id) : undefined
  const [{ rows, total }, counts, batches] = await Promise.all([
    listReviewGrants({ reviewerId: reviewer.id, stage, status, q, batch, page, suggestedRevisions }),
    getGrantReviewStageCounts(reviewer.id, q, batch),
    listGrantReviewBatches(),
  ])
  const revisions = suggestedRevisions ?? await grantSuggestedRevisions(reviewer.id, rows.filter((row) => row.status === 'SUBMITTED').map(({ id }) => id))
  const suggestionDates = new Map(revisions.map(({ id, submittedAt }) => [id, submittedAt.valueOf()]))
  const ai = suggested ? 'suggested' : undefined
  const filtersForPage = { ai, stage: stage === 'applications' ? undefined : stage, status, q, batch }
  const params = { ...filtersForPage, page: page > 1 ? String(page) : undefined }
  const batchFilters = [...batches.map(grantReviewBatchOption), { value: UNASSIGNED_GRANT_BATCH, label: UNASSIGNED_GRANT_BATCH_OPTION }]
  const batchLabel = batch === undefined ? 'All batches' : batchFilters.find(({ value }) => value === batch)?.label ?? 'Batch unavailable'
  function filterHref(statusFilter?: string, batchFilter?: string, showSuggested = suggested) {
    const query = new URLSearchParams()
    if (showSuggested && (!statusFilter || statusFilter === 'SUBMITTED')) query.set('ai', 'suggested')
    if (q) query.set('q', q)
    if (filtersForPage.stage) query.set('stage', filtersForPage.stage)
    if (statusFilter) query.set('status', statusFilter)
    if (batchFilter) query.set('batch', batchFilter)
    return query.size ? `/admin/grants?${query}` : '/admin/grants'
  }
  const filters = [undefined, ...GRANT_REVIEW_STATUSES].map((filter) => ({
    label: filter ? grantStatusLabels[filter] : 'All',
    href: filterHref(filter, batch),
    active: filter === status,
  }))

  return (
    <>
      <PageHeader title="Mini Grants" description="Review submitted Mini Grant applications and deliveries on approved milestones.">
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button asChild variant="outline" className="min-h-11"><Link href="/admin/grants/calibration">Shortlist calibration</Link></Button>
          {can(reviewer, 'grants.manage') && <Button asChild variant="outline" className="min-h-11"><Link href="/admin/grants/batches">Manage batches</Link></Button>}
        </div>
      </PageHeader>
      <nav aria-label="Review stages" className="mb-4 flex flex-wrap gap-x-3 border-b border-line sm:gap-x-5">
        {GRANT_REVIEW_STAGES.map((item) => {
          const query = new URLSearchParams()
          if (item !== 'applications') query.set('stage', item)
          if (q) query.set('q', q)
          if (batch) query.set('batch', batch)
          return (
            <Link
              key={item}
              href={query.size ? `/admin/grants?${query}` : '/admin/grants'}
              aria-current={item === stage ? 'page' : undefined}
              className={cn('inline-flex min-h-11 items-center gap-1.5 border-b-2 px-1 text-sm hover:text-fg-heading',
                item === stage ? 'border-brand text-fg-heading' : 'border-transparent text-fg-muted')}
            >
              {grantReviewStageLabels[item]} <span className="tabular-nums text-fg-muted">{counts[item]}</span>
            </Link>
          )
        })}
      </nav>
      <div className="@container mb-4">
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <SearchForm q={q} placeholder="Search project or applicant" keep={{ ...(ai && { ai }), ...(status && { status }), ...(batch && { batch }), ...(filtersForPage.stage && { stage: filtersForPage.stage }) }} className="mb-0 min-w-0 max-w-none flex-1 basis-56" />
          {stage === 'applications' && <>
            <nav aria-label="Filter by application status" className="hidden shrink-0 items-center gap-2 whitespace-nowrap @min-[56rem]:flex">
              {filters.map(({ href, label, active }) => <FilterChip key={href} href={href} active={active}>{label}</FilterChip>)}
            </nav>
            <div className="max-w-[45%] shrink-0 @min-[56rem]:hidden">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" className="min-h-11 max-w-full px-3 sm:px-4">
                    <span className="min-w-0 truncate">Status: {status ? grantStatusLabels[status] : 'All'}</span>
                    <ChevronDown aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="min-w-44">
                  {filters.map(({ href, label, active }) => (
                    <DropdownMenuItem key={href} asChild className="min-h-11">
                      <Link href={href} aria-current={active ? 'true' : undefined}>
                        <Check aria-hidden className={active ? undefined : 'invisible'} /> {label}
                      </Link>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </>}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" aria-label={`Review batch: ${batchLabel}`} title={batchLabel} className="min-h-11 max-w-full px-3 sm:max-w-64 sm:px-4">
                <span className="min-w-0 truncate">{batch ? `Batch: ${batchLabel}` : batchLabel}</span><ChevronDown aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="max-h-72 min-w-44 max-w-[calc(100vw-2rem)] overflow-y-auto sm:max-w-sm">
              {[{ value: undefined, label: 'All batches' }, ...batchFilters].map(({ value, label }) => (
                <DropdownMenuItem key={value ?? 'all'} asChild className="min-h-11">
                  <Link href={filterHref(status, value)} aria-current={value === batch ? 'true' : undefined}>
                    <Check aria-hidden className={value === batch ? undefined : 'invisible'} />
                    <span className="min-w-0 whitespace-normal wrap-anywhere">{label}</span>
                  </Link>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        {stage === 'applications' && (
          <div className="mt-3">
            <FilterChip href={filterHref(undefined, batch, !suggested)} active={suggested}>AI shortlist suggestions</FilterChip>
          </div>
        )}
      </div>
      <GrantBulkReviewTable
        key={JSON.stringify(params)}
        rejectAction={rejectGrants}
        batchLabel={batch && batchLabel}
        id="admin-grants"
        total={total}
        noun={['application', 'applications']}
        empty={total > 0 ? 'No applications on this page.' : q || status || batch || suggested ? 'No applications match these filters.' :
          stage === 'shortlist' ? 'No shortlisted applications yet.' : stage === 'winners' ? 'No approved applications yet.' : 'No submitted applications yet.'}
        columns={[
          { key: 'project', label: 'Project', hideable: false },
          { key: 'batch', label: 'Review batch' },
          { key: 'applicant', label: 'Applicant' },
          { key: 'status', label: 'Status' },
          { key: 'submitted', label: 'Submitted (UTC)' },
        ]}
        rows={rows.map((grant) => ({
          id: grant.id,
          label: grant.projectName,
          bulkReview: grant.canReject && grant.submittedAt
            ? { submittedAt: grant.submittedAt.toISOString(), href: withFrom(`/admin/grants/applications/${grant.id}`, params), projectName: grant.projectName } : undefined,
          cells: {
            project: <div className="flex flex-wrap items-center gap-2">
              <Link href={withFrom(`/admin/grants/applications/${grant.id}`, params)} className="text-fg-heading hover:underline">{grant.projectName}</Link>
              {grant.status === 'SUBMITTED' && !grant.held && grant.submittedAt && suggestionDates.get(grant.id) === grant.submittedAt.valueOf() && <StatusPill tone="info">AI suggested</StatusPill>}
            </div>,
            batch: <span className="inline-block max-w-56 truncate align-middle" title={grant.batch.label}>{grant.batch.label}</span>,
            applicant: grant.applicantName,
            status: (
              <div className="flex flex-wrap items-center gap-2">
                {grant.status === 'CHANGES_REQUESTED' ? <StatusPill tone="warning">Awaiting applicant reply</StatusPill> : <GrantStatusPill status={grant.status} held={grant.held} />}
                {stage === 'applications' && grant.shortlisted && <Badge variant="secondary">Shortlisted</Badge>}
                {grant.checkInWaiting && <StatusPill tone="warning">Check-in to review</StatusPill>}
              </div>
            ),
            submitted: grant.submittedAt ? <time dateTime={grant.submittedAt.toISOString()}>{formatUtc(grant.submittedAt)}</time> : '-',
          },
        }))}
      />
      <Pager page={page} hasMore={page * GRANT_REVIEW_PAGE_SIZE < total} params={filtersForPage} total={total} pageSize={GRANT_REVIEW_PAGE_SIZE} empty={rows.length === 0} />
    </>
  )
}
