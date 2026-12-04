'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { action, ActionError, ForbiddenError } from '@/lib/action'
import { recordAudit } from '@/lib/audit'
import { EARN_ORG_TYPES, normalizeOrgName } from '@/lib/campus'
import { prisma } from '@/lib/db'
import { IMAGE_KINDS } from '@/lib/image-kinds'
import { isOwnUpload } from '@/lib/storage'
import { DEFAULT_EARN_ORGANIZATION_ID } from './organizations'

const fields = z.strictObject({
  name: z.string().trim().min(2).max(160).refine((name) => normalizeOrgName(name).length >= 2, 'Enter an organization name.'),
  type: z.enum(EARN_ORG_TYPES),
})
const organizationId = z.string().trim().min(1).max(100)
const logoUrl = z.string().trim().min(1).max(2048).nullable()
const updateFields = z.union([
  fields.extend({ id: organizationId, hidden: z.boolean(), logoUrl: logoUrl.optional() }),
  z.strictObject({ id: organizationId, logoUrl }),
])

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
  { permission: 'earn.publish', schema: updateFields },
  async (input, user) => {
    const { id, logoUrl } = input
    const editDetails = 'name' in input
    if (id === DEFAULT_EARN_ORGANIZATION_ID && editDetails) throw new ActionError('Only the logo of the default team1 organization can be changed here.')
    const where = { id, type: { in: [...EARN_ORG_TYPES] } }
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM organizations WHERE id = ${id} FOR UPDATE`
      const before = await tx.organization.findUnique({ where, select: { name: true, type: true, hidden: true, logoUrl: true } })
      if (!before) throw new ForbiddenError('Earn organization not found.')
      if (logoUrl && !isOwnUpload(logoUrl, IMAGE_KINDS['earn-organization-logo'].category, id)) {
        throw new ForbiddenError('Choose a logo uploaded for this organization.')
      }
      const after = {
        name: editDetails ? input.name : before.name,
        type: editDetails ? input.type : before.type,
        hidden: editDetails ? input.hidden : before.hidden,
        logoUrl: logoUrl === undefined ? before.logoUrl : logoUrl,
      }
      if (before.name === after.name && before.type === after.type && before.hidden === after.hidden && before.logoUrl === after.logoUrl) return
      const logoChange = logoUrl === undefined ? {} : { logoUrl }
      const data = editDetails ? { name: input.name, type: input.type, hidden: input.hidden, normalizedName: normalizeOrgName(input.name), ...logoChange } : logoChange
      await tx.organization.update({ where, data, select: { id: true } })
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
