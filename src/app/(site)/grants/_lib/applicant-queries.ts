import { prisma } from '@/lib/db'

/** Load the pinned version after the caller has confirmed access to the application. */
export function getSubmittedGrantProject(projectId: string, versionId: string) {
  return prisma.projectVersion.findUnique({ where: { id: versionId, projectId, sealedAt: { not: null } } })
}
