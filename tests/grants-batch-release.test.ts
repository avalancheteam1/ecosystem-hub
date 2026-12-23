import { describe, expect, it } from 'vitest'
import { grantIntakeClosed, grantReleaseMessage, sameGrantDecisions } from '@/app/(site)/grants/_lib/batch-release-rules'

describe('grant batch release rules', () => {
  it('closes intake exactly at the exclusive cutoff', () => {
    const endsAt = new Date('2026-07-01T00:00:00.000Z')
    expect(grantIntakeClosed(endsAt, new Date('2026-06-30T23:59:59.999Z'))).toBe(false)
    expect(grantIntakeClosed(endsAt, endsAt)).toBe(true)
  })

  it('accepts only exactly the held decisions, in any order', () => {
    expect(sameGrantDecisions(['a', 'b'], ['b', 'a'])).toBe(true)
    expect(sameGrantDecisions(['a'], ['a', 'b'])).toBe(false)
    expect(sameGrantDecisions(['a', 'b'], ['a'])).toBe(false)
    expect(sameGrantDecisions(['a', 'c'], ['a', 'b'])).toBe(false)
    expect(sameGrantDecisions(['a', 'a'], ['a', 'b'])).toBe(false)
  })

  it('says how many results were released and whether emails went out', () => {
    expect(grantReleaseMessage({ released: 1, emailed: 0 })).toBe('Released 1 result - no emails sent')
    expect(grantReleaseMessage({ released: 3, emailed: 1 })).toBe('Released 3 results - sending 1 email')
  })
})
