import { grantBatchIdPattern, UNASSIGNED_GRANT_BATCH } from './review'
import { z } from 'zod'
import { grantExternalHref, grantUrlHasCredentials } from './links'
import { milestoneSchema, milestoneUpdateSchema } from '@/app/(app)/projects/_lib/schemas'
import { DELIVERY_OUTCOMES, GRANT_OUTCOMES } from './rules'

const id = z.string().min(1).max(64)
const draftText = (limit: number) => z.string().trim().max(limit)
const linkMessage = 'Enter an HTTP or HTTPS URL without a username or password'
const httpLink = draftText(2048).refine((value) => grantExternalHref(value) !== null, linkMessage)
const requiredText = (limit: number) => draftText(limit).min(1)
const optionalLink = draftText(2048).refine((value) => !value || grantExternalHref(value) !== null, linkMessage)

export const draftAnswersSchema = z.object({
  demoUrl: draftText(2048),
  demoInstructions: draftText(1000).default(''),
  expectedOutcome: draftText(2000).default(''),
  traction: draftText(2000).default(''),
  requestedAmount: draftText(24),
  fundingUse: draftText(2000),
  fit: draftText(2000),
  xContact: draftText(100),
  telegram: draftText(100),
  extraUrl: draftText(2048),
})

const xContact = requiredText(100).refine((value) => /^(?:https?:\/\/(?:www\.)?(?:x|twitter)\.com\/)?@?[A-Za-z0-9_]{1,15}\/?$/i.test(value), 'Enter an X handle or profile URL')
const dollarAmount = /^[0-9]{1,9}(?:\.[0-9]{1,2})?$/
const amount = z.string().regex(dollarAmount, 'Enter a US dollar amount with up to two decimals').refine((value) => Number(value) >= 1 && Number(value) <= 10000, 'Enter an amount from $1 to $10,000')
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick a date').refine((d) => !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().startsWith(d), 'Pick a valid date')
// The application picks its milestones from the project (their IDs); a new one is created on the project first.
const milestoneIds = z.array(id).max(3).refine((ids) => new Set(ids).size === ids.length, 'Each milestone can only be added once')

const milestoneFunding = z.array(z.object({ milestoneId: id, amount: draftText(24) })).max(3)
export type MilestoneFunding = z.infer<typeof milestoneFunding>

export const storedGrantDraftFundingSchema = z.object({ draftFunding: milestoneFunding.optional() })

export function acceptsGrantAmountInput(value: string, previous = '', inputType?: string) {
  if (/^\d*(?:\.\d*)?$/.test(value)) return true
  // Let an applicant delete characters from an old draft even if some invalid characters remain.
  const removed = previous.length - value.length
  if (!inputType?.startsWith('delete') || removed <= 0) return false
  let start = 0
  while (start < value.length && value[start] === previous[start]) start++
  return previous.slice(start + removed) === value.slice(start)
}

export function grantAmountCents(value: string) {
  if (!dollarAmount.test(value)) return null
  const [whole, fraction = ''] = value.split('.')
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
}

export function grantBudgetError(request: string, funding: MilestoneFunding) {
  if (!funding.length) return 'Choose at least one milestone to fund'
  if (funding.length === 1) return null
  const amounts = funding.map(({ amount }) => grantAmountCents(amount))
  if (amounts.some((amount) => amount === null || amount <= 0)) return 'Enter a positive USD amount for each funded milestone'
  if (amounts.reduce<number>((sum, amount) => sum + (amount ?? 0), 0) !== grantAmountCents(request)) {
    return 'The milestone amounts must add up to your total request'
  }
  return null
}

function fundingMatchesSelection({ milestones, funding }: { milestones: string[]; funding?: MilestoneFunding }) {
  const ids = funding?.map(({ milestoneId }) => milestoneId) ?? []
  return new Set(ids).size === ids.length && ids.every((id) => milestones.includes(id))
}

/** A project milestone created or edited from the application form. Limits match the project's milestones. */
export const grantProjectMilestoneSchema = z.object({
  projectId: id, id: id.optional(), title: requiredText(120), targetDate: day, status: milestoneSchema.shape.status, description: draftText(2000), deliverable: requiredText(2000),
  update: milestoneUpdateSchema.optional(),
  // The milestone's `updatedAt` as the form loaded it: a save over a change made elsewhere is refused.
  loadedAt: z.iso.datetime().optional(),
})

export const saveGrantDraftSchema = z.object({
  id: id.optional(), projectId: id, answers: draftAnswersSchema.superRefine((answers, ctx) => {
    for (const field of ['demoUrl', 'extraUrl', 'xContact', 'telegram'] as const) {
      if (grantUrlHasCredentials(answers[field])) ctx.addIssue({ code: 'custom', path: [field], message: 'Remove the username or password from the URL' })
    }
  }), milestones: milestoneIds, funding: milestoneFunding.optional(),
}).refine(fundingMatchesSelection, { path: ['funding'], message: 'Choose funding only for selected milestones, once each' })

