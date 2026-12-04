import { test } from 'vitest'
import assert from 'node:assert/strict'
import { byUrgency, hackathonMoment } from '@/app/(app)/dashboard/_lib/highlights'

const now = new Date('2026-10-09T12:00:00Z')
const d = (s: string) => new Date(s)
const r1 = { id: 'r1', name: 'Round 1', opensAt: d('2026-10-01'), closesAt: d('2026-10-12'), judgingClosedAt: null, advancedOnly: false }
const r2 = { id: 'r2', name: 'Finals', opensAt: d('2026-10-20'), closesAt: d('2026-10-25'), judgingClosedAt: null, advancedOnly: true }
const start = d('2026-10-01')
const noAdvancement = new Set<string>()

test('hackathonMoment: open stage wins, counts down to its close', () => {
  assert.deepEqual(hackathonMoment([r1, r2], null, start, new Set(['r1']), now, noAdvancement), { state: 'open', stage: 'Round 1', at: r1.closesAt, submitted: true })
})

test('hackathonMoment uses the deadline and submission status of the later open round', () => {
  const finals = { ...r2, opensAt: d('2026-10-07'), closesAt: d('2026-10-10'), advancedOnly: false }
  assert.deepEqual(hackathonMoment([r1, finals], null, start, new Set(['r1']), now, noAdvancement), { state: 'open', stage: 'Finals', at: finals.closesAt, submitted: false })
})

test('hackathonMoment selects an overlapping advanced-only round only for an advanced team', () => {
  const finals = { ...r2, opensAt: d('2026-10-07') }
  const submitted = new Set(['r1'])
  assert.equal(hackathonMoment([r1, finals], null, start, submitted, now, noAdvancement)?.stage, 'Round 1')
  assert.equal(hackathonMoment([r1, finals], null, start, submitted, now, new Set(['r1']))?.stage, 'Finals')
})

test('hackathonMoment: next upcoming stage once the open one is closed for judging', () => {
  const judged = { ...r1, judgingClosedAt: d('2026-10-08') }
  assert.deepEqual(hackathonMoment([judged, r2], null, start, new Set(), now, noAdvancement), { state: 'upcoming', stage: 'Finals', at: r2.opensAt, submitted: false })
})

test('hackathonMoment: judging, then results for 30 days, then gone', () => {
  const closed = { ...r1, closesAt: d('2026-10-05') }
  assert.equal(hackathonMoment([closed], null, start, new Set(), now, noAdvancement)?.state, 'judging')
  const done = { ...closed, judgingClosedAt: d('2026-10-06') }
  assert.equal(hackathonMoment([done], d('2026-10-07'), start, new Set(['r1']), now, noAdvancement)?.state, 'results')
  assert.equal(hackathonMoment([done], d('2026-08-01'), start, new Set(), now, noAdvancement), null)
})

test('hackathonMoment: no stages yet counts down to the event start', () => {
  assert.deepEqual(hackathonMoment([], null, d('2026-11-01'), new Set(), now, noAdvancement), { state: 'upcoming', stage: null, at: d('2026-11-01'), submitted: false })
  assert.equal(hackathonMoment([], null, start, new Set(), now, noAdvancement), null)
})

test('byUrgency: open before upcoming, soonest first', () => {
  const m = (state: 'open' | 'upcoming', at: string) => ({ state, at: d(at), stage: null, submitted: false })
  const sorted = [m('upcoming', '2026-10-10'), m('open', '2026-10-20'), m('open', '2026-10-11')].sort(byUrgency)
  assert.deepEqual(sorted.map((x) => [x.state, x.at.toISOString().slice(0, 10)]), [['open', '2026-10-11'], ['open', '2026-10-20'], ['upcoming', '2026-10-10']])
})
