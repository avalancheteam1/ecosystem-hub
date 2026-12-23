'use server'

import crypto from 'node:crypto'
import type { Prisma } from '@prisma/client'
import { revalidatePath } from 'next/cache'
import { after } from 'next/server'
import { z } from 'zod'
import { action, ActionError, ForbiddenError } from '@/lib/action'
import { recordAudit } from '@/lib/audit'
import { hasOpenGrant, isMilestoneHeld, recordMilestoneDelivery } from '@/lib/project-milestones'
import { prisma } from '@/lib/db'
import { emailsConfirmed, sendMail, willEmail } from '@/lib/mailer'
import { rateLimit } from '@/lib/rate-limit'
import { shortId, slugify, withSuffix } from '@/lib/slug'
import { isOwnUpload } from '@/lib/storage'
import { IMAGE_KINDS } from '@/lib/image-kinds'
import { hashInviteToken, INVITE_DAYS, INVITES_PER_HOUR, MAX_OPEN_INVITES, openInvite } from './invites'
import { closeOrganizationInvites, lockProject } from './organization-access'
import { ASSIGNABLE_ROLES, canEditProject, canManageTeam, fieldsOf, MAX_MILESTONES, milestoneDeliveryError, milestoneDoneAt, planSave, TEAM_ROLES, versionChanged } from './rules'
import { milestoneSchema, milestoneUpdateSchema, projectFieldsSchema, type ProjectFields } from './schemas'

const siteUrl = () => process.env.NEXT_PUBLIC_SITE_URL || 'https://hub.team1.network'

async function membership(projectId: string, userId: string, db: Prisma.TransactionClient = prisma) {
  const m = await db.projectMember.findUnique({ where: { projectId_userId: { projectId, userId } }, select: { role: true } })
  if (!m) throw new ForbiddenError('You are not on this project')
  return m
}

async function requireWriter(projectId: string, userId: string) {
  const m = await membership(projectId, userId)
  if (!canEditProject(m.role)) throw new ForbiddenError('You can only view this project')
  return m
}

async function requireOwner(projectId: string, userId: string, db: Prisma.TransactionClient = prisma) {
  const m = await membership(projectId, userId, db)
  if (!canManageTeam(m.role)) throw new ForbiddenError('Only the owner can manage the team')
  return m
}

/** A submitted team can't grow past its hackathon's limit, and (unless allowed) nobody may end up on two submissions of one hackathon. */
async function assertCanJoinTeam(projectId: string, userId: string, db: Prisma.TransactionClient = prisma) {
  const running = await db.submission.findMany({
    where: { projectId, status: 'active', hackathon: { stages: { some: { judgingClosedAt: null } } } },
    include: { hackathon: { select: { id: true, teamSizeMax: true, allowMultipleSubmissions: true, event: { select: { name: true } } } }, project: { select: { _count: { select: { members: { where: { role: { in: TEAM_ROLES } } } } } } } },
  })
  for (const s of running) {
    if (s.hackathon.teamSizeMax != null && s.project._count.members + 1 > s.hackathon.teamSizeMax) throw new ActionError(`This team is at the ${s.hackathon.event.name} size limit (${s.hackathon.teamSizeMax})`)
    if (s.hackathon.allowMultipleSubmissions) continue
    const other = await db.submission.findFirst({ where: { hackathonId: s.hackathon.id, status: 'active', projectId: { not: projectId }, project: { members: { some: { userId, role: { in: TEAM_ROLES } } } } } })
    if (other) throw new ActionError(`Already on another team in ${s.hackathon.event.name}`)
  }
}

function versionData(f: ProjectFields) {
  return { ...f, deployedAddresses: f.deployedAddresses as object[], websites: f.websites as object[], socials: f.socials as object[] }
}

