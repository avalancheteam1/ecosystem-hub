import 'server-only'
import { Prisma } from '@prisma/client'
import { canEditProject } from '@/app/(app)/projects/_lib/rules'
import { ActionError, ForbiddenError } from '@/lib/action-error'
import { recordAudits } from '@/lib/audit'
import { canReviewGrantProject } from './queries'
import { prisma } from '@/lib/db'
import { PROJECT_PROGRAMS, recordProjectActivity, type ProjectActivityEvent } from '@/lib/project-activity'
import { canEditGrant, canReviewGrant, canSubmitDelivery, canUpdateGrantVersion, canWithdrawGrant, GRANT_SEAL_NOTE, OPEN_GRANT_STATUSES } from './rules'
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

/**
 * One open application per project (`OPEN_GRANT_STATUSES`), checked on submission so a private draft can never block
 * teammates. Locks the project so parallel submissions can't both pass.
 */
async function requireNoOtherGrant(tx: Tx, projectId: string, ownId: string) {
  await tx.$queryRaw`SELECT id FROM projects WHERE id = ${projectId} FOR UPDATE`
  const other = await tx.grantApplication.findFirst({
    where: { projectId, status: { in: [...OPEN_GRANT_STATUSES] }, id: { not: ownId } }, select: { id: true },
  })
  if (other) throw new ActionError('This project already has a Mini Grant application')
}

function audit(actorId: string, verb: string, id: string, after: Prisma.InputJsonObject, entityType = 'GrantApplication') {
  return { actorId, action: `grants.${verb}`, entityType, entityId: id, after }
}

type AuditEntry = Parameters<typeof recordAudits>[0][number]

