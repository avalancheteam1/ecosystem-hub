'use client'

import { useId, useRef, useState } from 'react'
import { toast } from 'sonner'
import { BackLink } from '@/components/back-link'
import { DataTable, type DataTableColumn } from '@/components/data-table'
import { PageHeader } from '@/components/layout/page-header'
import { SectionCard } from '@/components/section-card'
import { StatusPill } from '@/components/status-pill'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { formatUtc } from '@/lib/dates'
import { canReleaseGrantBatch, canRetryGrantEmail } from '../_lib/batch-release-rules'

type Outcome = 'approved' | 'rejected'
type Delivery = 'queued' | 'accepted' | 'failed' | 'unknown'

type BatchCase = { id: string; project: string } & (
  | { state: 'pending' }
  | { state: 'ready'; outcome: Outcome }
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
type EmailPreviewResult = { ok: true; data: { to: string; subject: string; text: string } } | { ok: false; error: string }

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

function EmailPreview({ project, loadEmail }: { project: string; loadEmail: () => Promise<EmailPreviewResult> }) {
  const [preview, setPreview] = useState<EmailPreviewResult | null>(null)
  const request = useRef(0)

  async function load() {
    const requestId = ++request.current
    setPreview(null)
    let result: EmailPreviewResult
    try {
      result = await loadEmail()
    } catch {
      result = { ok: false, error: 'Couldn’t load the email preview. Try again.' }
    }
    if (requestId === request.current) setPreview(result)
  }

  return (
    <Dialog onOpenChange={(open) => {
      if (open) void load()
      else {
        request.current += 1
        setPreview(null)
      }
    }}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" className="max-sm:px-2" aria-label={`Preview email for ${project}`}>Preview email</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Email to {project}</DialogTitle>
          <DialogDescription>Message queued when this result is released.</DialogDescription>
        </DialogHeader>
        {preview === null ? (
          <p role="status" className="text-sm text-fg-muted">Loading email preview…</p>
        ) : preview.ok ? (
          <>
            <dl className="space-y-3 break-words text-sm">
              <div><dt className="font-medium text-fg-heading">To</dt><dd className="text-fg-body">{preview.data.to}</dd></div>
              <div><dt className="font-medium text-fg-heading">Subject</dt><dd className="text-fg-body">{preview.data.subject}</dd></div>
            </dl>
            <p className="whitespace-pre-wrap break-words rounded-lg border border-line p-4 text-sm text-fg-body">{preview.data.text}</p>
          </>
        ) : (
          <div className="space-y-3">
            <p role="alert" className="text-sm text-destructive">{preview.error}</p>
            <Button type="button" variant="outline" onClick={() => void load()}>Try again</Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

/** The caller supplies the staff view and refreshes it after a release, stale preview or retry. */
export function GrantBatchRelease({ batch, backHref, previewEmailAction, releaseAction, retryAction }: {
  batch: GrantBatchReleaseView
  backHref: string
  // The server checks coordinator and case access and returns only the selected message.
  previewEmailAction: (caseId: string, previewRevision: string) => Promise<EmailPreviewResult>
  releaseAction: (previewRevision: string) => Promise<ActionResult>
  retryAction: (caseId: string) => Promise<ActionResult>
}) {
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [blockedRevision, setBlockedRevision] = useState<string | null>(null)
  const [unconfirmedRetries, setUnconfirmedRetries] = useState<string[]>([])
  const [confirmRevision, setConfirmRevision] = useState<string | null>(null)
  const [recoveryMessage, setRecoveryMessage] = useState<string | null>(null)
  const inFlight = useRef(false)
  const section = useRef<HTMLDivElement>(null)
  const sectionId = useId()
  const ready = batch.cases.filter((item) => item.state === 'ready').length
  const hasReleased = batch.cases.some((item) => item.state === 'released')
  const releaseEnabled = canReleaseGrantBatch({ intakeClosed: batch.intakeClosed, ready, previewRevision: batch.previewRevision, blockedRevision })
  const previewChanged = confirmOpen && confirmRevision !== batch.previewRevision
  const resultCount = `${ready} ${ready === 1 ? 'result' : 'results'}`

  function changeConfirmation(open: boolean) {
    if (inFlight.current) return
    setConfirmOpen(open)
    if (open) {
      setRecoveryMessage(null)
      setConfirmRevision(batch.previewRevision)
    }
  }

  async function runAction(operation: { type: 'release'; revision: string } | { type: 'retry'; caseId: string }) {
    if (inFlight.current) return
    const releasing = operation.type === 'release'
    inFlight.current = true
    setBusy(releasing ? 'release' : operation.caseId)
    try {
      const result = releasing ? await releaseAction(operation.revision) : await retryAction(operation.caseId)
      if (releasing && (result.ok || result.stale)) {
        setBlockedRevision(operation.revision)
        setConfirmOpen(false)
      }
      if (!result.ok) {
        if (releasing && result.stale) setRecoveryMessage(result.error)
        else toast.error(result.error)
      } else {
        toast.success(releasing ? 'Results are visible in the Hub. Emails are queued.' : 'Email retry queued.')
      }
    } catch {
      // A disconnected request may have been accepted. Require a fresh release preview.
      if (releasing) {
        setBlockedRevision(operation.revision)
        setConfirmOpen(false)
      } else {
        setUnconfirmedRetries((ids) => [...ids, operation.caseId])
      }
      setRecoveryMessage('Couldn’t confirm the request. Refresh this page to check its status.')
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
        <EmailPreview key={batch.previewRevision} project={item.project} loadEmail={() => previewEmailAction(item.id, batch.previewRevision)} />
      ) : (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <StatusPill tone={deliveryStatus[item.delivery].tone} className="whitespace-normal">{deliveryStatus[item.delivery].label}</StatusPill>
          {item.delivery === 'failed' && (
            <Button type="button" variant="outline" className="max-sm:px-2" disabled={!canRetryGrantEmail(item.id, busy, unconfirmedRetries)} aria-label={`Retry email for ${item.project}`} onClick={() => void runAction({ type: 'retry', caseId: item.id })}>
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
      <PageHeader title={batch.title} description={`Intake ${batch.intakeClosed ? 'closed automatically' : 'closes automatically'} on ${formatUtc(new Date(batch.cutoffAt))}.`}>
        <StatusPill tone={batch.intakeClosed ? 'neutral' : 'info'}>{batch.intakeClosed ? 'Intake closed' : 'Intake open'}</StatusPill>
      </PageHeader>
      <div ref={section} tabIndex={-1} role="region" aria-labelledby={sectionId}>
        <SectionCard className="max-sm:p-3">
          <h2 id={sectionId} className="text-lg">Batch decisions</h2>
          <p className="mb-5 mt-1 text-sm text-fg-muted">
            {batch.intakeClosed ? 'New applications enter the next quarter. Cases still in review stay in this batch.' : 'Release opens after the quarterly cutoff.'}
          </p>
          {/* This table has no column menu. Collapse DataTable's empty trailing cells on phones. */}
          <div className="max-sm:[&_table]:table-fixed max-sm:[&_thead_th:last-child:empty]:hidden max-sm:[&_tbody_td:last-child:not(:only-child):empty]:hidden">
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
                <DialogFooter>
                  <DialogClose asChild><Button type="button" variant="outline" disabled={busy !== null}>Cancel</Button></DialogClose>
                  <Button type="button" disabled={!releaseEnabled || previewChanged || busy !== null} onClick={() => {
                    if (confirmRevision !== null && !previewChanged) void runAction({ type: 'release', revision: confirmRevision })
                  }}>{busy === 'release' ? 'Releasing…' : 'Confirm release'}</Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
          {!confirmOpen && recoveryMessage && <p role="alert" className="mt-3 text-sm text-destructive">{recoveryMessage}</p>}
        </SectionCard>
      </div>
    </>
  )
}
