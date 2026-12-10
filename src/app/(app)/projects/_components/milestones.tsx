'use client'

import type { ReactNode } from 'react'
import dynamic from 'next/dynamic'
import { Pencil, Plus } from 'lucide-react'
import { ConfirmButton } from '@/components/confirm-button'
import { MilestoneDialog, type MilestoneDelivery } from '@/components/milestone-dialog'
import { StatusPill } from '@/components/status-pill'
import { Button } from '@/components/ui/button'
import { useActionToast } from '@/hooks/use-action-toast'
import { addMilestone, deleteMilestone, updateMilestone } from '../_lib/actions'
import { MAX_MILESTONES, MILESTONE_STATUS, type MilestoneStatus } from '../_lib/rules'
import { formatDay as day } from '@/lib/dates'

// For what isn't rendered on the server: unsaved milestones in the new-project form and the notes under delivery links.
const Markdown = dynamic(() => import('@/components/markdown').then((m) => m.Markdown))

type Evidence = { id: string; url: string; note: string | null; createdAt: Date }
/** `rendered`: the description as Markdown rendered on the server (keeps the parser out of the browser). `evidence`: newest first. */
export type Milestone = { id: string; title: string; description: string | null; deliverable: string | null; targetDate: string; status: MilestoneStatus; doneAt?: Date | null; rendered?: ReactNode; renderedDeliverable?: ReactNode; evidence?: Evidence[] }
type Draft = Omit<Milestone, 'id' | 'doneAt' | 'rendered' | 'renderedDeliverable' | 'evidence'>

// Done needs a delivery link, which only live milestones ask for (`withDelivery`).
const OPEN_STATUSES = { planned: MILESTONE_STATUS.planned, in_progress: MILESTONE_STATUS.in_progress, dropped: MILESTONE_STATUS.dropped }

const EMPTY: Draft = { title: '', description: '', deliverable: '', targetDate: '', status: 'planned' }

function EvidenceList({ items }: { items: Evidence[] }) {
  return (
    <div className="mt-1.5 text-sm">
      <p className="text-fg-heading">Delivered</p>
      <ul aria-label="Delivery links" className="space-y-1">
        {items.map((e) => (
          <li key={e.id} className="text-fg-muted">
            <span className="meta">{day(e.createdAt)}</span>{' '}
            <a href={e.url} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-fg-body underline underline-offset-4">{e.url}</a>
            {e.note && <Markdown className="mt-0.5 text-fg-muted">{e.note}</Markdown>}
          </li>
        ))}
      </ul>
    </div>
  )
}

/**
 * Milestone list with add / edit / delete (none when readOnly). Persistence is the caller's: live actions or local form
 * state. `withDelivery` (live milestones only): a done milestone asks for its delivery link.
 */
export function MilestoneList({ items, pending, readOnly, withDelivery, onSave, onDelete }: { items: Milestone[]; pending?: boolean; readOnly?: boolean; withDelivery?: boolean; onSave: (m: Draft, id?: string, update?: MilestoneDelivery) => Promise<boolean> | boolean; onDelete: (id: string) => void }) {
  const sorted = [...items].sort((a, b) => a.targetDate.localeCompare(b.targetDate))
  return (
    <div className="space-y-4">
      {sorted.length === 0 ? (
        <p className="text-sm text-fg-muted">{readOnly ? 'No milestones yet.' : 'No milestones yet. Add what you plan to ship and by when.'}</p>
      ) : (
        // Timeline like the start page's "Your path": a line with one dot per milestone (filled = done).
        <ol className="relative space-y-6">
          <span aria-hidden className="absolute top-2 bottom-2 left-[7px] w-px bg-gradient-to-b from-brand via-brand/60 to-brand/10" />
          {sorted.map((m) => (
            <li key={m.id} className="relative pl-8">
              <span aria-hidden className={`absolute top-1 left-0 grid size-[15px] place-items-center rounded-full border bg-surface-0 ${m.status === 'dropped' ? 'border-line' : 'border-brand'}`}>
                {m.status === 'done' ? <span className="size-[9px] rounded-full bg-brand" /> : m.status === 'in_progress' ? <span className="size-[5px] rounded-full bg-brand" /> : null}
              </span>
              <p className="meta">{m.status === 'done' && m.doneAt ? `Done ${day(m.doneAt)} · planned ${day(m.targetDate)}` : day(m.targetDate)}</p>
              <div className="mt-1 flex items-start justify-between gap-2">
                <h3 className={`min-w-0 text-base leading-tight ${m.status === 'dropped' ? 'text-fg-muted line-through' : ''}`}>{m.title}</h3>
                <StatusPill tone={MILESTONE_STATUS[m.status]?.tone ?? 'neutral'} className="shrink-0">{MILESTONE_STATUS[m.status]?.label ?? m.status}</StatusPill>
              </div>
              {m.description && (m.rendered ?? <Markdown className="mt-1.5 text-sm text-fg-muted">{m.description}</Markdown>)}
              {m.deliverable && (
                <div className="mt-1.5 text-sm">
                  <p className="text-fg-heading">{m.status === 'done' ? 'Planned deliverable' : 'Deliverable'}</p>
                  {m.renderedDeliverable ?? <Markdown className="text-fg-muted">{m.deliverable}</Markdown>}
                </div>
              )}
              {m.evidence && m.evidence.length > 0 && <EvidenceList items={m.evidence} />}
              {!readOnly && <div className="mt-1 flex gap-1 -ml-3">
                <MilestoneDialog
                  title="Update milestone"
                  initial={{ title: m.title, description: m.description, deliverable: m.deliverable, targetDate: m.targetDate, status: m.status }}
                  statuses={withDelivery ? MILESTONE_STATUS : OPEN_STATUSES}
                  pending={pending}
                  withDelivery={withDelivery}
                  delivered={!!m.evidence?.length}
                  onSubmit={(d, update) => onSave(d as Draft, m.id, update)}
                  trigger={<Button type="button" variant="ghost" size="sm"><Pencil aria-hidden /> Update</Button>}
                />
                <ConfirmButton message={`Delete the milestone “${m.title}”?`} disabled={pending} onConfirm={() => onDelete(m.id)}>Delete</ConfirmButton>
              </div>}
            </li>
          ))}
        </ol>
      )}
      {!readOnly && items.length < MAX_MILESTONES && (
        <MilestoneDialog title="Add milestone" initial={EMPTY} statuses={withDelivery ? MILESTONE_STATUS : OPEN_STATUSES} pending={pending} withDelivery={withDelivery} onSubmit={(d, update) => onSave(d as Draft, undefined, update)} trigger={<Button type="button" variant="outline" size="sm"><Plus aria-hidden /> Add milestone</Button>} />
      )}
    </div>
  )
}

/** Live milestones of an existing project: every change saves immediately (like the team). */
export function MilestonesPanel({ projectId, milestones, readOnly }: { projectId: string; milestones: Milestone[]; readOnly?: boolean }) {
  const { pending, run } = useActionToast()
  return (
    <MilestoneList
      items={milestones}
      pending={pending}
      readOnly={readOnly}
      withDelivery
      onSave={(m, id, update) => (id ? run(() => updateMilestone({ id, ...m, description: m.description ?? '', deliverable: m.deliverable ?? '', update }), 'Milestone saved') : run(() => addMilestone({ projectId, ...m, description: m.description ?? '', deliverable: m.deliverable ?? '', update }), 'Milestone added'))}
      onDelete={(id) => run(() => deleteMilestone({ id }), 'Milestone deleted')}
    />
  )
}