/** Runs a grant mutation, then writes the audit entries it collected once the transaction has committed. */
async function grantTransaction<T>(fn: (tx: Tx, audits: AuditEntry[]) => Promise<T>) {
  const audits: AuditEntry[] = []
  const result = await prisma.$transaction((tx) => fn(tx, audits))
  await recordAudits(audits)
  return result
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

/**
 * Seals `versionId` (a no-op if it's already sealed) and picks the new submission time: strictly after the previous
 * one, so a review form showing the older submission is always refused as stale.
 */
async function pinVersion(tx: Tx, grant: { id: string; projectId: string; submittedAt: Date | null }, versionId: string, actorId: string, audits: AuditEntry[]) {
  const now = new Date(Math.max(Date.now(), (grant.submittedAt?.valueOf() ?? 0) + 1))
  const { count } = await tx.projectVersion.updateMany({
    where: { id: versionId, projectId: grant.projectId, sealedAt: null }, data: { sealedAt: now, note: GRANT_SEAL_NOTE },
  })
  if (count) audits.push(audit(actorId, 'seal_project_version', versionId, { projectId: grant.projectId, applicationId: grant.id }, 'ProjectVersion'))
  return { now, sealed: count > 0 }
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
  return grantTransaction(async (tx, audits) => {
    const { grant } = await saveApplication(tx, input, actorId)
    audits.push(audit(actorId, 'save_draft', grant.id, { projectId: grant.projectId, milestones: input.milestones.length, status: grant.status }))
    return { id: grant.id }
  })
}

export async function writeGrantSubmission(input: z.infer<typeof saveGrantDraftSchema>, actorId: string) {
  const parsed = completeGrantSchema.safeParse(input)
  if (!parsed.success) throw new ActionError('Complete the required application fields and add one to three milestones before submitting')
  return grantTransaction(async (tx, audits) => {
    const { grant, versionId } = await saveApplication(tx, { ...input, ...parsed.data }, actorId)
    const { id } = grant
    await requireNoOtherGrant(tx, grant.projectId, id)
    const { now, sealed } = await pinVersion(tx, grant, versionId, actorId, audits)
    const updated = await tx.grantApplication.update({ where: { id }, data: { status: 'SUBMITTED', submittedAt: now, projectVersionId: versionId } })
    if (grant.projectVersionId && grant.projectVersionId !== versionId) await activity(tx, grant, actorId, 'replaced')
    await activity(tx, updated, actorId, 'submitted')
    audits.push(audit(actorId, 'submit', id, { projectId: grant.projectId, projectVersionId: versionId, amountCents: amountCents(parsed.data.answers), status: updated.status, sealed }))
    return { id }
  })
}

/** Sends the project's current version for an application in review: seals it if it's a draft and pins it instead of the submitted one. */
export function writeGrantVersionUpdate(id: string, actorId: string) {
  return grantTransaction(async (tx, audits) => {
    const grant = await lockApplication(tx, id, actorId)
    if (!canUpdateGrantVersion(grant.status)) throw new ActionError('Only an application in review can be updated')
    const versionId = await editableProject(tx, grant.projectId, actorId)
    if (versionId === grant.projectVersionId) throw new ActionError('Your project has not changed since you submitted it')
    const { now, sealed } = await pinVersion(tx, grant, versionId, actorId, audits)
    const updated = await tx.grantApplication.update({ where: { id }, data: { submittedAt: now, projectVersionId: versionId } })
    await activity(tx, grant, actorId, 'replaced')
    await activity(tx, updated, actorId, 'submitted')
    audits.push(audit(actorId, 'update_version', id, { projectVersionId: versionId, replacedVersionId: grant.projectVersionId, sealed }))
    return { id }
  })
}

export function writeGrantWithdrawal(id: string, actorId: string) {
  return grantTransaction(async (tx, audits) => {
    const grant = await lockApplication(tx, id, actorId)
    if (!canWithdrawGrant(grant.status)) throw new ActionError('This application cannot be withdrawn')
    await tx.grantApplication.update({ where: { id }, data: { status: 'WITHDRAWN' } })
    await activity(tx, grant, actorId, 'withdrawn')
    audits.push(audit(actorId, 'withdraw', id, { status: 'WITHDRAWN', projectVersionId: grant.projectVersionId }))
    return { id }
  })
}

export function writeGrantDecision(input: z.infer<typeof decideGrantSchema>, actorId: string) {
  return grantTransaction(async (tx, audits) => {
    const { id, outcome, note, internalNote } = input
    const grant = await lockApplication(tx, id)
    await requireIndependentReviewer(tx, grant, actorId)
    if (!canReviewGrant(grant.status) || grant.submittedAt?.toISOString() !== input.submittedAt) throw new ActionError(STALE)
    const decision = await tx.grantDecision.create({ data: { applicationId: id, outcome, note, internalNote: internalNote || null, reviewerId: actorId } })
    await tx.grantApplication.update({ where: { id }, data: { status: outcome } })
    await activity(tx, grant, actorId, outcome === 'APPROVED' ? 'grant_approved' : outcome === 'REJECTED' ? 'rejected' : 'changes_requested')
    audits.push(audit(actorId, 'decide', id, { outcome, decisionId: decision.id, amountCents: amountCents(draftAnswersSchema.parse(grant.answers)) }))
    return { id }
  })
}

export function writeGrantDelivery(input: z.infer<typeof submitDeliverySchema>, actorId: string) {
  return grantTransaction(async (tx, audits) => {
    const { id, milestoneId, evidence } = input
    const grant = await lockApplication(tx, id, actorId)
    const milestone = await tx.grantMilestone.findFirst({ where: { id: milestoneId, applicationId: id } })
    if (!milestone) throw new ForbiddenError('Milestone not found')
    if (!canSubmitDelivery(grant.status, milestone.status)) throw new ActionError('This milestone is not accepting evidence')
    const delivery = await tx.grantDelivery.create({ data: { milestoneId, evidence } })
    await tx.grantMilestone.update({ where: { id: milestoneId }, data: { status: 'SUBMITTED' } })
    await tx.grantApplication.update({ where: { id }, data: { updatedAt: new Date() } })
    await activity(tx, grant, actorId, 'milestone_submitted')
    audits.push(audit(actorId, 'submit_delivery', id, { milestoneId, deliveryId: delivery.id, status: 'SUBMITTED' }))
    return { id }
  })
}

export function writeGrantDeliveryReview(input: z.infer<typeof reviewDeliverySchema>, actorId: string) {
  return grantTransaction(async (tx, audits) => {
    const { id, milestoneId, deliveryId, outcome, note, internalNote } = input
    const grant = await lockApplication(tx, id)
    await requireIndependentReviewer(tx, grant, actorId)
    const milestone = await tx.grantMilestone.findFirst({ where: { id: milestoneId, applicationId: id } })
    const delivery = milestone && await tx.grantDelivery.findFirst({ where: { id: deliveryId, milestoneId } })
    if (!milestone || !delivery) throw new ForbiddenError('Milestone evidence not found')
    if (grant.status !== 'APPROVED' || milestone.status !== 'SUBMITTED' || delivery.status !== 'SUBMITTED') throw new ActionError(STALE)
    const now = new Date()
    await tx.grantDelivery.update({ where: { id: deliveryId }, data: { status: outcome, note, internalNote: internalNote || null, reviewedAt: now, reviewerId: actorId } })
    await tx.grantMilestone.update({ where: { id: milestoneId }, data: { status: outcome } })
    await tx.grantApplication.update({ where: { id }, data: { updatedAt: now } })
    await activity(tx, grant, actorId, outcome === 'VERIFIED' ? 'milestone_verified' : 'milestone_returned')
    audits.push(audit(actorId, 'review_delivery', id, { milestoneId, deliveryId, outcome }))
    return { id }
  })
}
