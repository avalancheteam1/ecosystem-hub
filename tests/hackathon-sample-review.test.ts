import { afterEach, expect, it, vi } from 'vitest'
import { sampleReviewStage } from '@/app/(site)/events/_lib/hackathons/sample-review'

const stage = {
  id: 'seed-review-stage', opensAt: new Date(0), closesAt: new Date(100), judgingClosedAt: null,
  criteria: [{ name: 'Demo evidence' }, { name: 'Built during the event' }],
}

afterEach(() => vi.unstubAllEnvs())

it('never shows sample reviews in a production build, even on seeded data', () => {
  vi.stubEnv('NODE_ENV', 'production')
  expect(sampleReviewStage(stage, stage.closesAt)).toBe(false)
})

it('only previews the seeded rubric while judging is open', () => {
  vi.stubEnv('NODE_ENV', 'development')
  expect(sampleReviewStage(stage, stage.closesAt)).toBe(true)
  expect(sampleReviewStage({ ...stage, id: 'another-stage' }, stage.closesAt)).toBe(false)
  expect(sampleReviewStage({ ...stage, criteria: [] }, stage.closesAt)).toBe(false)
  expect(sampleReviewStage(stage, new Date(99))).toBe(false)
  expect(sampleReviewStage({ ...stage, judgingClosedAt: new Date(101) }, new Date(102))).toBe(false)
})
