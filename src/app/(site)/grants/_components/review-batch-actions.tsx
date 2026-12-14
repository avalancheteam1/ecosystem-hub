'use client'

import { useId, useState } from 'react'
import { Field } from '@/components/field'
import { FormDialog } from '@/components/form-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { useActionToast } from '@/hooks/use-action-toast'
import { moveGrantReviewBatch, saveGrantReviewBatch } from '../_lib/actions'
import { UNASSIGNED_GRANT_BATCH_OPTION } from '../_lib/review'

type BatchForm = { name: string; firstDay: string; lastDay: string }
type EditableBatch = BatchForm & { id: string; updatedAt: string }

export function EditGrantBatchButton({ batch }: { batch?: EditableBatch }) {
  const id = useId()
  const initial = { name: batch?.name ?? '', firstDay: batch?.firstDay ?? '', lastDay: batch?.lastDay ?? '' }
  const [values, setValues] = useState(initial)
  const { pending, run } = useActionToast()
  const existing = batch && { id: batch.id, updatedAt: batch.updatedAt }
  return (
    <FormDialog
      trigger={<Button variant={batch ? 'outline' : 'default'}>{batch ? 'Edit dates' : 'Create batch'}</Button>}
      title={batch ? `Edit ${batch.name}` : 'Create batch'}
      description="Intake dates use UTC. Edits apply to future first submissions. Existing assignments stay in place."
      submitLabel="Save batch"
      pending={pending}
      onOpenChange={(open) => { if (open) setValues(initial) }}
      onSubmit={() => run(() => saveGrantReviewBatch({ ...values, existing }), 'Review batch saved')}
    >
      <Field id={`${id}-name`} label="Name" required>
        <Input id={`${id}-name`} maxLength={80} required value={values.name} onChange={(e) => setValues({ ...values, name: e.target.value })} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={`${id}-start`} label="First intake day" required>
          <Input id={`${id}-start`} className="min-w-0" type="date" required value={values.firstDay} onChange={(e) => setValues({ ...values, firstDay: e.target.value })} />
        </Field>
        <Field id={`${id}-last`} label="Last intake day" required>
          <Input id={`${id}-last`} className="min-w-0" type="date" min={values.firstDay || undefined} required value={values.lastDay} onChange={(e) => setValues({ ...values, lastDay: e.target.value })} />
        </Field>
      </div>
      <p className="text-sm text-fg-muted">The last intake day is included. Intake closes at 00:00 UTC the following day.</p>
    </FormDialog>
  )
}

export function MoveGrantBatchButton({ applicationId, batchId, batches }: {
  applicationId: string
  batchId: string | null
  batches: { value: string; label: string }[]
}) {
  const id = useId()
  const [destination, setDestination] = useState(batchId ?? '')
  const { pending, run } = useActionToast()
  return (
    <FormDialog
      trigger={<Button variant="outline">Change batch</Button>}
      title="Change review batch"
      description="Review status and shortlist membership stay in place."
      submitLabel="Save batch"
      pending={pending}
      onOpenChange={(open) => { if (open) setDestination(batchId ?? '') }}
      onSubmit={() => run(() => moveGrantReviewBatch({ id: applicationId, batchId: destination || null, expectedBatchId: batchId }), 'Review batch updated')}
    >
      <Field id={id} label="Destination batch">
        <NativeSelect id={id} value={destination} onChange={(e) => setDestination(e.target.value)}>
          <option value="">{UNASSIGNED_GRANT_BATCH_OPTION}</option>
          {batches.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
        </NativeSelect>
      </Field>
    </FormDialog>
  )
}
