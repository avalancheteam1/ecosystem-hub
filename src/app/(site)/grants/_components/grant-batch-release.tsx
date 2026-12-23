'use client'

import { FormDialog } from '@/components/form-dialog'
import { Button } from '@/components/ui/button'
import { useActionToast } from '@/hooks/use-action-toast'
import { grantReleaseMessage, grantResultCount } from '../_lib/batch-release-rules'
import { releaseGrantBatch } from '../_lib/release-actions'
import { GrantStatusPill } from './grant-status'

type Results = { decisionIds: string[]; approved: number; rejected: number }

/** `cases` only for managers who may read applications; the others confirm the counts. */
export function GrantBatchReleaseButton({ batch, intakeClosed, results: { decisionIds, approved, rejected }, cases }: {
  batch: { id: string; name: string }
  intakeClosed: boolean
  results: Results
  cases: { id: string; project: string; outcome: 'APPROVED' | 'REJECTED' }[] | null
}) {
  const { pending, run } = useActionToast()
  const label = `Release ${grantResultCount(decisionIds.length)}`
  return (
    <FormDialog
      trigger={<Button disabled={!intakeClosed || !decisionIds.length || pending}>{decisionIds.length ? label : 'Release results'}</Button>}
      title={`Release results of ${batch.name}`}
      description="Applicants see their result and the reviewer's note right away. This can't be undone."
      submitLabel={label}
      pending={pending}
      onSubmit={() => run((emailsConfirmed) => releaseGrantBatch({ batchId: batch.id, decisionIds, emailsConfirmed }), grantReleaseMessage)}
    >
      <p className="text-sm text-fg-body">{approved} approved, {rejected} not approved</p>
      {cases && (
        <ul tabIndex={0} aria-label="Results to release" className="max-h-60 divide-y divide-line overflow-y-auto rounded-lg border border-line px-3 text-sm">
          {cases.map(({ id, project, outcome }) => (
            <li key={id} className="flex items-center justify-between gap-3 py-2">
              <span className="min-w-0 text-fg-heading wrap-anywhere">{project}</span>
              <GrantStatusPill status={outcome} />
            </li>
          ))}
        </ul>
      )}
    </FormDialog>
  )
}
