'use client'

import { useId, useRef, useState } from 'react'
import { BackLink } from '@/components/back-link'
import { DataTable, type DataTableColumn } from '@/components/data-table'
import { PageHeader } from '@/components/layout/page-header'
import { SectionCard } from '@/components/section-card'
import { StatusPill } from '@/components/status-pill'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'

type Outcome = 'approved' | 'rejected'
type Delivery = 'queued' | 'accepted' | 'failed' | 'unknown'

type BatchCase = { id: string; project: string } & (
  | { state: 'pending' }
  | { state: 'ready'; outcome: Outcome; email: { to: string; subject: string; text: string } }
  | { state: 'released'; outcome: Outcome; delivery: Delivery }
)

export type GrantBatchReleaseView = {
  title: string
  cutoffAt: string
  intakeClosed: boolean
  previewRevision: string
  cases: BatchCase[]
}

type ActionResult = { ok: true } | { ok: false; error: string; stale?: boolean }

const outcomeLabel = { approved: 'Approved', rejected: 'Not selected' } as const
const deliveryStatus = {
  queued: { label: 'Email queued', tone: 'info' },
  accepted: { label: 'Accepted by mail provider', tone: 'success' },
  failed: { label: 'Email failed', tone: 'danger' },
  unknown: { label: 'Delivery unconfirmed', tone: 'warning' },
} as const

const columns: DataTableColumn[] = [
  { key: 'project', label: 'Project', hideable: false, className: 'max-sm:w-[30%] max-sm:px-2' },
  { key: 'result', label: 'Decision', hideable: false, className: 'max-sm:w-[30%] max-sm:px-2' },
  { key: 'notification', label: 'Notification', hideable: false, className: 'max-sm:w-[40%] max-sm:px-2' },
]

const cutoffFormat = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC', hourCycle: 'h23' })

function EmailPreview({ project, email }: { project: string; email: { to: string; subject: string; text: string } }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" className="max-sm:px-2" aria-label={`Preview email for ${project}`}>Preview email</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Email to {project}</DialogTitle>
          <DialogDescription>Message queued when this result is released.</DialogDescription>
        </DialogHeader>
        <dl className="space-y-3 break-words text-sm">
          <div><dt className="font-medium text-fg-heading">To</dt><dd className="text-fg-body">{email.to}</dd></div>
          <div><dt className="font-medium text-fg-heading">Subject</dt><dd className="text-fg-body">{email.subject}</dd></div>
        </dl>
        <p className="whitespace-pre-wrap break-words rounded-lg border border-line p-4 text-sm text-fg-body">{email.text}</p>
      </DialogContent>
    </Dialog>
  )
}

