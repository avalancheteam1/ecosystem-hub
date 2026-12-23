import { describe, expect, it } from 'vitest'
import { committeeSeatError } from '@/app/(site)/grants/_lib/access-roster'

describe('committeeSeatError', () => {
  it('counts chairs and members toward capacity while reserving a separate alternate', () => {
    const votingSeats = ['CHAIR', 'MEMBER', 'MEMBER', 'MEMBER'] as const
    expect(committeeSeatError(votingSeats, 'MEMBER')).toBe('All regular seats are filled.')
    expect(committeeSeatError(votingSeats, 'ALTERNATE')).toBeNull()
    expect(committeeSeatError(['CHAIR', 'MEMBER', 'MEMBER', 'ALTERNATE'], 'MEMBER')).toBeNull()
  })

  it('allows only one chair and one alternate', () => {
    expect(committeeSeatError(['CHAIR'], 'CHAIR')).toBe('That committee seat is already filled.')
    expect(committeeSeatError(['ALTERNATE'], 'ALTERNATE')).toBe('That committee seat is already filled.')
  })
})
