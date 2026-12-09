import { Prisma } from '@prisma/client'
import { canEditProject } from '@/app/(app)/projects/_lib/rules'
import { ActionError, ForbiddenError } from '@/lib/action-error'
import { headers } from 'next/headers'
import { getRequestIp } from '@/lib/request-ip'
import { canReviewGrantProject } from './queries'
import { prisma } from '@/lib/db'
import { PROJECT_PROGRAMS, recordProjectActivity, type ProjectActivityEvent } from '@/lib/project-activity'
import { canEditGrant, canReviewGrant, canSubmitDelivery, canWithdrawGrant, GRANT_SEAL_NOTE } from './rules'
import { completeGrantSchema, draftAnswersSchema, type GrantAnswers, type decideGrantSchema, type reviewDeliverySchema, type saveGrantDraftSchema, type submitDeliverySchema } from './schemas'
import type { z } from 'zod'

type Tx = Prisma.TransactionClient
const STALE = 'This application changed since you opened it. Reload and try again.'

// Serialize writes to an application, including edits and delivery decisions. The review forms
// also carry the submission or delivery they actually displayed, so a newer attempt is never decided by an old form.
async function lockApplication(tx: Tx, id: string, applicantId?: string) {
  const locked = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM grant_applications WHERE id = ${id}
    ${applicantId === undefined ? Prisma.empty : Prisma.sql`AND "applicantId" = ${applicantId}`} FOR UPDATE
  `
  if (!locked.length) throw new ForbiddenError('Application not found')
  return tx.grantApplication.findUniqueOrThrow({ where: { id } })
}

async function editableProject(tx: Tx, projectId: string, userId: string) {
  const member = await tx.projectMember.findUnique({
    where: { projectId_userId: { projectId, userId } },
    select: { role: true, project: { select: { archivedAt: true, currentVersionId: true } } },
  })
  if (!member || !canEditProject(member.role)) throw new ForbiddenError('Only project owners and writers can apply')
  if (member.project.archivedAt || !member.project.currentVersionId) throw new ActionError('Choose an active project with a saved version')
  return member.project.currentVersionId
}

function audit(actorId: string, verb: string, id: string, after: Prisma.InputJsonObject, entityType = 'GrantApplication') {
  return { actorId, action: `grants.${verb}`, entityType, entityId: id, after }
}

/** Audit writes are part of the grant mutation. An insert failure must abort it. */
async function recordGrantAudits(tx: Tx, entries: Prisma.AuditLogCreateManyInput[]) {
  let ip: string | null = null
  try {
    ip = getRequestIp(await headers())
  } catch {
    // Outside an HTTP request, e.g. integration tests.
  }
  await tx.auditLog.createMany({ data: entries.map((entry) => ({ ...entry, ip })) })
}

async function requireIndependentReviewer(tx: Tx, grant: { applicantId: string; projectId: string }, actorId: string) {
  if (grant.applicantId === actorId) throw new ForbiddenError('You cannot review your own application')
  if (!await canReviewGrantProject(tx, grant, actorId)) throw new ForbiddenError('You cannot review a grant for a project you belong to')
}

function activity(tx: Tx, grant: { id: string; projectId: string; projectVersionId: string | null }, actorId: string, event: ProjectActivityEvent) {
  return recordProjectActivity(tx, [{
    projectId: grant.projectId, versionId: grant.projectVersionId, program: 'grants', targetId: grant.id,
    targetName: PROJECT_PROGRAMS.grants.label, actorId, event,
  }])
}

function amountCents(answers: GrantAnswers) {
  return Math.round(Number(answers.requestedAmount) * 100)
}

async function saveApplication(tx: Tx, input: z.infer<typeof saveGrantDraftSchema>, actorId: string) {
  const existing = input.id ? await lockApplication(tx, input.id, actorId) : null
  if (existing && !canEditGrant(existing.status)) throw new ActionError('This application cannot be edited')
  if (existing?.submittedAt && existing.projectId !== input.projectId) throw new ActionError('You cannot change projects after submitting')
  const versionId = await editableProject(tx, input.projectId, actorId)
  const milestones = input.milestones.map((m, position) => ({ ...m, position }))
  const data = { projectId: input.projectId, answers: input.answers }
  if (existing) await tx.grantMilestone.deleteMany({ where: { applicationId: existing.id } })
  const grant = existing
    ? await tx.grantApplication.update({ where: { id: existing.id }, data: { ...data, milestones: { create: milestones } } })
    : await tx.grantApplication.create({ data: { ...data, applicantId: actorId, milestones: { create: milestones } } })
  return { grant, versionId }
}

export function writeGrantDraft(input: z.infer<typeof saveGrantDraftSchema>, actorId: string) {
  return prisma.$transaction(async (tx) => {
    const { grant } = await saveApplication(tx, input, actorId)
    await recordGrantAudits(tx, [audit(actorId, 'save_draft', grant.id, { projectId: grant.projectId, milestones: input.milestones.length, status: grant.status })])
    return { id: grant.id }
  })
}

export async function writeGrantSubmission(input: z.infer<typeof saveGrantDraftSchema>, actorId: string) {
  const parsed = completeGrantSchema.safeParse(input)
  if (!parsed.success) throw new ActionError('Complete the required application fields and add one to three milestones before submitting')
  return prisma.$transaction(async (tx) => {
    const { grant, versionId } = await saveApplication(tx, { ...input, ...parsed.data }, actorId)
    const { id } = grant
    const now = new Date(Math.max(Date.now(), (grant.submittedAt?.valueOf() ?? 0) + 1))
    const sealed = await tx.projectVersion.updateMany({
      where: { id: versionId, projectId: grant.projectId, sealedAt: null }, data: { sealedAt: now, note: GRANT_SEAL_NOTE },
    })
    const updated = await tx.grantApplication.update({ where: { id }, data: { status: 'SUBMITTED', submittedAt: now, projectVersionId: versionId } })
    if (grant.projectVersionId && grant.projectVersionId !== versionId) await activity(tx, grant, actorId, 'replaced')
    await activity(tx, updated, actorId, 'submitted')
    await recordGrantAudits(tx, [
      ...(sealed.count ? [audit(actorId, 'seal_project_version', versionId, { projectId: grant.projectId, applicationId: id }, 'ProjectVersion')] : []),
      audit(actorId, 'submit', id, { projectId: grant.projectId, projectVersionId: versionId, amountCents: amountCents(parsed.data.answers), status: updated.status }),
    ])
    return { id }
  })
}

export function writeGrantWithdrawal(id: string, actorId: string) {
  return prisma.$transaction(async (tx) => {
    const grant = await lockApplication(tx, id, actorId)
    if (!canWithdrawGrant(grant.status)) throw new ActionError('This application cannot be withdrawn')
    await tx.grantApplication.update({ where: { id }, data: { status: 'WITHDRAWN' } })
    await activity(tx, grant, actorId, 'withdrawn')
    await recordGrantAudits(tx, [audit(actorId, 'withdraw', id, { status: 'WITHDRAWN', projectVersionId: grant.projectVersionId })])
    return { id }
  })
}

export function writeGrantDecision(input: z.infer<typeof decideGrantSchema>, actorId: string) {
  return prisma.$transaction(async (tx) => {
    const { id, outcome, note } = input
    const grant = await lockApplication(tx, id)
    await requireIndependentReviewer(tx, grant, actorId)
    if (!canReviewGrant(grant.status) || grant.submittedAt?.toISOString() !== input.submittedAt) throw new ActionError(STALE)
    const decision = await tx.grantDecision.create({ data: { applicationId: id, outcome, note, reviewerId: actorId } })
    await tx.grantApplication.update({ where: { id }, data: { status: outcome } })
    await activity(tx, grant, actorId, outcome === 'APPROVED' ? 'grant_approved' : outcome === 'REJECTED' ? 'rejected' : 'changes_requested')
    await recordGrantAudits(tx, [audit(actorId, 'decide', id, { outcome, decisionId: decision.id, amountCents: amountCents(draftAnswersSchema.parse(grant.answers)) })])
    return { id }
  })
}

export function writeGrantDelivery(input: z.infer<typeof submitDeliverySchema>, actorId: string) {
  return prisma.$transaction(async (tx) => {
    const { id, milestoneId, evidence } = input
    const grant = await lockApplication(tx, id, actorId)
    const milestone = await tx.grantMilestone.findFirst({ where: { id: milestoneId, applicationId: id } })
    if (!milestone) throw new ForbiddenError('Milestone not found')
    if (!canSubmitDelivery(grant.status, milestone.status)) throw new ActionError('This milestone is not accepting evidence')
    const delivery = await tx.grantDelivery.create({ data: { milestoneId, evidence } })
    await tx.grantMilestone.update({ where: { id: milestoneId }, data: { status: 'SUBMITTED' } })
    await tx.grantApplication.update({ where: { id }, data: { updatedAt: new Date() } })
    await activity(tx, grant, actorId, 'milestone_submitted')
    await recordGrantAudits(tx, [audit(actorId, 'submit_delivery', id, { milestoneId, deliveryId: delivery.id, status: 'SUBMITTED' })])
    return { id }
  })
}

export function writeGrantDeliveryReview(input: z.infer<typeof reviewDeliverySchema>, actorId: string) {
  return prisma.$transaction(async (tx) => {
    const { id, milestoneId, deliveryId, outcome, note } = input
    const grant = await lockApplication(tx, id)
    await requireIndependentReviewer(tx, grant, actorId)
    const milestone = await tx.grantMilestone.findFirst({ where: { id: milestoneId, applicationId: id } })
    const delivery = milestone && await tx.grantDelivery.findFirst({ where: { id: deliveryId, milestoneId } })
    if (!milestone || !delivery) throw new ForbiddenError('Milestone evidence not found')
    if (grant.status !== 'APPROVED' || milestone.status !== 'SUBMITTED' || delivery.status !== 'SUBMITTED') throw new ActionError(STALE)
    const now = new Date()
    await tx.grantDelivery.update({ where: { id: deliveryId }, data: { status: outcome, note, reviewedAt: now, reviewerId: actorId } })
    await tx.grantMilestone.update({ where: { id: milestoneId }, data: { status: outcome } })
    await tx.grantApplication.update({ where: { id }, data: { updatedAt: now } })
    await activity(tx, grant, actorId, outcome === 'VERIFIED' ? 'milestone_verified' : 'milestone_returned')
    await recordGrantAudits(tx, [audit(actorId, 'review_delivery', id, { milestoneId, deliveryId, outcome })])
    return { id }
  })
}
