import 'server-only'
import type { Prisma } from '@prisma/client'

export const activeAward = { submission: { status: 'active', entries: { some: {} } } } satisfies Prisma.AwardWhereInput
/** What the public may see: active awards of a published prize, or of a hackathon published before per-prize publication. */
export const publicAward = { ...activeAward, prize: { OR: [{ publishedAt: { not: null } }, { hackathon: { resultsPublishedAt: { not: null } } }] } } satisfies Prisma.AwardWhereInput

export async function lockAwardPublication(tx: Prisma.TransactionClient, hackathonId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${hackathonId}))`
}

/** Lift the legacy global flag once, inside the same lock as the requested results edit. */
export async function convertLegacyPublication(tx: Prisma.TransactionClient, hackathonId: string) {
  const h = await tx.hackathon.findUniqueOrThrow({ where: { id: hackathonId }, select: { resultsPublishedAt: true } })
  if (!h.resultsPublishedAt) return
  await tx.hackathonPrize.updateMany({ where: { hackathonId, publishedAt: null, awards: { some: {} } }, data: { publishedAt: h.resultsPublishedAt } })
  await tx.hackathon.update({ where: { id: hackathonId }, data: { resultsPublishedAt: null } })
}
