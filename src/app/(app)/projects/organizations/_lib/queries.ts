import 'server-only'
import { prisma } from '@/lib/db'
import { hashInviteToken, openInvite } from '../../_lib/invites'
import { organizationInviteToken } from './schemas'

export async function listMyOrganizations(userId: string) {
  const memberships = await prisma.projectOrganizationMember.findMany({
    where: { userId },
    select: { role: true, organization: { select: { organization: { select: { id: true, name: true } } } } },
    orderBy: [{ organization: { organization: { name: 'asc' } } }, { organizationId: 'asc' }],
  })
  return memberships.map(({ role, organization }) => ({ role, organization: organization.organization }))
}

export async function listMyOrganizationInvites(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true, emailVerified: true } })
  if (!user?.emailVerified) return []
  const invites = await prisma.projectOrganizationInvite.findMany({
    where: { email: user.email.toLowerCase(), invitedById: { not: null }, ...openInvite(), organization: { invitesPaused: false, project: { archivedAt: null } } },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true, invitedById: true,
      organization: { select: { organization: { select: { name: true } }, project: { select: { id: true, currentVersion: { select: { name: true } }, members: { where: { userId }, select: { role: true } } } } } },
    },
  })
  if (!invites.length) return []
  const senders = await prisma.projectMember.findMany({
    where: { OR: invites.map((invite) => ({ projectId: invite.organization.project.id, userId: invite.invitedById! })) },
    select: { projectId: true, userId: true },
  })
  const activeSenders = new Set(senders.map((sender) => `${sender.projectId}/${sender.userId}`))
  return invites.filter((invite) => activeSenders.has(`${invite.organization.project.id}/${invite.invitedById}`)).map(({ id, organization }) => ({
    id, organizationName: organization.organization.name, projectName: organization.project.currentVersion?.name ?? 'Linked project', projectRole: organization.project.members[0]?.role,
  }))
}

export async function getOrganizationForMember(id: string, userId: string) {
  const organization = await prisma.projectOrganization.findFirst({
    where: { id, members: { some: { userId } } },
    select: {
      organization: { select: { name: true } },
      invitesPaused: true,
      project: {
        select: {
          slug: true,
          archivedAt: true,
          currentVersion: { select: { name: true } },
          members: { select: { userId: true, role: true, organizationReader: true } },
        },
      },
      members: {
        orderBy: [{ role: 'asc' }, { createdAt: 'asc' }],
        select: { userId: true, role: true, user: { select: { name: true, image: true } } },
      },
    },
  })
  if (!organization) return null
  const isAdmin = organization.members.some((member) => member.userId === userId && member.role === 'admin')
  const projectMembers = new Map(organization.project.members.map((member) => [member.userId, member]))
  const projectRole = organization.project.archivedAt ? null : projectMembers.get(userId)?.role
  const invites = isAdmin ? await prisma.projectOrganizationInvite.findMany({
    where: { organizationId: id, ...openInvite() },
    orderBy: { createdAt: 'asc' },
    select: { id: true, email: true },
  }) : []
  return {
    name: organization.organization.name,
    members: organization.members.map((member) => ({
      ...member,
      losesReaderAccess: (isAdmin || member.userId === userId) && projectMembers.get(member.userId)?.organizationReader === true,
    })),
    isAdmin,
    invites,
    invitesPaused: organization.invitesPaused,
    projectArchived: !!organization.project.archivedAt,
    project: projectRole ? { slug: organization.project.slug, name: organization.project.currentVersion?.name ?? 'Linked project', role: projectRole } : null,
  }
}

export async function getOrganizationInvitation(token: string, userId: string) {
  if (!organizationInviteToken.safeParse(token).success) return null
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true, emailVerified: true } })
  if (!user?.emailVerified) return null
  const invite = await prisma.projectOrganizationInvite.findUnique({
    where: { tokenHash: hashInviteToken(token), email: user.email.toLowerCase() },
    select: {
      organizationId: true,
      expiresAt: true,
      acceptedAt: true,
      revokedAt: true,
      invitedById: true,
      organization: {
        select: {
          organization: { select: { name: true } },
          invitesPaused: true,
          members: { where: { userId }, select: { role: true } },
          project: { select: { id: true, archivedAt: true, currentVersion: { select: { name: true } }, members: { where: { userId }, select: { id: true } } } },
        },
      },
    },
  })
  if (!invite) return null
  if (invite.acceptedAt) return invite.organization.members.length ? { accepted: true as const, organizationId: invite.organizationId } : null
  if (invite.revokedAt || invite.expiresAt <= new Date() || !invite.invitedById || invite.organization.invitesPaused || invite.organization.project.archivedAt) return null
  const sender = await prisma.projectMember.findUnique({
    where: { projectId_userId: { projectId: invite.organization.project.id, userId: invite.invitedById } },
    select: { id: true },
  })
  if (!sender) return null
  return {
    accepted: false as const,
    name: invite.organization.organization.name,
    projectName: invite.organization.project.currentVersion?.name ?? 'the linked project',
    isProjectMember: invite.organization.project.members.length > 0,
  }
}
