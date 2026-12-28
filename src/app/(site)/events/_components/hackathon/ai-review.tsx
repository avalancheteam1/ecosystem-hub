import { StatusPill } from '@/components/status-pill'
import { sources } from '../../_lib/hackathons/ai-assessment'
import type { readReviews, ReviewEntry } from '../../_lib/hackathons/ai-review'
import { RequestAssessment } from './request-assessment'

type Reviews = NonNullable<Awaited<ReturnType<typeof readReviews>>>

export function EvidenceNotes({ entry }: { entry: ReviewEntry }) {
  return (
    <dl className="space-y-4 text-sm">
      {entry.notes.map((note) => (
        <div key={note.criterion}>
          <dt className="flex flex-wrap items-center gap-2 font-medium">
            {note.name}
            <StatusPill tone={note.present ? 'success' : 'warning'}>
              {note.present === null ? 'Needs verification' : note.present ? 'Provided' : 'Missing'}
            </StatusPill>
          </dt>
          <dd className="mt-1 wrap-anywhere text-fg-muted">{note.question}</dd>
          <dd className="mt-1 text-xs text-fg-muted">Evidence · {sources[note.source]}</dd>
        </div>
      ))}
    </dl>
  )
}

export function ReviewStatus({ entry, reviews }: { entry: ReviewEntry; reviews: Reviews }) {
  const review = entry.deep ?? entry.quick
  if (!review && reviews.screenLimitReached) return <StatusPill tone="warning">Screen limit reached</StatusPill>
  if (review?.status === 'failed') return <StatusPill tone="warning">Assessment failed</StatusPill>
  if (review?.status !== 'ready') return <StatusPill>{entry.deep ? 'Assessment pending' : 'Screen pending'}</StatusPill>
  if (entry.notes.some((n) => n.present === false)) return <StatusPill tone="warning">Needs evidence</StatusPill>
  return <StatusPill tone="success">{entry.deep ? 'Assessment complete' : 'Quick screen complete'}</StatusPill>
}

export function AiReview({ hackathonId, reviews, entry }: { hackathonId: string; reviews: Reviews; entry: ReviewEntry }) {
  const complete = entry.deep?.status === 'ready'
  return (
    <section className="space-y-4 rounded-xl border border-line bg-surface-1 p-4" aria-label="AI evidence check">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg">{complete ? 'Deeper AI assessment' : 'AI evidence check'}</h3>
        <ReviewStatus entry={entry} reviews={reviews} />
      </div>
      <p className="text-sm text-fg-muted">{reviews.stage} · Version {entry.version} · AI checks for evidence presence only. Verify the work yourself.</p>
      <EvidenceNotes entry={entry} />
      {(!entry.quick || [entry.quick, entry.deep].some((r) => r && ['queued', 'running'].includes(r.status))) &&
        (entry.quick || !reviews.screenLimitReached) && <p className="text-sm">Refresh this page to check for results.</p>}
      <div className="flex flex-wrap items-center gap-3">
        {((entry.quick?.status === 'ready' && (!entry.deep || entry.deep.status === 'failed') && reviews.used < reviews.limit) ||
          (entry.quick?.status === 'failed' && !reviews.screenLimitReached)) &&
          <RequestAssessment hackathonId={hackathonId} entryId={entry.entryId} fingerprint={entry.fingerprint} retry={!!entry.deep} retryScreen={entry.quick?.status === 'failed'} />}
        <span className="text-sm text-fg-muted">{reviews.used} of {reviews.limit} deeper assessments used</span>
      </div>
    </section>
  )
}
