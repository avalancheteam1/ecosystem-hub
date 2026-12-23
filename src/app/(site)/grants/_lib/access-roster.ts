// Roster size from the approved Grants 2E access design (tracked in issue #38).
export const GRANT_VOTING_SEATS = 4

export const grantCommitteeRoleLabels = {
  MEMBER: 'Member',
  CHAIR: 'Chair',
  ALTERNATE: 'Alternate',
} as const

type CommitteeRole = keyof typeof grantCommitteeRoleLabels

export function committeeSeatError(roles: readonly CommitteeRole[], next: CommitteeRole) {
  if (next !== 'MEMBER' && roles.includes(next)) return 'That committee seat is already filled.'
  if (next !== 'ALTERNATE' && roles.filter((role) => role !== 'ALTERNATE').length >= GRANT_VOTING_SEATS) {
    return 'All regular seats are filled.'
  }
  return null
}
