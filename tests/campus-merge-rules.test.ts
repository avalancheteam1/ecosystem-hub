import { expect, test } from 'vitest'
import { planClubMerge } from '@/app/(app)/campus/_lib/merge-rules'

const source = { kind: 'student', clubId: 'source-club', clubPosition: 'President' }

const dropped = { clubId: 'source-club', clubPosition: 'President' }

test('carry the source club and position to a student without a club', () => {
  expect(planClubMerge(source, { kind: 'student', clubId: null })).toEqual({ type: 'carry', club: dropped })
})

test.each(['faculty', 'staff'])('audit the source club dropped for a %s target without a club', (kind) => {
  expect(planClubMerge(source, { kind, clubId: null })).toEqual({ type: 'drop', club: { ...dropped, keptClubId: null } })
})

test('audit the source club without replacing a different target club', () => {
  expect(planClubMerge(source, { kind: 'student', clubId: 'target-club' })).toEqual({ type: 'drop', club: { ...dropped, keptClubId: 'target-club' } })
})

test('do not carry or audit a club when the target already has the same one or the source has none', () => {
  expect(planClubMerge(source, { kind: 'student', clubId: source.clubId })).toBeNull()
  expect(planClubMerge({ kind: 'student', clubId: null, clubPosition: null }, { kind: 'student', clubId: 'target-club' })).toBeNull()
})
