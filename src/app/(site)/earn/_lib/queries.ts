import 'server-only'
import type { Prisma } from '@prisma/client'
import { EARN_ORG_TYPES } from '@/lib/campus'
import { prisma } from '@/lib/db'
import { requirePermission } from '@/lib/guards'
import { EARN_PAGE_SIZE, escapeSearchTerm, type earnCatalogFilters } from './rules'
import { bountyIdSchema } from './schemas'

const published = { publishedAt: { not: null }, cancelledAt: null } satisfies Prisma.EarnBountyWhereInput
const stageFields = {
  id: true, position: true, title: true, deliverables: true, requiresPrevApproval: true,
  requiresPullRequest: true, submissionPolicy: true, approvalLimit: true,
} satisfies Prisma.EarnStageSelect
const cardFields = {
  id: true, title: true, category: true, deadline: true, reward: true, hubModule: true, pausedAt: true, resultsAnnouncedAt: true,
  coverUrl: true, logoUrl: true, organization: { select: { id: true, name: true, logoUrl: true } },
} satisfies Prisma.EarnBountySelect

export async function listPublicBounties(filters: ReturnType<typeof earnCatalogFilters>, now: Date) {
  const search = filters.q ? { contains: escapeSearchTerm(filters.q), mode: 'insensitive' as const } : null
  const accepting = { deadline: { gt: now }, pausedAt: null } satisfies Prisma.EarnBountyWhereInput
  const rows = await prisma.earnBounty.findMany({
    where: {
      ...published,
      ...(filters.status === 'open' ? { ...accepting, resultsAnnouncedAt: null } : {}),
      ...(filters.status === 'closed' ? { NOT: accepting, resultsAnnouncedAt: null } : {}),
      ...(filters.status === 'announced' ? { resultsAnnouncedAt: { not: null } } : {}),
      ...(filters.type === 'all' ? {} : { hubModule: filters.type === 'standard' ? null : { not: null } }),
      ...(search ? { OR: [{ title: search }, { hubModule: search }] } : {}),
    },
    select: cardFields,
    orderBy: [{ deadline: filters.status === 'closed' || filters.status === 'announced' ? 'desc' : 'asc' }, { id: 'asc' }],
    skip: (filters.page - 1) * EARN_PAGE_SIZE,
    take: EARN_PAGE_SIZE + 1,
  })
  return { rows: rows.slice(0, EARN_PAGE_SIZE), hasMore: rows.length > EARN_PAGE_SIZE }
}

export async function getPublicBounty(id: string) {
  if (!bountyIdSchema.safeParse(id).success) return null
  return prisma.earnBounty.findUnique({
    where: { id, ...published },
    select: {
      ...cardFields,
      description: true, deliverables: true, participation: true, participationUrl: true, githubIssueUrl: true,
      terms: true, termsVersion: true, resultsNote: true,
      stages: { orderBy: { position: 'asc' }, select: stageFields },
    },
  })
}

export async function listEarnSitemapEntries() {
  return prisma.earnBounty.findMany({
    where: published,
    select: { id: true, publishedAt: true, resultsAnnouncedAt: true, updatedAt: true },
    orderBy: [{ publishedAt: 'desc' }, { id: 'asc' }],
    take: 10000,
  })
}

export const EARN_PUBLISH_SORTS = ['title', 'deadline', 'updated'] as const
export const EARN_PUBLISH_FILTERS = ['draft', 'public', 'cancelled'] as const
const drafts = { publishedAt: null, cancelledAt: null } satisfies Prisma.EarnBountyWhereInput

export async function listBountiesForPublishing({ page, q, status, sort }: {
  page: number
  q?: string
  status?: (typeof EARN_PUBLISH_FILTERS)[number]
  sort: { key: (typeof EARN_PUBLISH_SORTS)[number]; dir: 'asc' | 'desc' }
}) {
  await requirePermission('earn.publish')
  const where: Prisma.EarnBountyWhereInput = {
    ...(q ? { title: { contains: escapeSearchTerm(q), mode: 'insensitive' } } : {}),
    ...(status === 'public' ? published : status === 'draft' ? drafts : status === 'cancelled' ? { cancelledAt: { not: null } } : {}),
  }
  const [rows, total] = await Promise.all([
    prisma.earnBounty.findMany({
      where,
      select: { id: true, title: true, publishedAt: true, deadline: true, cancelledAt: true, updatedAt: true },
      orderBy: [{ [sort.key === 'updated' ? 'updatedAt' : sort.key]: sort.dir }, { id: 'asc' }],
      skip: (page - 1) * EARN_PAGE_SIZE,
      take: EARN_PAGE_SIZE,
    }),
    prisma.earnBounty.count({ where }),
  ])
  return { rows, total, hasMore: page * EARN_PAGE_SIZE < total }
}

export async function countBountyDrafts() {
  return prisma.earnBounty.count({ where: drafts })
}

export async function getBountyForPublishing(id: string) {
  await requirePermission('earn.publish')
  if (!bountyIdSchema.safeParse(id).success) return null
  return prisma.earnBounty.findUnique({
    where: { id },
    select: {
      ...cardFields,
      description: true, deliverables: true, participation: true, participationUrl: true, githubIssueUrl: true,
      publishedAt: true, revision: true, terms: true, cancelledAt: true, cancellationReason: true, organizationId: true,
      stages: { orderBy: { position: 'asc' }, select: stageFields },
    },
  })
}

export async function listEarnOrganizationOptions() {
  await requirePermission('earn.publish')
  return prisma.organization.findMany({
    where: { type: { in: [...EARN_ORG_TYPES] }, hidden: false },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
    select: { id: true, name: true, type: true },
  })
}