/** The caller supplies the staff view and refreshes it after a release, stale preview or retry. */
export function GrantBatchRelease({ batch, backHref, releaseAction, retryAction }: {
  batch: GrantBatchReleaseView
  backHref: string
  releaseAction: (previewRevision: string) => Promise<ActionResult>
  retryAction: (caseId: string) => Promise<ActionResult>
}) {
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [blockedRevision, setBlockedRevision] = useState<string | null>(null)
  const [unconfirmedRetries, setUnconfirmedRetries] = useState<string[]>([])
  const [confirmRevision, setConfirmRevision] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean } | null>(null)
  const inFlight = useRef(false)
  const section = useRef<HTMLDivElement>(null)
  const sectionId = useId()
  const ready = batch.cases.filter((item) => item.state === 'ready').length
  const hasReleased = batch.cases.some((item) => item.state === 'released')
  const releaseEnabled = batch.intakeClosed && ready > 0 && blockedRevision !== batch.previewRevision
  const previewChanged = confirmOpen && confirmRevision !== batch.previewRevision
  const resultCount = `${ready} ${ready === 1 ? 'result' : 'results'}`

  function changeConfirmation(open: boolean) {
    if (inFlight.current) return
    setConfirmOpen(open)
    if (open) {
      setFeedback(null)
      setConfirmRevision(batch.previewRevision)
    }
  }

  async function runAction(operation: { type: 'release'; revision: string } | { type: 'retry'; caseId: string }) {
    if (inFlight.current) return
    const releasing = operation.type === 'release'
    inFlight.current = true
    setBusy(releasing ? 'release' : operation.caseId)
    setFeedback(null)
    try {
      const result = releasing ? await releaseAction(operation.revision) : await retryAction(operation.caseId)
      if (releasing && (result.ok || result.stale)) {
        setBlockedRevision(operation.revision)
        setConfirmOpen(false)
      }
      if (!result.ok) {
        setFeedback({ text: result.error, error: true })
      } else {
        setFeedback({ text: releasing ? 'Results are visible in the Hub. Emails are queued.' : 'Email retry queued.' })
      }
    } catch {
      // A disconnected request may have been accepted. Require a fresh release preview.
      if (releasing) {
        setBlockedRevision(operation.revision)
        setConfirmOpen(false)
      } else {
        setUnconfirmedRetries((ids) => [...ids, operation.caseId])
      }
      setFeedback({ text: 'Couldn’t confirm the request. Refresh this page to check its status.', error: true })
    } finally {
      inFlight.current = false
      setBusy(null)
    }
  }

  const rows = batch.cases.map((item) => ({
    id: item.id,
    cells: {
      project: <span className="font-medium text-fg-heading [overflow-wrap:anywhere]">{item.project}</span>,
      result: item.state === 'pending'
        ? <StatusPill>In review</StatusPill>
        : <StatusPill tone={item.outcome === 'approved' ? 'success' : 'neutral'}>{outcomeLabel[item.outcome]}</StatusPill>,
      notification: item.state === 'pending' ? 'None queued' : item.state === 'ready' ? (
        <EmailPreview project={item.project} email={item.email} />
      ) : (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <StatusPill tone={deliveryStatus[item.delivery].tone} className="whitespace-normal">{deliveryStatus[item.delivery].label}</StatusPill>
          {item.delivery === 'failed' && (
            <Button type="button" variant="outline" className="max-sm:px-2" disabled={busy !== null || unconfirmedRetries.includes(item.id)} aria-label={`Retry email for ${item.project}`} onClick={() => void runAction({ type: 'retry', caseId: item.id })}>
              {busy === item.id ? 'Queuing…' : 'Retry email'}
            </Button>
          )}
        </div>
      ),
    },
  }))

  return (
    <>
      <BackLink href={backHref}>Back to applications</BackLink>
      <PageHeader title={batch.title} description={`Intake ${batch.intakeClosed ? 'closed automatically' : 'closes automatically'} on ${cutoffFormat.format(new Date(batch.cutoffAt))} UTC.`}>
        <StatusPill tone={batch.intakeClosed ? 'neutral' : 'info'}>{batch.intakeClosed ? 'Intake closed' : 'Intake open'}</StatusPill>
      </PageHeader>
      <div ref={section} tabIndex={-1} role="region" aria-labelledby={sectionId}>
        <SectionCard className="max-sm:p-3">
          <h2 id={sectionId} className="text-lg">Batch decisions</h2>
          <p className="mb-5 mt-1 text-sm text-fg-muted">
            {batch.intakeClosed ? 'New applications enter the next quarter. Cases still in review stay in this batch.' : 'Release opens after the quarterly cutoff.'}
          </p>
          <div className="max-sm:[&_table]:table-fixed max-sm:[&_thead_th:last-child]:hidden max-sm:[&_tbody_td:last-child:not(:only-child)]:hidden">
            <DataTable id="grant-batch-release" columns={columns} rows={rows} noun={['application', 'applications']} empty="No applications in this batch." />
          </div>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-fg-muted">{ready ? `${resultCount} ready to release.` : hasReleased ? 'No further results ready to release.' : 'No results ready to release.'}</p>
            <Dialog open={confirmOpen} onOpenChange={changeConfirmation}>
              <DialogTrigger asChild>
                <Button type="button" disabled={!releaseEnabled || busy !== null}>Release {ready ? resultCount : 'results'}</Button>
              </DialogTrigger>
              <DialogContent showCloseButton={false} onCloseAutoFocus={(event) => {
                if (!releaseEnabled || previewChanged) {
                  event.preventDefault()
                  section.current?.focus()
                }
              }}>
                <DialogHeader>
                  <DialogTitle>Release {resultCount}?</DialogTitle>
                  <DialogDescription>This makes decisions visible in the Hub and queues the previewed emails.</DialogDescription>
                </DialogHeader>
                {previewChanged && <p role="alert" className="text-sm text-destructive">The results changed. Go back and review the updated preview.</p>}
                {feedback?.error && <p role="alert" className="text-sm text-destructive">{feedback.text}</p>}
                <DialogFooter>
                  <DialogClose asChild><Button type="button" variant="outline" disabled={busy !== null}>Cancel</Button></DialogClose>
                  <Button type="button" disabled={!releaseEnabled || previewChanged || busy !== null} onClick={() => {
                    if (confirmRevision !== null && !previewChanged) void runAction({ type: 'release', revision: confirmRevision })
                  }}>{busy === 'release' ? 'Releasing…' : 'Confirm release'}</Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
          {!confirmOpen && feedback && (
            <p role={feedback.error ? 'alert' : 'status'} className={`mt-3 text-sm ${feedback.error ? 'text-destructive' : 'text-fg-body'}`}>{feedback.text}</p>
          )}
        </SectionCard>
      </div>
    </>
  )
}