/** Images must be our own uploads for this project (or this user's pre-create uploads) - no hotlinked URLs. */
function assertOwnImages(f: ProjectFields, projectId: string | null, userId: string) {
  const owners = [`new-${userId}`, ...(projectId ? [projectId] : [])]
  const own = (url: string, kind: 'project-logo' | 'project-cover' | 'project-screenshot') => owners.some((o) => isOwnUpload(url, IMAGE_KINDS[kind].category, o))
  if (f.logoUrl && !own(f.logoUrl, 'project-logo')) throw new ActionError('Upload the logo here')
  if (f.coverUrl && !own(f.coverUrl, 'project-cover')) throw new ActionError('Upload the cover image here')
  if (f.screenshots.some((u) => !own(u, 'project-screenshot'))) throw new ActionError('Upload screenshots here')
}

export const createProject = action({ schema: z.object({ fields: projectFieldsSchema, milestones: z.array(milestoneSchema).max(MAX_MILESTONES).default([]) }), permission: 'user' }, async ({ fields, milestones }, user) => {
  assertOwnImages(fields, null, user.id)
  // Done needs a delivery link, which only the live project page asks for.
  if (milestones.some((m) => m.status === 'done')) throw new ActionError(milestoneDeliveryError('done', false, false)!)
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const project = await prisma.$transaction(async (tx) => {
        const p = await tx.project.create({
          data: {
            slug: withSuffix(slugify(fields.name), shortId()),
            ownerId: user.id,
            members: { create: { userId: user.id, role: 'owner' } },
            milestones: { create: milestones.map((m) => ({ ...m, doneAt: milestoneDoneAt(null, m.status, new Date()) })) },
          },
        })
        const v = await tx.projectVersion.create({ data: { projectId: p.id, number: 1, ...versionData(fields), createdById: user.id } })
        return tx.project.update({ where: { id: p.id }, data: { currentVersionId: v.id } })
      })
      await recordAudit({ actorId: user.id, action: 'project.create', entityType: 'Project', entityId: project.id, after: { name: fields.name, milestones: milestones.length } })
      revalidatePath('/projects')
      return { id: project.id, slug: project.slug }
    } catch (err) {
      if ((err as { code?: string }).code === 'P2002') continue // slug collision → new suffix
      throw err
    }
  }
  throw new ActionError('Could not create the project, try again')
})

/** Save edits into the project's draft (or a fresh draft if the latest version is sealed by a submission). */
export const saveProject = action(
  { schema: z.object({ projectId: z.string().min(1), fields: projectFieldsSchema }), permission: 'user' },
  async ({ projectId, fields }, user) => {
    await requireWriter(projectId, user.id)
    const project = await prisma.project.findUnique({ where: { id: projectId }, include: { currentVersion: true } })
    if (!project || project.archivedAt || !project.currentVersion) throw new ActionError('Project not found')
    assertOwnImages(fields, projectId, user.id)
    const cur = project.currentVersion
    const plan = planSave(cur, versionChanged(fieldsOf(cur), fields))
    if (plan === 'noop') return { slug: project.slug, changed: false }
    await prisma.$transaction(async (tx) => {
      if (plan === 'update-draft') {
        // sealedAt: null guard - if a submission sealed it meanwhile, fall through to a new draft.
        const r = await tx.projectVersion.updateMany({ where: { id: cur.id, sealedAt: null }, data: { ...versionData(fields), createdById: user.id } })
        if (r.count) return
      }
      const last = await tx.projectVersion.aggregate({ where: { projectId }, _max: { number: true } })
      const draft = await tx.projectVersion.create({ data: { projectId, number: (last._max.number ?? 0) + 1, ...versionData(fields), createdById: user.id } })
      await tx.project.update({ where: { id: projectId }, data: { currentVersionId: draft.id } })
    })
    await recordAudit({ actorId: user.id, action: 'project.update', entityType: 'Project', entityId: projectId, before: fieldsOf(cur), after: fields })
    revalidatePath(`/projects/${project.slug}`, 'layout')
    return { slug: project.slug, changed: true }
  },
)

