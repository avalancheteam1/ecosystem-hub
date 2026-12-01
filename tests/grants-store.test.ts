import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { PrismaClient } from '@prisma/client'

const url = process.env.GRANTS_TEST_DATABASE_URL
if (url && !new URL(url).pathname.endsWith('_test')) throw new Error('GRANTS_TEST_DATABASE_URL must point to a database ending in _test')

const prefix = 'grant-test-' + randomUUID()
const owner = prefix + '-owner'
const reviewer = prefix + '-reviewer'
const reader = prefix + '-reader'
const projectId = prefix + '-project'
const versionId = prefix + '-version'
const answers = {
  demoUrl: 'https://example.com/demo', requestedAmount: '2000.50', fundingUse: 'Private funding detail', fit: 'We maintain the code',
  xContact: '@private_handle', telegram: '', extraUrl: '',
}
const milestones = [{ title: 'Prototype', description: 'Ship a demo' }, { title: 'Docs', description: 'Document the work' }]
const draft = { projectId, answers, milestones }
let prisma: PrismaClient
let store: typeof import('@/app/(site)/grants/_lib/store')
let queries: typeof import('@/app/(site)/grants/_lib/queries')

async function submitted() {
  const { id } = await store.writeGrantDraft(draft, owner)
  await store.writeGrantSubmission({ ...draft, id }, owner)
  const row = await prisma.grantApplication.findUniqueOrThrow({ where: { id } })
  return { id, submittedAt: row.submittedAt!.toISOString() }
}

