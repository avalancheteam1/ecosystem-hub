import 'server-only'
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db'
import { draftAnswersSchema, storedGrantDraftFundingSchema, type GrantAnswers } from './schemas'
import { canActOnGrant, grantMilestoneState, milestoneChanged, OPEN_GRANT_STATUSES, type GrantStatus } from './rules'
import { getSubmittedGrantProject } from './applicant-queries'
import { currentGrantShortlist, grantReviewBatch, UNASSIGNED_GRANT_BATCH, type GrantReviewStage } from './review'

export const GRANT_REVIEW_PAGE_SIZE = 25
const reviewOrder = [
  { reviewBatch: { startsAt: 'desc' } }, { submittedAt: 'desc' }, { id: 'desc' },
] satisfies Prisma.GrantApplicationOrderByWithRelationInput[]

const listSelect = {
  id: true, projectId: true, status: true, submittedAt: true, updatedAt: true, projectVersionId: true,
  applicant: { select: { name: true } },
  projectVersion: { select: { name: true, number: true } },
  project: { select: { slug: true, currentVersion: { select: { id: true, name: true, number: true } } } },
} satisfies Prisma.GrantApplicationSelect

const decisionSelect = { id: true, outcome: true, note: true, createdAt: true, state: true, releasedAt: true } as const
const deliverySelect = { id: true, evidenceId: true, status: true, note: true, createdAt: true } as const
const historyOrder = [{ createdAt: 'desc' }, { id: 'desc' }] as const
const projectMilestoneSelect = {
  select: { id: true, title: true, description: true, deliverable: true, targetDate: true, status: true, updatedAt: true, evidence: { orderBy: [...historyOrder], select: { id: true, url: true, note: true, createdAt: true } } },
} satisfies Prisma.ProjectMilestoneDefaultArgs
const milestoneSelect = {
  id: true, position: true, projectMilestoneId: true, title: true, description: true, deliverable: true, targetDate: true, fundingRequested: true, requestedAmountCents: true, projectMilestone: projectMilestoneSelect,
} satisfies Prisma.GrantMilestoneSelect
const reviewerSelect = { select: { name: true } } as const

const caseSelect = {
  ...listSelect,
  applicantId: true, answers: true,
  // Held and discarded decisions are staff-only.
  decisions: { where: { state: 'RELEASED' }, orderBy: [...historyOrder], select: decisionSelect },
  milestones: { orderBy: { position: 'asc' }, select: { ...milestoneSelect, deliveries: { orderBy: [...historyOrder], select: deliverySelect } } },
} satisfies Prisma.GrantApplicationSelect

// Staff-only on top of the applicant's view: reviewer names, internal notes and the current team. Never use for the applicant.
const staffCaseSelect = {
  ...caseSelect,
  reviewBatch: { select: { id: true, name: true, startsAt: true } },
  shortlistedAt: true,
  project: { select: { ...listSelect.project.select, members: { select: { role: true, user: { select: { id: true, name: true } } } } } },
  decisions: { orderBy: [...historyOrder], select: { ...decisionSelect, internalNote: true, reviewer: reviewerSelect } },
  milestones: { ...caseSelect.milestones, select: { ...milestoneSelect, deliveries: { orderBy: [...historyOrder], select: { ...deliverySelect, internalNote: true, reviewer: reviewerSelect } } } },
} satisfies Prisma.GrantApplicationSelect

const roleOrder = ['owner', 'writer', 'reader']

type ListRow = Prisma.GrantApplicationGetPayload<{ select: typeof listSelect }>
type CaseRow = Prisma.GrantApplicationGetPayload<{ select: typeof caseSelect }>

function grantRow(row: ListRow) {
  return {
    id: row.id, projectId: row.projectId, projectVersionId: row.projectVersionId, status: row.status,
    submittedAt: row.submittedAt, updatedAt: row.updatedAt, applicantName: row.applicant.name,
    projectName: row.projectVersion?.name ?? row.project.currentVersion?.name ?? row.project.slug,
  }
}