/** Seal the draft as a version by hand (like a submission does), with a note on what changed. */
export const sealVersion = action(
  { schema: z.object({ projectId: z.string().min(1), note: z.string().trim().min(1, 'Say what changed').max(200) }), permission: 'user' },
  async ({ projectId, note }, user) => {
    await requireWriter(projectId, user.id)
    const project = await prisma.project.findUnique({ where: { id: projectId }, include: { currentVersion: { select: { id: true, number: true } } } })
    if (!project || project.archivedAt || !project.currentVersion) throw new ActionError('Project not found')
    // sealedAt: null guard - already sealed (no edits since, or a submission sealed it meanwhile) means nothing to save.
    const r = await prisma.projectVersion.updateMany({ where: { id: project.currentVersion.id, sealedAt: null }, data: { sealedAt: new Date(), note } })
    if (!r.count) throw new ActionError('Nothing changed since the last version - edit the project first')
    await recordAudit({ actorId: user.id, action: 'project.version.seal', entityType: 'ProjectVersion', entityId: project.currentVersion.id, after: { number: project.currentVersion.number, note } })
    revalidatePath(`/projects/${project.slug}`, 'layout')
    return null
  },
)

// ── Milestones: live list, writers and the owner edit ───────────────────────

async function editableProject(projectId: string, userId: string) {
  await requireWriter(projectId, userId)
  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { slug: true, archivedAt: true } })
  if (!project || project.archivedAt) throw new ActionError('Project not found')
  return project
}

export const addMilestone = action({ schema: milestoneSchema.extend({ projectId: z.string().min(1), update: milestoneUpdateSchema.optional() }), permission: 'user' }, async ({ projectId, update, ...m }, user) => {
  const project = await editableProject(projectId, user.id)
  if ((await prisma.projectMilestone.count({ where: { projectId } })) >= MAX_MILESTONES) throw new ActionError(`At most ${MAX_MILESTONES} milestones`)
  const invalid = milestoneDeliveryError(m.status, !!update, false)
  if (invalid) throw new ActionError(invalid)
  const row = await prisma.projectMilestone.create({ data: {
    projectId, ...m, doneAt: milestoneDoneAt(null, m.status, new Date()), ...(update && { evidence: { create: update } }),
  } })
  await recordAudit({ actorId: user.id, action: 'project.milestone.add', entityType: 'ProjectMilestone', entityId: row.id, after: m })
  revalidatePath(`/projects/${project.slug}`)
  return { id: row.id }
})

/** Updates the milestone; with `update` also adds a delivery link (append-only, earlier ones stay). Done needs one. */
export const updateMilestone = action({ schema: milestoneSchema.extend({ id: z.string().min(1), update: milestoneUpdateSchema.optional() }), permission: 'user' }, async ({ id, update, ...m }, user) => {
  const cur = await prisma.projectMilestone.findUnique({ where: { id } })
  if (!cur) throw new ActionError('Milestone not found')
  const project = await editableProject(cur.projectId, user.id)
  const invalid = milestoneDeliveryError(m.status, !!update, !!await prisma.projectMilestoneEvidence.count({ where: { milestoneId: id } }), cur.status === 'done')
  if (invalid) throw new ActionError(invalid)
  const added = await prisma.$transaction(async (tx) => {
    await tx.projectMilestone.update({ where: { id }, data: { ...m, doneAt: milestoneDoneAt(cur, m.status, new Date()) } })
    if (!update) return null
    const evidence = await tx.projectMilestoneEvidence.create({ data: { milestoneId: id, ...update } })
    await recordMilestoneDelivery(tx, id, cur.projectId, user.id)
    return evidence
  })
  await recordAudit({ actorId: user.id, action: 'project.milestone.update', entityType: 'ProjectMilestone', entityId: id, before: { title: cur.title, description: cur.description, deliverable: cur.deliverable, targetDate: cur.targetDate, status: cur.status }, after: { ...m, ...(added && { evidenceId: added.id }) } })
  revalidatePath(`/projects/${project.slug}`)
})

