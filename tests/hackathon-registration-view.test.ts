import assert from 'node:assert/strict'
import { createElement, type ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, test, vi } from 'vitest'
import { HackathonView } from '@/app/(site)/events/_components/hackathon/hackathon-view'
import { formatEventRange } from '@/lib/dates'

// The participant controls require the Next router and server actions.
vi.mock('@/app/(site)/events/_components/hackathon/participant-buttons', () => ({
  LeaveHackathonButton: () => null,
  StopSharingDraftButton: ({ projectId }: { projectId: string }) => createElement('button', { 'data-project': projectId }, 'Stop sharing'),
  WithdrawSubmissionButton: () => null,
}))

type ViewProps = ComponentProps<typeof HackathonView>
const now = new Date('2026-10-01T12:00:00Z')
const event: ViewProps['event'] = {
  id: 'event', lumaEventId: 'evt-test', lumaUrl: null, slug: 'test-hackathon', name: 'Test Hackathon',
  descriptionMd: null, startAt: now, endAt: null, timezone: 'UTC', coverUrl: null, city: null,
  country: null, fullAddress: null, isOnline: true, lumaVisibility: 'public', source: 'luma',
  status: 'published', lastSyncedAt: now, syncError: null, createdById: null, createdAt: now, updatedAt: now,
}
const hackathon: ViewProps['h'] = {
  id: 'hackathon', eventId: event.id, tagline: '', aboutMd: '', rulesMd: null, termsUrl: null,
  registrationOpensAt: null, registrationClosesAt: null, teamSizeMin: 1, teamSizeMax: null,
  maxParticipants: null, allowMultipleSubmissions: true, requireTrackSelection: true,
  requireApproval: false, prizePool: null, resourceLinks: [], showBuilderHubLinks: false,
  optionalProjectFields: ['videoUrl'],
  timezone: 'UTC', status: 'published', resultsPublishedAt: null, createdAt: now, updatedAt: now,
  tracks: [], prizes: [], stages: [], fields: [], _count: { participants: 2, submissions: 0 },
  hasPublishedResults: false, joined: false, registration: null,
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(now)
})
afterEach(() => vi.useRealTimers())

function render(overrides: Partial<ViewProps['h']>, signedIn = false, sharedDrafts: ViewProps['sharedDrafts'] = []) {
  return renderToStaticMarkup(createElement(HackathonView, {
    event, h: { ...hackathon, ...overrides }, signedIn, mine: [], sharedDrafts, share: null,
  }))
}

const joinPath = '/events/test-hackathon/join'
const signInPath = `/sign-in?next=${joinPath}`

function assertUnavailable(html: string, message: string) {
  assert.ok(html.includes(message), `Expected the page to say: ${message}`)
  assert.doesNotMatch(html, /Register for Hackathon/)
  assert.ok(!html.includes(`href="${signInPath}"`))
  assert.ok(!html.includes(`href="${joinPath}"`))
}

test.each([0, -1])('signed-out registration is closed when the deadline is %i ms from now', (offset) => {
  assertUnavailable(render({ registrationClosesAt: new Date(now.getTime() + offset) }), 'Registration is closed.')
})

test.each([2, 1])('signed-out registration is full with two participants and a cap of %i', (maxParticipants) => {
  assertUnavailable(render({ maxParticipants }), 'This hackathon is full.')
})

test('signed-out visitors still see when registration opens', () => {
  const opens = new Date(now.getTime() + 1)
  assertUnavailable(render({ registrationOpensAt: opens }), `Registration opens ${formatEventRange(opens, null, 'UTC')}.`)
})

test.each([[false, signInPath], [true, joinPath]] as const)('both open registration CTAs work with signedIn=%s', (signedIn, path) => {
  const html = render({ registrationOpensAt: now, registrationClosesAt: new Date(now.getTime() + 1), maxParticipants: 3 }, signedIn)
  assert.equal(html.split(`href="${path}"`).length - 1, 2)
  assert.equal(html.split('Register for Hackathon').length - 1, 2)
})

test.each([
  ['pending', 'Registration received'],
  ['rejected', 'Your registration wasn’t accepted.'],
  ['active', 'Submissions are closed. Results are coming.'],
] as const)('signed-in %s registration status takes precedence over a closed and full event', (registration, message) => {
  assertUnavailable(render({ registration, joined: registration === 'active', registrationClosesAt: now, maxParticipants: 2 }, true), message)
})

test('a shared draft can be managed when registration and submissions are closed', () => {
  const html = render({ registration: 'withdrawn', registrationClosesAt: now }, true, [
    { projectId: 'draft-id', project: { slug: 'fixture-draft', currentVersion: { name: 'Fixture Draft' } } },
  ])
  assertUnavailable(html, 'Registration is closed.')
  assert.match(html, /aria-label="Your shared draft: Fixture Draft"/)
  assert.match(html, /data-project="draft-id">Stop sharing/)
  assert.doesNotMatch(html, /Submit your project/)
})
