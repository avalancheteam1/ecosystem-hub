import { expect, test } from 'vitest'
import { planTeamCorrection, submittedRoster, submissionTeamWhere, teamCorrectionSchema, unavailableBuilder } from '@/app/(site)/events/_lib/hackathons/submission-team'
import { managedSubmissionStatusLabel, registrationStatusLabel, submissionState } from '@/app/(site)/events/_lib/hackathons/submission-presentation'

const original = [{ userId: 'a', name: 'A' }, { userId: 'b', name: 'B' }]
const add = { userId: 'c', name: 'C' }
const limits = { teamSizeMin: 2, teamSizeMax: 2 }
const input = { hackathonId: 'h', entryId: 'e', addEmail: ' Builder@Example.test ', removeUserId: '', reason: 'Correct roster' }

test('submitted rosters retain corrections and legacy fallback excludes project Readers', () => {
  const live = [
    { userId: 'a', role: 'owner', user: { name: 'A' } },
    { userId: 'b', role: 'writer', user: { name: 'B' } },
    { userId: 'reader', role: 'reader', user: { name: 'Reader' } },
  ]
  expect(submittedRoster([original[0]!, add], live)).toEqual([original[0], add])
  expect(submittedRoster(undefined, live)).toEqual(original)
  expect(submittedRoster([], live)).toEqual([])
})

test('adds by normalized email only and requires a reason and a change', () => {
  expect(teamCorrectionSchema.parse(input).addEmail).toBe('builder@example.test')
  expect(teamCorrectionSchema.safeParse({ ...input, addEmail: '@builder' }).success).toBe(false)
  expect(teamCorrectionSchema.safeParse({ ...input, addEmail: '', removeUserId: 'a' }).success).toBe(true)
  expect(teamCorrectionSchema.safeParse({ ...input, addEmail: '' }).success).toBe(false)
  expect(teamCorrectionSchema.safeParse({ ...input, reason: ' ' }).success).toBe(false)
})

test('replaces a roster member without changing the existing roster', () => {
  expect(planTeamCorrection(original, { add, removeUserId: 'a' }, limits)).toEqual({ ok: true, team: [original[1], add] })
  expect(original.map((m) => m.userId)).toEqual(['a', 'b'])
})

test('rejects duplicate add with generic error and enforces size bounds and valid removals', () => {
  expect(planTeamCorrection(original, { add: original[0]!, removeUserId: 'a' }, limits)).toEqual({ ok: false, reason: unavailableBuilder })
  expect(planTeamCorrection(original, { add, removeUserId: '' }, limits).ok).toBe(false)
  expect(planTeamCorrection(original, { add: null, removeUserId: 'a' }, limits).ok).toBe(false)
  expect(planTeamCorrection(original, { add, removeUserId: 'unknown' }, limits).ok).toBe(false)
})

test('one-submission clashes include live editors or any builder in any submitted stage roster', () => {
  expect(submissionTeamWhere(['a', 'c'])).toEqual({ OR: [
    { project: { members: { some: { userId: { in: ['a', 'c'] }, role: { in: ['owner', 'writer'] } } } } },
    { entries: { some: { OR: [
      { teamSnapshot: { array_contains: [{ userId: 'a' }] } },
      { teamSnapshot: { array_contains: [{ userId: 'c' }] } },
    ] } } },
  ] })
})

test('labels organiser statuses without displaying internal keys', () => {
  expect(registrationStatusLabel('pending')).toBe('Awaiting approval')
  expect(registrationStatusLabel(null)).toBe('Not registered')
  expect(registrationStatusLabel('rejected')).toBe('Rejected')
  expect(managedSubmissionStatusLabel('active')).toBe('Submitted')
  expect(managedSubmissionStatusLabel('withdrawn')).toBe('Withdrawn')
  expect(managedSubmissionStatusLabel('__proto__')).toBe('Unknown status')
})

test('submit page state follows the submission, then this stage\'s entry, then draft sharing', () => {
  const draft = { versionNumber: 3, sealed: false }
  expect(submissionState(draft, null, null, false)).toMatchObject({ tone: 'neutral', label: 'Not submitted' })
  expect(submissionState(draft, null, null, true)).toMatchObject({ tone: 'info', label: 'Draft shared' })
  expect(submissionState({ versionNumber: 3, sealed: true }, null, null, false).note).toBe('Submitting sends version 3 as it is.')
  // The entry pins a version: unchanged only while that version is still the sealed current one.
  expect(submissionState({ versionNumber: 3, sealed: true }, 'active', 3, false)).toMatchObject({ tone: 'success', label: 'Submitted · v3' })
  expect(submissionState(draft, 'active', 2, false)).toMatchObject({ tone: 'warning', label: 'Submitted v2 · changed since' })
  expect(submissionState(draft, 'active', 3, false).tone).toBe('warning')
  // An active submission without an entry in this stage (advanced team, next stage) is not submitted here.
  expect(submissionState(draft, 'active', null, false).label).toBe('Not submitted')
  // Withdrawn and disqualified win over an older entry and over sharing.
  expect(submissionState(draft, 'withdrawn', null, true).label).toBe('Withdrawn')
  expect(submissionState(draft, 'disqualified', 2, false)).toMatchObject({ tone: 'danger', label: 'Disqualified' })
})
