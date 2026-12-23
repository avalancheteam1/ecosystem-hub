'use server'

import { revalidatePath } from 'next/cache'
import { action } from '@/lib/action'
import { ActionError, ForbiddenError } from '@/lib/action-error'
import { can } from '@/lib/permissions'
import { requireFlag } from '@/lib/flag-store'
import { decideGrantSchema, grantReviewBatchSchema, moveGrantBatchSchema, grantIdSchema, rejectGrantsSchema, grantProjectMilestoneSchema, grantShortlistSchema, reviewDeliverySchema, saveGrantDraftSchema, takeBackGrantDecisionSchema, grantImpactMeasureSchema, grantImpactReviewSchema, grantImpactSubmissionSchema } from './schemas'
import { writeGrantBatchMove, writeGrantReviewBatch, writeGrantDecision, writeGrantDecisionTakeBack, writeGrantProjectMilestone, writeGrantDeliveryReview, writeGrantDraft, writeGrantShortlist, writeGrantSubmission, writeGrantVersionUpdate, writeGrantWithdrawal, writeGrantImpactMeasure, writeGrantImpactReview, writeGrantImpactSubmission } from './store'

function refresh(result: { id: string }) {
  revalidatePath('/grants/applications')
  revalidatePath(`/grants/applications/${result.id}`)
  revalidatePath('/admin/grants')
  revalidatePath(`/admin/grants/applications/${result.id}`)
  revalidatePath('/admin/grants/batches')
  return result
}

export const saveGrantDraft = action({ schema: saveGrantDraftSchema, permission: 'user' }, async (input, user) => {
  await requireFlag('grants')
  return refresh(await writeGrantDraft(input, user.id))
})

export const submitGrant = action({ schema: saveGrantDraftSchema, permission: 'user' }, async (input, user) => {
  await requireFlag('grants')
  return refresh(await writeGrantSubmission(input, user.id))
})

export const saveGrantProjectMilestone = action({ schema: grantProjectMilestoneSchema, permission: 'user' }, async (input, user) => {
  await requireFlag('grants')
  const result = await writeGrantProjectMilestone(input, user.id)
  revalidatePath('/projects/[slug]', 'page')
  return result
})

export const updateGrantVersion = action({ schema: grantIdSchema, permission: 'user' }, async ({ id }, user) => {
  await requireFlag('grants')
  return refresh(await writeGrantVersionUpdate(id, user.id))
})

export const withdrawGrant = action({ schema: grantIdSchema, permission: 'user' }, async ({ id }, user) => {
  await requireFlag('grants')
  return refresh(await writeGrantWithdrawal(id, user.id))
})

export const decideGrant = action({ schema: decideGrantSchema, permission: 'grants.review' }, async (input, user) => {
  await requireFlag('grants')
  return refresh(await writeGrantDecision(input, user.id))
})

/** Each case is decided on its own, like `decideGrant`. One that can't be is skipped with the reason, so a retry never decides twice. */
export const rejectGrants = action({ schema: rejectGrantsSchema, permission: 'grants.review' }, async ({ cases, note }, user) => {
  await requireFlag('grants')
  // Before the writes: if one fails unexpectedly, those before it still have to show.
  for (const { id } of cases) refresh({ id })
  const results: ({ id: string; status: 'recorded' } | { id: string; status: 'skipped'; reason: string })[] = []
  for (const { id, submittedAt } of cases) {
    try {
      await writeGrantDecision({ id, submittedAt, outcome: 'REJECTED', note }, user.id)
      results.push({ id, status: 'recorded' })
    } catch (err) {
      if (!(err instanceof ActionError) || err instanceof ForbiddenError) throw err
      results.push({ id, status: 'skipped', reason: err.message })
    }
  }
  return results
})

export const takeBackGrantDecision = action({ schema: takeBackGrantDecisionSchema, permission: 'grants.review' }, async (input, user) => {
  await requireFlag('grants')
  return refresh(await writeGrantDecisionTakeBack(input, user.id))
})

export const setGrantShortlist = action({ schema: grantShortlistSchema, permission: 'grants.review' }, async (input, user) => {
  await requireFlag('grants')
  const { id } = await writeGrantShortlist(input, user.id)
  revalidatePath('/admin/grants')
  revalidatePath(`/admin/grants/applications/${id}`)
  return { id }
})

export const reviewGrantDelivery = action({ schema: reviewDeliverySchema, permission: 'grants.review' }, async (input, user) => {
  await requireFlag('grants')
  return refresh(await writeGrantDeliveryReview(input, user.id))
})

export const saveGrantReviewBatch = action({ schema: grantReviewBatchSchema, permission: 'grants.manage' }, async (input, user) => {
  await requireFlag('grants')
  const result = await writeGrantReviewBatch(input, user.id)
  revalidatePath('/admin/grants')
  revalidatePath('/admin/grants/batches')
  revalidatePath('/admin/grants/applications/[id]', 'page')
  return result
})

export const moveGrantReviewBatch = action({ schema: moveGrantBatchSchema, permission: 'grants.manage' }, async (input, user) => {
  await requireFlag('grants')
  if (!can(user, 'grants.review')) throw new ForbiddenError('Review access is required to move applications')
  const result = await writeGrantBatchMove(input, user.id)
  revalidatePath('/admin/grants')
  revalidatePath('/admin/grants/batches')
  revalidatePath(`/admin/grants/applications/${result.id}`)
  return result
})

export const saveGrantImpactMeasure = action({ schema: grantImpactMeasureSchema, permission: 'grants.review' }, async (input, user) => {
  await requireFlag('grants')
  return refresh(await writeGrantImpactMeasure(input, user.id))
})

export const submitGrantImpact = action({ schema: grantImpactSubmissionSchema, permission: 'user' }, async (input, user) => {
  await requireFlag('grants')
  return refresh(await writeGrantImpactSubmission(input, user.id))
})

export const reviewGrantImpact = action({ schema: grantImpactReviewSchema, permission: 'grants.review' }, async (input, user) => {
  await requireFlag('grants')
  return refresh(await writeGrantImpactReview(input, user.id))
})
