import { StatusPill } from '@/components/status-pill'
import { grantStatusLabels, type GrantStatus } from '../_lib/rules'

/** `held` is staff-only: the outcome that waits for the batch's release while the applicant still sees "In review". */
export function GrantStatusPill({ status, held }: { status: GrantStatus; held?: GrantStatus }) {
  if (held) return <StatusPill tone="warning">{grantStatusLabels[held]}, not released</StatusPill>
  const tone = status === 'APPROVED' ? 'success' : status === 'SUBMITTED' ? 'info' : status === 'CHANGES_REQUESTED' ? 'warning' : 'neutral'
  return <StatusPill tone={tone}>{grantStatusLabels[status]}</StatusPill>
}
