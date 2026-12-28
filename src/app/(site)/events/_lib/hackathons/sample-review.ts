import { stageState } from './rules'

type Stage = Parameters<typeof stageState>[0] & { id: string; criteria: { name: string }[] }

// Only the judging fixture from db:seed-test uses this rubric and these sample notes.
export function sampleReviewStage(stage: Stage, now: Date) {
  return process.env.NODE_ENV === 'development' && stage.id === 'seed-review-stage'
    && stageState(stage, now) === 'judging' && stage.criteria.length === 2
    && stage.criteria[0].name === 'Demo evidence' && stage.criteria[1].name === 'Built during the event'
}
