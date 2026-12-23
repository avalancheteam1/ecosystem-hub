import { CopyButton } from '@/components/copy-button'
import { SectionCard } from '@/components/section-card'
import { StatusPill } from '@/components/status-pill'
import type { GrantCase } from '../_lib/queries'
import { grantExternalHref, grantUrlHasCredentials } from '../_lib/links'
import { formatUtc, formatDay as day } from '@/lib/dates'
import { grantXHref } from '../_lib/review'
import { Markdown } from '@/components/markdown'
import { canReviewGrantMilestoneDelivery, grantStatusLabels, OPEN_GRANT_STATUSES } from '../_lib/rules'
import { DeliveryReviewButtons, GrantMilestoneUpdateButton } from './case-actions'

const milestoneLabels = { PENDING: 'Awaiting delivery', SUBMITTED: 'Delivered, in review', VERIFIED: 'Verified', RETURNED: 'Changes requested' }
// Calendar days (YYYY-MM-DD) are zone-less: format them in UTC so every viewer sees the same day.

function MilestoneStatus({ status }: { status: keyof typeof milestoneLabels }) {
  return <StatusPill tone={status === 'VERIFIED' ? 'success' : status === 'RETURNED' ? 'warning' : status === 'SUBMITTED' ? 'info' : 'neutral'}>{milestoneLabels[status]}</StatusPill>
}

function LinkValue({ value, label, x = false, allowHandle = false }: { value: string; label: string; x?: boolean; allowHandle?: boolean }) {
  const href = x ? grantXHref(value) : grantExternalHref(value)
  if (!href) return !value ? '-' : allowHandle && !grantUrlHasCredentials(value) ? value : 'Link unavailable'
  const text = x ? href : value
  return (
    <span className="flex items-start gap-1 leading-6">
      <a href={href} className="min-w-0 wrap-anywhere underline underline-offset-4" target="_blank" rel="noopener noreferrer nofollow">{text}</a>
      <CopyButton size="icon" className="-my-2.5" value={text} label={`Copy ${label}`} />
    </span>
  )
}

const optionalAnswers = new Set(['demoInstructions', 'expectedOutcome', 'fit', 'traction', 'telegram', 'extraUrl'])
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })

const caseFields = [
  ['requestedAmount', 'Requested amount (USD)'],
  ['fundingUse', 'Use of funding', 'markdown'],
  ['fit', 'Why this project is a good fit', 'markdown'],
  ['demoUrl', 'Working demo', 'link'],
  ['demoInstructions', 'How to try the demo', 'markdown'],
  ['expectedOutcome', 'Expected outcome', 'markdown'],
  ['traction', 'Current usage or traction', 'markdown'],
  ['xContact', 'X contact', 'x'],
  ['telegram', 'Telegram', 'link'],
  ['extraUrl', 'Additional link', 'link'],
] as const

function GrantTime({ date }: { date: Date }) {
  return <time className="text-sm text-fg-muted" dateTime={date.toISOString()}>{formatUtc(date)}</time>
}

function InternalNote({ text }: { text: string }) {
  return <p className="mt-2 whitespace-pre-wrap break-words rounded-lg border border-dashed border-line p-3 text-sm text-fg-body"><span className="text-fg-muted">Internal note: </span>{text}</p>
}

/** `decisionReviewers` / `decisionNotes` are staff-only: pass them only on staff pages. */
export function GrantDecisionHistory({ grant, decisionReviewers, decisionNotes }: { grant: GrantCase; decisionReviewers?: Record<string, string>; decisionNotes?: Record<string, string> }) {
  if (!grant.decisions.length) return null
  return (
    <SectionCard title="Decisions">
      <ol className="space-y-4">
        {grant.decisions.map((decision) => (
          <li key={decision.id} className="rounded-lg border border-line p-4">
            <p className="flex flex-wrap items-center gap-2 font-medium text-fg-heading">
              {grantStatusLabels[decision.outcome]}
              {decision.state === 'HELD' && <StatusPill tone="warning">Not released</StatusPill>}
              {decision.state === 'DISCARDED' && <StatusPill>Discarded, never shown to the applicant</StatusPill>}
            </p>
            <div className="flex flex-wrap gap-x-3 gap-y-1">
              <GrantTime date={decision.createdAt} />
              {decision.releasedAt && <span className="text-sm text-fg-muted">Released <GrantTime date={decision.releasedAt} /></span>}
              {decisionReviewers && <span className="text-sm text-fg-muted">{decisionReviewers[decision.id] ? `Reviewed by ${decisionReviewers[decision.id]}` : 'Reviewer unavailable'}</span>}
            </div>
            <p className="mt-2 whitespace-pre-wrap break-words text-fg-body">{decision.note}</p>
            {decisionNotes?.[decision.id] && <InternalNote text={decisionNotes[decision.id]} />}
          </li>
        ))}
      </ol>
    </SectionCard>
  )
}