/**
 * A milestone of the case: the terms as saved on the application, the live project milestone (`live`, null once it was
 * deleted or for an incomplete draft row), its evidence (newest first) and where it stands.
 */
function grantMilestone(m: CaseRow['milestones'][number]) {
  const { projectMilestone: live, deliveries, ...terms } = m
  const evidence = live?.evidence ?? []
  return {
    ...terms, deliveries, evidence,
    live: live && { id: live.id, title: live.title, description: live.description, deliverable: live.deliverable, targetDate: live.targetDate, status: live.status, updatedAt: live.updatedAt },
    changed: !!live && milestoneChanged(terms, live),
    state: grantMilestoneState(deliveries[0], evidence[0], live?.status === 'done'),
  }
}

const emptyAnswers: GrantAnswers = { demoUrl: '', demoInstructions: '', expectedOutcome: '', traction: '', requestedAmount: '', fundingUse: '', fit: '', xContact: '', telegram: '', extraUrl: '' }

/** Released decisions, dated by when they became visible: a held one must not show how long it waited. */
function publicDecisions<T extends { state: string; createdAt: Date; releasedAt: Date | null }>(decisions: T[]) {
  return decisions.filter(({ state }) => state === 'RELEASED').map((d) => ({ ...d, createdAt: d.releasedAt ?? d.createdAt, releasedAt: null as Date | null }))
}

function grantCase(row: CaseRow, showAnswers: boolean) {
  return {
    ...grantRow(row), applicantId: row.applicantId, projectSlug: row.project.slug, decisions: publicDecisions(row.decisions),
    submittedVersionNumber: row.projectVersion?.number ?? null,
    currentVersion: row.project.currentVersion && { id: row.project.currentVersion.id, number: row.project.currentVersion.number },
    answers: showAnswers ? draftAnswersSchema.parse(row.answers) : emptyAnswers,
    milestones: showAnswers ? row.milestones.map(grantMilestone) : [],
  }
}

export type GrantCase = ReturnType<typeof grantCase>

const projectMilestonesSelect = {
  orderBy: [{ targetDate: 'asc' }, { createdAt: 'asc' }],
  select: { id: true, title: true, description: true, deliverable: true, targetDate: true, status: true, updatedAt: true },
} satisfies Prisma.Project$milestonesArgs

/** The milestones an application can pick from, for the applicant's edit form. */
export function getGrantProjectMilestones(projectId: string) {
  return prisma.projectMilestone.findMany({ ...projectMilestonesSelect, where: { projectId } })
}

export async function getGrantProjects(userId: string) {
  const projects = await prisma.project.findMany({
    where: { archivedAt: null, currentVersionId: { not: null }, members: { some: { userId, role: { in: ['owner', 'writer'] } } }, grantApplications: { none: { status: { in: [...OPEN_GRANT_STATUSES] } } } },
    select: { id: true, slug: true, currentVersion: { select: { name: true, demoLinks: true, socials: true } }, milestones: projectMilestonesSelect },
    orderBy: { updatedAt: 'desc' },
  })
  return projects.map(({ id, slug, currentVersion, milestones }) => ({
    id, slug, milestones,
    name: currentVersion?.name ?? slug,
    demoLinks: currentVersion?.demoLinks ?? [],
    socials: currentVersion?.socials ?? [],
  }))
}

export async function listApplicantGrants(userId: string) {
  const rows = await prisma.grantApplication.findMany({ where: { applicantId: userId }, select: listSelect, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }] })
  return rows.map(grantRow)
}

