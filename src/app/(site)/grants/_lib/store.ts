import 'server-only'
import { Prisma } from '@prisma/client'
import { canEditProject, MAX_MILESTONES, milestoneDeliveryError, milestoneDoneAt } from '@/app/(app)/projects/_lib/rules'
import { ActionError, ForbiddenError } from '@/lib/action-error'
import { recordAudits } from '@/lib/audit'
import { canReviewGrantProject } from './queries'
import { canSubmitImpact } from './impact'
import { prisma } from '@/lib/db'
import { PROJECT_PROGRAMS, recordProjectActivity, type ProjectActivityEvent } from '@/lib/project-activity'
import { recordMilestoneDelivery } from '@/lib/project-milestones'
import { currentGrantShortlist, grantBatchWindow } from './review'
import { prepareGrantResultEmails } from './result-emails'
import { findGrantBatchForSubmission, lockGrantBatchWindows } from './review-batches'
import { canEditGrant, canFundGrantMilestone, canReviewGrant, canReviewGrantMilestoneDelivery, canUpdateGrantVersion, canWithdrawGrant, GRANT_SEAL_NOTE, grantMilestoneState, holdsGrantDecision, OPEN_GRANT_STATUSES } from './rules'
import { completeGrantSchema, draftAnswersSchema, grantAmountCents, type GrantAnswers, type MilestoneFunding, type decideGrantSchema, type grantProjectMilestoneSchema, type grantShortlistSchema, type grantReviewBatchSchema, type moveGrantBatchSchema, type reviewDeliverySchema, type saveGrantDraftSchema, type takeBackGrantDecisionSchema, type grantImpactMeasureSchema, type grantImpactReviewSchema, type grantImpactSubmissionSchema } from './schemas'
import type { z } from 'zod'

type Tx = Prisma.TransactionClient
const STALE = 'This application changed since you opened it. Reload and try again.'
const BATCH_CHANGED = 'The application’s batch changed. Reload the page before trying again.'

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
 * teammates. The caller locks the project before checking.
 */
