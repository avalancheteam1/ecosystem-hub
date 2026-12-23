import 'server-only'
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db'
import { impactAcceptedAt } from './impact'
import { canReviewGrantMilestoneDelivery } from './rules'

export async function grantImpactAnchor(db: Pick<Prisma.TransactionClient, 'grantMilestone'>, applicationId: string) {
  const milestones = await db.grantMilestone.findMany({
    where: { applicationId },
    select: {
      fundingRequested: true,
      deliveries: { where: { status: 'VERIFIED' }, orderBy: { createdAt: 'asc' }, take: 1, select: { createdAt: true } },
    },
  })
  const funded = milestones.filter(({ fundingRequested }) => canReviewGrantMilestoneDelivery(fundingRequested))
  return impactAcceptedAt(funded.map(({ deliveries }) => deliveries[0]?.createdAt ?? null))
}

const measureSelect = {
  id: true, revision: true, title: true, question: true, kind: true, unit: true, statuses: true,
  definition: true, window: true, baseline: true, baselineSource: true, target90: true, target180: true,
  evidence: true, confirmedAt: true,
} satisfies Prisma.GrantImpactMeasureSelect

const submissionSelect = {
  id: true, day: true, value: true, fromDate: true, throughDate: true, evidenceUrl: true, note: true, createdAt: true,
  measure: { select: { revision: true, title: true, unit: true } },
  review: { select: { outcome: true, message: true } },
} satisfies Prisma.GrantImpactSubmissionSelect

export async function getGrantImpact(applicationId: string, staff: boolean) {
  const where = { applicationId, confirmedAt: { not: null } }
  const [measure, setup, acceptedAt, submissions, latestOwner] = await Promise.all([
    prisma.grantImpactMeasure.findFirst({ where, orderBy: { revision: 'desc' }, select: measureSelect }),
    staff ? prisma.grantImpactMeasure.findMany({
      where: { applicationId }, orderBy: { revision: 'desc' },
      select: { ...measureSelect, updatedAt: true, changeReason: true },
    }) : Promise.resolve([]),
    grantImpactAnchor(prisma, applicationId),
    staff ? prisma.grantImpactSubmission.findMany({
      where: { measure: where }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { ...submissionSelect, review: { select: { ...submissionSelect.review.select, nextAction: true } } },
    }) : prisma.grantImpactSubmission.findMany({
      where: { measure: where }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: submissionSelect,
    }),
    staff ? prisma.grantImpactMeasure.findFirst({
      where: { applicationId }, orderBy: { revision: 'desc' },
      select: { owner: { select: { name: true } } },
    }) : Promise.resolve(null),
  ])
  return { measure, setup, acceptedAt, submissions, ownerName: latestOwner?.owner?.name ?? null }
}

export type GrantImpact = Awaited<ReturnType<typeof getGrantImpact>>
