import type { Metadata } from 'next'
import { GrantBatchReleaseButton } from '@/app/(site)/grants/_components/grant-batch-release'
import { EditGrantBatchButton } from '@/app/(site)/grants/_components/review-batch-actions'
import { grantIntakeClosed } from '@/app/(site)/grants/_lib/batch-release-rules'
import { listGrantReleases } from '@/app/(site)/grants/_lib/release'
import { grantBatchDays } from '@/app/(site)/grants/_lib/review'
import { listManagedGrantReviewBatches } from '@/app/(site)/grants/_lib/review-batches'
import { BackLink } from '@/components/back-link'
import { EmptyState } from '@/components/empty-state'
import { PageHeader } from '@/components/layout/page-header'
import { SectionCard } from '@/components/section-card'
import { formatDay } from '@/lib/dates'
import { requirePermission } from '@/lib/guards'
import { can } from '@/lib/permissions'

export const metadata: Metadata = { title: 'Review batches' }

export default async function GrantBatchesPage() {
  const manager = await requirePermission('grants.manage')
  const canReadCases = can(manager, 'grants.review')
  const [batches, releaseOf] = await Promise.all([listManagedGrantReviewBatches(), listGrantReleases(manager.id)])
  const now = new Date()

  return (
    <>
      {canReadCases && <BackLink href="/admin/grants">Grant applications</BackLink>}
      <PageHeader title="Review batches" description="First submissions outside every intake window go to Unassigned. Editing dates keeps existing assignments in place.">
        <EditGrantBatchButton />
      </PageHeader>
      {batches.length === 0 ? <EmptyState title="No review batches yet" /> : (
        <div className="space-y-3">
          {batches.map((batch) => {
            const days = grantBatchDays(batch)
            const total = batch._count.applications
            const intakeClosed = grantIntakeClosed(batch.endsAt, now)
            const { results, undecided, recused } = releaseOf(batch.id)
            const approved = results.filter(({ outcome }) => outcome === 'APPROVED').length
            const rejected = results.length - approved
            return (
              <SectionCard key={batch.id} title={batch.name} actions={
                <EditGrantBatchButton batch={{ ...days, id: batch.id, name: batch.name, updatedAt: batch.updatedAt.toISOString() }} />
              }>
                <p className="text-fg-body">{formatDay(days.firstDay)} to {formatDay(days.lastDay)} <span className="text-fg-muted">(last day included, UTC)</span></p>
                <p className="mt-1 text-sm text-fg-muted">{total} {total === 1 ? 'application' : 'applications'} assigned</p>
                {total > 0 && (
                  <div className="mt-5 flex flex-wrap items-end justify-between gap-3 border-t border-line pt-5">
                    <div className="space-y-1 text-sm text-fg-muted">
                      <p className="text-fg-body">{results.length ? `Ready to release: ${approved} approved, ${rejected} not approved` : 'No results ready to release'}</p>
                      <p>{undecided} still in review or awaiting a reply</p>
                      {!intakeClosed && <p>Results can be released once intake has closed.</p>}
                      {recused && <p>Applications of your own projects are not included here. Another manager releases them.</p>}
                    </div>
                    <GrantBatchReleaseButton
                      batch={{ id: batch.id, name: batch.name }}
                      intakeClosed={intakeClosed}
                      results={{ decisionIds: results.map(({ decisionId }) => decisionId), approved, rejected }}
                      cases={canReadCases ? results.map(({ decisionId, project, outcome }) => ({ id: decisionId, project, outcome })) : null}
                    />
                  </div>
                )}
              </SectionCard>
            )
          })}
        </div>
      )}
    </>
  )
}