async function requireNoOtherGrant(tx: Tx, projectId: string, ownId: string | undefined) {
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

/** The decision waiting for the batch's release, at most one. Call after `lockApplication`. */
function heldDecision(tx: Tx, applicationId: string) {
  return tx.grantDecision.findFirst({ where: { applicationId, state: 'HELD' }, select: { id: true, outcome: true } })
}

async function requireNoHeldDecision(tx: Tx, applicationId: string) {
  if (await heldDecision(tx, applicationId)) throw new ActionError('This application already has a decision. Take back the decision first')
}

/** The applicant changed or withdrew what was decided. They don't know about the decision, so only the audit log says so. */
async function discardHeldDecision(tx: Tx, applicationId: string, actorId: string, audits: AuditEntry[]) {
  const held = await heldDecision(tx, applicationId)
  if (!held) return
  await tx.grantDecision.update({ where: { id: held.id }, data: { state: 'DISCARDED' } })
  audits.push(audit(actorId, 'discard_decision', applicationId, { decisionId: held.id, outcome: held.outcome }))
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
  return grantAmountCents(answers.requestedAmount) ?? 0
}

/**
 * The application's milestones are the project's: it stores which ones it picked, in order, with their terms as of this
 * save (frozen once submitted). Only the project's own milestones can be picked.
 */
async function pickedMilestones(tx: Tx, projectId: string, ids: string[], funding: MilestoneFunding | undefined, request: string, submitting: boolean) {
  if (submitting) {
    await tx.$queryRaw`SELECT id FROM project_milestones WHERE "projectId" = ${projectId} AND id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`
  }
  const funded = new Map(funding?.map(({ milestoneId, amount }) => [milestoneId, amount]))
  const rows = await tx.projectMilestone.findMany({ where: { id: { in: ids } } })
  return ids.map((id, position) => {
    const m = rows.find((row) => row.id === id)
    if (m && m.projectId !== projectId) throw new ForbiddenError('Milestone not found')
    if (!m) throw new ActionError(`Milestone ${position + 1} was deleted on the project: reload and choose again`)
    if (submitting && m.status === 'dropped') throw new ActionError(`Milestone ${position + 1} was dropped on the project: remove it or choose another`)
    const requested = funded.get(id)
    if (submitting && requested !== undefined && !canFundGrantMilestone(m.status)) {
      throw new ActionError(`Milestone ${position + 1} is already complete and can only be included as evidence`)
    }
    if (submitting && !m.deliverable?.trim()) throw new ActionError(`Milestone ${position + 1} needs a deliverable: edit it and explain how we can verify it`)
    return {
      position, projectMilestoneId: m.id, title: m.title, description: m.description ?? '', deliverable: m.deliverable ?? '', targetDate: m.targetDate,
      fundingRequested: submitting ? requested !== undefined : null,
      requestedAmountCents: submitting && requested !== undefined ? grantAmountCents(funded.size === 1 ? request : requested) : null,
    }
  })
}

/**
 * Creates or updates one of the project's milestones from the grant pages, with the project page's rules: done needs
 * a delivery link, which is append-only and, on an approved application, goes to review.
 */
export function writeGrantProjectMilestone(input: z.infer<typeof grantProjectMilestoneSchema>, actorId: string) {
  return grantTransaction(async (tx, audits) => {
    const { projectId, id, title, targetDate, status, description, deliverable, update, loadedAt } = input
    await editableProject(tx, projectId, actorId)
    const cur = id ? await tx.projectMilestone.findUnique({ where: { id }, include: { _count: { select: { evidence: true } } } }) : null
    if (cur && cur.projectId !== projectId) throw new ForbiddenError('Milestone not found')
    if (id && !cur) throw new ActionError('This milestone was deleted on the project: reload to see it')
    if (cur && loadedAt && cur.updatedAt.toISOString() !== loadedAt) throw new ActionError('This milestone was changed elsewhere. The latest version is loaded now: check it and save again.')
    const invalid = milestoneDeliveryError(status, !!update, !!cur?._count.evidence, cur?.status === 'done')
    if (invalid) throw new ActionError(invalid)
    const data = { title, targetDate, status, doneAt: milestoneDoneAt(cur, status, new Date()), description: description || null, deliverable }
    if (cur) {
      await tx.projectMilestone.update({ where: { id: cur.id }, data })
      const evidence = update && await tx.projectMilestoneEvidence.create({ data: { milestoneId: cur.id, ...update } })
      if (evidence) await recordMilestoneDelivery(tx, cur.id, projectId, actorId)
      audits.push({ actorId, action: 'project.milestone.update', entityType: 'ProjectMilestone', entityId: cur.id, before: { title: cur.title, targetDate: cur.targetDate, status: cur.status }, after: { title, targetDate, status, ...(evidence && { evidenceId: evidence.id }) } })
      return { id: cur.id }
    }
    if (await tx.projectMilestone.count({ where: { projectId } }) >= MAX_MILESTONES) throw new ActionError(`A project can have at most ${MAX_MILESTONES} milestones`)
    const created = await tx.projectMilestone.create({ data: { projectId, ...data, ...(update && { evidence: { create: update } }) } })
    audits.push({ actorId, action: 'project.milestone.add', entityType: 'ProjectMilestone', entityId: created.id, after: { title, targetDate, status } })
    return { id: created.id }
  })
}

async function saveApplication(tx: Tx, input: z.infer<typeof saveGrantDraftSchema>, actorId: string, submitting = false) {
  const existing = input.id ? await lockApplication(tx, input.id, actorId) : null
  if (existing && !canEditGrant(existing.status)) throw new ActionError('This application cannot be edited')
  if (existing?.submittedAt && existing.projectId !== input.projectId) throw new ActionError('You cannot change projects after submitting')
  if (submitting) await tx.$queryRaw`SELECT id FROM projects WHERE id = ${input.projectId} FOR UPDATE`
  const versionId = await editableProject(tx, input.projectId, actorId)
  if (submitting) await requireNoOtherGrant(tx, input.projectId, existing?.id)
  const milestones = await pickedMilestones(tx, input.projectId, input.milestones, input.funding, input.answers.requestedAmount, submitting)
  const answers = !submitting && input.funding !== undefined ? { ...input.answers, draftFunding: input.funding } : input.answers
  const data = { projectId: input.projectId, answers }
  if (existing) await tx.grantMilestone.deleteMany({ where: { applicationId: existing.id } })
  const grant = existing
    ? await tx.grantApplication.update({ where: { id: existing.id }, data: { ...data, milestones: { create: milestones } } })
    : await tx.grantApplication.create({ data: { ...data, applicantId: actorId, milestones: { create: milestones } } })
  return { grant, versionId, milestones }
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
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    throw new ActionError(issue?.path[0] === 'funding' && issue.code === 'custom'
      ? issue.message
      : 'Complete the required application fields and add one to three milestones before submitting')
  }
  return grantTransaction(async (tx, audits) => {
    const { grant, versionId, milestones } = await saveApplication(tx, { ...input, ...parsed.data }, actorId, true)
    const { id } = grant
    if (!grant.submittedAt) await lockGrantBatchWindows(tx)
    const { now, sealed } = await pinVersion(tx, grant, versionId, actorId, audits)
    const reviewBatchId = grant.submittedAt ? grant.reviewBatchId : await findGrantBatchForSubmission(tx, now)
    const updated = await tx.grantApplication.update({ where: { id }, data: {
      status: 'SUBMITTED', submittedAt: now, projectVersionId: versionId, reviewBatchId,
    } })
    if (grant.projectVersionId && grant.projectVersionId !== versionId) await activity(tx, grant, actorId, 'replaced')
    await activity(tx, updated, actorId, 'submitted')
    const funding = milestones.flatMap(({ projectMilestoneId, requestedAmountCents }) =>
      requestedAmountCents === null ? [] : [{ projectMilestoneId, amountCents: requestedAmountCents }])
    audits.push(audit(actorId, 'submit', id, { projectId: grant.projectId, projectVersionId: versionId, amountCents: amountCents(parsed.data.answers), funding, status: updated.status, sealed }))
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
    await discardHeldDecision(tx, id, actorId, audits)
    const { now, sealed } = await pinVersion(tx, grant, versionId, actorId, audits)
    const updated = await tx.grantApplication.update({ where: { id }, data: {
      submittedAt: now, projectVersionId: versionId,
    } })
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
    await discardHeldDecision(tx, id, actorId, audits)
    await tx.grantApplication.update({ where: { id }, data: { status: 'WITHDRAWN', shortlistedAt: null } })
    await activity(tx, grant, actorId, 'withdrawn')
    audits.push(audit(actorId, 'withdraw', id, { status: 'WITHDRAWN', projectVersionId: grant.projectVersionId }))
    return { id }
  })
}

