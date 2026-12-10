import type { UniversityMembership } from '@prisma/client'

type SourceMembership = Pick<UniversityMembership, 'kind' | 'clubId' | 'clubPosition'>
type TargetMembership = Pick<UniversityMembership, 'kind' | 'clubId'>

export function planClubMerge(source: SourceMembership, target: TargetMembership) {
  if (source.clubId === null || source.clubId === target.clubId) return null
  const club = { clubId: source.clubId, clubPosition: source.clubPosition }
  if (source.kind === 'student' && target.kind === 'student' && target.clubId === null) {
    return { type: 'carry', club } as const
  }
  return { type: 'drop', club: { ...club, keptClubId: target.clubId } } as const
}
