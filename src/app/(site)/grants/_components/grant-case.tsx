import { CopyButton } from '@/components/copy-button'
import { SectionCard } from '@/components/section-card'
import { StatusPill } from '@/components/status-pill'
import type { GrantCase } from '../_lib/queries'
import { grantExternalHref, grantUrlHasCredentials } from '../_lib/links'
import { formatUtc } from '@/lib/dates'
import { grantXHref } from '../_lib/review'
import { canSubmitDelivery, grantStatusLabels } from '../_lib/rules'
import { DeliveryReviewButtons, SubmitDeliveryForm } from './case-actions'

const milestoneLabels = { PENDING: 'Awaiting evidence', SUBMITTED: 'Evidence submitted', VERIFIED: 'Verified', RETURNED: 'Changes requested' }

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

const caseFields = [
  ['requestedAmount', 'Requested amount (USD)'],
  ['fundingUse', 'Use of funding'],
  ['fit', 'Why this project is a good fit'],
  ['demoUrl', 'Working demo', 'link'],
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
            <p className="font-medium text-fg-heading">{grantStatusLabels[decision.outcome]}</p>
            <div className="flex flex-wrap gap-x-3 gap-y-1">
              <GrantTime date={decision.createdAt} />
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
              {caseFields.map(([key, title, link]) => (grant.answers[key] || key !== 'telegram' && key !== 'extraUrl') && (
                <div key={key} className="min-w-0">
                  <dt className="text-sm text-fg-muted">{title}</dt>
                  <dd className="mt-1 whitespace-pre-wrap break-words leading-6 text-fg-body">{link ? <LinkValue value={grant.answers[key]} label={title} x={link === 'x'} allowHandle={key === 'telegram'} /> : grant.answers[key] || '-'}</dd>
                </div>
              ))}
            </dl>
          </SectionCard>
          {grant.milestones.length > 0 && (
            <SectionCard title="Milestones">
              <ol className="space-y-4">
                {grant.milestones.map((milestone, index) => {
                  const recent = milestone.deliveries[0]
                  return (
                    <li key={milestone.id} className="rounded-lg border border-line p-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <h3 className="text-base">{index + 1}. {milestone.title}</h3>
                        {grant.status === 'APPROVED' && <MilestoneStatus status={milestone.status} />}
                      </div>
                      <p className="mt-2 whitespace-pre-wrap break-words text-fg-body">{milestone.description}</p>
                      {milestone.deliveries.length > 0 && (
                        <ol aria-label="Evidence history" className="mt-4 space-y-3 border-t border-line pt-4">
                          {[...milestone.deliveries].reverse().map((delivery, position) => (
                            <li key={delivery.id} className="space-y-2 border-l border-line pl-3 text-sm">
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                                <span className="font-medium text-fg-heading">Evidence attempt {position + 1} submitted</span>
                                <GrantTime date={delivery.createdAt} />
                              </div>
                              <LinkValue value={delivery.evidence} label={`evidence attempt ${position + 1}`} />
                              {(delivery.reviewedAt || delivery.note) && (
                                <div className="space-y-2 rounded-lg bg-surface-2 p-3">
                                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                                    <span className="font-medium text-fg-heading">Reviewer feedback</span>
                                    <MilestoneStatus status={delivery.status} />
                                    {delivery.reviewedAt && <GrantTime date={delivery.reviewedAt} />}
                                    {staff && deliveryReviewers && <span className="text-fg-muted">{deliveryReviewers[delivery.id] ? `Reviewed by ${deliveryReviewers[delivery.id]}` : 'Reviewer unavailable'}</span>}
                                  </div>
                                  {delivery.note && <p className="whitespace-pre-wrap break-words text-fg-body">{delivery.note}</p>}
                                  {staff && deliveryNotes?.[delivery.id] && <InternalNote text={deliveryNotes[delivery.id]} />}
                                </div>
                              )}
                            </li>
                          ))}
                        </ol>
                      )}
                      {!staff && canAct && canSubmitDelivery(grant.status, milestone.status) && <SubmitDeliveryForm id={grant.id} milestoneId={milestone.id} returned={milestone.status === 'RETURNED'} />}
                      {staff && canAct && grant.status === 'APPROVED' && milestone.status === 'SUBMITTED' && recent?.status === 'SUBMITTED' && (
                        <div className="mt-4 border-t border-line pt-4">
                          <DeliveryReviewButtons key={recent.id} id={grant.id} milestoneId={milestone.id} deliveryId={recent.id} position={index + 1} />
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
