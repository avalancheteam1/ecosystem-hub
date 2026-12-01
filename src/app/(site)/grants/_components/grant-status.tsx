import { StatusPill } from '@/components/status-pill'
import { grantStatusLabels, type GrantStatus } from '../_lib/rules'

export function GrantStatusPill({ status }: { status: GrantStatus }) {
  const tone = status === 'APPROVED' ? 'success' : status === 'SUBMITTED' ? 'info' : status === 'CHANGES_REQUESTED' ? 'warning' : 'neutral'
  return <StatusPill tone={tone}>{grantStatusLabels[status]}</StatusPill>
}
