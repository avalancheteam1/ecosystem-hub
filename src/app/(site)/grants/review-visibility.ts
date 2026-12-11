import 'server-only'
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db'

export function independentReviewerWhere(reviewerId: string): Prisma.GrantApplicationWhereInput {
  return { applicantId: { not: reviewerId }, project: { members: { none: { userId: reviewerId } } } }
}

/** Shortlist audit entries follow the same recusal rule as the staff shortlist. */
export async function grantShortlistAuditVisibility(reviewerId: string): Promise<Prisma.AuditLogWhereInput> {
  const recused = await prisma.grantApplication.findMany({
    where: { NOT: independentReviewerWhere(reviewerId) },
    select: { id: true },
  })
  return {
    NOT: {
      action: 'grants.shortlist',
      entityType: 'GrantApplication',
      entityId: { in: recused.map(({ id }) => id) },
    },
  }
}