export function writeGrantShortlist(input: z.infer<typeof grantShortlistSchema>, actorId: string) {
  return grantTransaction(async (tx, audits) => {
    const { id, submittedAt, expectedShortlistedAt, shortlisted } = input
    const grant = await lockApplication(tx, id)
    await requireIndependentReviewer(tx, grant, actorId)
    if (!canReviewGrant(grant.status) || grant.submittedAt?.toISOString() !== submittedAt) throw new ActionError(STALE)
    await requireNoHeldDecision(tx, id)
    const shortlistedAt = currentGrantShortlist(grant)
    if (Boolean(shortlistedAt) === shortlisted) return { id }
    if ((shortlistedAt?.toISOString() ?? null) !== expectedShortlistedAt) throw new ActionError(STALE)

    // The applicant's list displays and sorts by updatedAt. A private action must leave it alone.
    await tx.grantApplication.update({
      where: { id },
      data: { shortlistedAt: shortlisted ? new Date() : null, updatedAt: grant.updatedAt },
    })
    audits.push(audit(actorId, 'shortlist', id, { shortlisted }))
    return { id }
  })
}

/**
 * Holds an award or rejection until its batch is released: only the decision and its audit entry are written, so
 * nothing the applicant or team sees moves. Everything else counts right away; the caller then runs `send`.
 */
