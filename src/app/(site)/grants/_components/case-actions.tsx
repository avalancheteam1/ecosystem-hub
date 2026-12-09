'use client'

import { useId, useState, type FormEvent } from 'react'
import { Check, PencilLine, X } from 'lucide-react'
import { ConfirmButton } from '@/components/confirm-button'
import { Field } from '@/components/field'
import { FormDialog } from '@/components/form-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useActionToast } from '@/hooks/use-action-toast'
import { decideGrant, reviewGrantDelivery, submitGrantDelivery, updateGrantVersion, withdrawGrant } from '../_lib/actions'
import { DELIVERY_OUTCOMES, GRANT_OUTCOMES } from '../_lib/rules'

export function WithdrawGrantButton({ id }: { id: string }) {
  const { pending, run } = useActionToast()
  return <ConfirmButton size="default" disabled={pending} message="Withdraw this application? It will no longer be considered." onConfirm={() => void run(() => withdrawGrant({ id }), 'Application withdrawn')}>Withdraw application</ConfirmButton>
}

/** Sends the project's newer version to an application in review, like "Update submission" on a hackathon. */
export function UpdateGrantVersionButton({ id, number }: { id: string; number: number }) {
  const { pending, run } = useActionToast()
  return (
    <FormDialog
      trigger={<Button disabled={pending}>Update submission</Button>}
      title={`Send version ${number}`}
      description="Your answers stay as submitted."
      submitLabel="Update submission"
      pending={pending}
      onSubmit={() => run(() => updateGrantVersion({ id }), 'Submission updated')}
    >
      <p className="text-sm text-fg-body">Version {number} is saved as it is now and replaces your submitted version. Reviewers see it from now on; later edits don&apos;t change it.</p>
    </FormDialog>
  )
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

type Notes = { note: string; internalNote: string }
type ReviewChoice<T> = { outcome: T; label: string; title: string; description: string; icon: React.ReactNode; variant?: 'outline' }

/** One outcome: a button that opens a dialog for the applicant-visible note (required) and the internal note (optional). */
function ReviewChoiceButton<T extends string>({ choice, pending, submit }: {
  choice: ReviewChoice<T>; pending: boolean; submit: (outcome: T, notes: Notes) => Promise<boolean>
}) {
  const id = useId()
  const empty = { note: '', internalNote: '' }
  const [notes, setNotes] = useState<Notes>(empty)
  const { outcome, label, title, description, icon, variant } = choice
  return (
    <FormDialog
      trigger={<Button variant={variant} disabled={pending}>{icon} {label}</Button>}
      title={title}
      description={description}
      submitLabel={label}
      pending={pending}
      onOpenChange={(open) => !open && setNotes(empty)}
      onSubmit={() => submit(outcome, { note: notes.note.trim(), internalNote: notes.internalNote.trim() })}
    >
      <Field id={`${id}-note`} label="Note to the applicant" hint="The applicant will see this note. Explain what happens next or what they need to change." required>
        <Textarea id={`${id}-note`} required maxLength={2000} rows={4} value={notes.note} onChange={(e) => setNotes({ ...notes, note: e.target.value })} />
      </Field>
      <Field id={`${id}-internal`} label="Internal note (optional)" hint="Internal: only reviewers see it, not the applicant.">
        <Textarea id={`${id}-internal`} maxLength={2000} rows={3} value={notes.internalNote} onChange={(e) => setNotes({ ...notes, internalNote: e.target.value })} />
      </Field>
    </FormDialog>
  )
}

function ReviewButtons<T extends string>({ choices, pending, submit }: {
  choices: ReviewChoice<T>[]; pending: boolean; submit: (outcome: T, notes: Notes) => Promise<boolean>
}) {
  return <div className="flex flex-wrap gap-2">{choices.map((choice) => <ReviewChoiceButton key={choice.outcome} choice={choice} pending={pending} submit={submit} />)}</div>
}

const decisionChoices: ReviewChoice<(typeof GRANT_OUTCOMES)[number]>[] = [
  { outcome: 'APPROVED', label: 'Approve', title: 'Approve application', description: 'Approval is the award decision. The applicant can then submit evidence for each milestone.', icon: <Check aria-hidden /> },
  { outcome: 'CHANGES_REQUESTED', label: 'Request changes', title: 'Request changes', description: 'The applicant can revise the application and submit it again.', icon: <PencilLine aria-hidden />, variant: 'outline' },
  { outcome: 'REJECTED', label: 'Not approve', title: 'Not approve application', description: 'Closes this application. The project can apply again with a new application.', icon: <X aria-hidden />, variant: 'outline' },
]

/** Staff decision on a submitted application. `submittedAt` is the submission this page showed, so a newer one is never decided by a stale page. */
export function GrantDecisionButtons({ id, submittedAt }: { id: string; submittedAt: string }) {
  const { pending, run } = useActionToast()
  return (
    <ReviewButtons
      choices={decisionChoices}
      pending={pending}
      submit={(outcome, notes) => run(() => decideGrant({ id, submittedAt, outcome, ...notes }), 'Decision recorded')}
    />
  )
}

const deliveryChoices = (position: number): ReviewChoice<(typeof DELIVERY_OUTCOMES)[number]>[] => [
  { outcome: 'VERIFIED', label: 'Verify', title: `Verify milestone ${position}`, description: 'Confirms the evidence shows this milestone is done.', icon: <Check aria-hidden /> },
  { outcome: 'RETURNED', label: 'Return for changes', title: `Return milestone ${position}`, description: 'The applicant can submit updated evidence for this milestone.', icon: <X aria-hidden />, variant: 'outline' },
]

/** Staff review of the latest evidence for one milestone. */
export function DeliveryReviewButtons({ id, milestoneId, deliveryId, position }: { id: string; milestoneId: string; deliveryId: string; position: number }) {
  const { pending, run } = useActionToast()
  return (
    <ReviewButtons
      choices={deliveryChoices(position)}
      pending={pending}
      submit={(outcome, notes) => run(() => reviewGrantDelivery({ id, milestoneId, deliveryId, outcome, ...notes }), 'Evidence review recorded')}
    />
  )
}