export const deleteMilestone = action({ schema: z.object({ id: z.string().min(1) }), permission: 'user' }, async ({ id }, user) => {
  const cur = await prisma.projectMilestone.findUnique({ where: { id } })
  if (!cur) throw new ActionError('Milestone not found')
  const project = await editableProject(cur.projectId, user.id)
  // An open Mini Grant application holds its milestones. The project lock orders this against a grant submission.
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM projects WHERE id = ${cur.projectId} FOR UPDATE`
    if (await isMilestoneHeld(tx, id)) throw new ActionError('This milestone is part of a Mini Grant application and can’t be deleted. You can still edit it.')
    await tx.projectMilestone.delete({ where: { id } })
  })
  await recordAudit({ actorId: user.id, action: 'project.milestone.delete', entityType: 'ProjectMilestone', entityId: id, before: { title: cur.title, targetDate: cur.targetDate, status: cur.status } })
  revalidatePath(`/projects/${project.slug}`)
})

export const inviteMember = action(
  { schema: z.object({ projectId: z.string().min(1), email: z.string().trim().toLowerCase().max(320).email('Enter a valid email'), role: z.enum(ASSIGNABLE_ROLES), emailsConfirmed }), permission: 'user' },
  async ({ projectId, email, role, emailsConfirmed }, user) => {
    await requireOwner(projectId, user.id)
    const project = await prisma.project.findUnique({ where: { id: projectId }, include: { currentVersion: { select: { name: true } } } })
    if (!project || project.archivedAt) throw new ActionError('Project not found')
    const already = await prisma.projectMember.findFirst({ where: { projectId, user: { email } }, select: { role: true, organizationReader: true } })
    if (already && !(already.role === 'reader' && already.organizationReader)) throw new ActionError('That person is already on the team')
    const open = await prisma.projectInvite.count({ where: { projectId, email: { not: email }, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } } })
    if (open >= MAX_OPEN_INVITES) throw new ActionError(`A project can have at most ${MAX_OPEN_INVITES} open invites - revoke some first`)
    const emailed = await willEmail('project-invite', [email], emailsConfirmed)
    if (!rateLimit(`project-invite:${user.id}`, { limit: INVITES_PER_HOUR, windowMs: 3_600_000 }).ok) throw new ActionError('Too many invites sent - try again in an hour')
    const token = crypto.randomBytes(32).toString('base64url')
    const [, invite] = await prisma.$transaction([
      prisma.projectInvite.updateMany({ where: { projectId, email, acceptedAt: null, revokedAt: null }, data: { revokedAt: new Date() } }),
      prisma.projectInvite.create({ data: { projectId, email, role, tokenHash: hashInviteToken(token), invitedById: user.id, expiresAt: new Date(Date.now() + INVITE_DAYS * 86_400_000) } }),
    ])
    const name = project.currentVersion?.name ?? 'a project'
    // After the response: errors are only logged, the owner doesn't wait on SMTP.
    if (emailed) after(() => sendMail('project-invite', email, { inviter: user.name, project: name, to: email, url: `${siteUrl()}/projects/invite/${token}`, days: INVITE_DAYS }, { confirmed: true }).catch(() => {})) // logged by sendMail
    await recordAudit({ actorId: user.id, action: 'project.invite.create', entityType: 'Project', entityId: projectId, after: { inviteId: invite.id, role } })
    revalidatePath(`/projects/${project.slug}`)
    return { emailed }
  },
)

export const revokeInvite = action({ schema: z.object({ inviteId: z.string().min(1) }), permission: 'user' }, async ({ inviteId }, user) => {
  const invite = await prisma.projectInvite.findUnique({ where: { id: inviteId }, include: { project: { select: { slug: true } } } })
  if (!invite) throw new ActionError('Invite not found')
  await requireOwner(invite.projectId, user.id)
  await prisma.projectInvite.update({ where: { id: inviteId }, data: { revokedAt: new Date() } })
  await recordAudit({ actorId: user.id, action: 'project.invite.revoke', entityType: 'Project', entityId: invite.projectId, before: { inviteId: invite.id } })
  revalidatePath(`/projects/${invite.project.slug}`)
  return null
})

export const acceptInvite = action({ schema: z.object({ token: z.string().min(20).max(100) }), permission: 'user' }, async ({ token }, user) =>
  joinViaInvite(await prisma.projectInvite.findUnique({ where: { tokenHash: hashInviteToken(token) }, include: { project: { select: { slug: true, archivedAt: true } } } }), user),
)

/** In-app accept (dashboard, projects list): the verified-email check below is what the emailed token proves too. */
export const acceptInviteById = action({ schema: z.object({ inviteId: z.string().min(1) }), permission: 'user' }, async ({ inviteId }, user) =>
  // Scoped to my own email, so a foreign invite id reveals nothing about who it was for.
  joinViaInvite(await prisma.projectInvite.findFirst({ where: { id: inviteId, email: user.email.toLowerCase() }, include: { project: { select: { slug: true, archivedAt: true } } } }), user),
)

type InviteRow = { id: string; projectId: string; email: string; role: string; acceptedAt: Date | null; revokedAt: Date | null; expiresAt: Date; project: { slug: string; archivedAt: Date | null } }

async function joinViaInvite(invite: InviteRow | null, user: { id: string }) {
  if (!invite || invite.revokedAt || invite.project.archivedAt) throw new ActionError('This invite is no longer valid')
  if (invite.acceptedAt) throw new ActionError('This invite was already used')
  if (invite.expiresAt < new Date()) throw new ActionError('This invite has expired - ask the team for a new one')
  const me = await prisma.user.findUnique({ where: { id: user.id }, select: { email: true, emailVerified: true } })
  if (!me?.emailVerified || me.email.toLowerCase() !== invite.email) {
    throw new ForbiddenError('Sign in with the verified email that received the project invitation')
  }
  const projectId = invite.projectId
  const result = await prisma.$transaction(async (tx) => {
    const project = await lockProject(tx, projectId)
    if (!project || project.archivedAt) throw new ActionError('This invite is no longer valid')
    const now = new Date()
    const claimed = await tx.projectInvite.updateMany({ where: { id: invite.id, ...openInvite(now) }, data: { acceptedAt: now } })
    if (!claimed.count) throw new ActionError('This invite is no longer valid')
    const member = await tx.projectMember.findUnique({ where: { projectId_userId: { projectId, userId: user.id } }, select: { id: true, role: true, organizationReader: true } })
    const replaceOrganizationAccess = member?.role === 'reader' && member.organizationReader
    if ((!member || replaceOrganizationAccess) && canEditProject(invite.role)) await assertCanJoinTeam(projectId, user.id, tx)
    if (replaceOrganizationAccess) {
      await tx.projectMember.update({ where: { id: member.id }, data: { role: invite.role, organizationReader: false } })
    }
    if (!member) await tx.projectMember.create({ data: { projectId, userId: user.id, role: invite.role } })
    return { slug: project.slug, role: !member || replaceOrganizationAccess ? invite.role : member.role, added: !member, replacedOrganizationAccess: replaceOrganizationAccess }
  })
  if (result.added || result.replacedOrganizationAccess) {
    await recordAudit({
      actorId: user.id, action: result.added ? 'project.member.join' : 'project.member.role', entityType: 'Project', entityId: projectId,
      before: result.replacedOrganizationAccess ? { userId: user.id, role: 'reader', organizationReader: true } : undefined,
      after: { userId: user.id, role: result.role, organizationReader: false },
    })
  }
  revalidatePath('/projects', 'layout')
  revalidatePath('/dashboard')
  return { slug: result.slug, role: result.role }
}

export const removeMember = action(
  { schema: z.object({ projectId: z.string().min(1), userId: z.string().min(1) }), permission: 'user' },
  async ({ projectId, userId }, user) => {
    const leaving = userId === user.id
    await prisma.$transaction(async (tx) => {
      await lockProject(tx, projectId)
      const me = await membership(projectId, user.id, tx)
      if (!leaving && !canManageTeam(me.role)) throw new ForbiddenError('Only the owner can remove team members')
      const target = await tx.projectMember.findUnique({ where: { projectId_userId: { projectId, userId } } })
      if (!target) throw new ActionError('Not on this team')
      if (target.role === 'owner') throw new ActionError(leaving ? 'Transfer ownership before you leave' : 'The owner cannot be removed')
      await tx.projectMember.delete({ where: { id: target.id } })
      const organization = await tx.projectOrganization.findUnique({ where: { projectId }, select: { id: true } })
      if (organization) await closeOrganizationInvites(tx, organization.id, userId)
    })
    await recordAudit({ actorId: user.id, action: leaving ? 'project.member.leave' : 'project.member.remove', entityType: 'Project', entityId: projectId, before: { userId } })
    revalidatePath('/projects', 'layout')
    revalidatePath('/dashboard')
    return null
  },
)

export const transferOwnership = action(
  { schema: z.object({ projectId: z.string().min(1), userId: z.string().min(1), transferOrganization: z.boolean().default(false) }), permission: 'user' },
  async ({ projectId, userId, transferOrganization }, user) => {
    if (userId === user.id) throw new ActionError('Choose another teammate')
    const organization = await prisma.$transaction(async (tx) => {
      const project = await lockProject(tx, projectId)
      if (!project || project.archivedAt || project.ownerId !== user.id) throw new ForbiddenError('Only the owner of an active project can transfer it')
      const target = await membership(projectId, userId, tx).catch(() => { throw new ActionError('The new owner must be on the team') })
      if (target.role === 'reader') await assertCanJoinTeam(projectId, userId, tx)
      const linked = await tx.projectOrganization.findUnique({
        where: { projectId }, select: { id: true, members: { where: { userId: user.id, role: 'admin' }, select: { userId: true } } },
      })
      if (transferOrganization && !linked?.members.length) throw new ForbiddenError('Only the organization admin can transfer organization administration')
      if (linked) {
        await closeOrganizationInvites(tx, linked.id)
        await tx.projectOrganization.update({ where: { id: linked.id }, data: { invitesPaused: !transferOrganization } })
        if (transferOrganization) {
          await tx.projectOrganizationMember.update({ where: { organizationId_userId: { organizationId: linked.id, userId: user.id } }, data: { role: 'member' } })
          await tx.projectOrganizationMember.upsert({
            where: { organizationId_userId: { organizationId: linked.id, userId } },
            create: { organizationId: linked.id, userId, role: 'admin' }, update: { role: 'admin' },
          })
        }
      }
      await tx.projectMember.update({ where: { projectId_userId: { projectId, userId: user.id } }, data: { role: 'writer' } })
      await tx.projectMember.update({ where: { projectId_userId: { projectId, userId } }, data: { role: 'owner', organizationReader: false } })
      await tx.project.update({ where: { id: projectId }, data: { ownerId: userId } })
      return linked
    })
    await recordAudit({ actorId: user.id, action: 'project.owner.transfer', entityType: 'Project', entityId: projectId, before: { ownerId: user.id }, after: { ownerId: userId } })
    if (organization) await recordAudit({ actorId: user.id, action: transferOrganization ? 'project_organization.admin.transfer' : 'project_organization.invites.pause', entityType: 'ProjectOrganization', entityId: organization.id, after: { invitesPaused: !transferOrganization, ...(transferOrganization ? { adminId: userId } : {}) } })
    revalidatePath('/projects', 'layout')
    revalidatePath('/dashboard')
    return null
  },
)

export const enableOrganizationInvites = action({ schema: z.object({ projectId: z.string().min(1) }), permission: 'user' }, async ({ projectId }, user) => {
  const organizationId = await prisma.$transaction(async (tx) => {
    const project = await lockProject(tx, projectId)
    if (!project || project.archivedAt || project.ownerId !== user.id) throw new ForbiddenError('Only the project owner can enable linked organization invitations')
    const organization = await tx.projectOrganization.findUnique({ where: { projectId }, select: { id: true, invitesPaused: true } })
    if (!organization?.invitesPaused) return null
    await tx.projectOrganization.update({ where: { id: organization.id }, data: { invitesPaused: false } })
    return organization.id
  })
  if (organizationId) await recordAudit({ actorId: user.id, action: 'project_organization.invites.enable', entityType: 'ProjectOrganization', entityId: organizationId, before: { invitesPaused: true }, after: { invitesPaused: false } })
  revalidatePath('/projects', 'layout')
})

export const setMemberRole = action(
  { schema: z.object({ projectId: z.string().min(1), userId: z.string().min(1), role: z.enum(ASSIGNABLE_ROLES) }), permission: 'user' },
  async ({ projectId, userId, role }, user) => {
    const target = await prisma.$transaction(async (tx) => {
      await lockProject(tx, projectId)
      await requireOwner(projectId, user.id, tx)
      const member = await tx.projectMember.findUnique({ where: { projectId_userId: { projectId, userId } } })
      if (!member) throw new ActionError('Not on this team')
      if (member.role === 'owner') throw new ActionError('Transfer ownership to change the owner')
      if (member.role === role && !member.organizationReader) return null
      if (member.role === 'reader' && canEditProject(role)) await assertCanJoinTeam(projectId, userId, tx)
      await tx.projectMember.update({ where: { id: member.id }, data: { role, organizationReader: false } })
      return member
    })
    if (!target) return null
    await recordAudit({ actorId: user.id, action: 'project.member.role', entityType: 'Project', entityId: projectId, before: { userId, role: target.role, organizationReader: target.organizationReader }, after: { userId, role, organizationReader: false } })
    revalidatePath('/projects', 'layout')
    return null
  },
)

/** Owner-only soft delete: sets archivedAt, which hides the project everywhere. Sealed versions and past submissions stay intact. */
export const deleteProject = action({ schema: z.object({ projectId: z.string().min(1) }), permission: 'user' }, async ({ projectId }, user) => {
  const organization = await prisma.$transaction(async (tx) => {
    const project = await lockProject(tx, projectId)
    if (!project || project.ownerId !== user.id) throw new ForbiddenError('Only the owner can delete the project')
    if (project.archivedAt) throw new ActionError('Project not found')
    const running = await tx.submission.count({ where: { projectId, status: 'active', hackathon: { resultsPublishedAt: null, prizes: { none: { publishedAt: { not: null } } } } } })
    if (running) throw new ActionError('This project is in a running hackathon - withdraw the submission first')
    if (await hasOpenGrant(tx, projectId)) throw new ActionError('This project has an open Mini Grant application - it can’t be deleted while the grant is in review or approved')
    await tx.project.update({ where: { id: projectId }, data: { archivedAt: new Date() } })
    await tx.projectInvite.updateMany({ where: { projectId, acceptedAt: null, revokedAt: null }, data: { revokedAt: new Date() } })
    const linked = await tx.projectOrganization.findUnique({ where: { projectId }, select: { id: true } })
    if (linked) await closeOrganizationInvites(tx, linked.id)
    return linked
  })
  await recordAudit({ actorId: user.id, action: 'project.delete', entityType: 'Project', entityId: projectId, before: { archivedAt: null }, after: { archivedAt: true } })
  if (organization) await recordAudit({ actorId: user.id, action: 'project_organization.project.archive', entityType: 'ProjectOrganization', entityId: organization.id, after: { projectId } })
  revalidatePath('/projects', 'layout')
  revalidatePath('/dashboard')
  return null
})
