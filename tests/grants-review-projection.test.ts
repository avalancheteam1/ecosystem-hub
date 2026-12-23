import { afterEach, describe, expect, it, vi } from 'vitest'
import * as grants from '@/app/(site)/grants/_lib/queries'

const db = vi.hoisted(() => ({
  grantApplication: { findFirst: vi.fn(), findMany: vi.fn(async () => []), count: vi.fn() },
  grantImpactSubmission: { count: vi.fn(async () => 3) },
  $queryRaw: vi.fn(),
  projectVersion: { findUnique: vi.fn() },
}))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/db', () => ({ prisma: db }))

afterEach(() => vi.clearAllMocks())

const application = {
  id: 'grant-1', projectId: 'project-1', projectVersionId: 'sealed-1',
  status: 'SUBMITTED', submittedAt: new Date(0), updatedAt: new Date(0),
  applicantId: 'owner-1', applicant: { name: 'Example owner' },
  projectVersion: { name: 'Submitted project' },
  project: { slug: 'example', currentVersion: { name: 'Newer draft' }, members: [] },
  answers: { demoUrl: '', demoInstructions: '', expectedOutcome: '', traction: '', requestedAmount: '', fundingUse: '', fit: '', xContact: '', telegram: '', extraUrl: '' }, decisions: [], milestones: [],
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
      decisions: [{ id: 'decision-1', outcome: 'REJECTED', note: 'Not approved', createdAt: new Date(0), state: 'RELEASED', releasedAt: null, reviewer: { name: 'Example reviewer' } }],
    })
    expect(await grants.getReviewGrant(application.id)).toMatchObject({ decisionReviewers: { 'decision-1': 'Example reviewer' } })
  })

  it('counts waiting applications and waiting evidence, not the whole case inventory', async () => {
    const applications = ['SUBMITTED', 'DRAFT', 'APPROVED', 'SUBMITTED', 'CHANGES_REQUESTED']
    db.grantApplication.count.mockImplementation(async ({ where }) => applications.filter((status) => status === where.status).length)
    // Waiting evidence is counted in SQL (covered by the PostgreSQL tests).
    db.$queryRaw.mockResolvedValue([{ count: 1 }])
    expect(await grants.getGrantReviewCounts()).toEqual({ applications: 2, evidence: 1, checkIns: 3 })
  })
})
