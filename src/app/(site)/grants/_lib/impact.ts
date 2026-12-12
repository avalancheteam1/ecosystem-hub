export const IMPACT_CHECKPOINTS = [
  { day: 30, title: 'How’s it going so far?', prompt: 'Tell us how people are getting started, what’s getting in their way, and where they can reach you for help.' },
  { day: 90, title: 'What’s changed so far?', prompt: 'Tell us what’s changed since you started and what difference the project is making.' },
  { day: 180, title: 'How’s it going six months on?', prompt: 'Tell us what’s still working, what you’re doing next, and how we can help.' },
] as const

export type ImpactDay = (typeof IMPACT_CHECKPOINTS)[number]['day']

/** The last successful verification starts the clock once all funded milestones are verified. */
export function impactAcceptedAt(milestones: readonly (Date | null)[]) {
  if (!milestones.length || milestones.some((date) => date === null)) return null
  return new Date(Math.max(...milestones.map((date) => date?.valueOf() ?? 0)))
}

export function impactDueAt(acceptedAt: Date, day: ImpactDay) {
  const due = new Date(acceptedAt)
  due.setUTCDate(due.getUTCDate() + day)
  return due
}

export function canSubmitImpact(latestReview: 'VERIFIED' | 'CLARIFICATION' | null | undefined) {
  return latestReview === undefined || latestReview === 'CLARIFICATION'
}
