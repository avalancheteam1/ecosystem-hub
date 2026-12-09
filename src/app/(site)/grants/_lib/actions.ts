'use server'

import { revalidatePath } from 'next/cache'
import { action } from '@/lib/action'
import { requireFlag } from '@/lib/flag-store'
import { decideGrantSchema, grantIdSchema, reviewDeliverySchema, saveGrantDraftSchema, submitDeliverySchema } from './schemas'
import { writeGrantDecision, writeGrantDelivery, writeGrantDeliveryReview, writeGrantDraft, writeGrantSubmission, writeGrantVersionUpdate, writeGrantWithdrawal } from './store'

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

export const submitGrantDelivery = action({ schema: submitDeliverySchema, permission: 'user' }, async (input, user) => {
  await requireFlag('grants')
  return refresh(await writeGrantDelivery(input, user.id))
})

export const reviewGrantDelivery = action({ schema: reviewDeliverySchema, permission: 'grants.review' }, async (input, user) => {
  await requireFlag('grants')
  return refresh(await writeGrantDeliveryReview(input, user.id))
})
