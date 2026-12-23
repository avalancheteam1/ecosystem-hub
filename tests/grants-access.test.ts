import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { PrismaClient } from '@prisma/client'

const session = vi.hoisted(() => ({ getCurrentUser: vi.fn() }))
vi.mock('@/lib/session', () => session)
vi.mock('next/headers', () => ({ headers: async () => new Headers() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('server-only', () => ({}))

const url = process.env.GRANTS_TEST_DATABASE_URL
if (url && !new URL(url).pathname.endsWith('_test')) throw new Error('GRANTS_TEST_DATABASE_URL must point to a database ending in _test')

const prefix = `grants-access-test-${randomUUID()}`
const actor = `${prefix}-admin`
const members = Array.from({ length: 6 }, (_, index) => `${prefix}-${index}`)
let prisma: PrismaClient
let setAccess: typeof import('@/app/(site)/grants/_lib/access-actions').setGrantsAccess

describe.skipIf(!url)('Grants access PostgreSQL', () => {
  beforeAll(async () => {
    vi.stubEnv('DATABASE_URL', url)
    ;({ prisma } = await import('@/lib/db'))
    ;({ setGrantsAccess: setAccess } = await import('@/app/(site)/grants/_lib/access-actions'))
    expect(await prisma.grantCommitteeSeat.count(), 'Use a disposable test database with an empty roster').toBe(0)
    await prisma.user.createMany({ data: [actor, ...members].map((id) => ({ id, name: id, email: `${id}@example.test` })) })
    session.getCurrentUser.mockResolvedValue({ id: actor, isSuperAdmin: true })
  })

  afterEach(async () => {
    if (!prisma) return
    await prisma.auditLog.deleteMany({ where: { actorId: actor } })
    await prisma.userPermission.deleteMany({ where: { userId: { in: members } } })
    await prisma.grantCommitteeSeat.deleteMany({ where: { userId: { in: members } } })
  })

  afterAll(async () => {
    if (!prisma) return
    await prisma.user.deleteMany({ where: { id: { in: [actor, ...members] } } })
    await prisma.$disconnect()
    vi.unstubAllEnvs()
  })

  it('grants and revokes direct reviewer access idempotently and audits both changes', async () => {
    const userId = members[0]!
    await prisma.userPermission.create({ data: { userId, permission: 'users.view' } })
    const input = { kind: 'reviewer', userId, grant: true } as const
    const permissions = () => prisma.userPermission.findMany({ where: { userId }, orderBy: { permission: 'asc' }, select: { permission: true } })

    expect(await setAccess(input)).toMatchObject({ ok: true })
    expect(await setAccess(input)).toMatchObject({ ok: true })
    expect(await permissions()).toEqual([{ permission: 'grants.review' }, { permission: 'users.view' }])
    expect(await setAccess({ ...input, grant: false })).toMatchObject({ ok: true })
    expect(await setAccess({ ...input, grant: false })).toMatchObject({ ok: true })
    expect(await permissions()).toEqual([{ permission: 'users.view' }])
    expect(await prisma.auditLog.findMany({ where: { actorId: actor, entityId: userId }, orderBy: { action: 'asc' }, select: { action: true, before: true, after: true } })).toEqual([
      { action: 'grants.reviewer.grant', before: { directReviewer: false }, after: { directReviewer: true } },
      { action: 'grants.reviewer.revoke', before: { directReviewer: true }, after: { directReviewer: false } },
    ])
  })

  it('serializes competing appointments at capacity and admits a separate alternate', async () => {
    for (const [index, seat] of ['Chair', 'Member', 'Member'].entries()) {
      expect(await setAccess({ kind: 'committee', userId: members[index]!, seat: seat === 'Chair' ? 'Chair' : 'Member' })).toMatchObject({ ok: true })
    }
    const results = await Promise.all(members.slice(3, 5).map((userId) => setAccess({ kind: 'committee', userId, seat: 'Member' })))
    expect(results).toEqual(expect.arrayContaining([{ ok: true, data: null }, { ok: false, error: 'All regular seats are filled.' }]))
    expect(await setAccess({ kind: 'committee', userId: members[5]!, seat: 'Alternate' })).toMatchObject({ ok: true })
    expect(await prisma.grantCommitteeSeat.count({ where: { role: { not: 'ALTERNATE' } } })).toBe(4)
    expect(await prisma.auditLog.count({ where: { actorId: actor, action: 'grants.committee.appoint' } })).toBe(5)
    expect(await prisma.userPermission.count({ where: { userId: { in: members }, permission: 'grants.review' } })).toBe(0)
  })

  it('rejects a stale removal without deleting or auditing a replacement seat', async () => {
    const userId = members[0]!
    const assign = { kind: 'committee', userId } as const
    const remove = { ...assign, seat: null, expectedSeat: 'Member' } as const
    expect(await setAccess({ ...assign, seat: 'Member' })).toMatchObject({ ok: true })
    expect(await setAccess(remove)).toMatchObject({ ok: true })
    expect(await setAccess(remove)).toMatchObject({ ok: true })
    expect(await setAccess({ ...assign, seat: 'Alternate' })).toMatchObject({ ok: true })
    expect(await setAccess(remove)).toMatchObject({ ok: false, error: expect.stringContaining('seat changed') })
    expect(await prisma.grantCommitteeSeat.findUnique({ where: { userId } })).toMatchObject({ role: 'ALTERNATE' })
    expect(await prisma.auditLog.findMany({ where: { actorId: actor, entityId: userId, action: 'grants.committee.remove' }, select: { before: true, after: true } })).toEqual([
      { before: { role: 'MEMBER' }, after: { role: null } },
    ])
  })
})
