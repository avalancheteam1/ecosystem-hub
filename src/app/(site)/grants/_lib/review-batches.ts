import 'server-only'
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db'

/** Order first-submission selection and window edits without changing old assignments. */
export async function lockGrantBatchWindows(tx: Prisma.TransactionClient) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('grants.review-batches'))`
}

export async function findGrantBatchForSubmission(tx: Prisma.TransactionClient, submittedAt: Date) {
  const batch = await tx.grantReviewBatch.findFirst({
    where: { startsAt: { lte: submittedAt }, endsAt: { gt: submittedAt } },
    orderBy: { startsAt: 'desc' },
    select: { id: true },
  })
  return batch?.id ?? null
}

export function listGrantReviewBatches() {
  return prisma.grantReviewBatch.findMany({
    orderBy: { startsAt: 'desc' },
    select: { id: true, name: true, startsAt: true, endsAt: true },
  })
}

export function listManagedGrantReviewBatches() {
  return prisma.grantReviewBatch.findMany({
    orderBy: { startsAt: 'desc' },
    select: { id: true, name: true, startsAt: true, endsAt: true, updatedAt: true, _count: { select: { applications: true } } },
  })
}
