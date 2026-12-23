import { test } from 'vitest'
import assert from 'node:assert/strict'
import { acceptsNewTeams, advancedStageIds, buildAnswersSchema, canJoin, canManageHackathon, judgingOpen, needsOrganizerTerms, pickOpenStage, placeTitle, prizePlaces, publishChecklist, registrationStatus, reopensJudging, stageState, validateStages, windowChangeWarnings, type FieldDef } from '@/app/(site)/events/_lib/hackathons/rules'

const d = (s: string) => new Date(s)
const stage = (o: Partial<{ opensAt: Date; closesAt: Date; judgingClosedAt: Date | null; name: string; order: number }> = {}) => ({
  name: 'Round 1', order: 0, opensAt: d('2026-11-01T00:00Z'), closesAt: d('2026-11-10T00:00Z'), judgingClosedAt: null, ...o,
})

test('stageState walks upcoming → open → judging → closed', () => {
  const s = stage()
  assert.equal(stageState(s, d('2026-10-31T23:59Z')), 'upcoming')
  assert.equal(stageState(s, d('2026-11-01T00:00Z')), 'open')
  assert.equal(stageState(s, d('2026-11-10T00:00Z')), 'judging') // closesAt is exclusive
  assert.equal(stageState({ ...s, judgingClosedAt: d('2026-11-12T00:00Z') }, d('2026-11-11T00:00Z')), 'closed')
})

test('pickOpenStage: latest open stage I qualify for, else the first open one', () => {
  const s1 = { ...stage(), id: 's1', advancedOnly: true }
  const s2 = { ...stage({ name: 'Finals', order: 1, opensAt: d('2026-11-05T00:00Z'), closesAt: d('2026-11-20T00:00Z') }), id: 's2', advancedOnly: true }
  const at = d('2026-11-06T00:00Z') // both open
  assert.equal(pickOpenStage([s1, s2], at, new Set()), 0)
  assert.equal(pickOpenStage([s1, s2], at, advancedStageIds([{ entries: [{ stageId: 's1', advancedAt: at }] }])), 1)
  assert.equal(pickOpenStage([s1, s2], d('2026-11-15T00:00Z'), new Set()), 1) // only s2 open - not qualified, still shown
  assert.equal(pickOpenStage([s1, s2], d('2026-12-01T00:00Z'), new Set()), -1)
  assert.equal(pickOpenStage([s1, { ...s2, advancedOnly: false }], at, new Set()), 1) // open to all: everyone qualifies
})

test('acceptsNewTeams: an open or upcoming stage that is the first one or open to all', () => {
  const s1 = { ...stage(), advancedOnly: false }
  const s2 = { ...stage({ name: 'Finals', order: 1, opensAt: d('2026-11-15T00:00Z'), closesAt: d('2026-11-20T00:00Z') }), advancedOnly: true }
  assert.equal(acceptsNewTeams([s1, s2], d('2026-10-01T00:00Z')), true) // first stage upcoming
  assert.equal(acceptsNewTeams([s1, s2], d('2026-11-05T00:00Z')), true) // first stage open
  assert.equal(acceptsNewTeams([s1, s2], d('2026-11-12T00:00Z')), false) // only advanced-only finals left
  assert.equal(acceptsNewTeams([s1, s2], d('2026-11-16T00:00Z')), false) // finals open, but advanced-only
  assert.equal(acceptsNewTeams([s1, { ...s2, advancedOnly: false }], d('2026-11-16T00:00Z')), true) // finals open to all
  assert.equal(acceptsNewTeams([{ ...s1, advancedOnly: true }], d('2026-11-05T00:00Z')), true) // the first stage takes everyone
  assert.equal(acceptsNewTeams([s1, s2], d('2026-12-01T00:00Z')), false)
})

test('validateStages: windows must be valid; overlapping a previous stage is fine', () => {
  assert.deepEqual(validateStages([stage(), stage({ name: 'Finals', order: 1, opensAt: d('2026-11-15T00:00Z'), closesAt: d('2026-11-20T00:00Z') })]), [])
  assert.match(validateStages([stage({ closesAt: d('2026-10-01T00:00Z') })])[0]!, /closes before it opens/)
  assert.deepEqual(validateStages([stage(), stage({ name: 'Finals', order: 1, opensAt: d('2026-11-05T00:00Z'), closesAt: d('2026-11-20T00:00Z') })]), [])
})

const fields: FieldDef[] = [
  { id: 'f1', label: 'Role', type: 'select', required: true, options: ['Dev', 'Design'], maxLength: null },
  { id: 'f2', label: 'Why', type: 'long_text', required: false, options: [], maxLength: 50 },
  { id: 'f3', label: 'Site', type: 'url', required: false, options: [], maxLength: null },
  { id: 'f4', label: 'Skills', type: 'multi_select', required: true, options: ['A', 'B', 'C'], maxLength: null },
  { id: 'f5', label: 'Agree', type: 'checkbox', required: true, options: [], maxLength: null },
  { id: 'f6', label: 'Years', type: 'number', required: false, options: [], maxLength: null },
]