export function writeGrantDecision(input: z.infer<typeof decideGrantSchema> & { emailsConfirmed?: string }, actorId: string) {
  return grantTransaction(async (tx, audits) => {
    const { id, outcome, note, internalNote } = input
    const grant = await lockApplication(tx, id)
    await requireIndependentReviewer(tx, grant, actorId)
    if (!canReviewGrant(grant.status) || grant.submittedAt?.toISOString() !== input.submittedAt) throw new ActionError(STALE)
    await requireNoHeldDecision(tx, id)
    if (outcome === 'APPROVED' && !currentGrantShortlist(grant)) throw new ActionError('Shortlist this application before approving it.')
    const held = holdsGrantDecision(outcome, grant.reviewBatchId !== null)
    if (outcome !== 'CHANGES_REQUESTED' && input.held !== undefined && input.held !== held) throw new ActionError(BATCH_CHANGED)
    // Under the lock, so a batch move can't slip in between holding the decision and preparing its email.
    const { emailed, send } = held || outcome === 'CHANGES_REQUESTED' ? { emailed: 0, send: () => {} }
      : await prepareGrantResultEmails([{ ...await resultRecipient(tx, id), outcome, applicationId: id }], input.emailsConfirmed)
    const decision = await tx.grantDecision.create({ data: { applicationId: id, outcome, note, internalNote: internalNote || null, reviewerId: actorId, state: held ? 'HELD' : 'RELEASED' } })
    if (!held) {
      await tx.grantApplication.update({ where: { id }, data: { status: outcome, ...(outcome !== 'CHANGES_REQUESTED' && { shortlistedAt: null }) } })
      await activity(tx, grant, actorId, outcome === 'APPROVED' ? 'grant_approved' : outcome === 'REJECTED' ? 'rejected' : 'changes_requested')
    }
    audits.push(audit(actorId, 'decide', id, { outcome, decisionId: decision.id, amountCents: amountCents(draftAnswersSchema.parse(grant.answers)), ...(held && { held }) }))
    return { id, held, emailed, send }
  })
}

async function resultRecipient(tx: Tx, id: string) {
  const { applicant, projectVersion, project } = await tx.grantApplication.findUniqueOrThrow({
    where: { id }, select: { applicant: { select: { email: true } }, projectVersion: { select: { name: true } }, project: { select: { slug: true } } },
  })
  return { to: applicant.email, project: projectVersion?.name ?? project.slug }
}

/** Undoes a held decision, so the case is in review for the staff too. */
export function writeGrantDecisionTakeBack(input: z.infer<typeof takeBackGrantDecisionSchema>, actorId: string) {
  return grantTransaction(async (tx, audits) => {
    const { id, decisionId } = input
    const grant = await lockApplication(tx, id)
    await requireIndependentReviewer(tx, grant, actorId)
    const held = await heldDecision(tx, id)
    if (held?.id !== decisionId) throw new ActionError(STALE)
    await tx.grantDecision.update({ where: { id: decisionId }, data: { state: 'DISCARDED' } })
    audits.push(audit(actorId, 'take_back_decision', id, { decisionId, outcome: held.outcome }))
    return { id }
  })
}

export function writeGrantReviewBatch(input: z.infer<typeof grantReviewBatchSchema>, actorId: string) {
  return grantTransaction(async (tx, audits) => {
    await lockGrantBatchWindows(tx)
    const { name, existing, firstDay, lastDay } = input
    const { startsAt, endsAt } = grantBatchWindow(firstDay, lastDay)
    if (existing) {
      const current = await tx.grantReviewBatch.findUnique({ where: { id: existing.id }, select: { updatedAt: true } })
      if (!current || current.updatedAt.toISOString() !== existing.updatedAt) throw new ActionError('This batch changed. Reload the page before trying again.')
    }
    const overlap = await tx.grantReviewBatch.findFirst({
      where: { ...(existing && { id: { not: existing.id } }), startsAt: { lt: endsAt }, endsAt: { gt: startsAt } },
      select: { id: true },
    })
    if (overlap) throw new ActionError('These intake dates overlap another batch')
    const data = { name, startsAt, endsAt }
    const { id } = existing
      ? await tx.grantReviewBatch.update({
        where: { id: existing.id },
        data: { ...data, updatedAt: new Date(Math.max(Date.now(), Date.parse(existing.updatedAt) + 1)) },
      })
      : await tx.grantReviewBatch.create({ data })
    audits.push(audit(actorId, existing ? 'edit_batch' : 'create_batch', id, { firstDay, lastDay }, 'GrantReviewBatch'))
    return { id }
  })
}

