import 'server-only'
import type { Prisma } from '@prisma/client'
import { cache } from 'react'
import { DEFAULT_OPTIONAL_PROJECT_FIELDS } from '@/lib/project-requirements'
import { prisma } from '@/lib/db'
import { teamActivityView } from '@/lib/project-activity'
import { activityHref, hackathonSlugFromReturn } from './rules'
import { OPEN_GRANT_STATUSES } from '@/lib/project-milestones'

/** Project directory for the guarded admin page, independent of program submissions. */
export async function listRegisteredProjects({ q, skip, take, dir }: {
  q: string | undefined
  skip: number
  take: number
  dir: 'asc' | 'desc'
}) {
  const where: Prisma.ProjectWhereInput = { archivedAt: null }
  if (q) {
    where.currentVersion = { name: { contains: q.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' } }
  }
  const [projects, total] = await Promise.all([
    prisma.project.findMany({
      where, skip, take,
      orderBy: [{ createdAt: dir }, { id: 'asc' }],
      select: { id: true, createdAt: true, currentVersion: { select: { name: true } } },
    }),
    prisma.project.count({ where }),
  ])
  return { projects, total }
}

/** `roles` narrows to projects where I hold one of them, and counts only members holding them. */
export async function listMyProjects(userId: string, roles?: string[]) {
  const role = roles ? { role: { in: roles } } : {}
  return prisma.project.findMany({
    where: { archivedAt: null, members: { some: { userId, ...role } } },
    orderBy: { updatedAt: 'desc' },
    // Card fields (as on the dashboard) + what the hackathon submit picker shows.
    select: {
      id: true,
      slug: true,
      currentVersion: { select: { id: true, videoUrl: true, name: true, shortDescription: true, logoUrl: true, coverUrl: true, maturity: true, number: true, sealedAt: true, updatedAt: true, fullDescription: true, techDescription: true, techStack: true, githubRepos: true, demoLinks: true, websiteUrl: true } },
      milestones: { where: { status: { in: ['planned', 'in_progress'] } }, orderBy: { targetDate: 'asc' }, take: 1, select: { title: true, targetDate: true } },
      _count: { select: { members: { where: role } } },
    },
  })
}

/** Full project for its team; null for anyone else (projects aren't public yet). */
export const getProjectForMember = cache(async (slug: string, userId: string) => {
  const project = await prisma.project.findUnique({
    where: { slug },
    include: {
      currentVersion: true,
      milestones: { orderBy: [{ targetDate: 'asc' }, { createdAt: 'asc' }], include: { evidence: { orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] } } },
      members: { include: { user: { select: { id: true, name: true, email: true, image: true } } }, orderBy: { createdAt: 'asc' } },
      organization: { select: { id: true, organization: { select: { name: true } }, invitesPaused: true, members: { where: { userId }, select: { role: true } } } },
      invites: { where: { acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: 'desc' }, select: { id: true, email: true, role: true } },
      toolingListing: { select: { approvedVersionId: true, pendingVersionId: true } },
      grantApplications: { where: { status: { in: [...OPEN_GRANT_STATUSES] } }, select: { id: true, status: true, projectVersionId: true, applicantId: true } },
      versions: {
        orderBy: { number: 'desc' },
        select: {
          id: true, number: true, note: true, sealedAt: true, createdAt: true, updatedAt: true, createdBy: { select: { name: true } },
          stageEntries: { select: { id: true } },
        },
      },
    },
  })
  if (!project || project.archivedAt || !project.members.some((m) => m.userId === userId)) return null
  return project
})

/**
 * The version history for the project page, already as the team may see it: internal reasons and the ids of reviewers and
 * organisers never leave this function (`teamActivityView`), so passing the result anywhere can't leak them. Call only
 * after `getProjectForMember` confirmed the viewer is on the team.
 */
export async function listProjectActivityForTeam(project: { id: string; slug: string; members: { userId: string; user: { name: string } }[]; toolingListing: { approvedVersionId: string | null } | null }, viewerId: string) {
  const rows = await prisma.projectActivity.findMany({
    where: { projectId: project.id },
    orderBy: { createdAt: 'desc' },
    take: 500,
    select: { id: true, versionId: true, program: true, targetId: true, targetName: true, event: true, reason: true, reasonInternal: true, actorId: true, createdAt: true },
  })
  // A hackathon links to its event page; the slug can change, so it is read now.
  const hackathonIds = [...new Set(rows.flatMap((a) => (a.program === 'hackathon' && a.targetId ? [a.targetId] : [])))]
  const hackathons = hackathonIds.length ? await prisma.hackathon.findMany({ where: { id: { in: hackathonIds } }, select: { id: true, event: { select: { slug: true } } } }) : []
  // A Mini Grant application is private to its applicant: only theirs link.
  const ownGrants = rows.some((a) => a.program === 'grants') ? await prisma.grantApplication.findMany({ where: { projectId: project.id, applicantId: viewerId }, select: { id: true } }) : []
  const links = { projectSlug: project.slug, listedToolingVersionId: project.toolingListing?.approvedVersionId ?? null, hackathonSlugs: new Map(hackathons.map((h) => [h.id, h.event.slug])), ownGrantIds: new Set(ownGrants.map((g) => g.id)) }
  const names = new Map(project.members.map((m) => [m.userId, m.user.name]))
  return rows.map((a) => {
    const view = teamActivityView(a, names)
    return { id: a.id, versionId: a.versionId, createdAt: a.createdAt, target: a.targetName ?? view.program, href: activityHref(a, links), event: view.event, by: view.by, reason: view.reason }
  })
}

/** Open project invites to my (verified) email - accepted in-app via acceptInviteById. */
export async function listMyInvites(userId: string) {
  const me = await prisma.user.findUnique({ where: { id: userId }, select: { email: true, emailVerified: true } })
  if (!me?.emailVerified) return []
  return prisma.projectInvite.findMany({
    where: { email: me.email.toLowerCase(), acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() }, project: { archivedAt: null } },
    orderBy: { createdAt: 'desc' },
    select: { id: true, role: true, project: { select: { currentVersion: { select: { name: true } } } } },
  })
}

/** Read the requirements for a project editor returning to a published hackathon. */
export async function projectRequirementsForReturn(next: string | null): Promise<readonly string[]> {
  const slug = hackathonSlugFromReturn(next)
  if (!slug) return DEFAULT_OPTIONAL_PROJECT_FIELDS
  const hackathon = await prisma.hackathon.findFirst({
    where: { status: 'published', event: { slug } },
    select: { optionalProjectFields: true },
  })
  return hackathon?.optionalProjectFields ?? DEFAULT_OPTIONAL_PROJECT_FIELDS
}
