'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { action, ActionError, ForbiddenError } from '@/lib/action'
import { recordAudit } from '@/lib/audit'
import { EARN_ORG_TYPES, normalizeOrgName } from '@/lib/campus'
import { prisma } from '@/lib/db'
import { DEFAULT_EARN_ORGANIZATION_ID } from './organizations'

const fields = z.strictObject({
  name: z.string().trim().min(2).max(160).refine((name) => normalizeOrgName(name).length >= 2, 'Enter an organization name.'),
  type: z.enum(EARN_ORG_TYPES),
})

export const createEarnOrganization = action(
  { permission: 'earn.publish', schema: fields },
  async ({ name, type }, user) => {
    const id = await prisma.$transaction(async (tx) => {
      const org = await tx.organization.create({
        data: { name, type, normalizedName: normalizeOrgName(name), createdById: user.id },
        select: { id: true },
      })
      await recordAudit({ actorId: user.id, action: 'earn.organization.create', entityType: 'Organization', entityId: org.id, after: { name, type, hidden: false } }, tx)
      return org.id
    })
    revalidatePath('/admin/earn/organizations')
    return { id }
  },
)

export const updateEarnOrganization = action(
  { permission: 'earn.publish', schema: fields.extend({ id: z.string().trim().min(1).max(100), hidden: z.boolean() }) },
  async ({ id, name, type, hidden }, user) => {
    if (id === DEFAULT_EARN_ORGANIZATION_ID) throw new ActionError('The default team1 organization cannot be changed here.')
    const where = { id, type: { in: [...EARN_ORG_TYPES] } }
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM organizations WHERE id = ${id} FOR UPDATE`
      const before = await tx.organization.findUnique({ where, select: { name: true, type: true, hidden: true } })
      if (!before) throw new ForbiddenError('Earn organization not found.')
      const after = { name, type, hidden }
      if (before.name === name && before.type === type && before.hidden === hidden) return
      await tx.organization.update({ where, data: { ...after, normalizedName: normalizeOrgName(name) }, select: { id: true } })
      await recordAudit({ actorId: user.id, action: 'earn.organization.update', entityType: 'Organization', entityId: id, before, after }, tx)
    })
    revalidatePath('/admin/earn/organizations')
    revalidatePath('/admin/earn/new')
    revalidatePath('/admin/earn/[id]', 'page')
    revalidatePath('/earn')
    revalidatePath('/earn/[id]', 'page')
    return { id }
  },
)
