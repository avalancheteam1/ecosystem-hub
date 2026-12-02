'use client'

import { useId, useState, type FormEvent } from 'react'
import { ConfirmButton } from '@/components/confirm-button'
import { Field } from '@/components/field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { useActionToast } from '@/hooks/use-action-toast'
import { decideGrant, reviewGrantDelivery, submitGrantDelivery, withdrawGrant } from '../_lib/actions'
import { DELIVERY_OUTCOMES, GRANT_OUTCOMES } from '../_lib/rules'

export function WithdrawGrantButton({ id }: { id: string }) {
  const { pending, run } = useActionToast()
  return <ConfirmButton size="default" disabled={pending} message="Withdraw this application? It will no longer be considered." onConfirm={() => void run(() => withdrawGrant({ id }), 'Application withdrawn')}>Withdraw application</ConfirmButton>
}

export function SubmitDeliveryForm({ id, milestoneId, returned }: { id: string; milestoneId: string; returned: boolean }) {
  const labelId = useId()
  const { pending, run } = useActionToast()

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const evidence = String(new FormData(form).get('evidence') ?? '')
    void run(() => submitGrantDelivery({ id, milestoneId, evidence }), 'Milestone evidence submitted', () => form.reset())
  }

  return (
    <form method="post" onSubmit={submit} className="mt-4 space-y-3">
      <Field id={labelId} label={returned ? 'Updated evidence URL' : 'Evidence URL'} hint="Provide a link that shows the completed work." required>
        <Input id={labelId} name="evidence" type="url" maxLength={2048} required disabled={pending} />
      </Field>
      <Button type="submit" disabled={pending}>{returned ? 'Resubmit evidence' : 'Submit evidence'}</Button>
    </form>
  )
}

const grantOutcomes = {
  APPROVED: { label: 'Approve', className: 'border-success/40 text-success has-checked:bg-success/15' },
  REJECTED: { label: 'Not approve', className: 'border-destructive/40 text-destructive has-checked:bg-destructive/15' },
  CHANGES_REQUESTED: { label: 'Request changes', className: 'border-line text-fg-heading has-checked:bg-surface-2' },
}
const deliveryOutcomes = { VERIFIED: 'Verify', RETURNED: 'Return for changes' }

type ReviewTarget = { submittedAt: string } | { milestoneId: string; deliveryId: string }

export function GrantReviewForm({ id, target }: { id: string; target: ReviewTarget }) {
  const fieldId = useId()
  const { pending, run } = useActionToast()
  const [outcome, setOutcome] = useState('')
  const application = 'submittedAt' in target

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const note = String(new FormData(event.currentTarget).get('note') ?? '').trim()
    if ('submittedAt' in target) {
      const selected = GRANT_OUTCOMES.find((choice) => choice === outcome)
      if (selected) void run(() => decideGrant({ id, ...target, outcome: selected, note }), 'Decision recorded')
    } else {
      const selected = DELIVERY_OUTCOMES.find((choice) => choice === outcome)
      if (selected) void run(() => reviewGrantDelivery({ id, ...target, outcome: selected, note }), 'Evidence review recorded')
    }
  }

  return (
    <form method="post" onSubmit={submit} className="space-y-4">
      <fieldset disabled={pending} className="space-y-4">
        {application ? (
          <fieldset>
            <legend className="mb-2 text-sm text-fg-heading">Outcome (required)</legend>
            <div className="flex flex-wrap gap-2">
              {GRANT_OUTCOMES.map((value) => (
                <label key={value} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm has-focus-visible:ring-2 has-focus-visible:ring-ring ${grantOutcomes[value].className}`}>
                  <input type="radio" name="outcome" value={value} required checked={outcome === value} onChange={() => setOutcome(value)} />
                  {grantOutcomes[value].label}
                </label>
              ))}
            </div>
          </fieldset>
        ) : (
          <Field id={`${fieldId}-outcome`} label="Outcome" required>
            <NativeSelect id={`${fieldId}-outcome`} required value={outcome} onChange={(event) => setOutcome(event.target.value)}>
              <option value="">Choose an outcome</option>
              {Object.entries(deliveryOutcomes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </NativeSelect>
          </Field>
        )}
        <Field id={`${fieldId}-note`} label="Note to the applicant" hint="The applicant will see this note. Explain what happens next or what they need to change." required>
          <Textarea id={`${fieldId}-note`} name="note" required maxLength={2000} />
        </Field>
        <Button type="submit" disabled={pending}>{application ? 'Record decision' : 'Record evidence review'}</Button>
      </fieldset>
    </form>
  )
}