export const completeGrantSchema = z.object({
  answers: draftAnswersSchema.extend({
    demoUrl: httpLink, requestedAmount: amount, fundingUse: requiredText(2000), xContact, extraUrl: optionalLink,
    demoInstructions: requiredText(1000), expectedOutcome: requiredText(2000),
  }),
  milestones: milestoneIds.min(1, 'Choose one to three milestones'),
  funding: milestoneFunding,
}).superRefine((input, ctx) => {
  const message = fundingMatchesSelection(input)
    ? grantBudgetError(input.answers.requestedAmount, input.funding)
    : 'Choose funding only for selected milestones, once each'
  if (message) ctx.addIssue({ code: 'custom', path: ['funding'], message })
})

export const grantIdSchema = z.object({ id })
const submittedAt = z.iso.datetime()
const note = requiredText(2000)

/** Staff-only, optional. Empty means none. */
const internalNote = draftText(2000).optional()

export const decideGrantSchema = grantIdSchema.extend({ submittedAt, outcome: z.enum(GRANT_OUTCOMES), note, internalNote })
/** One note for all; `submittedAt` as in `decideGrantSchema`. */
export const rejectGrantsSchema = z.object({ cases: z.array(grantIdSchema.extend({ submittedAt })).min(1).max(100), note })
/** `decisionId`: the held decision the reviewer saw. */
export const takeBackGrantDecisionSchema = grantIdSchema.extend({ decisionId: id })
export const grantShortlistSchema = grantIdSchema.extend({ submittedAt, expectedShortlistedAt: z.iso.datetime().nullable(), shortlisted: z.boolean() })
/** `evidenceId`: the evidence the reviewer saw, so newer evidence is never decided by an old page. */
export const reviewDeliverySchema = grantIdSchema.extend({ milestoneId: id, evidenceId: id, outcome: z.enum(DELIVERY_OUTCOMES), note, internalNote })

export type GrantAnswers = z.infer<typeof draftAnswersSchema>

const batchId = z.string().regex(grantBatchIdPattern).refine((id) => id !== UNASSIGNED_GRANT_BATCH)

export const grantReviewBatchSchema = z.object({
  name: requiredText(80),
  firstDay: z.iso.date().refine((day) => day >= '0001-01-01'),
  lastDay: z.iso.date().refine((day) => day < '9999-12-31'),
  existing: z.object({ id: batchId, updatedAt: z.iso.datetime() }).optional(),
}).refine(({ firstDay, lastDay }) => firstDay <= lastDay, {
  path: ['lastDay'],
  message: 'The last intake day must be on or after the first',
})

export const moveGrantBatchSchema = grantIdSchema.extend({
  batchId: batchId.nullable(),
  expectedBatchId: batchId.nullable(),
})

export const grantImpactMeasureSchema = grantIdSchema.extend({
  loaded: draftText(110),
  confirm: z.boolean(),
  agreed: z.boolean(),
  title: draftText(120),
  question: draftText(200),
  kind: z.enum(['NUMBER', 'STATUS']),
  unit: draftText(40),
  statuses: z.array(requiredText(80)).max(12),
  definition: draftText(1500),
  window: draftText(160),
  baseline: draftText(160),
  baselineSource: draftText(500),
  target90: draftText(160),
  target180: draftText(160),
  evidence: draftText(500),
  changeReason: draftText(1000),
}).superRefine((value, ctx) => {
  if (!value.confirm) return
  const required = ['title', 'question', 'definition', 'window', 'baseline', 'baselineSource', 'evidence'] as const
  for (const field of required) {
    if (!value[field]) ctx.addIssue({ code: 'custom', path: [field], message: 'Complete this field before confirming the measure' })
  }
  if (!value.agreed) ctx.addIssue({ code: 'custom', path: ['agreed'], message: 'Confirm agreement with the grantee first' })
  if (value.kind === 'NUMBER' && !value.unit) ctx.addIssue({ code: 'custom', path: ['unit'], message: 'Enter the unit of measurement' })
  if (value.kind === 'STATUS' && (value.statuses.length < 2 || new Set(value.statuses).size !== value.statuses.length)) {
    ctx.addIssue({ code: 'custom', path: ['statuses'], message: 'Enter at least two distinct statuses' })
  }
})

export const grantImpactSubmissionSchema = grantIdSchema.extend({
  measureId: id,
  previousId: id.nullable(),
  day: z.union([z.literal(30), z.literal(90), z.literal(180)]),
  value: requiredText(80).nullable(),
  fromDate: day,
  throughDate: day,
  evidenceUrl: optionalLink,
  note,
}).superRefine((value, ctx) => {
  if (value.fromDate > value.throughDate) ctx.addIssue({ code: 'custom', path: ['throughDate'], message: 'The end date must be on or after the start date' })
  if (value.value === null && value.day !== 30) ctx.addIssue({ code: 'custom', path: ['value'], message: 'Report the agreed result for this check-in' })
  if (value.value !== null && !value.evidenceUrl) ctx.addIssue({ code: 'custom', path: ['evidenceUrl'], message: 'Include a link to the evidence' })
})

export const grantImpactReviewSchema = grantIdSchema.extend({
  submissionId: id,
  outcome: z.enum(['VERIFIED', 'CLARIFICATION']),
  message: draftText(2000),
  nextAction: draftText(2000),
}).refine(({ outcome, message }) => outcome !== 'CLARIFICATION' || Boolean(message), { path: ['message'], message: 'Tell the grantee what to clarify' })