describe.skipIf(!url)('Grants PostgreSQL', () => {
  beforeAll(async () => {
    vi.stubEnv('DATABASE_URL', url)
    ;({ prisma } = await import('@/lib/db'))
    store = await import('@/app/(site)/grants/_lib/store')
    queries = await import('@/app/(site)/grants/_lib/queries')
    await prisma.user.createMany({ data: [owner, reviewer, reader].map((id) => ({ id, name: id, email: id + '@example.test' })) })
    await prisma.project.create({ data: { id: projectId, ownerId: owner, slug: projectId, members: { create: [{ userId: owner, role: 'owner' }, { userId: reader, role: 'reader' }] } } })
    await prisma.projectVersion.create({ data: { id: versionId, projectId, number: 1, name: 'Grant sample', shortDescription: 'Sample', fullDescription: 'A sample project' } })
    await prisma.project.update({ where: { id: projectId }, data: { currentVersionId: versionId } })
  })

  afterAll(async () => {
    if (!prisma) return
    await prisma.auditLog.deleteMany({ where: { actorId: { in: [owner, reviewer, reader] } } })
    await prisma.grantApplication.deleteMany({ where: { projectId } })
    await prisma.project.updateMany({ where: { id: projectId }, data: { currentVersionId: null } })
    await prisma.project.deleteMany({ where: { id: projectId } })
    await prisma.user.deleteMany({ where: { id: { in: [owner, reviewer, reader] } } })
    await prisma.$disconnect()
    vi.unstubAllEnvs()
  })

  it('keeps drafts private and prevents unauthorized reads, edits and submission', async () => {
    await expect(store.writeGrantDraft(draft, reader)).rejects.toThrow('Only project owners and writers')
    const { id } = await store.writeGrantDraft({ ...draft, answers: { ...answers, demoUrl: '' }, milestones: [] }, owner)
    expect(await queries.getApplicantGrant(reader, id)).toBeNull()
    expect(await queries.getReviewGrant(id)).toBeNull()
    expect((await queries.listReviewGrants()).rows.some((row) => row.id === id)).toBe(false)
    await expect(store.writeGrantDraft({ ...draft, id }, reader)).rejects.toThrow('Application not found')
    await expect(store.writeGrantSubmission({ ...draft, id }, reader)).rejects.toThrow('Application not found')
    await expect(store.writeGrantSubmission({ ...draft, id, milestones: [] }, owner)).rejects.toThrow('Complete the required')
    expect((await prisma.grantApplication.findUniqueOrThrow({ where: { id } })).status).toBe('DRAFT')
  })

  it('seals and audits once, keeps revised drafts private, and rejects stale or self-review', async () => {
    const sample = await submitted()
    const { id } = sample
    expect(await prisma.projectVersion.findUniqueOrThrow({ where: { id: versionId } })).toMatchObject({ note: 'Submitted for a Mini Grant', sealedAt: expect.any(Date) })
    await expect(store.writeGrantDecision({ ...sample, outcome: 'APPROVED', note: 'Own case' }, owner)).rejects.toThrow('your own application')
    await store.writeGrantDecision({ ...sample, outcome: 'CHANGES_REQUESTED', note: 'Please clarify deployment.' }, reviewer)
    await store.writeGrantDraft({ ...draft, id, answers: { ...answers, fit: 'A revised answer' } }, owner)
    expect((await queries.getReviewGrant(id))?.answers.fit).toBe('')
    expect((await queries.getApplicantGrant(owner, id))?.answers.fit).toBe('A revised answer')
    await store.writeGrantSubmission({ ...draft, id, answers: { ...answers, fit: 'A revised answer' } }, owner)
    await expect(store.writeGrantDecision({ ...sample, outcome: 'APPROVED', note: 'Old submission' }, reviewer)).rejects.toThrow('changed since')
    const fresh = await queries.getReviewGrant(id)
    expect(fresh?.answers.fit).toBe('A revised answer')
    expect(fresh?.projectVersionId).toBe(versionId)
    expect(await prisma.auditLog.count({ where: { action: 'grants.seal_project_version', entityId: versionId } })).toBe(1)
    await expect(prisma.projectVersion.delete({ where: { id: versionId } })).rejects.toMatchObject({ code: 'P2003' })
    await expect(prisma.project.delete({ where: { id: projectId } })).rejects.toMatchObject({ code: 'P2003' })
  })

  it('approves directly, verifies independent milestones and audits only structured outcomes', async () => {
    const sample = await submitted()
    const { id } = sample
    const m = (await prisma.grantMilestone.findMany({ where: { applicationId: id }, orderBy: { position: 'asc' } })).map(({ id }) => id)
    const payload = (milestoneId: string) => ({ id, milestoneId, evidence: 'https://example.com/private-evidence' })
    await expect(store.writeGrantDelivery(payload(m[0]!), owner)).rejects.toThrow('not accepting evidence')
    await store.writeGrantDecision({ ...sample, outcome: 'APPROVED', note: 'Private decision note' }, reviewer)
    await Promise.all(m.map((milestoneId) => store.writeGrantDelivery(payload(milestoneId), owner)))
    const submissions = await prisma.grantDelivery.findMany({ where: { milestoneId: { in: m } } })
    const delivery = (milestoneId: string) => ({ id, milestoneId, deliveryId: submissions.find((d) => d.milestoneId === milestoneId)!.id, note: 'Private milestone note' })
    await store.writeGrantDeliveryReview({ ...delivery(m[0]!), outcome: 'VERIFIED' }, reviewer)
    await store.writeGrantDeliveryReview({ ...delivery(m[1]!), outcome: 'RETURNED' }, reviewer)
    await store.writeGrantDelivery(payload(m[1]!), owner)
    await expect(store.writeGrantDeliveryReview({ ...delivery(m[1]!), outcome: 'VERIFIED' }, reviewer)).rejects.toThrow('changed since')
    const result = await queries.getApplicantGrant(owner, id)
    expect(result?.status).toBe('APPROVED')
    expect(result?.milestones.map(({ status, deliveries }) => [status, deliveries.length])).toEqual([['VERIFIED', 1], ['SUBMITTED', 2]])
    const logs = await prisma.auditLog.findMany({ where: { entityId: id } })
    expect(logs).toHaveLength(8)
    expect(logs.find((log) => log.action === 'grants.decide')?.after).toMatchObject({ outcome: 'APPROVED', amountCents: 200050, decisionId: expect.any(String) })
    expect(JSON.stringify(logs)).not.toMatch(/Private|private_handle|private-evidence/)
  })

  it('records withdrawal in project activity and refuses later decisions', async () => {
    const sample = await submitted()
    const { id } = sample
    await store.writeGrantWithdrawal(id, owner)
    expect(await prisma.projectActivity.findFirst({ where: { targetId: id, program: 'grants', event: 'withdrawn' } })).toMatchObject({ versionId, actorId: owner })
    expect((await queries.getReviewGrant(id))?.status).toBe('WITHDRAWN')
    await expect(store.writeGrantDecision({ ...sample, outcome: 'REJECTED', note: 'Too late' }, reviewer)).rejects.toThrow('changed since')
  })
})
