import 'server-only'
import type { Prisma } from '@prisma/client'

/** Serialize transitions that change the linked project's ownership or who can grant access. */
export async function lockProject(tx: Prisma.TransactionClient, projectId: string) {
  const [project] = await tx.$queryRaw<{ ownerId: string; slug: string; archivedAt: Date | null }[]>`
    SELECT "ownerId", slug, "archivedAt" FROM projects WHERE id = ${projectId} FOR UPDATE`
  return project
}

export function closeOrganizationInvites(tx: Prisma.TransactionClient, organizationId: string, invitedById?: string) {
  return tx.projectOrganizationInvite.updateMany({
    where: { organizationId, acceptedAt: null, revokedAt: null, invitedById },
    data: { revokedAt: new Date() },
  })
}