test('answers schema enforces required, options, length, url scheme and strips unknown keys', () => {
  const s = buildAnswersSchema(fields)
  const ok = s.safeParse({ f1: 'Dev', f2: '', f3: '', f4: ['A', 'C'], f5: true, f6: '3', extra: 'x' })
  assert.equal(ok.success, true)
  assert.deepEqual(ok.success && ok.data, { f1: 'Dev', f2: null, f3: null, f4: ['A', 'C'], f5: true, f6: 3 })
  assert.equal(s.safeParse({ f1: 'CEO', f4: ['A'], f5: true }).success, false) // not an option
  assert.equal(s.safeParse({ f1: 'Dev', f4: [], f5: true }).success, false) // required multi
  assert.equal(s.safeParse({ f1: 'Dev', f4: ['A'], f5: false }).success, false) // required checkbox must be ticked
  assert.equal(s.safeParse({ f1: 'Dev', f4: ['A'], f5: true, f2: 'x'.repeat(51) }).success, false)
  assert.equal(s.safeParse({ f1: 'Dev', f4: ['A'], f5: true, f3: 'javascript:alert(1)' }).success, false)
  assert.equal(s.safeParse({ f1: 'Dev', f4: ['Z'], f5: true }).success, false)
})

const hack = { status: 'published', registrationOpensAt: d('2026-10-01T00:00Z'), registrationClosesAt: d('2026-10-30T00:00Z'), maxParticipants: 2, termsUrl: 'https://t.io' }

test('canJoin checks publish state, window, cap, terms and duplicates', () => {
  const now = d('2026-10-15T00:00Z')
  assert.deepEqual(canJoin(hack, { now, participants: 1, existing: null, invited: false, acceptedTerms: true }), { ok: true })
  assert.equal(canJoin({ ...hack, status: 'draft' }, { now, participants: 0, existing: null, invited: false, acceptedTerms: true }).ok, false)
  assert.equal(canJoin(hack, { now: d('2026-10-31T00:00Z'), participants: 0, existing: null, invited: false, acceptedTerms: true }).ok, false)
  assert.equal(canJoin(hack, { now: d('2026-09-30T00:00Z'), participants: 0, existing: null, invited: false, acceptedTerms: true }).ok, false)
  assert.equal(canJoin(hack, { now, participants: 2, existing: null, invited: false, acceptedTerms: true }).ok, false)
  assert.equal(canJoin(hack, { now, participants: 0, existing: null, invited: false, acceptedTerms: false }).ok, false)
  assert.equal(canJoin(hack, { now, participants: 0, existing: 'active', invited: false, acceptedTerms: true }).ok, false)
  assert.equal(canJoin({ ...hack, termsUrl: null, maxParticipants: null, registrationOpensAt: null, registrationClosesAt: null }, { now, participants: 99, existing: null, invited: false, acceptedTerms: false }).ok, true)
})

test('canJoin: pending waits, rejected is final unless invited, withdrawn may re-register', () => {
  const now = d('2026-10-15T00:00Z')
  const c = { now, participants: 0, invited: false, acceptedTerms: true }
  assert.equal(canJoin(hack, { ...c, existing: 'pending' }).ok, false)
  assert.equal(canJoin(hack, { ...c, existing: 'pending', invited: true }).ok, false)
  assert.equal(canJoin(hack, { ...c, existing: 'rejected' }).ok, false)
  assert.equal(canJoin(hack, { ...c, existing: 'rejected', invited: true }).ok, true)
  assert.equal(canJoin(hack, { ...c, existing: 'withdrawn' }).ok, true)
  // The invite link skips approval only - not the cap.
  assert.equal(canJoin(hack, { ...c, participants: 2, existing: null, invited: true }).ok, false)
})

test('registrationStatus: approval needed unless invited', () => {
  assert.equal(registrationStatus(false, false), 'active')
  assert.equal(registrationStatus(true, false), 'pending')
  assert.equal(registrationStatus(true, true), 'active')
})

test('canManageHackathon: global permission or bound organiser', () => {
  const base = { id: 'u1', isSuperAdmin: false, permissions: new Set<never>() }
  assert.equal(canManageHackathon(base, [{ userId: 'u1' }]), true)
  assert.equal(canManageHackathon(base, [{ userId: 'u2' }, { userId: null }]), false)
  assert.equal(canManageHackathon({ ...base, permissions: new Set(['hackathons.manage'] as never) }, []), true)
  assert.equal(canManageHackathon(null, [{ userId: null }]), false)
})