export async function getApplicantGrant(userId: string, id: string) {
  const row = await prisma.grantApplication.findFirst({ where: { id, applicantId: userId }, select: caseSelect })
  if (!row) return null
  const grant = grantCase(row, true)
  const { draftFunding } = storedGrantDraftFundingSchema.parse(row.answers)
  // Live project data (milestones as edited since, delivery links) is team-only, like the project page: an applicant
  // who left the team sees the terms saved with the application.
  const onTeam = !!await prisma.projectMember.findUnique({ where: { projectId_userId: { projectId: row.projectId, userId } }, select: { userId: true } })
  return { ...grant, draftFunding, onTeam, milestones: onTeam ? grant.milestones : grant.milestones.map((m) => ({ ...m, live: null, evidence: [], changed: false })) }
}

/** Not decided yet: a held decision only waits for the batch's release. */
const undecided = { decisions: { none: { state: 'HELD' } } } satisfies Prisma.GrantApplicationWhereInput

type ReviewScope = {
  reviewerId: string; stage?: GrantReviewStage; status?: GrantStatus; q?: string; batch?: string
  suggestedRevisions?: { id: string; submittedAt: Date }[]
}

/** Cases this person can act on: not their own application, not of a project they belong to. */
export function independentReviewerWhere(reviewerId: string): Prisma.GrantApplicationWhereInput {
  return { applicantId: { not: reviewerId }, project: { members: { none: { userId: reviewerId } } } }
}

function reviewWhere({ reviewerId, stage, status, q, batch, suggestedRevisions }: ReviewScope): Prisma.GrantApplicationWhereInput {
  // Prisma can omit an empty nested OR. Keep the empty set even when "next" excludes the current ID.
  if (suggestedRevisions?.length === 0) return { AND: { id: { in: [] } } }
  const contains = q?.replaceAll('\0', '').replace(/[\\%_]/g, '\\$&')
  const name = contains ? { contains, mode: 'insensitive' as const } : undefined
  return {
    ...(batch !== undefined && { reviewBatchId: batch === UNASSIGNED_GRANT_BATCH ? null : batch }),
    status: stage === 'winners' ? 'APPROVED' : status && status !== 'DRAFT' ? status
      : stage === 'shortlist' ? { in: ['SUBMITTED', 'CHANGES_REQUESTED'] } : { not: 'DRAFT' },
    ...(stage === 'shortlist' && {
      shortlistedAt: { not: null },
      ...undecided,
      ...independentReviewerWhere(reviewerId),
    }),
    ...(suggestedRevisions && { AND: { status: 'SUBMITTED', ...undecided, ...independentReviewerWhere(reviewerId), OR: suggestedRevisions } }),
    ...(name && { OR: [
      { applicant: { name } },
      { projectVersion: { name } },
      { projectVersionId: null, project: { currentVersion: { name } } },
      { projectVersionId: null, project: { currentVersion: null, slug: name } },
    ] }),
  }
}

export async function listReviewGrants({ page = 1, ...scope }: ReviewScope & { page?: number }) {
  const where = reviewWhere(scope)
  const skip = (page - 1) * GRANT_REVIEW_PAGE_SIZE
  const select = {
    ...listSelect, applicantId: true, shortlistedAt: true,
    decisions: { where: { state: 'HELD' }, take: 1, select: { outcome: true } },
    reviewBatch: { select: { id: true, name: true } },
    impactMeasures: { where: { submissions: { some: { review: { is: null } } } }, take: 1, select: { id: true } },
    project: { select: { ...listSelect.project.select, members: { where: { userId: scope.reviewerId }, select: { userId: true } } } },
  } satisfies Prisma.GrantApplicationSelect
  const { rows, total } = await prisma.$transaction(async (tx) => {
    const read = (scope: Prisma.GrantApplicationWhereInput, offset: number, take: number) =>
      tx.grantApplication.findMany({ where: scope, orderBy: reviewOrder, skip: offset, take, select })
    const total = await tx.grantApplication.count({ where })
    if (scope.batch !== undefined) return { total, rows: await read(where, skip, GRANT_REVIEW_PAGE_SIZE) }

    // Prisma relation sorting puts nulls first on DESC. Page through assigned rows, then Unassigned.
    const assigned = { ...where, reviewBatchId: { not: null } }
    const assignedCount = await tx.grantApplication.count({ where: assigned })
    const rows = skip < assignedCount ? await read(assigned, skip, GRANT_REVIEW_PAGE_SIZE) : []
    const remaining = GRANT_REVIEW_PAGE_SIZE - rows.length
    if (remaining > 0) rows.push(...await read({ ...where, reviewBatchId: null }, Math.max(0, skip - assignedCount), remaining))
    return { rows, total }
  }, { isolationLevel: 'RepeatableRead' })
  return { rows: rows.map((row) => {
    const canAct = canActOnGrant(row.applicantId, scope.reviewerId, row.project.members.length > 0)
    const held = canAct ? row.decisions[0]?.outcome : undefined
    return {
      ...grantRow(row), held,
      batch: grantReviewBatch(row.reviewBatch),
      canReject: canAct && !held && row.status === 'SUBMITTED' && row.reviewBatch !== null,
      checkInWaiting: row.status === 'APPROVED' && row.impactMeasures.length > 0,
      shortlisted: canAct && !held && currentGrantShortlist(row) !== null,
    }
  }), total }
}