export function writeGrantBatchMove(input: z.infer<typeof moveGrantBatchSchema>, actorId: string) {
  return grantTransaction(async (tx, audits) => {
    const { id, batchId, expectedBatchId } = input
    const grant = await lockApplication(tx, id)
    if (grant.status === 'DRAFT' || !grant.submittedAt) throw new ForbiddenError('Application not found')
    await requireIndependentReviewer(tx, grant, actorId)
    if (grant.reviewBatchId === batchId) return { id }
    if (grant.reviewBatchId !== expectedBatchId) throw new ActionError(BATCH_CHANGED)
    if (!batchId && await heldDecision(tx, id)) throw new ActionError('Take back the decision first')
    if (batchId && !await tx.grantReviewBatch.findUnique({ where: { id: batchId }, select: { id: true } })) {
      throw new ActionError('Choose an existing review batch')
    }
    await tx.grantApplication.update({ where: { id }, data: { reviewBatchId: batchId, updatedAt: grant.updatedAt } })
    audits.push(audit(actorId, 'move_batch', id, { previousBatchId: grant.reviewBatchId, batchId }))
    return { id }
  })
}

/** Verifies or returns the project milestone's latest evidence for one milestone of an approved application. */
export function writeGrantDeliveryReview(input: z.infer<typeof reviewDeliverySchema>, actorId: string) {
  return grantTransaction(async (tx, audits) => {
    const { id, milestoneId, evidenceId, outcome, note, internalNote } = input
    const grant = await lockApplication(tx, id)
    await requireIndependentReviewer(tx, grant, actorId)
    const milestone = await tx.grantMilestone.findFirst({
      where: { id: milestoneId, applicationId: id },
      select: {
        fundingRequested: true,
        deliveries: { orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 1, select: { status: true, evidenceId: true } },
        projectMilestone: { select: { status: true, evidence: { orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 1, select: { id: true, createdAt: true } } } },
      },
    })
    if (!milestone?.projectMilestone || !canReviewGrantMilestoneDelivery(milestone.fundingRequested)) throw new ForbiddenError('Milestone not found')
    const evidence = milestone.projectMilestone.evidence[0]
    if (grant.status !== 'APPROVED' || evidence?.id !== evidenceId || grantMilestoneState(milestone.deliveries[0], evidence, milestone.projectMilestone.status === 'done') !== 'SUBMITTED') throw new ActionError(STALE)
    const delivery = await tx.grantDelivery.create({ data: { milestoneId, evidenceId, status: outcome, note, internalNote: internalNote || null, reviewerId: actorId } })
    await tx.grantApplication.update({ where: { id }, data: { updatedAt: new Date() } })
    await activity(tx, grant, actorId, outcome === 'VERIFIED' ? 'milestone_verified' : 'milestone_returned')
    audits.push(audit(actorId, 'review_delivery', id, { milestoneId, deliveryId: delivery.id, evidenceId, outcome }))
    return { id }
  })
}

export function writeGrantImpactMeasure(input: z.infer<typeof grantImpactMeasureSchema>, actorId: string) {
  return grantTransaction(async (tx, audits) => {
    const { id, loaded, confirm, agreed, ...fields } = input
    if (confirm && !agreed) throw new ActionError('Confirm agreement with the grantee first')
    const grant = await lockApplication(tx, id)
    await requireIndependentReviewer(tx, grant, actorId)
    if (grant.status !== 'APPROVED') throw new ActionError('Approve the grant before setting up check-ins')
    const latest = await tx.grantImpactMeasure.findFirst({ where: { applicationId: id }, orderBy: { revision: 'desc' } })
    if ((latest ? `${latest.id}:${latest.updatedAt.toISOString()}` : '') !== loaded) throw new ActionError(STALE)
    const previousConfirmed = latest?.confirmedAt || (latest && latest.revision > 1)
    if (confirm && previousConfirmed && !fields.changeReason) throw new ActionError('Explain why the agreed measure is changing')
    const data = {
      ...fields, statuses: fields.kind === 'STATUS' ? fields.statuses : [], unit: fields.kind === 'NUMBER' ? fields.unit : '',
      ownerId: latest?.ownerId ?? actorId, confirmedAt: confirm ? new Date() : null,
    }
    const measure = latest && !latest.confirmedAt
      ? await tx.grantImpactMeasure.update({
        where: { id: latest.id }, data: { ...data, updatedAt: new Date(Math.max(Date.now(), latest.updatedAt.valueOf() + 1)) },
      })
      : await tx.grantImpactMeasure.create({ data: { ...data, applicationId: id, revision: (latest?.revision ?? 0) + 1 } })
    if (confirm) await activity(tx, grant, actorId, 'impact_measure_confirmed')
    audits.push(audit(actorId, confirm ? 'confirm_impact_measure' : 'save_impact_draft', id, { measureId: measure.id, revision: measure.revision }))
    return { id }
  })
}

