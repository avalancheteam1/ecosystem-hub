import type { Prisma } from '@prisma/client'
import { PROJECT_PROGRAMS, recordProjectActivity } from '@/lib/project-activity'

// Where project milestones (projects area) meet the programs that use them (Mini Grants): the projects area asks here
// instead of reading a program's internals.

/** Mini Grant application statuses that hold their project's milestones (open applications). Persisted enum values. */
export const OPEN_GRANT_STATUSES = ['SUBMITTED', 'CHANGES_REQUESTED', 'APPROVED'] as const

type Db = Pick<Prisma.TransactionClient, 'grantMilestone'>

/** The project has an open Mini Grant application, so it can't be deleted (archived): the grant still needs it. */
export async function hasOpenGrant(db: Pick<Prisma.TransactionClient, 'grantApplication'>, projectId: string) {
  return (await db.grantApplication.count({ where: { projectId, status: { in: [...OPEN_GRANT_STATUSES] } } })) > 0
}

/** The milestone is part of an open Mini Grant application, so it can't be deleted. */
export async function isMilestoneHeld(db: Db, milestoneId: string) {
  return (await db.grantMilestone.count({ where: { projectMilestoneId: milestoneId, application: { status: { in: [...OPEN_GRANT_STATUSES] } } } })) > 0
}

/** A delivery link was added: approved applications that still review the milestone get it in their history. Same tx. */
export async function recordMilestoneDelivery(tx: Prisma.TransactionClient, milestoneId: string, projectId: string, actorId: string) {
  const held = await tx.grantMilestone.findMany({
    where: { projectMilestoneId: milestoneId, OR: [{ fundingRequested: true }, { fundingRequested: null }], application: { status: 'APPROVED' }, deliveries: { none: { status: 'VERIFIED' } } },
    select: { application: { select: { id: true, projectVersionId: true } } },
  })
  await recordProjectActivity(tx, held.map(({ application }) => ({
    projectId, versionId: application.projectVersionId, program: 'grants' as const, targetId: application.id,
    targetName: PROJECT_PROGRAMS.grants.label, actorId, event: 'milestone_submitted' as const,
  })))
}
