import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db'
import { draftAnswersSchema, type GrantAnswers } from './schemas'
import type { GrantStatus } from './rules'

export const GRANT_REVIEW_PAGE_SIZE = 25

const listSelect = {
  id: true, projectId: true, status: true, submittedAt: true, updatedAt: true, projectVersionId: true,
  applicant: { select: { name: true } },
  projectVersion: { select: { name: true } },
  project: { select: { slug: true, currentVersion: { select: { name: true } } } },
} satisfies Prisma.GrantApplicationSelect

const caseSelect = {
  ...listSelect,
  applicantId: true, answers: true,
  decisions: { orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] },
  milestones: { orderBy: { position: 'asc' }, include: { deliveries: { orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] } } },
} satisfies Prisma.GrantApplicationSelect

type ListRow = Prisma.GrantApplicationGetPayload<{ select: typeof listSelect }>
type CaseRow = Prisma.GrantApplicationGetPayload<{ select: typeof caseSelect }>

function grantRow(row: ListRow) {
  return {
    id: row.id, projectId: row.projectId, projectVersionId: row.projectVersionId, status: row.status,
    submittedAt: row.submittedAt, updatedAt: row.updatedAt, applicantName: row.applicant.name,
    projectName: row.projectVersion?.name ?? row.project.currentVersion?.name ?? row.project.slug,
  }
}

const emptyAnswers: GrantAnswers = { demoUrl: '', requestedAmount: '', fundingUse: '', fit: '', xContact: '', telegram: '', extraUrl: '' }

function grantCase(row: CaseRow, showAnswers: boolean) {
  return {
    ...grantRow(row), applicantId: row.applicantId, projectSlug: row.project.slug, decisions: row.decisions,
    answers: showAnswers ? draftAnswersSchema.parse(row.answers) : emptyAnswers,
    milestones: showAnswers ? row.milestones : [],
  }
}

export type GrantCase = ReturnType<typeof grantCase>

export async function getGrantProjects(userId: string) {
  const projects = await prisma.project.findMany({
    where: { archivedAt: null, currentVersionId: { not: null }, members: { some: { userId, role: { in: ['owner', 'writer'] } } } },
    select: { id: true, slug: true, currentVersion: { select: { name: true } } },
    orderBy: { updatedAt: 'desc' },
  })
  return projects.map((project) => ({ id: project.id, name: project.currentVersion?.name ?? project.slug }))
}

export async function listApplicantGrants(userId: string) {
  const rows = await prisma.grantApplication.findMany({ where: { applicantId: userId }, select: listSelect, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }] })
  return rows.map(grantRow)
}

export async function getApplicantGrant(userId: string, id: string) {
  const row = await prisma.grantApplication.findFirst({ where: { id, applicantId: userId }, select: caseSelect })
  return row ? grantCase(row, true) : null
}

export async function listReviewGrants({ status, page = 1 }: { status?: GrantStatus; page?: number } = {}) {
  const where: Prisma.GrantApplicationWhereInput = { status: !status || status === 'DRAFT' ? { not: 'DRAFT' } : status }
  const [rows, total] = await prisma.$transaction([
    prisma.grantApplication.findMany({ where, select: listSelect, orderBy: [{ submittedAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * GRANT_REVIEW_PAGE_SIZE, take: GRANT_REVIEW_PAGE_SIZE }),
    prisma.grantApplication.count({ where }),
  ])
  return { rows: rows.map(grantRow), total }
}

export async function getReviewGrant(id: string) {
  const row = await prisma.grantApplication.findFirst({ where: { id, status: { not: 'DRAFT' } }, select: caseSelect })
  // Revised or withdrawn answers are not published to reviewers by a draft save.
  return row ? grantCase(row, row.status !== 'CHANGES_REQUESTED' && row.status !== 'WITHDRAWN') : null
}
