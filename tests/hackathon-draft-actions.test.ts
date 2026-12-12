import { afterEach, beforeEach, expect, test, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  audit: vi.fn(), transaction: vi.fn(), user: vi.fn(), securityEvent: vi.fn(),
  tx: {
    $queryRaw: vi.fn(),
    projectMember: { findUnique: vi.fn() },
    participant: { findUnique: vi.fn() },
    stageEntry: { findFirst: vi.fn() },
    hackathonSharedDraft: { createMany: vi.fn(), findUnique: vi.fn(), deleteMany: vi.fn() },
    projectActivity: { createMany: vi.fn() },
  },
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/headers', () => ({ headers: async () => new Headers() }))
vi.mock('@/lib/db', () => ({ prisma: { $transaction: mocks.transaction } }))
vi.mock('@/lib/session', () => ({ getCurrentUser: mocks.user }))
vi.mock('@/lib/audit', () => ({ recordAudit: mocks.audit }))
vi.mock('@/lib/security-events', () => ({ securityEvent: mocks.securityEvent }))

import { saveHackathonDraft, unshareHackathonDraft } from '@/app/(site)/events/_lib/hackathons/submission-actions'

const now = new Date('2026-11-05T00:00Z')
const open = { opensAt: now, closesAt: new Date('2026-11-06T00:00Z'), judgingClosedAt: null as Date | null, advancedOnly: true }
const ended = { ...open, opensAt: new Date('2026-11-04T00:00Z'), closesAt: now }
const input = { hackathonId: 'hackathon', projectId: 'project' }
const event = { name: 'Test Hackathon', slug: 'test-hackathon' }
const participant = (stages: ReadonlyArray<typeof open>, status = 'active', hackathonStatus = 'published') => ({
  status, hackathon: { status: hackathonStatus, event, stages },
})

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(now)
  mocks.user.mockResolvedValue({ id: 'builder', permissions: new Set() })
  mocks.transaction.mockImplementation((run) => run(mocks.tx))
  mocks.tx.projectMember.findUnique.mockResolvedValue({ role: 'owner', project: { archivedAt: null, currentVersionId: 'version' } })
  mocks.tx.stageEntry.findFirst.mockResolvedValue(null)
  mocks.tx.hackathonSharedDraft.createMany.mockResolvedValue({ count: 1 })
  mocks.tx.hackathonSharedDraft.findUnique.mockResolvedValue({ hackathon: { event } })
  mocks.tx.hackathonSharedDraft.deleteMany.mockResolvedValue({ count: 1 })
})

afterEach(() => { vi.useRealTimers() })

test.each([
  ['when there are no stages', []],
  ['before the first stage opens', [{ ...open, opensAt: open.closesAt, closesAt: new Date('2026-11-07T00:00Z') }]],
  ['at the exact submission deadline', [ended]],
  ['when judging is closed', [{ ...open, judgingClosedAt: now }]],
  ['when only a later advanced-only stage is open', [ended, open]],
] as const)('does not share a draft %s', async (_label, stages) => {
  mocks.tx.participant.findUnique.mockResolvedValue(participant(stages))
  expect(await saveHackathonDraft(input)).toMatchObject({ ok: false, error: expect.stringMatching(/stage.*open/i) })
  expect(mocks.tx.hackathonSharedDraft.createMany).not.toHaveBeenCalled()
  expect(mocks.tx.projectActivity.createMany).not.toHaveBeenCalled()
  expect(mocks.audit).not.toHaveBeenCalled()
})

test.each([
  ['the first stage opens', [open]],
  ['a later stage opens to all teams', [ended, { ...open, advancedOnly: false }]],
] as const)('shares a draft at the instant %s', async (_label, stages) => {
  mocks.tx.participant.findUnique.mockResolvedValue(participant(stages))
  expect(await saveHackathonDraft(input)).toEqual({ ok: true, data: null })
  expect(mocks.tx.hackathonSharedDraft.createMany).toHaveBeenCalledWith({ data: input, skipDuplicates: true })
})

test('distinguishes an unpublished hackathon from missing registration', async () => {
  mocks.tx.participant.findUnique.mockResolvedValueOnce(participant([open], 'active', 'draft'))
    .mockResolvedValueOnce(participant([open], 'pending'))
  expect(await saveHackathonDraft(input)).toEqual({ ok: false, error: 'Hackathon not found' })
  expect(await saveHackathonDraft(input)).toEqual({ ok: false, error: 'Register for this hackathon first' })
  expect(mocks.tx.hackathonSharedDraft.createMany).not.toHaveBeenCalled()
})

test.each(['owner', 'writer'])('lets a project %s stop sharing after the deadline without active registration', async (role) => {
  mocks.tx.projectMember.findUnique.mockResolvedValue({ role, project: { currentVersionId: 'version' } })
  mocks.tx.participant.findUnique.mockResolvedValue(participant([ended], 'withdrawn'))
  expect(await unshareHackathonDraft(input)).toEqual({ ok: true, data: null })
  expect(mocks.tx.participant.findUnique).not.toHaveBeenCalled()
  expect(mocks.tx.stageEntry.findFirst).not.toHaveBeenCalled()
  expect(mocks.tx.hackathonSharedDraft.deleteMany).toHaveBeenCalledExactlyOnceWith({ where: input })
  expect(mocks.tx.projectActivity.createMany).toHaveBeenCalledExactlyOnceWith({ data: [{
    projectId: input.projectId, versionId: 'version', program: 'hackathon', targetId: input.hackathonId,
    targetName: event.name, event: 'draft_unshared', actorId: 'builder',
  }] })
  expect(mocks.audit).toHaveBeenCalledExactlyOnceWith({
    actorId: 'builder', action: 'hackathon.draft.unshare', entityType: 'Project', entityId: input.projectId, before: { hackathonId: input.hackathonId },
  })
})

test.each(['reader', null])('refuses to stop sharing without an editing role (%s)', async (role) => {
  mocks.tx.projectMember.findUnique.mockResolvedValue(role ? { role } : null)
  expect(await unshareHackathonDraft(input)).toMatchObject({ ok: false })
  expect(mocks.securityEvent).toHaveBeenCalledWith('action.forbidden', expect.objectContaining({ userId: 'builder' }))
  expect(mocks.tx.hackathonSharedDraft.findUnique).not.toHaveBeenCalled()
  expect(mocks.tx.hackathonSharedDraft.deleteMany).not.toHaveBeenCalled()
  expect(mocks.tx.projectActivity.createMany).not.toHaveBeenCalled()
  expect(mocks.audit).not.toHaveBeenCalled()
})

test('requires a signed-in user before attempting to stop sharing', async () => {
  mocks.user.mockResolvedValue(null)
  expect(await unshareHackathonDraft(input)).toEqual({ ok: false, error: 'Not signed in' })
  expect(mocks.transaction).not.toHaveBeenCalled()
})

test('does not add another activity or audit after a draft has already been unshared', async () => {
  mocks.tx.hackathonSharedDraft.findUnique.mockResolvedValueOnce({ hackathon: { event } }).mockResolvedValue(null)
  expect(await unshareHackathonDraft(input)).toEqual({ ok: true, data: null })
  expect(await unshareHackathonDraft(input)).toEqual({ ok: true, data: null })
  expect(mocks.tx.hackathonSharedDraft.deleteMany).toHaveBeenCalledTimes(1)
  expect(mocks.tx.projectActivity.createMany).toHaveBeenCalledTimes(1)
  expect(mocks.audit).toHaveBeenCalledTimes(1)
})