async function latestImpactSubmission(tx: Tx, applicationId: string, day: number) {
  return tx.grantImpactSubmission.findFirst({
    where: { day, measure: { applicationId } }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    include: { review: { select: { outcome: true } } },
  })
}

export function writeGrantImpactSubmission(input: z.infer<typeof grantImpactSubmissionSchema>, actorId: string) {
  return grantTransaction(async (tx, audits) => {
    const { id, measureId, previousId, day, value, fromDate, throughDate, evidenceUrl, note } = input
    const grant = await lockApplication(tx, id, actorId)
    if (!await tx.projectMember.findUnique({ where: { projectId_userId: { projectId: grant.projectId, userId: actorId } }, select: { userId: true } })) {
      throw new ForbiddenError('Only a current project member can report impact')
    }
    if (grant.status !== 'APPROVED') throw new ActionError('Check-ins are for approved grants')
    const measure = await tx.grantImpactMeasure.findFirst({
      where: { applicationId: id, confirmedAt: { not: null } }, orderBy: { revision: 'desc' },
    })
    if (!measure || measure.id !== measureId) throw new ActionError(STALE)
    const now = new Date()
    if (throughDate > now.toISOString().slice(0, 10)) throw new ActionError('The dates covered cannot be in the future')
    const previous = await latestImpactSubmission(tx, id, day)
    if ((previous?.id ?? null) !== previousId || !canSubmitImpact(previous ? previous.review?.outcome ?? null : undefined)) throw new ActionError(STALE)
    if (value !== null && measure.kind === 'NUMBER' && (!/^-?\d+(?:\.\d+)?$/.test(value) || !Number.isFinite(Number(value)))) {
      throw new ActionError('Enter a number in the agreed unit')
    }
    if (value !== null && measure.kind === 'STATUS' && !measure.statuses.includes(value)) throw new ActionError('Choose an agreed status')
    const submission = await tx.grantImpactSubmission.create({
      data: { measureId, day, value, fromDate, throughDate, evidenceUrl, note, createdAt: new Date(Math.max(now.valueOf(), (previous?.createdAt.valueOf() ?? 0) + 1)) },
    })
    await activity(tx, grant, actorId, 'impact_submitted')
    audits.push(audit(actorId, 'submit_impact', id, { submissionId: submission.id, measureId, day, measured: value !== null }))
    return { id }
  })
}

export function writeGrantImpactReview(input: z.infer<typeof grantImpactReviewSchema>, actorId: string) {
  return grantTransaction(async (tx, audits) => {
    const { id, submissionId, outcome, message, nextAction } = input
    const grant = await lockApplication(tx, id)
    await requireIndependentReviewer(tx, grant, actorId)
    if (grant.status !== 'APPROVED') throw new ActionError('Check-ins are for approved grants')
    const submission = await tx.grantImpactSubmission.findFirst({
      where: { id: submissionId, measure: { applicationId: id } }, select: { day: true },
    })
    if (!submission) throw new ForbiddenError('Check-in not found')
    const latest = await latestImpactSubmission(tx, id, submission.day)
    if (latest?.id !== submissionId || latest.review) throw new ActionError(STALE)
    await tx.grantImpactReview.create({ data: { submissionId, reviewerId: actorId, outcome, message, nextAction } })
    await activity(tx, grant, actorId, outcome === 'VERIFIED' ? 'impact_reviewed' : 'impact_clarification')
    audits.push(audit(actorId, 'review_impact', id, { submissionId, day: submission.day, outcome }))
    return { id }
  })
}
