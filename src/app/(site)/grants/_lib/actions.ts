'use server'

import { revalidatePath } from 'next/cache'
import { action } from '@/lib/action'
import { requireFlag } from '@/lib/flag-store'
import { decideGrantSchema, grantIdSchema, grantImpactMeasureSchema, grantImpactReviewSchema, grantImpactSubmissionSchema, grantProjectMilestoneSchema, reviewDeliverySchema, saveGrantDraftSchema } from './schemas'
import { writeGrantDecision, writeGrantImpactMeasure, writeGrantImpactReview, writeGrantImpactSubmission, writeGrantProjectMilestone, writeGrantDeliveryReview, writeGrantDraft, writeGrantSubmission, writeGrantVersionUpdate, writeGrantWithdrawal } from './store'

function refresh(result: { id: string }) {
  revalidatePath('/grants/applications')
  revalidatePath(`/grants/applications/${result.id}`)
  revalidatePath('/admin/grants')
  revalidatePath(`/admin/grants/applications/${result.id}`)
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

export const reviewGrantDelivery = action({ schema: reviewDeliverySchema, permission: 'grants.review' }, async (input, user) => {
  await requireFlag('grants')
  return refresh(await writeGrantDeliveryReview(input, user.id))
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