export async function getGrantReviewStageCounts(reviewerId: string, q?: string, batch?: string) {
  const [applications, shortlist, winners] = await Promise.all([
    prisma.grantApplication.count({ where: reviewWhere({ reviewerId, q, batch }) }),
    prisma.grantApplication.count({ where: reviewWhere({ reviewerId, q, batch, stage: 'shortlist' }) }),
    prisma.grantApplication.count({ where: reviewWhere({ reviewerId, q, batch, stage: 'winners' }) }),
  ])
  return { applications, shortlist, winners }
}

export async function getNextReviewGrant({ id, submittedAt, reviewBatch, ...scope }: ReviewScope & {
  id: string; submittedAt: Date; reviewBatch: { id: string; startsAt: Date } | null
}) {
  if (scope.stage === 'winners' || (scope.status && scope.status !== 'SUBMITTED')) return null
  const where = { ...reviewWhere({ ...scope, status: 'SUBMITTED' }), ...independentReviewerWhere(scope.reviewerId), ...undecided, id: { not: id } }
  const find = (filter: Prisma.GrantApplicationWhereInput) =>
    prisma.grantApplication.findFirst({ where: { AND: [where, filter] }, select: { id: true }, orderBy: reviewOrder })
  const withinBatch = { OR: [{ submittedAt: { lt: submittedAt } }, { submittedAt, id: { lt: id } }] }
  const following = { reviewBatchId: reviewBatch?.id ?? null, ...withinBatch }
  if (scope.batch !== undefined) return await find(following) ?? await find({})

  const assignedAfter = reviewBatch && await find({
    reviewBatchId: { not: null },
    OR: [following, { reviewBatch: { startsAt: { lt: reviewBatch.startsAt } } }],
  })
  return assignedAfter
    ?? await find(reviewBatch ? { reviewBatchId: null } : following)
    ?? await find({ reviewBatchId: { not: null } })
    ?? await find({ reviewBatchId: null })
}

export async function getGrantReviewCounts() {
  const [applications, evidence, checkIns] = await Promise.all([
    prisma.grantApplication.count({ where: { status: 'SUBMITTED', ...undecided } }),
    // Same rule as grantMilestoneState: approved, milestone done, not verified, latest delivery link not answered yet.
    prisma.$queryRaw<[{ count: number }]>`
      SELECT count(*)::int AS count FROM grant_milestones gm
      JOIN grant_applications ga ON ga.id = gm."applicationId" AND ga.status = 'APPROVED'
      JOIN project_milestones pm ON pm.id = gm."projectMilestoneId" AND pm.status = 'done'
      JOIN LATERAL (SELECT e.id FROM project_milestone_evidence e WHERE e."milestoneId" = gm."projectMilestoneId" ORDER BY e."createdAt" DESC, e.id DESC LIMIT 1) e ON true
      WHERE gm."fundingRequested" IS DISTINCT FROM false
      AND NOT EXISTS (SELECT 1 FROM grant_deliveries d WHERE d."milestoneId" = gm.id AND (d.status = 'VERIFIED' OR d."evidenceId" = e.id))
    `,
    prisma.grantImpactSubmission.count({ where: { review: { is: null }, measure: { application: { status: 'APPROVED' } } } }),
  ])
  return { applications, evidence: evidence[0].count, checkIns }
}