export function GrantCaseDetails({ grant, staff = false, canAct, deliveryReviewers, deliveryNotes }: {
  grant: GrantCase; staff?: boolean; canAct: boolean; deliveryReviewers?: Record<string, string>; deliveryNotes?: Record<string, string>
}) {
  const hidden = staff && (grant.status === 'CHANGES_REQUESTED' || grant.status === 'WITHDRAWN')
  const open = (OPEN_GRANT_STATUSES as readonly string[]).includes(grant.status)
  return (
    <>
      {hidden ? (
        <SectionCard title="Application details">
          <p className="text-fg-muted">{grant.status === 'WITHDRAWN' ? 'The applicant withdrew this application.' : 'The applicant can revise and resubmit this application.'}</p>
        </SectionCard>
      ) : (
        <>
          <SectionCard title="Application details" className="@container">
            <dl className="grid gap-x-6 gap-y-4 @sm:grid-cols-2 @2xl:grid-cols-3">
              {caseFields.map(([key, title, link]) => (grant.answers[key] || !optionalAnswers.has(key)) && (key !== 'fit' || !grant.answers.expectedOutcome) && (
                <div key={key} className="min-w-0">
                  <dt className="text-sm text-fg-muted">{title}</dt>
                  <dd className="mt-1 whitespace-pre-wrap break-words leading-6 text-fg-body">{link === 'markdown' ? <Markdown className="text-fg-body">{grant.answers[key]}</Markdown> : link ? <LinkValue value={grant.answers[key]} label={title} x={link === 'x'} allowHandle={key === 'telegram'} /> : grant.answers[key] || '-'}</dd>
                </div>
              ))}
            </dl>
          </SectionCard>
          {grant.milestones.length > 0 && (
            <SectionCard title="Milestones" description={grant.status === 'APPROVED' ? 'The team marks funded milestones done on the project, with a delivery link; the latest link is reviewed here.' : undefined}>
              <ol className="space-y-4">
                {grant.milestones.map((milestone, index) => {
                  const latest = milestone.evidence[0]
                  const reviewsDelivery = canReviewGrantMilestoneDelivery(milestone.fundingRequested)
                  return (
                    <li key={milestone.id} className="rounded-lg border border-line p-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <h3 className="text-base">{index + 1}. {milestone.title}</h3>
                        <div className="flex flex-wrap items-center gap-2">
                          {reviewsDelivery && grant.status === 'APPROVED' && <MilestoneStatus status={milestone.state} />}
                          {reviewsDelivery && !staff && canAct && milestone.live && open && <GrantMilestoneUpdateButton projectId={grant.projectId} milestone={milestone.live} delivered={milestone.evidence.length > 0} />}
                        </div>
                      </div>
                      {!reviewsDelivery && <p className="mt-1 text-sm text-fg-muted">{milestone.live?.status === 'done' ? 'Completed · evidence only' : 'No funding requested'}</p>}
                      {milestone.requestedAmountCents !== null && (
                        <p className="mt-1 text-sm text-fg-body">Requested funding: {usd.format(milestone.requestedAmountCents / 100)}</p>
                      )}
                      {milestone.targetDate && <p className="meta mt-1">Target {day(milestone.targetDate)}</p>}
                      {milestone.description && <Markdown className="mt-2 text-fg-muted">{milestone.description}</Markdown>}
                      {milestone.deliverable && <div className="mt-2"><p className="text-sm text-fg-heading">{milestone.fundingRequested === null ? 'Deliverable' : 'Deliverable and how we’ll verify it'}</p><Markdown className="text-fg-body">{milestone.deliverable}</Markdown></div>}
                      {milestone.changed && grant.status !== 'DRAFT' && (
                        <p className="mt-2 text-sm text-fg-muted">Edited on the project since it was submitted. The terms above are the submitted ones.</p>
                      )}
                      {milestone.evidence.length > 0 && (
                        <ol aria-label={reviewsDelivery ? 'Delivery links' : 'Evidence links'} className="mt-4 space-y-3 border-t border-line pt-4">
                          {milestone.evidence.map((evidence) => (
                            <li key={evidence.id} className="space-y-2 border-l border-line pl-3 text-sm">
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                                <span className="font-medium text-fg-heading">Delivered</span>
                                <GrantTime date={evidence.createdAt} />
                              </div>
                              <LinkValue value={evidence.url} label="delivery link" />
                              {evidence.note && <Markdown className="text-fg-body">{evidence.note}</Markdown>}
                              {milestone.deliveries.filter((d) => d.evidenceId === evidence.id).map((delivery) => (
                                <div key={delivery.id} className="space-y-2 rounded-lg bg-surface-2 p-3">
                                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                                    <span className="font-medium text-fg-heading">Reviewer feedback</span>
                                    <MilestoneStatus status={delivery.status} />
                                    <GrantTime date={delivery.createdAt} />
                                    {staff && deliveryReviewers && <span className="text-fg-muted">{deliveryReviewers[delivery.id] ? `Reviewed by ${deliveryReviewers[delivery.id]}` : 'Reviewer unavailable'}</span>}
                                  </div>
                                  <p className="whitespace-pre-wrap break-words text-fg-body">{delivery.note}</p>
                                  {staff && deliveryNotes?.[delivery.id] && <InternalNote text={deliveryNotes[delivery.id]} />}
                                </div>
                              ))}
                            </li>
                          ))}
                        </ol>
                      )}
                      {reviewsDelivery && !staff && canAct && grant.status === 'APPROVED' && (milestone.state === 'PENDING' || milestone.state === 'RETURNED') && (
                        <p className="mt-4 text-sm text-fg-muted">
                          {milestone.state === 'RETURNED' ? 'Use Update to add a newer delivery link.' : 'When it’s done, use Update to set it to Done and add the delivery link.'} It then comes back here for review.
                        </p>
                      )}
                      {reviewsDelivery && staff && canAct && grant.status === 'APPROVED' && milestone.state === 'SUBMITTED' && latest && (
                        <div className="mt-4 border-t border-line pt-4">
                          <DeliveryReviewButtons key={latest.id} id={grant.id} milestoneId={milestone.id} evidenceId={latest.id} position={index + 1} />
                        </div>
                      )}
                    </li>
                  )
                })}
              </ol>
            </SectionCard>
          )}
        </>
      )}
    </>
  )
}
