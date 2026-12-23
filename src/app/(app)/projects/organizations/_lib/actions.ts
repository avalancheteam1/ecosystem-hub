'use server'

import crypto from 'node:crypto'
import type { Prisma } from '@prisma/client'
import { revalidatePath } from 'next/cache'
import { after } from 'next/server'
import { z } from 'zod'
import { action, ActionError, ForbiddenError } from '@/lib/action'
import { recordAudit } from '@/lib/audit'
import { prisma } from '@/lib/db'
import { normalizeOrgName } from '@/lib/campus'
import { emailsConfirmed, sendMail, willEmail } from '@/lib/mailer'
import { rateLimit } from '@/lib/rate-limit'
import { hashInviteToken, INVITE_DAYS, INVITES_PER_HOUR, MAX_OPEN_INVITES, openInvite } from '../../_lib/invites'
import { lockProject } from '../../_lib/organization-access'
import { createOrganizationSchema, inviteTeammateSchema, organizationInviteToken, revokeOrganizationInviteSchema } from './schemas'

const INVALID_INVITE = 'This invitation is no longer valid'

async function requireOrganizationAdmin(tx: Prisma.TransactionClient, organizationId: string, userId: string) {
  const organization = await tx.projectOrganization.findFirst({
    where: { id: organizationId, members: { some: { userId, role: 'admin' } } },
    select: { organization: { select: { name: true } }, projectId: true, invitesPaused: true, project: { select: { currentVersion: { select: { name: true } } } } },
  })
  if (!organization) throw new ForbiddenError('Only an organization admin can manage invitations')
  return organization
}

