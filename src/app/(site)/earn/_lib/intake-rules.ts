export function earnIntakeStatus(bounty: { pausedAt: Date | null; deadline: Date; resultsAnnouncedAt: Date | null }, now: Date) {
  if (bounty.resultsAnnouncedAt) return 'announced'
  if (bounty.deadline <= now) return 'closed'
  return bounty.pausedAt ? 'paused' : 'open'
}
