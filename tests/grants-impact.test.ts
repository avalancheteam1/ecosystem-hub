import { describe, expect, it } from 'vitest'
import { IMPACT_CHECKPOINTS, impactAcceptedAt, impactDueAt } from '@/app/(site)/grants/_lib/impact'
import { IMPACT_LIBRARY } from '@/app/(site)/grants/_lib/impact-library'
import { grantImpactSubmissionSchema } from '@/app/(site)/grants/_lib/schemas'

describe('grant impact checkpoints', () => {
  it('starts on the final acceptance and uses UTC days across DST', () => {
    expect(impactAcceptedAt([])).toBeNull()
    expect(impactAcceptedAt([new Date('2026-03-28T15:00:00Z'), null])).toBeNull()
    const anchor = impactAcceptedAt([new Date('2026-03-28T15:00:00Z'), new Date('2026-03-20T15:00:00Z')])!
    expect(IMPACT_CHECKPOINTS.map(({ day }) => impactDueAt(anchor, day).toISOString())).toEqual([
      '2026-04-27T15:00:00.000Z', '2026-06-26T15:00:00.000Z', '2026-09-24T15:00:00.000Z',
    ])
  })

  it('separates zero from too early to measure and validates the evidence and dates', () => {
    const response = {
      id: 'grant', measureId: 'measure', previousId: null, day: 30, value: null,
      fromDate: '2026-03-29', throughDate: '2026-04-27', evidenceUrl: '', note: 'Initial team is onboarding.',
    }
    expect(grantImpactSubmissionSchema.safeParse(response).success).toBe(true)
    expect(grantImpactSubmissionSchema.safeParse({ ...response, day: 90 }).success).toBe(false)
    expect(grantImpactSubmissionSchema.safeParse({ ...response, value: '0' }).success).toBe(false)
    expect(grantImpactSubmissionSchema.safeParse({ ...response, value: '0', evidenceUrl: 'https://example.com/data' }).success).toBe(true)
    expect(grantImpactSubmissionSchema.safeParse({ ...response, throughDate: '2026-03-28' }).success).toBe(false)
    expect(grantImpactSubmissionSchema.safeParse({ ...response, evidenceUrl: 'javascript:alert(1)' }).success).toBe(false)
  })

  it('keeps all 18 distinct template measures across nine categories', () => {
    expect(IMPACT_LIBRARY).toHaveLength(9)
    expect(new Set(IMPACT_LIBRARY.flatMap(({ measures }) => measures.map(({ title }) => title))).size).toBe(18)
  })
})
