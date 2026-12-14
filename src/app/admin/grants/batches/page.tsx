import type { Metadata } from 'next'
import { EditGrantBatchButton } from '@/app/(site)/grants/_components/review-batch-actions'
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
  const batches = await listManagedGrantReviewBatches()

  return (
    <>
      {can(manager, 'grants.review') && <BackLink href="/admin/grants">Grant applications</BackLink>}
      <PageHeader title="Review batches" description="First submissions outside every intake window go to Unassigned. Editing dates keeps existing assignments in place.">
        <EditGrantBatchButton />
      </PageHeader>
      {batches.length === 0 ? <EmptyState title="No review batches yet" /> : (
        <div className="space-y-3">
          {batches.map((batch) => {
            const days = grantBatchDays(batch)
            const total = batch._count.applications
            return (
              <SectionCard key={batch.id} title={batch.name} actions={
                <EditGrantBatchButton batch={{ ...days, id: batch.id, name: batch.name, updatedAt: batch.updatedAt.toISOString() }} />
              }>
                <p className="text-fg-body">{formatDay(days.firstDay)} to {formatDay(days.lastDay)} <span className="text-fg-muted">(last day included, UTC)</span></p>
                <p className="mt-1 text-sm text-fg-muted">{total} {total === 1 ? 'application' : 'applications'} assigned</p>
              </SectionCard>
            )
          })}
        </div>
      )}
    </>
  )
}
