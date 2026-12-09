import { afterEach, describe, expect, it, vi } from 'vitest'
import * as grants from '@/app/(site)/grants/_lib/queries'

const db = vi.hoisted(() => ({
  grantApplication: { findFirst: vi.fn(), count: vi.fn() },
  grantMilestone: { count: vi.fn() },
  projectVersion: { findUnique: vi.fn() },
  auditLog: { findMany: vi.fn() },
  $transaction: vi.fn((operations: Promise<unknown>[]) => Promise.all(operations)),
}))
vi.mock('@/lib/db', () => ({ prisma: db }))

afterEach(() => vi.clearAllMocks())

const application = {
  id: 'grant-1', projectId: 'project-1', projectVersionId: 'sealed-1',
  status: 'SUBMITTED', submittedAt: new Date(0), updatedAt: new Date(0),
  applicantId: 'owner-1', applicant: { name: 'Example owner' },
  projectVersion: { name: 'Submitted project' },
  project: { slug: 'example', currentVersion: { name: 'Newer draft' } },
  answers: { demoUrl: '', requestedAmount: '', fundingUse: '', fit: '', xContact: '', telegram: '', extraUrl: '' }, decisions: [], milestones: [],
}
const versions = [
  { id: 'sealed-1', projectId: 'project-1', name: 'Submitted project', number: 1, sealedAt: new Date(0) },
  { id: 'draft-2', projectId: 'project-1', name: 'Newer draft', number: 2, sealedAt: null },
]

function seedReviewCase(projectVersionId: string) {
  db.grantApplication.findFirst.mockResolvedValue({ ...application, projectVersionId })
  db.projectVersion.findUnique.mockImplementation(async ({ where }) => versions.find((version) =>
    where.id === version.id && where.projectId === version.projectId && (where.sealedAt?.not !== null || version.sealedAt !== null),
  ) ?? null)
}

describe('staff Grants case read boundary', () => {
  it('returns the pinned sealed version, not the current project draft', async () => {
    seedReviewCase('sealed-1')
    expect(await grants.getReviewGrant(application.id)).toMatchObject({
      submittedProject: { id: 'sealed-1', name: 'Submitted project', number: 1 },
    })
  })

  it('does not expose project content when the pointer is unsealed', async () => {
    seedReviewCase('draft-2')
    expect(await grants.getReviewGrant(application.id)).toMatchObject({ submittedProject: null })
  })

  it('uses the reviewer attached to the decision even when there is no audit entry', async () => {
    seedReviewCase('sealed-1')
    db.grantApplication.findFirst.mockResolvedValue({
      ...application,
      decisions: [{ id: 'decision-1', outcome: 'REJECTED', note: 'Not approved', createdAt: new Date(0), reviewer: { name: 'Example reviewer' } }],
    })
    db.auditLog.findMany.mockResolvedValue([])
    expect(await grants.getReviewGrant(application.id)).toMatchObject({ decisionReviewers: { 'decision-1': 'Example reviewer' } })
  })

  it('counts waiting applications and waiting evidence, not the whole case inventory', async () => {
    const applications = ['SUBMITTED', 'DRAFT', 'APPROVED', 'SUBMITTED', 'CHANGES_REQUESTED']
    const evidence = ['SUBMITTED', 'VERIFIED', 'PENDING', 'RETURNED']
    db.grantApplication.count.mockImplementation(async ({ where }) => applications.filter((status) => status === where.status).length)
    db.grantMilestone.count.mockImplementation(async ({ where }) => evidence.filter((status) => status === where.status).length)
    expect(await grants.getGrantReviewCounts()).toEqual({ applications: 2, evidence: 1 })
  })
})
