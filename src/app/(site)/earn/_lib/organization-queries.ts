import 'server-only'

import { EARN_ORG_TYPES } from '@/lib/campus'
import { prisma } from '@/lib/db'
import { requirePermission } from '@/lib/guards'

export async function listEarnOrganizations() {
  await requirePermission('earn.publish')
  return prisma.organization.findMany({
    where: { type: { in: [...EARN_ORG_TYPES] } },
    orderBy: [{ hidden: 'asc' }, { name: 'asc' }, { id: 'asc' }],
    select: { id: true, name: true, type: true, hidden: true, logoUrl: true },
  })
}
