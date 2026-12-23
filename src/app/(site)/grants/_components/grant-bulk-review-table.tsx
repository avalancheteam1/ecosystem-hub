'use client'

import Link from 'next/link'
import { useId, useRef, useState, type ComponentProps, type FormEvent } from 'react'
import { DataTable, type DataTableRow } from '@/components/data-table'
import { Field } from '@/components/field'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'

type BulkReviewRow = DataTableRow & {
  bulkReview?: { submittedAt: string; href: string; projectName: string }
}

type BulkCase = NonNullable<BulkReviewRow['bulkReview']> & { id: string }
type BulkOutcome = { id: string; status: 'recorded' } | { id: string; status: 'skipped'; reason: string }
/** A retry can follow a committed write. The action must skip decided or stale submissions without writing again. */
type BulkRejectAction = (input: { cases: { id: string; submittedAt: string }[]; note: string }) => Promise<
  { ok: true; data: BulkOutcome[] } | { ok: false; error: string }
>

type Props = Omit<ComponentProps<typeof DataTable>, 'rows' | 'selection'> & {
  rows: BulkReviewRow[]
  batchLabel?: string
  rejectAction: BulkRejectAction
}

const NOTE_LIMIT = 2000

/** Key this component by the queue filters and page. The caller supplies eligible rows and the release-aware action. */
export function GrantBulkReviewTable({ rows, batchLabel, rejectAction, ...table }: Props) {
  const noteId = useId()
  const tableRegion = useRef<HTMLDivElement>(null)
  const reviewTrigger = useRef<HTMLButtonElement>(null)
  const resultHeading = useRef<HTMLHeadingElement>(null)
  const submitting = useRef(false)
  const returnToTable = useRef(false)
  const [review, setReview] = useState<{ cases: BulkCase[]; clear: () => void } | null>(null)
  const [note, setNote] = useState('')
  const [pending, setPending] = useState(false)
  const [unconfirmed, setUnconfirmed] = useState(false)
  const [error, setError] = useState('')
  const [results, setResults] = useState<BulkOutcome[] | null>(null)
  const eligible = new Map(rows.flatMap(({ id, bulkReview }) => bulkReview ? [[id, { id, ...bulkReview }] as const] : []))
  const picked = review?.cases ?? []
  const recorded = results?.filter((result) => result.status === 'recorded').length ?? 0

  function openReview(ids: string[], clear: () => void) {
    const cases = ids.flatMap((id) => {
      const row = eligible.get(id)
      return row ? [row] : []
    })
    if (!cases.length) return
    returnToTable.current = false
    setNote('')
    setError('')
    setUnconfirmed(false)
    setResults(null)
    setReview({ cases, clear })
  }

  function closeReview(open: boolean) {
    if (open || submitting.current) return
    if (results) {
      returnToTable.current = true
      review?.clear()
    }
    setReview(null)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const text = note.trim()
    if (!review || results || submitting.current || !text || text.length > NOTE_LIMIT) return
    submitting.current = true
    setPending(true)
    setError('')
    try {
      const response = await rejectAction({ cases: picked.map(({ id, submittedAt }) => ({ id, submittedAt })), note: text })
      if (response.ok) setResults(response.data)
      else setError(response.error)
    } catch {
      setUnconfirmed(true)
      setError('We couldn’t confirm the result. Retry with the same cases and note.')
    } finally {
      submitting.current = false
      setPending(false)
    }
  }

  return (
    <Dialog open={review !== null} onOpenChange={closeReview}>
      <div ref={tableRegion} role="region" aria-label="Grant applications" tabIndex={-1}>
        <DataTable
          {...table}
          rows={rows.map((row) => ({ ...row, selectable: eligible.has(row.id) }))}
          selection={eligible.size === 0 ? undefined : { actions: (ids, clear) => (
            <DialogTrigger asChild>
              <Button ref={reviewTrigger} type="button" variant="outline" onClick={() => openReview(ids, clear)}>Review rejection</Button>
            </DialogTrigger>
          ) }}
        />
      </div>
      <DialogContent
        className="max-h-[90dvh] overflow-y-auto"
        showCloseButton={false}
        onCloseAutoFocus={(event) => {
          if (returnToTable.current || !reviewTrigger.current) {
            event.preventDefault()
            tableRegion.current?.focus()
          }
        }}
      >
        {results ? (
          <>
            <DialogHeader>
              <DialogTitle ref={(heading) => {
                if (heading && resultHeading.current !== heading) heading.focus()
                resultHeading.current = heading
              }} tabIndex={-1}>Decision results</DialogTitle>
              <DialogDescription>{recorded} recorded, {results.length - recorded} skipped</DialogDescription>
            </DialogHeader>
            <ul className="divide-y divide-line rounded-lg border border-line">
              {results.map((result) => {
                const item = picked.find(({ id }) => id === result.id)
                return (
                  <li key={result.id} className="space-y-1 px-3 py-2 text-sm">
                    {item && <Link href={item.href} className="text-fg-heading underline-offset-2 hover:underline">{item.projectName}</Link>}
                    <p className="text-fg-muted">{result.status === 'recorded' ? 'Rejection recorded' : `Skipped · ${result.reason}`}</p>
                  </li>
                )
              })}
            </ul>
            <DialogFooter>
              <DialogClose asChild><Button type="button" variant="outline">Back to queue</Button></DialogClose>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Reject {picked.length} {picked.length === 1 ? 'application' : 'applications'}</DialogTitle>
              <DialogDescription>
                {batchLabel && <>{batchLabel} · </>}Review the selected cases and the note applicants will see when results are released.
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={submit} className="space-y-4" aria-busy={pending}>
              <ul className="max-h-40 divide-y divide-line overflow-y-auto rounded-lg border border-line">
                {picked.map(({ id, projectName }) => <li key={id} className="px-3 py-2 text-sm">{projectName}</li>)}
              </ul>
              <Field id={noteId} label="Note to applicants" required>
                <Textarea id={noteId} value={note} onChange={(event) => setNote(event.target.value)} rows={4} maxLength={NOTE_LIMIT} required disabled={pending} readOnly={unconfirmed} />
              </Field>
              {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
              <DialogFooter>
                <DialogClose asChild><Button type="button" variant="outline" disabled={pending}>Cancel</Button></DialogClose>
                <Button type="submit" variant="destructive" disabled={pending || !note.trim()}>{pending ? 'Recording…' : unconfirmed ? 'Retry rejection' : `Reject ${picked.length}`}</Button>
              </DialogFooter>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
