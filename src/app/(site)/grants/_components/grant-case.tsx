import { SectionCard } from '@/components/section-card'
import { StatusPill } from '@/components/status-pill'
import type { GrantCase } from '../_lib/queries'
import { canReviewGrant, canSubmitDelivery, grantStatusLabels } from '../_lib/rules'
import { GrantReviewForm, SubmitDeliveryForm } from './case-actions'

const milestoneLabels = { PENDING: 'Awaiting evidence', SUBMITTED: 'Evidence submitted', VERIFIED: 'Verified', RETURNED: 'Changes requested' }

function MilestoneStatus({ status }: { status: keyof typeof milestoneLabels }) {
  return <StatusPill tone={status === 'VERIFIED' ? 'success' : status === 'RETURNED' ? 'warning' : status === 'SUBMITTED' ? 'info' : 'neutral'}>{milestoneLabels[status]}</StatusPill>
}

function LinkValue({ value, label }: { value: string; label: string }) {
  return /^https?:\/\//i.test(value)
    ? <a href={value} className="underline underline-offset-4" target="_blank" rel="noreferrer nofollow">{label}</a>
    : value || '-'
}

const caseFields = [
  ['requestedAmount', 'Requested amount (USD)'],
  ['fundingUse', 'Use of funding'],
  ['fit', 'Why this project is a good fit'],
  ['demoUrl', 'Working demo', 'Open demo'],
  ['xContact', 'X contact'],
  ['telegram', 'Telegram'],
  ['extraUrl', 'Additional link', 'Open additional link'],
] as const

export function GrantDecisionHistory({ grant }: { grant: GrantCase }) {
  if (!grant.decisions.length) return null
  return (
    <SectionCard title="Decisions">
      <ol className="space-y-4">
        {grant.decisions.map((decision) => (
          <li key={decision.id} className="rounded-lg border border-line p-4">
            <p className="font-medium text-fg-heading">{grantStatusLabels[decision.outcome]}</p>
            <time className="text-sm text-fg-muted" dateTime={decision.createdAt.toISOString()}>{decision.createdAt.toISOString().slice(0, 10)} UTC</time>
            <p className="mt-2 whitespace-pre-wrap break-words text-fg-body">{decision.note}</p>
          </li>
        ))}
      </ol>
    </SectionCard>
  )
}

export function GrantCaseDetails({ grant, staff = false, canAct }: { grant: GrantCase; staff?: boolean; canAct: boolean }) {
  const hidden = staff && (grant.status === 'CHANGES_REQUESTED' || grant.status === 'WITHDRAWN')
  return (
    <>
      {hidden ? (
        <SectionCard title="Application details">
          <p className="text-fg-muted">{grant.status === 'WITHDRAWN' ? 'The applicant withdrew this application.' : 'The applicant can revise and resubmit this application.'}</p>
        </SectionCard>
      ) : (
        <>
          <SectionCard title="Application details">
            <dl className="grid gap-4 sm:grid-cols-2">
              {caseFields.map(([key, title, link]) => (grant.answers[key] || key !== 'telegram' && key !== 'extraUrl') && (
                <div key={key}>
                  <dt className="text-sm text-fg-muted">{title}</dt>
                  <dd className="mt-1 whitespace-pre-wrap break-words text-fg-body">{link ? <LinkValue value={grant.answers[key]} label={link} /> : grant.answers[key] || '-'}</dd>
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
                          {milestone.deliveries.map((delivery, position) => (
                            <li key={delivery.id} className="space-y-2 text-sm">
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                                <LinkValue value={delivery.evidence} label={`Open evidence attempt ${milestone.deliveries.length - position}`} />
                                <MilestoneStatus status={delivery.status} />
                              </div>
                              {delivery.note && <p className="whitespace-pre-wrap break-words text-fg-body">{delivery.note}</p>}
                            </li>
                          ))}
                        </ol>
                      )}
                      {!staff && canAct && canSubmitDelivery(grant.status, milestone.status) && <SubmitDeliveryForm id={grant.id} milestoneId={milestone.id} returned={milestone.status === 'RETURNED'} />}
                      {staff && canAct && grant.status === 'APPROVED' && milestone.status === 'SUBMITTED' && recent?.status === 'SUBMITTED' && (
                        <div className="mt-4 border-t border-line pt-4">
                          <GrantReviewForm key={recent.id} id={grant.id} target={{ milestoneId: milestone.id, deliveryId: recent.id }} />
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
      {staff && canAct && canReviewGrant(grant.status) && grant.submittedAt && (
        <SectionCard title="Review application">
          <GrantReviewForm key={grant.submittedAt.toISOString()} id={grant.id} target={{ submittedAt: grant.submittedAt.toISOString() }} />
        </SectionCard>
      )}
    </>
  )
}
