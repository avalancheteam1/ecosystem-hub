import { z } from 'zod'
import { DELIVERY_OUTCOMES, GRANT_OUTCOMES } from './rules'

const id = z.string().min(1).max(64)
const httpLink = z.url({ protocol: /^https?$/ }).max(2048)
const draftText = (limit: number) => z.string().trim().max(limit)
const requiredText = (limit: number) => draftText(limit).min(1)
const optionalLink = z.union([z.literal(''), httpLink])

export const draftAnswersSchema = z.object({
  demoUrl: draftText(2048),
  requestedAmount: draftText(24),
  fundingUse: draftText(2000),
  fit: draftText(2000),
  xContact: draftText(100),
  telegram: draftText(100),
  extraUrl: draftText(2048),
})

const xContact = requiredText(100).refine((value) => /^(?:https?:\/\/(?:www\.)?(?:x|twitter)\.com\/)?@?[A-Za-z0-9_]{1,15}\/?$/i.test(value), 'Enter an X handle or profile URL')
const amount = z.string().regex(/^[0-9]{1,9}(?:\.[0-9]{1,2})?$/, 'Enter a US dollar amount with up to two decimals').refine((value) => Number(value) >= 1 && Number(value) <= 10000, 'Enter an amount from $1 to $10,000')
const draftMilestone = z.object({ title: draftText(160), description: draftText(2000) })

export const saveGrantDraftSchema = z.object({
  id: id.optional(), projectId: id, answers: draftAnswersSchema, milestones: z.array(draftMilestone).max(3),
})

export const completeGrantSchema = z.object({
  answers: draftAnswersSchema.extend({
    demoUrl: httpLink, requestedAmount: amount, fundingUse: requiredText(2000), fit: requiredText(2000), xContact, extraUrl: optionalLink,
  }),
  milestones: z.array(draftMilestone.extend({ title: requiredText(160), description: requiredText(2000) })).min(1).max(3),
})

export const grantIdSchema = z.object({ id })
const submittedAt = z.iso.datetime()
const note = requiredText(2000)

export const decideGrantSchema = grantIdSchema.extend({ submittedAt, outcome: z.enum(GRANT_OUTCOMES), note })
export const submitDeliverySchema = grantIdSchema.extend({ milestoneId: id, evidence: z.string().trim().pipe(httpLink) })
export const reviewDeliverySchema = grantIdSchema.extend({ milestoneId: id, deliveryId: id, outcome: z.enum(DELIVERY_OUTCOMES), note })

export type GrantAnswers = z.infer<typeof draftAnswersSchema>
