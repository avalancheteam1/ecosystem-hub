'use client'

import { useState } from 'react'
import dynamic from 'next/dynamic'
import { Field } from '@/components/field'
import { FormDialog } from '@/components/form-dialog'
import { MarkdownField } from '@/components/markdown-field'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'

const Markdown = dynamic(() => import('@/components/markdown').then((m) => m.Markdown))

/** A project milestone as the dialog edits it. Status keys: planned | in_progress | done | dropped (projects rules). */
export type MilestoneDraft = { title: string; description: string | null; deliverable: string | null; targetDate: string; status: string }
/** A delivery link with an optional note, added when the milestone is done. */
export type MilestoneDelivery = { url: string; note: string }

/**
 * The one milestone form, used on the project page and in the Mini Grant application (they edit the same milestones).
 * Title, date, status and description always; the rest follows the status: while planned or in progress the
 * deliverable (what will be shipped), once done the planned deliverable for reference plus the delivery link and a
 * note (what was shipped). `withDelivery`: ask for the link (live milestones); `delivered`: it already has one.
 * `statuses`: the status options, in order.
 */
export function MilestoneDialog({ trigger, title, description, submitLabel = 'Save milestone', initial, statuses, pending, withDelivery, delivered, deliverableRequired, onSubmit }: {
  trigger: React.ReactNode; title: string; description?: string; submitLabel?: string; initial: MilestoneDraft
  statuses: Record<string, { label: string }>; pending?: boolean; withDelivery?: boolean; delivered?: boolean; deliverableRequired?: boolean
  onSubmit: (m: MilestoneDraft, delivery?: MilestoneDelivery) => Promise<boolean> | boolean
}) {
  const [m, setM] = useState(initial)
  const [delivery, setDelivery] = useState<MilestoneDelivery>({ url: '', note: '' })
  const set = <K extends keyof MilestoneDraft>(k: K, v: MilestoneDraft[K]) => setM((p) => ({ ...p, [k]: v }))
  const done = m.status === 'done'
  // Done keeps the planned deliverable for reference; one without it can still get it (a Mini Grant needs one).
  const editDeliverable = m.status === 'planned' || m.status === 'in_progress' || done && !initial.deliverable
  // Not for a milestone that was already done before links existed: it can be edited without one.
  const linkRequired = !delivered && initial.status !== 'done' || !!delivery.note.trim()
  return (
    <FormDialog
      trigger={trigger} title={title} description={description} submitLabel={submitLabel} pending={pending}
      onOpenChange={(o) => { if (o) { setM(initial); setDelivery({ url: '', note: '' }) } }}
      onSubmit={() => onSubmit(m, done && delivery.url.trim() ? delivery : undefined)}
    >
      <Field id="ms-title" label="Title" required>
        <Input id="ms-title" value={m.title} onChange={(e) => set('title', e.target.value)} required maxLength={120} placeholder="e.g. Mainnet launch" className="h-11" />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="ms-date" label="Target date" required>
          <Input id="ms-date" type="date" value={m.targetDate} onChange={(e) => set('targetDate', e.target.value)} required className="h-11" />
        </Field>
        <Field id="ms-status" label="Status">
          <NativeSelect id="ms-status" value={m.status} onChange={(e) => set('status', e.target.value)}>
            {Object.entries(statuses).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}
          </NativeSelect>
        </Field>
      </div>
      <MarkdownField id="ms-desc" label="Description" hint="What this milestone is about. Markdown works." value={m.description ?? ''} onChange={(t) => set('description', t)} maxLength={2000} rows={4} />
      {editDeliverable && (
        <MarkdownField
          id="ms-deliverable" label="Deliverable" required={deliverableRequired} maxLength={2000} rows={3}
          hint="What you’ll ship and how anyone can tell it’s done, e.g. a live feature, a release or docs. Markdown works. Required for a Mini Grant."
          value={m.deliverable ?? ''} onChange={(t) => set('deliverable', t)}
        />
      )}
      {done && withDelivery && (
        <div className="space-y-4 rounded-lg border border-line bg-surface-1 p-4">
          {initial.deliverable && (
            <div className="text-sm">
              <p className="text-fg-heading">Planned deliverable</p>
              <Markdown className="text-fg-muted">{initial.deliverable}</Markdown>
            </div>
          )}
          <Field id="ms-url" label="Delivery link" required={linkRequired} hint={delivered ? 'Add a newer link if something changed. Earlier links stay; Mini Grant reviewers check the latest.' : 'Link what you shipped, e.g. a release, a live demo or a merged pull request.'}>
            <Input id="ms-url" type="url" value={delivery.url} onChange={(e) => setDelivery({ ...delivery, url: e.target.value })} required={linkRequired} maxLength={2048} placeholder="https://" className="h-11" />
          </Field>
          <MarkdownField id="ms-note" label="Note" hint="Optional: what you shipped, anything that differs from the plan. Markdown works." value={delivery.note} onChange={(t) => setDelivery({ ...delivery, note: t })} maxLength={2000} rows={3} />
        </div>
      )}
    </FormDialog>
  )
}