async function inviterHasProjectAccess(tx: Prisma.TransactionClient, projectId: string, userId: string) {
  // Hold the membership against concurrent removal until the invitation write commits.
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM project_members WHERE "projectId" = ${projectId} AND "userId" = ${userId} FOR KEY SHARE`
  return rows.length > 0
}

export const createProjectOrganization = action({ schema: createOrganizationSchema, permission: 'user' }, async ({ projectId, name }, user) => {
  const organization = await prisma.$transaction(async (tx) => {
    const project = await lockProject(tx, projectId)
    if (!project || project.archivedAt || project.ownerId !== user.id) {
      throw new ForbiddenError('Only the owner of an active project can create its organization')
    }
    const existing = await tx.projectOrganization.findUnique({ where: { projectId }, select: { id: true } })
    if (existing) throw new ActionError('This project already has an organization')
    return tx.organization.create({
      data: {
        type: 'builder',
        name,
        normalizedName: normalizeOrgName(name),
        createdBy: { connect: { id: user.id } },
        projectOrganization: { create: { projectId, members: { create: { userId: user.id, role: 'admin' } } } },
      },
      select: { id: true },
    })
  })
  await recordAudit({ actorId: user.id, action: 'project_organization.create', entityType: 'Organization', entityId: organization.id, after: { projectId, type: 'builder', role: 'admin' } })
  revalidatePath('/projects', 'layout')
  return organization
})

export const inviteOrganizationTeammate = action({ schema: inviteTeammateSchema.extend({ emailsConfirmed }), permission: 'user' }, async ({ organizationId, email, emailsConfirmed }, user) => {
  const token = crypto.randomBytes(32).toString('base64url')
  const { invite, organizationName, projectName, emailed } = await prisma.$transaction(async (tx) => {
    const { projectId } = await requireOrganizationAdmin(tx, organizationId, user.id)
    const project = await lockProject(tx, projectId)
    const organization = await requireOrganizationAdmin(tx, organizationId, user.id)
    if (organization.invitesPaused) throw new ActionError('Project invitations are paused. Ask the project owner to enable them.')
    if (!project || project.archivedAt || !(await inviterHasProjectAccess(tx, organization.projectId, user.id))) {
      throw new ForbiddenError('You need access to the linked project to invite teammates')
    }
    const member = await tx.projectOrganizationMember.findFirst({
      where: { organizationId, user: { email: { equals: email, mode: 'insensitive' } } },
      select: { userId: true },
    })
    if (member) throw new ActionError('That person is already a member of this organization')
    const now = new Date()
    const pending = await tx.projectOrganizationInvite.count({ where: { organizationId, email: { not: email }, ...openInvite(now) } })
    if (pending >= MAX_OPEN_INVITES) throw new ActionError(`An organization can have up to ${MAX_OPEN_INVITES} open invitations. Revoke one before inviting another teammate.`)
    const emailed = await willEmail('organization-invite', [email], emailsConfirmed)
    if (!rateLimit(`project-invite:${user.id}`, { limit: INVITES_PER_HOUR, windowMs: 3_600_000 }).ok) throw new ActionError('Too many invitations sent. Try again in an hour.')
    await tx.projectOrganizationInvite.updateMany({
      where: { organizationId, email, ...openInvite(now) },
      data: { revokedAt: now },
    })
    const invite = await tx.projectOrganizationInvite.create({
      data: { organizationId, email, tokenHash: hashInviteToken(token), invitedById: user.id, expiresAt: new Date(now.getTime() + INVITE_DAYS * 86_400_000) },
      select: { id: true },
    })
    return { invite, organizationName: organization.organization.name, projectName: organization.project.currentVersion?.name ?? 'the linked project', emailed }
  })

  const url = `${process.env.NEXT_PUBLIC_SITE_URL || 'https://hub.team1.network'}/projects/organizations/invite/${token}`
  if (emailed) after(() => sendMail('organization-invite', email, {
    inviter: user.name, organization: organizationName, project: projectName, to: email, url, days: INVITE_DAYS,
  }, { confirmed: true }).catch(() => {})) // logged by sendMail
  await recordAudit({ actorId: user.id, action: 'project_organization.invite.create', entityType: 'ProjectOrganization', entityId: organizationId, after: { inviteId: invite.id } })
  revalidatePath(`/projects/organizations/${organizationId}`)
  revalidatePath('/projects')
  revalidatePath('/dashboard')
})

export const revokeOrganizationInvite = action({ schema: revokeOrganizationInviteSchema, permission: 'user' }, async ({ organizationId, inviteId }, user) => {
  await prisma.$transaction(async (tx) => {
    await requireOrganizationAdmin(tx, organizationId, user.id)
    const { count } = await tx.projectOrganizationInvite.updateMany({
      where: { id: inviteId, organizationId, ...openInvite() },
      data: { revokedAt: new Date() },
    })
    if (!count) throw new ActionError('This invitation is no longer pending')
  })
  await recordAudit({ actorId: user.id, action: 'project_organization.invite.revoke', entityType: 'ProjectOrganization', entityId: organizationId, before: { inviteId } })
  revalidatePath(`/projects/organizations/${organizationId}`)
  revalidatePath('/projects')
  revalidatePath('/dashboard')
})

export const acceptOrganizationInvite = action({ schema: z.object({ token: organizationInviteToken }), permission: 'user' }, async ({ token }, user) =>
  acceptOrganizationMembership({ tokenHash: hashInviteToken(token) }, user.id),
)

export const acceptOrganizationInviteById = action({ schema: z.object({ inviteId: z.string().cuid() }), permission: 'user' }, async ({ inviteId }, user) =>
  acceptOrganizationMembership({ id: inviteId }, user.id),
)

async function acceptOrganizationMembership(where: Prisma.ProjectOrganizationInviteWhereUniqueInput, userId: string) {
  const result = await prisma.$transaction(async (tx) => {
    const me = await tx.user.findUnique({ where: { id: userId }, select: { email: true, emailVerified: true } })
    if (!me?.emailVerified) throw new ForbiddenError('Sign in with the verified email that received the invitation')
    const match = await tx.projectOrganizationInvite.findUnique({
      where: { ...where, email: me.email.toLowerCase() },
      select: { id: true, organizationId: true, organization: { select: { projectId: true } } },
    })
    if (!match) throw new ForbiddenError(INVALID_INVITE)

    const { id, organizationId, organization: { projectId } } = match
    const project = await lockProject(tx, projectId)
    if (!project || project.archivedAt) throw new ActionError(INVALID_INVITE)
    const invite = await tx.projectOrganizationInvite.findUniqueOrThrow({ where: { id }, select: { acceptedAt: true, invitedById: true, organization: { select: { invitesPaused: true } } } })
    const memberKey = { organizationId, userId }
    if (invite.acceptedAt) {
      const membership = await tx.projectOrganizationMember.findUnique({ where: { organizationId_userId: memberKey }, select: { role: true } })
      if (!membership) throw new ActionError(INVALID_INVITE)
      const projectAccess = await tx.projectMember.findUnique({ where: { projectId_userId: { projectId, userId } }, select: { role: true } })
      return { organizationId, projectId, projectSlug: projectAccess ? project.slug : null, accepted: false, projectMemberAdded: false }
    }
    if (invite.organization.invitesPaused) throw new ActionError(INVALID_INVITE)
    if (!invite.invitedById || !(await inviterHasProjectAccess(tx, projectId, invite.invitedById))) throw new ActionError(INVALID_INVITE)
    const now = new Date()
    const claimed = await tx.projectOrganizationInvite.updateMany({ where: { id, ...openInvite(now) }, data: { acceptedAt: now } })
    if (!claimed.count) throw new ActionError(INVALID_INVITE)

    await tx.projectOrganizationMember.createMany({ data: memberKey, skipDuplicates: true })
    const added = await tx.projectMember.createMany({ data: { projectId, userId, role: 'reader', organizationReader: true }, skipDuplicates: true })
    return { organizationId, projectId, projectSlug: project.slug, accepted: true, projectMemberAdded: added.count > 0 }
  })
  if (result.accepted) {
    await recordAudit({ actorId: userId, action: 'project_organization.member.join', entityType: 'ProjectOrganization', entityId: result.organizationId, after: { role: 'member' } })
  }
  if (result.projectMemberAdded) {
    await recordAudit({ actorId: userId, action: 'project.member.join', entityType: 'Project', entityId: result.projectId, after: { role: 'reader', organizationId: result.organizationId } })
  }
  revalidatePath('/projects', 'layout')
  revalidatePath('/dashboard')
  return { organizationId: result.organizationId, projectSlug: result.projectSlug }
}

export const removeOrganizationMember = action({ schema: z.object({ organizationId: z.string().cuid(), userId: z.string().min(1) }), permission: 'user' }, async ({ organizationId, userId }, actor) => {
  const leaving = actor.id === userId
  const result = await prisma.$transaction(async (tx) => {
    const organization = await tx.projectOrganization.findFirst({
      where: { id: organizationId, members: { some: { userId: actor.id } } },
      select: { projectId: true },
    })
    if (!organization) throw new ForbiddenError('You are not a member of this organization')
    await lockProject(tx, organization.projectId)
    if (!leaving) await requireOrganizationAdmin(tx, organizationId, actor.id)
    const target = await tx.projectOrganizationMember.findUnique({ where: { organizationId_userId: { organizationId, userId } }, select: { role: true } })
    if (!target) throw new ActionError('This person is no longer an organization member')
    if (target.role === 'admin') throw new ActionError('Transfer organization administration before removing the admin')
    await tx.projectOrganizationMember.delete({ where: { organizationId_userId: { organizationId, userId } } })
    const projectAccess = await tx.projectMember.deleteMany({ where: { projectId: organization.projectId, userId, role: 'reader', organizationReader: true } })
    return { projectId: organization.projectId, removedProjectAccess: projectAccess.count > 0 }
  })
  await recordAudit({ actorId: actor.id, action: leaving ? 'project_organization.member.leave' : 'project_organization.member.remove', entityType: 'ProjectOrganization', entityId: organizationId, before: { userId } })
  if (result.removedProjectAccess) await recordAudit({ actorId: actor.id, action: 'project.member.remove', entityType: 'Project', entityId: result.projectId, before: { userId, role: 'reader', organizationId } })
  revalidatePath('/projects', 'layout')
  revalidatePath('/dashboard')
})
