import { pickOpenStage, stageState, type StageState } from '@/app/(site)/events/_lib/hackathons/rules'

// What the dashboard says about a hackathon the builder joined. Pure.
type Stage = Parameters<typeof pickOpenStage>[0][number] & { name: string }
export type HackathonMoment = { state: StageState | 'results'; stage: string | null; at: Date | null; submitted: boolean }

/**
 * The stage that matters now: the open one the submit page opens (`pickOpenStage`), else the next upcoming, else the one being judged.
 * null = it's over and results came out more than 30 days ago (drop it from the dashboard).
 */
export function hackathonMoment(stages: Stage[], resultsPublishedAt: Date | null, eventStartAt: Date, submittedStageIds: ReadonlySet<string>, now: Date, advancedFrom: ReadonlySet<string>): HackathonMoment | null {
  const pick = (st: StageState) => stages.find((s) => stageState(s, now) === st)
  const s = stages[pickOpenStage(stages, now, advancedFrom)] ?? pick('upcoming') ?? pick('judging')
  if (s) {
    const state = stageState(s, now)
    return { state, stage: s.name, at: state === 'open' ? s.closesAt : state === 'upcoming' ? s.opensAt : null, submitted: submittedStageIds.has(s.id) }
  }
  if (resultsPublishedAt && now.getTime() - resultsPublishedAt.getTime() < 30 * 86_400_000) return { state: 'results', stage: null, at: resultsPublishedAt, submitted: submittedStageIds.size > 0 }
  // No rounds set up yet: count down to the event itself.
  if (stages.length === 0 && eventStartAt > now) return { state: 'upcoming', stage: null, at: eventStartAt, submitted: false }
  return null
}

const ORDER = { open: 0, upcoming: 1, judging: 2, results: 3, closed: 4 }
/** Open submissions first, then upcoming, judging, results - soonest date first within each. */
export const byUrgency = (a: HackathonMoment, b: HackathonMoment) => ORDER[a.state] - ORDER[b.state] || (a.at?.getTime() ?? 0) - (b.at?.getTime() ?? 0)
