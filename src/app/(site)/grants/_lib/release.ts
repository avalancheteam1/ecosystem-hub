import 'server-only'
import type { Prisma } from '@prisma/client'
import { ActionError } from '@/lib/action-error'
import { recordAudits } from '@/lib/audit'
import { prisma } from '@/lib/db'
import { PROJECT_PROGRAMS, recordProjectActivity } from '@/lib/project-activity'
import { grantIntakeClosed, sameGrantDecisions } from './batch-release-rules'

type Db = Prisma.TransactionClient
type ReleaseInput = { batchId: string; decisionIds: string[] }

/** Cases the manager may release and count: not their own application, not of a project they belong to. */
const independentWhere = (managerId: string) =>
  ({ applicantId: { not: managerId }, project: { members: { none: { userId: managerId } } } }) satisfies Prisma.GrantApplicationWhereInput

async function heldResults(db: Db, managerId: string, batchId?: string) {
  const rows = await db.grantDecision.findMany({
    where: {
      state: 'HELD', outcome: { in: ['APPROVED', 'REJECTED'] },
      application: { status: 'SUBMITTED', reviewBatchId: batchId ?? { not: null }, ...independentWhere(managerId) },
    },
    orderBy: [{ application: { submittedAt: 'desc' } }, { id: 'desc' }],
    select: {
      id: true, outcome: true,
      application: { select: {
        id: true, projectId: true, projectVersionId: true, reviewBatchId: true, applicant: { select: { email: true } },
        projectVersion: { select: { name: true } }, project: { select: { slug: true } },
      } },
    },
  })
  return rows.map(({ id, outcome, application }) => ({
    decisionId: id, outcome: outcome as 'APPROVED' | 'REJECTED', applicationId: application.id, batchId: application.reviewBatchId,
    projectId: application.projectId, projectVersionId: application.projectVersionId,
    project: application.projectVersion?.name ?? application.project.slug, to: application.applicant.email,
  }))
}

/**
 * What the manager can release per batch. `recused` says only that a batch has open cases of their own projects, never
 * whether one is decided. The rows hold names and addresses: the page decides what reaches the client.
 */
export async function listGrantReleases(managerId: string) {
  const open = { status: { in: ['SUBMITTED', 'CHANGES_REQUESTED'] }, reviewBatchId: { not: null } } satisfies Prisma.GrantApplicationWhereInput
  const [held, independent, recused] = await prisma.$transaction(async (tx) => [
    await heldResults(tx, managerId),
    await tx.grantApplication.groupBy({ by: ['reviewBatchId'], where: { ...open, ...independentWhere(managerId) }, _count: true }),
    await tx.grantApplication.groupBy({ by: ['reviewBatchId'], where: { ...open, NOT: independentWhere(managerId) }, _count: true }),
  ] as const, { isolationLevel: 'RepeatableRead' })
  return (batchId: string) => {
    const results = held.filter((result) => result.batchId === batchId)
    return {
      results,
      undecided: (independent.find((row) => row.reviewBatchId === batchId)?._count ?? 0) - results.length,
      recused: recused.some((row) => row.reviewBatchId === batchId),
    }
  }
}

/** The held results behind the confirmed decision ids. Refuses unless they are all the manager can release now. */
export async function confirmedGrantResults(db: Db, { batchId, decisionIds }: ReleaseInput, managerId: string) {
  const batch = await db.grantReviewBatch.findUnique({ where: { id: batchId }, select: { endsAt: true } })
  if (!batch) throw new ActionError('Choose an existing review batch')
  if (!grantIntakeClosed(batch.endsAt, new Date())) throw new ActionError('Results can be released once intake has closed')
  const results = await heldResults(db, managerId, batchId)
  if (!sameGrantDecisions(decisionIds, results.map(({ decisionId }) => decisionId))) {
    throw new ActionError('The results changed since you opened this page. Reload and check them again.')
  }
  return results
}

/** Makes exactly the confirmed decisions visible, or nothing. */
export async function writeGrantRelease(input: ReleaseInput, managerId: string) {
  const results = await prisma.$transaction(async (tx) => {
    // Keeps the intake dates still. SHARE, because moving a case into the batch holds the case and needs a key lock here.
    await tx.$queryRaw`SELECT id FROM grant_review_batches WHERE id = ${input.batchId} FOR SHARE`
    // Applicants and reviewers change a case only under this lock, so the check below reads its final state.
    await tx.$queryRaw`
      SELECT id FROM grant_applications
      WHERE id IN (SELECT "applicationId" FROM grant_decisions WHERE id = ANY(${input.decisionIds})) ORDER BY id FOR UPDATE
    `
    const results = await confirmedGrantResults(tx, input, managerId)
    for (const outcome of ['APPROVED', 'REJECTED'] as const) {
      const ids = results.filter((result) => result.outcome === outcome).map(({ applicationId }) => applicationId)
      await tx.grantApplication.updateMany({ where: { id: { in: ids } }, data: { status: outcome, shortlistedAt: null } })
    }
    await tx.grantDecision.updateMany({ where: { id: { in: input.decisionIds } }, data: { state: 'RELEASED', releasedAt: new Date() } })
    await recordProjectActivity(tx, results.map(({ applicationId, projectId, projectVersionId, outcome }) => ({
      projectId, versionId: projectVersionId, program: 'grants', targetId: applicationId, targetName: PROJECT_PROGRAMS.grants.label,
      actorId: managerId, event: outcome === 'APPROVED' ? 'grant_approved' : 'rejected',
    })))
    return results
  })
  await recordAudits(results.map(({ applicationId, decisionId, outcome }) => ({
    actorId: managerId, action: 'grants.release', entityType: 'GrantApplication', entityId: applicationId,
    after: { batchId: input.batchId, decisionId, outcome },
  })))
}
