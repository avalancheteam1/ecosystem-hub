import 'server-only'

import { prisma } from '@/lib/db'
import { grantCommitteeRoleLabels } from './access-roster'

const review = 'grants.review'
const personSelect = {
  id: true,
  name: true,
  email: true,
  roles: { where: { role: { permissions: { has: review } } }, select: { role: { select: { label: true } } } },
  permissions: { where: { permission: review }, select: { id: true } },
  grantCommitteeSeat: { select: { role: true } },
} as const

export async function listGrantsAccess(q?: string) {
  const [assigned, found] = await Promise.all([
    prisma.user.findMany({
      where: { OR: [
        { permissions: { some: { permission: review } } },
        { roles: { some: { role: { permissions: { has: review } } } } },
        { grantCommitteeSeat: { isNot: null } },
      ] },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      select: personSelect,
    }),
    q && q.length >= 2 ? prisma.user.findMany({
      where: { OR: [{ name: { contains: q, mode: 'insensitive' } }, { email: { contains: q, mode: 'insensitive' } }] },
      orderBy: [{ name: 'asc' }, { id: 'asc' }], take: 30, select: personSelect,
    }) : [],
  ])
  const foundIds = new Set(found.map((user) => user.id))
  const people = [...new Map([...assigned, ...found].map((user) => [user.id, user])).values()].map((user) => ({
    id: user.id,
    name: user.name,
    email: user.email,
    selectable: foundIds.has(user.id),
    directReviewer: user.permissions.length > 0,
    reviewerRoles: user.roles.map(({ role }) => role.label),
    accessHref: `/admin/access/users/${user.id}`,
    seat: user.grantCommitteeSeat ? grantCommitteeRoleLabels[user.grantCommitteeSeat.role] : undefined,
  }))

  return { people, matchCount: found.length }
}