export async function canReviewGrantProject(
  db: Pick<Prisma.TransactionClient, 'projectMember'>,
  grant: { applicantId: string; projectId: string },
  reviewerId: string,
) {
  if (!canActOnGrant(grant.applicantId, reviewerId, false)) return false
  const member = await db.projectMember.findUnique({
    where: { projectId_userId: { projectId: grant.projectId, userId: reviewerId } },
    select: { userId: true },
  })
  return canActOnGrant(grant.applicantId, reviewerId, Boolean(member))
}

/** `reviewerId`: the viewer. Held and discarded decisions are only included if they can act on the case, so never without one. */
export async function getReviewGrant(id: string, reviewerId?: string) {
  const row = await prisma.grantApplication.findFirst({ where: { id, status: { not: 'DRAFT' } }, select: staffCaseSelect })
  if (!row) return null
  const [submittedProject, earlier] = await Promise.all([
    row.projectVersionId ? getSubmittedGrantProject(row.projectId, row.projectVersionId) : null,
    // Other applications of the same project that reached staff (drafts never do), with their latest decision that stands.
    prisma.grantApplication.findMany({
      where: { projectId: row.projectId, id: { not: id }, status: { not: 'DRAFT' } },
      select: { id: true, applicantId: true, status: true, submittedAt: true, decisions: { where: { state: { not: 'DISCARDED' } }, orderBy: [...historyOrder], select: { outcome: true, note: true, state: true } } },
      orderBy: [{ submittedAt: 'desc' }, { id: 'desc' }],
    }),
  ])
  const isMember = row.project.members.some(({ user }) => user.id === reviewerId)
  const canAct = (applicantId: string) => reviewerId !== undefined && canActOnGrant(applicantId, reviewerId, isMember)
  const decisions = canAct(row.applicantId) ? row.decisions : publicDecisions(row.decisions)
  const reviewers = (items: { id: string; reviewer: { name: string } | null }[]) =>
    Object.fromEntries(items.flatMap(({ id, reviewer }) => reviewer ? [[id, reviewer.name]] : [])) as Record<string, string>
  const notes = (items: { id: string; internalNote: string | null }[]) =>
    Object.fromEntries(items.flatMap(({ id, internalNote }) => internalNote ? [[id, internalNote]] : [])) as Record<string, string>
  const deliveries = row.milestones.flatMap((milestone) => milestone.deliveries)
  // Revised or withdrawn answers are not published to reviewers by a draft save.
  return {
    ...grantCase(row, row.status !== 'CHANGES_REQUESTED' && row.status !== 'WITHDRAWN'),
    decisions,
    reviewBatch: row.reviewBatch,
    shortlistedAt: currentGrantShortlist(row),
    submittedProject,
    earlier: earlier.map(({ decisions, applicantId, ...application }) => {
      const latest = decisions.find(({ state }) => state === 'RELEASED' || canAct(applicantId))
      return { ...application, held: latest?.state === 'HELD' ? latest.outcome : undefined, latestDecision: latest ? { outcome: latest.outcome, note: latest.note } : null }
    }),
    team: row.project.members
      .map(({ role, user }) => ({ id: user.id, name: user.name, role }))
      .toSorted((a, b) => roleOrder.indexOf(a.role) - roleOrder.indexOf(b.role) || a.name.localeCompare(b.name)),
    decisionReviewers: reviewers(decisions),
    deliveryReviewers: reviewers(deliveries),
    decisionNotes: notes(decisions),
    deliveryNotes: notes(deliveries),
  }
}
