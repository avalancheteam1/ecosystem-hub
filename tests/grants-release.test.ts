import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { GrantOutcome, PrismaClient } from '@prisma/client'
import { ActionError, EmailConfirmationError } from '@/lib/action-error'

const session = vi.hoisted(() => ({ getCurrentUser: vi.fn() }))
const mail = vi.hoisted(() => ({ prepareGrantResultEmails: vi.fn(), send: vi.fn() }))
const flags = vi.hoisted(() => ({ requireFlag: vi.fn() }))
vi.mock('@/lib/session', () => session)
vi.mock('@/lib/flag-store', () => flags)
vi.mock('next/headers', () => ({ headers: async () => new Headers() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('@/app/(site)/grants/_lib/result-emails', () => mail)

const url = process.env.GRANTS_TEST_DATABASE_URL
if (url && !new URL(url).pathname.endsWith('_test')) throw new Error('GRANTS_TEST_DATABASE_URL must point to a database ending in _test')

const prefix = `grant-release-test-${randomUUID()}`
const owner = `${prefix}-owner`
const manager = `${prefix}-manager`
const otherManager = `${prefix}-other`
const users = [owner, manager, otherManager]
const CHANGED = { ok: false, error: 'The results changed since you opened this page. Reload and check them again.' }
let prisma: PrismaClient
let release: typeof import('@/app/(site)/grants/_lib/release')
let rejectGrants: typeof import('@/app/(site)/grants/_lib/actions').rejectGrants
let releaseBatch: typeof import('@/app/(site)/grants/_lib/release-actions').releaseGrantBatch
const answers = { demoUrl: '', demoInstructions: '', expectedOutcome: '', traction: '', requestedAmount: '', fundingUse: '', fit: '', xContact: '', telegram: '', extraUrl: '' }
let batchId: string
let cases = 0

const signIn = (id: string, permissions = ['grants.manage']) => session.getCurrentUser.mockResolvedValue({ id, isSuperAdmin: false, permissions: new Set(permissions) })

async function submittedCase({ applicantId = owner, member }: { applicantId?: string; member?: string } = {}) {
  const id = `${prefix}-${++cases}`
  await prisma.project.create({ data: { id, ownerId: owner, slug: id, members: { create: [{ userId: owner, role: 'owner' }, ...(member ? [{ userId: member, role: 'reader' }] : [])] } } })
  await prisma.projectVersion.create({ data: { id, projectId: id, number: 1, name: `Project ${id}`, shortDescription: 'Sample', fullDescription: 'A sample project' } })
  await prisma.grantApplication.create({ data: { id, applicantId, projectId: id, projectVersionId: id, status: 'SUBMITTED', answers, submittedAt: new Date('2026-01-10'), shortlistedAt: new Date('2026-01-11'), reviewBatchId: batchId } })
  return id
}

async function hold(applicationId: string, outcome: GrantOutcome = 'APPROVED') {
  return (await prisma.grantDecision.create({ data: { applicationId, outcome, note: 'Result', state: 'HELD' } })).id
}

const state = async (id: string) => {
  const { status, shortlistedAt, decisions } = await prisma.grantApplication.findUniqueOrThrow({ where: { id }, include: { decisions: true } })
  return { status, shortlisted: shortlistedAt !== null, decisions: decisions.map((d) => d.state) }
}
const untouched = { status: 'SUBMITTED', shortlisted: true, decisions: ['HELD'] }
const activity = (targetId: string) => prisma.projectActivity.findMany({ where: { targetId }, select: { event: true, versionId: true, actorId: true } })
const audits = (entityId: string) => prisma.auditLog.findMany({ where: { entityId, action: 'grants.release' }, select: { actorId: true, after: true } })

/** Resolves once `count` queries of this database wait for a row lock. */
const waiting = (count: number) => vi.waitFor(async () => {
  const [row] = await prisma.$queryRaw<[{ count: number }]>`SELECT count(*)::int AS count FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`
  expect(row.count).toBe(count)
}, { timeout: 4000, interval: 20 })

/** Holds the application's lock, as every applicant or reviewer action does, runs `during`, then applies `change`. */
async function underLock(id: string, during: () => Promise<unknown>, change: (tx: Pick<PrismaClient, 'grantApplication' | 'grantDecision'>) => Promise<unknown>) {
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM grant_applications WHERE id = ${id} FOR UPDATE`
    await during()
    await change(tx)
  })
}

describe.skipIf(!url)('Grant batch release PostgreSQL', () => {
  beforeAll(async () => {
    vi.stubEnv('DATABASE_URL', url)
    ;({ prisma } = await import('@/lib/db'))
    release = await import('@/app/(site)/grants/_lib/release')
    ;({ rejectGrants } = await import('@/app/(site)/grants/_lib/actions'))
    ;({ releaseGrantBatch: releaseBatch } = await import('@/app/(site)/grants/_lib/release-actions'))
    await prisma.user.createMany({ data: users.map((id) => ({ id, name: id, email: `${id}@example.test` })) })
  })

  beforeEach(async () => {
    vi.clearAllMocks()
    signIn(manager)
    flags.requireFlag.mockResolvedValue(undefined)
    mail.prepareGrantResultEmails.mockImplementation(async (results: unknown[]) => ({ emailed: results.length, send: mail.send }))
    batchId = (await prisma.grantReviewBatch.create({ data: { name: prefix, startsAt: new Date('2026-01-01'), endsAt: new Date('2026-02-01') } })).id
  })

  afterEach(async () => {
    if (!prisma) return
    await prisma.auditLog.deleteMany({ where: { actorId: { in: users } } })
    await prisma.grantApplication.deleteMany({ where: { projectId: { startsWith: prefix } } })
    await prisma.grantReviewBatch.deleteMany({ where: { name: prefix } })
    await prisma.project.deleteMany({ where: { id: { startsWith: prefix } } })
  })

  afterAll(async () => {
    if (!prisma) return
    await prisma.user.deleteMany({ where: { id: { in: users } } })
    await prisma.$disconnect()
    vi.unstubAllEnvs()
  })

  it('releases the held results together, then later decisions on their own', async () => {
    const [approved, rejected, open] = [await submittedCase(), await submittedCase(), await submittedCase()]
    const decisionIds = [await hold(approved), await hold(rejected, 'REJECTED')]
    expect((await release.listGrantReleases(manager))(batchId)).toMatchObject({ results: [{}, {}], undecided: 1, recused: false })

    expect(await releaseBatch({ batchId, decisionIds, emailsConfirmed: 'token' })).toEqual({ ok: true, data: { released: 2, emailed: 2 } })
    expect(await state(approved)).toEqual({ status: 'APPROVED', shortlisted: false, decisions: ['RELEASED'] })
    expect(await state(rejected)).toEqual({ status: 'REJECTED', shortlisted: false, decisions: ['RELEASED'] })
    expect(await state(open)).toEqual({ ...untouched, decisions: [] })
    expect(await prisma.grantDecision.count({ where: { id: { in: decisionIds }, releasedAt: { not: null } } })).toBe(2)
    expect(await activity(approved)).toEqual([{ event: 'grant_approved', versionId: approved, actorId: manager }])
    expect(await activity(rejected)).toEqual([{ event: 'rejected', versionId: rejected, actorId: manager }])
    expect(await audits(rejected)).toEqual([{ actorId: manager, after: { batchId, decisionId: decisionIds[1], outcome: 'REJECTED' } }])
    const [results, token] = mail.prepareGrantResultEmails.mock.calls[0]!
    expect(token).toBe('token')
    expect(results).toHaveLength(2)
    expect(results).toEqual(expect.arrayContaining([
      { to: `${owner}@example.test`, project: `Project ${approved}`, outcome: 'APPROVED', applicationId: approved },
      { to: `${owner}@example.test`, project: `Project ${rejected}`, outcome: 'REJECTED', applicationId: rejected },
    ]))

    expect(await releaseBatch({ batchId, decisionIds })).toEqual(CHANGED)
    const later = await hold(open)
    expect(await releaseBatch({ batchId, decisionIds: [later] })).toMatchObject({ ok: true, data: { released: 1 } })
    expect(await state(open)).toMatchObject({ status: 'APPROVED' })
    expect(await activity(approved)).toHaveLength(1)
    expect(mail.send).toHaveBeenCalledTimes(2)
  })

  it('leaves out cases of the manager\'s own projects without saying whether they are decided', async () => {
    const [independent, member, applied] = [await submittedCase(), await submittedCase({ member: manager }), await submittedCase({ applicantId: manager })]
    const before = (await release.listGrantReleases(manager))(batchId)
    const [decisionId, memberDecision, ownDecision] = [await hold(independent), await hold(member), await hold(applied)]
    const view = (await release.listGrantReleases(manager))(batchId)
    expect(before).toEqual({ results: [], undecided: 1, recused: true })
    expect(view).toMatchObject({ results: [{ decisionId }], undecided: 0, recused: true })

    expect(await releaseBatch({ batchId, decisionIds: [decisionId, memberDecision, ownDecision] })).toEqual(CHANGED)
    expect(await releaseBatch({ batchId, decisionIds: [decisionId] })).toMatchObject({ ok: true })
    expect([await state(member), await state(applied)]).toEqual([untouched, untouched])
    signIn(otherManager)
    expect(await releaseBatch({ batchId, decisionIds: [ownDecision, memberDecision] })).toMatchObject({ ok: true, data: { released: 2 } })
  })

  it('refuses without the permission, with the flag off, during intake and for a changed set', async () => {
    const id = await submittedCase()
    const decisionIds = [await hold(id)]
    signIn(manager, ['grants.review'])
    expect(await releaseBatch({ batchId, decisionIds })).toEqual({ ok: false, error: 'Forbidden' })
    signIn(manager)
    flags.requireFlag.mockRejectedValueOnce(new ActionError('Mini Grants is off'))
    expect(await releaseBatch({ batchId, decisionIds })).toEqual({ ok: false, error: 'Mini Grants is off' })

    const added = await submittedCase()
    await hold(added)
    expect(await releaseBatch({ batchId, decisionIds })).toEqual(CHANGED)
    await prisma.grantDecision.updateMany({ where: { applicationId: added }, data: { state: 'DISCARDED' } })

    await prisma.grantReviewBatch.update({ where: { id: batchId }, data: { endsAt: new Date(Date.now() + 60_000) } })
    const intakeOpen = 'Results can be released once intake has closed'
    expect(await releaseBatch({ batchId, decisionIds })).toEqual({ ok: false, error: intakeOpen })
    // The transaction checks for itself, not just the action before it.
    await expect(release.writeGrantRelease({ batchId, decisionIds }, manager)).rejects.toThrow(intakeOpen)
    expect(mail.prepareGrantResultEmails).not.toHaveBeenCalled()
    expect(await state(id)).toEqual(untouched)
  })

  it('changes nothing until the emails are confirmed', async () => {
    const id = await submittedCase()
    const decisionIds = [await hold(id)]
    mail.prepareGrantResultEmails.mockRejectedValueOnce(new EmailConfirmationError({ label: 'Grant approved', recipients: ['a@example.test'], token: 'token' }))
    expect(await releaseBatch({ batchId, decisionIds })).toMatchObject({ ok: false, confirmEmails: { token: 'token' } })
    expect(await state(id)).toEqual(untouched)
    expect(mail.send).not.toHaveBeenCalled()
  })

  it('releases and emails once when two managers release at the same time', async () => {
    const id = await submittedCase()
    const decisionIds = [await hold(id)]
    session.getCurrentUser.mockReset()
    for (const user of [manager, otherManager]) session.getCurrentUser.mockResolvedValueOnce({ id: user, isSuperAdmin: false, permissions: new Set(['grants.manage']) })
    let attempts: ReturnType<typeof releaseBatch>[] = []
    // Both have passed the checks before the transaction and wait for the case.
    await underLock(id, async () => {
      attempts = [releaseBatch({ batchId, decisionIds }), releaseBatch({ batchId, decisionIds })]
      await waiting(2)
    }, async () => {})
    expect(await Promise.all(attempts)).toEqual(expect.arrayContaining([{ ok: true, data: { released: 1, emailed: 1 } }, CHANGED]))
    expect(await activity(id)).toHaveLength(1)
    expect(await audits(id)).toHaveLength(1)
    expect(mail.send).toHaveBeenCalledTimes(1)
  })

  it('shows the applicant nothing before the release and the result after it', async () => {
    const [store, queries] = await Promise.all([import('@/app/(site)/grants/_lib/store'), import('@/app/(site)/grants/_lib/queries')])
    const [id, withdrawn] = [await submittedCase(), await submittedCase()]
    const before = await queries.getApplicantGrant(owner, id)
    for (const caseId of [id, withdrawn]) {
      await store.writeGrantDecision({ id: caseId, submittedAt: '2026-01-10T00:00:00.000Z', outcome: 'APPROVED', note: 'Well done', internalNote: '' }, otherManager)
    }
    expect(await queries.getApplicantGrant(owner, id)).toEqual(before)
    expect(await activity(id)).toEqual([])

    await store.writeGrantWithdrawal(withdrawn, owner)
    const { results } = (await release.listGrantReleases(manager))(batchId)
    expect(results.map(({ applicationId }) => applicationId)).toEqual([id])
    expect(await releaseBatch({ batchId, decisionIds: results.map(({ decisionId }) => decisionId) })).toEqual({ ok: true, data: { released: 1, emailed: 1 } })
    expect(await queries.getApplicantGrant(owner, id)).toMatchObject({ status: 'APPROVED', decisions: [{ outcome: 'APPROVED', note: 'Well done' }] })
    expect(await queries.getApplicantGrant(owner, withdrawn)).toMatchObject({ status: 'WITHDRAWN', decisions: [] })
  })

  it.each(['withdraws', 'sends a new version'])('releases and emails nothing when an applicant %s during the release', async (change) => {
    const [id, other] = [await submittedCase(), await submittedCase()]
    const decisionIds = [await hold(id), await hold(other)]
    let attempt: ReturnType<typeof releaseBatch> | undefined
    await underLock(id, async () => {
      attempt = releaseBatch({ batchId, decisionIds })
      await waiting(1)
    }, async (tx) => {
      await tx.grantDecision.updateMany({ where: { applicationId: id }, data: { state: 'DISCARDED' } })
      await tx.grantApplication.update({ where: { id }, data: change === 'withdraws' ? { status: 'WITHDRAWN' } : { submittedAt: new Date() } })
    })
    expect(await attempt).toEqual(CHANGED)
    expect(await state(id)).toMatchObject({ status: change === 'withdraws' ? 'WITHDRAWN' : 'SUBMITTED', decisions: ['DISCARDED'] })
    expect(await state(other)).toEqual(untouched)
    expect(await activity(other)).toEqual([])
    expect(mail.send).not.toHaveBeenCalled()
  })

  it('rejects several cases with one note, holds them, and skips the rest with a reason', async () => {
    const { listReviewGrants } = await import('@/app/(site)/grants/_lib/queries')
    const [first, second, changed, unassigned, decided] = [await submittedCase(), await submittedCase(), await submittedCase(), await submittedCase(), await submittedCase()]
    await prisma.grantApplication.update({ where: { id: unassigned }, data: { reviewBatchId: null } })
    await hold(decided)
    signIn(manager, ['grants.review'])
    const { rows } = await listReviewGrants({ reviewerId: manager, q: prefix })
    expect(rows.filter(({ canReject }) => canReject).map(({ id }) => id).toSorted()).toEqual([first, second, changed].toSorted())

    const submittedAt = new Date('2026-01-10').toISOString()
    const input = { note: 'Not a fit', cases: [first, second, changed, unassigned, decided].map((id) => ({ id, submittedAt: id === changed ? new Date('2026-01-09').toISOString() : submittedAt })) }
    expect(await rejectGrants(input)).toEqual({ ok: true, data: [
      { id: first, status: 'recorded' }, { id: second, status: 'recorded' },
      { id: changed, status: 'skipped', reason: expect.stringContaining('changed since') },
      { id: unassigned, status: 'skipped', reason: expect.stringContaining('review batch first') },
      { id: decided, status: 'skipped', reason: expect.stringContaining('already has a decision') },
    ] })
    for (const id of [first, second]) expect(await state(id)).toEqual(untouched)
    expect(await prisma.grantDecision.findFirst({ where: { applicationId: first } })).toMatchObject({ outcome: 'REJECTED', note: 'Not a fit', reviewerId: manager })
    expect(await prisma.auditLog.count({ where: { entityId: { in: [first, second] }, action: 'grants.decide' } })).toBe(2)
    expect(mail.prepareGrantResultEmails).not.toHaveBeenCalled()

    // A retry after a lost response decides nothing twice.
    expect((await rejectGrants(input)) as unknown).toMatchObject({ ok: true, data: input.cases.map(({ id }) => ({ id, status: 'skipped' })) })
    expect(await prisma.grantDecision.count({ where: { applicationId: { in: [first, second] } } })).toBe(2)
  })

  it('refuses a bulk rejection without the permission or with a case of an own project', async () => {
    const own = await submittedCase({ member: manager })
    const input = { note: 'No', cases: [{ id: own, submittedAt: new Date('2026-01-10').toISOString() }] }
    signIn(manager, ['grants.manage'])
    expect(await rejectGrants(input)).toEqual({ ok: false, error: 'Forbidden' })
    signIn(manager, ['grants.review'])
    expect(await rejectGrants(input)).toMatchObject({ ok: false, error: expect.stringContaining('project you belong to') })
    expect(await prisma.grantDecision.count({ where: { applicationId: own } })).toBe(0)
  })
})