test('needsOrganizerTerms: bound organisers until they accept, never hackathons.manage', () => {
  const base = { id: 'u1', isSuperAdmin: false, permissions: new Set<never>() }
  assert.equal(needsOrganizerTerms(base, [{ userId: 'u1', termsAcceptedAt: null }]), true)
  assert.equal(needsOrganizerTerms(base, [{ userId: 'u1', termsAcceptedAt: d('2026-10-10T00:00Z') }]), false)
  assert.equal(needsOrganizerTerms(base, [{ userId: 'u2', termsAcceptedAt: null }]), false)
  assert.equal(needsOrganizerTerms({ ...base, permissions: new Set(['hackathons.manage'] as never) }, [{ userId: 'u1', termsAcceptedAt: null }]), false)
})

test('publishChecklist lists what blocks publishing', () => {
  const ok = { teamSizeMin: 1, teamSizeMax: 4, eventPublished: true, stages: [{ ...stage(), criteria: [{ weight: 1 }], reviewMode: 'all', judgesPerSubmission: null }] }
  assert.deepEqual(publishChecklist(ok), [])
  const bad = publishChecklist({ ...ok, teamSizeMin: 5, teamSizeMax: 2, eventPublished: false, stages: [{ ...ok.stages[0]!, criteria: [], reviewMode: 'random', judgesPerSubmission: null }] })
  assert.equal(bad.length, 4)
  assert.deepEqual(publishChecklist({ ...ok, teamSizeMin: 5, teamSizeMax: null }), [])
  assert.deepEqual(publishChecklist({ ...ok, stages: [] }), ['Add at least one stage'])
})

test('windowChangeWarnings: changing a judged window is allowed but explained', () => {
  const now = d('2026-11-15T00:00Z')
  const judged = { ...stage({ judgingClosedAt: d('2026-11-12T00:00Z') }), entries: 4, reviews: 6 }
  const reopen = { opensAt: judged.opensAt, closesAt: d('2026-11-20T00:00Z') }
  assert.equal(reopensJudging(judged, reopen, now), true)
  const w = windowChangeWarnings(judged, reopen, now)
  assert.equal(w.length, 4)
  assert.match(w.join(' '), /Judging reopens/)
  assert.match(w.join(' '), /6 review/)
  // Moving a past close date stays past: judging stays closed, nothing changes.
  assert.deepEqual(windowChangeWarnings(judged, { opensAt: judged.opensAt, closesAt: d('2026-11-09T00:00Z') }, now), [])
  assert.equal(reopensJudging(judged, { closesAt: d('2026-11-09T00:00Z') }, now), false)
  // Closing an open stage early.
  const open = { ...stage(), entries: 2, reviews: 0 }
  assert.deepEqual(windowChangeWarnings(open, { opensAt: open.opensAt, closesAt: d('2026-11-05T00:00Z') }, d('2026-11-05T00:00Z')), ['Teams can no longer submit or change their submissions.'])
  // An untouched stage has nothing to warn about.
  assert.deepEqual(windowChangeWarnings({ ...stage(), entries: 0, reviews: 0 }, stage(), d('2026-10-01T00:00Z')), [])
})

test('placeTitle: ordinals and ranges', () => {
  assert.equal(placeTitle(1), '1st place')
  assert.equal(placeTitle(2), '2nd place')
  assert.equal(placeTitle(3), '3rd place')
  assert.equal(placeTitle(11), '11th place')
  assert.equal(placeTitle(22), '22nd place')
  assert.equal(placeTitle(4, 10), '4th-10th place')
  assert.equal(placeTitle(4, 4), '4th place')
})

test('prizePlaces: single place or the whole range', () => {
  assert.deepEqual(prizePlaces({ placement: 2, placementTo: null }), [2])
  assert.deepEqual(prizePlaces({ placement: 4, placementTo: 7 }), [4, 5, 6, 7])
  assert.deepEqual(prizePlaces({ placement: 4, placementTo: 3 }), [4])
})

test('judgingOpen: only after submissions close and before judging is closed (judges are drawn then)', () => {
  const s = { opensAt: d('2026-11-01T00:00Z'), closesAt: d('2026-11-03T00:00Z'), judgingClosedAt: null }
  // Before the fix a draw was possible while the stage was still upcoming or open.
  assert.equal(judgingOpen(s, d('2026-10-31T00:00Z')), false) // upcoming
  assert.equal(judgingOpen(s, d('2026-11-02T23:59Z')), false) // open
  assert.equal(judgingOpen(s, d('2026-11-03T00:00Z')), true) // closesAt is exclusive: judging starts
  assert.equal(judgingOpen({ ...s, judgingClosedAt: d('2026-11-05T00:00Z') }, d('2026-11-06T00:00Z')), false) // closed
})
