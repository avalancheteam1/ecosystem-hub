import { SectionCard } from '@/components/section-card'
import { StatusPill } from '@/components/status-pill'
import { formatUtc } from '@/lib/dates'
import { getGrantImpact, type GrantImpact } from '../_lib/impact-queries'
import { canSubmitImpact, IMPACT_CHECKPOINTS, impactDueAt } from '../_lib/impact'
import { grantExternalHref } from '../_lib/links'
import { ImpactReviewForm, ImpactSetupForm, ImpactSubmissionForm } from './impact-forms'
import { ImpactTabs } from './impact-tabs'

type Submission = GrantImpact['submissions'][number]
type Measure = NonNullable<GrantImpact['measure']>

function MeasureSummary({ measure }: { measure: Measure }) {
  return <div className="space-y-1 rounded-lg border border-line p-3 text-sm text-fg-body">
    <h3 className="text-fg-heading">{measure.title}</h3>
    <p className="whitespace-pre-wrap break-words">{measure.definition}</p>
    <p className="break-words text-fg-muted">Measurement window · {measure.window}</p>
    <p className="break-words text-fg-muted">Baseline · {measure.baseline}</p>
    <p className="break-words text-fg-muted">Baseline source · {measure.baselineSource}</p>
    {measure.target90 && <p className="break-words text-fg-muted">Day 90 target · {measure.target90}</p>}
    {measure.target180 && <p className="break-words text-fg-muted">Day 180 target · {measure.target180}</p>}
  </div>
}

function ImpactResponse({ submission }: { submission: Submission }) {
  const href = grantExternalHref(submission.evidenceUrl)
  return <div className="space-y-1 text-sm text-fg-body">
    <p className="break-words text-fg-heading">
      {submission.value === null ? 'Too early to measure' : <>{submission.value}{submission.measure.unit && ` ${submission.measure.unit}`}</>}
      {' · '}{submission.measure.title} (version {submission.measure.revision})
    </p>
    <p className="text-fg-muted">{submission.fromDate} to {submission.throughDate}</p>
    {href && <p><a className="underline underline-offset-4" href={href} target="_blank" rel="noopener noreferrer">Open evidence</a></p>}
    <p className="whitespace-pre-wrap break-words">{submission.note}</p>
    {submission.review?.message && <p className="whitespace-pre-wrap break-words"><strong>Note from team1</strong> · {submission.review.message}</p>}
    {submission.review && 'nextAction' in submission.review && typeof submission.review.nextAction === 'string' && submission.review.nextAction &&
      <p className="whitespace-pre-wrap break-words"><strong>team1 follow-up</strong> · {submission.review.nextAction}</p>}
  </div>
}

export async function GrantImpactCase({ grantId, scope, staff = false, canWrite = false }: {
  grantId: string
  scope: string
  staff?: boolean
  canWrite?: boolean
}) {
  // Callers have already verified case access. Only independent reviewers receive draft measures and private notes.
  const { measure, setup, acceptedAt, submissions, ownerName } = await getGrantImpact(grantId, staff && canWrite)
  const latest = setup[0]
  const now = new Date()
  const checkpoints = IMPACT_CHECKPOINTS.map((checkpoint) => {
    const due = acceptedAt && impactDueAt(acceptedAt, checkpoint.day)
    const responses = submissions.filter((response) => response.day === checkpoint.day)
    return { ...checkpoint, due, responses, latest: responses[0], open: !!due && now >= due }
  })
  const initialDay = (staff ? checkpoints.find((item) => item.latest && !item.latest.review) : undefined)?.day
    ?? checkpoints.find((item) => item.latest?.review?.outcome !== 'VERIFIED')?.day
    ?? 180

  return <div className="space-y-5">
    {staff && canWrite && (
      <SectionCard title="Agree on what to measure" description="Choose one outcome tied to what this grant funds. Review it with the grantee before confirming.">
        {latest && <p className="mb-3 text-sm text-fg-muted">{latest.confirmedAt ? `Version ${latest.revision} confirmed` : `Version ${latest.revision} draft`}{ownerName && ` · Grant owner: ${ownerName}`}</p>}
        {latest?.confirmedAt ? (
          <details className="rounded-lg border border-line p-3">
            <summary className="min-h-11 cursor-pointer py-2 text-sm">Revise the agreed measure</summary>
            <ImpactSetupForm key={latest.updatedAt.toISOString()} grantId={grantId} scope={scope} latest={{ ...latest, changeReason: undefined }} />
          </details>
        ) : <ImpactSetupForm key={latest?.updatedAt.toISOString()} grantId={grantId} scope={scope} latest={latest} />}
        {measure && setup.some((item) => item.confirmedAt && item.id !== measure.id) && (
          <details className="mt-3 rounded-lg border border-line p-3">
            <summary className="min-h-11 cursor-pointer py-2 text-sm">Measure history</summary>
            <div className="space-y-3">
              {setup.filter((item) => item.confirmedAt).map((prior) => <div key={prior.id}>
                <p className="mb-1 text-sm text-fg-muted">Version {prior.revision} {prior.changeReason && `· ${prior.changeReason}`}</p>
                <MeasureSummary measure={prior} />
              </div>)}
            </div>
          </details>
        )}
      </SectionCard>
    )}
    <SectionCard title="How’s your project going?" description="Three short check-ins on how the project is going. The dates are a guide, so an earlier or later update is fine.">
      {!measure ? <p className="text-sm text-fg-muted">The check-ins will appear once team1 confirms the agreed measure.</p> : <>
        <MeasureSummary measure={measure} />
        {staff && checkpoints.every(({ latest }) => latest?.review?.outcome === 'VERIFIED') &&
          <p className="mt-3 text-sm text-fg-body">All impact check-ins have been reviewed.</p>}
        <div className="mt-4"><ImpactTabs initialDay={initialDay} panels={{
          30: panel(checkpoints[0]), 90: panel(checkpoints[1]), 180: panel(checkpoints[2]),
        }} /></div>
      </>}
    </SectionCard>
  </div>

  function panel(checkpoint: (typeof checkpoints)[number]) {
    const response = checkpoint.latest
    const outcome = response?.review?.outcome
    const status = outcome === 'VERIFIED' ? 'Reviewed' : outcome === 'CLARIFICATION' ? 'Needs clarification' : response ? 'Submitted' : checkpoint.open ? 'Awaiting update' : 'Upcoming'
    const allowSubmission = !staff && canWrite && measure &&
      canSubmitImpact(response ? outcome ?? null : undefined)
    return <article className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="text-fg-heading">{checkpoint.title}</h3>
        <StatusPill tone={outcome === 'VERIFIED' ? 'success' : 'neutral'}>{status}</StatusPill>
      </div>
      <p className="text-sm text-fg-muted">{checkpoint.prompt}</p>
      <p className="text-sm text-fg-muted">{checkpoint.due
        ? <>Suggested date · <time dateTime={checkpoint.due.toISOString()}>{formatUtc(checkpoint.due)}</time></>
        : 'The suggested date is set once the final funded milestone is verified.'}</p>
      {response && <ImpactResponse submission={response} />}
      {checkpoint.responses.length > 1 && <details className="rounded-lg border border-line p-3">
        <summary className="min-h-11 cursor-pointer py-2 text-sm">Earlier updates</summary>
        <div className="space-y-3">{checkpoint.responses.slice(1).map((item) => <ImpactResponse key={item.id} submission={item} />)}</div>
      </details>}
      {allowSubmission && <ImpactSubmissionForm grantId={grantId} measure={measure} day={checkpoint.day} previousId={response?.id ?? null} />}
      {staff && canWrite && response && !response.review && <ImpactReviewForm grantId={grantId} submissionId={response.id} />}
    </article>
  }
}
