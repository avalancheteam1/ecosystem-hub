import { z } from 'zod'
import { hasBountyTerms } from './bounty-terms'
import { githubReference } from './github'

export const earnCategories = ['Development', 'Research', 'Design'] as const

const httpsLink = z.string().trim().max(2000).transform((value, ctx) => {
  try {
    const url = new URL(value)
    if (url.protocol === 'https:' && !url.username && !url.password) return url.href
  } catch {
    // Invalid input is reported by the field validator below.
  }
  ctx.addIssue({ code: 'custom', message: 'Use an HTTPS link without credentials.' })
  return z.NEVER
})

const publicIssue = z.string().trim().max(500)
  .transform((value, ctx) => {
    const issue = githubReference(value, 'issues')
    if (issue) return issue.url
    ctx.addIssue({ code: 'custom', message: 'Use a public GitHub issue URL.' })
    return z.NEVER
  })

export const submissionPolicies = ['single', 'resubmit', 'multiple'] as const
export const reviewDecisions = ['needs_review', 'changes_requested', 'rejected', 'approved'] as const
export const bountyIdSchema = z.uuid()
// Drafts use the Unix epoch for an unset deadline in the non-null database column.
export const isEarnDeadlineSet = (deadline: Date) => deadline.getTime() !== 0

const stageSchema = z.strictObject({
  title: z.string().trim().max(160),
  deliverables: z.string().trim().max(6000),
  requiresPrevApproval: z.boolean(),
  requiresPullRequest: z.boolean(),
  submissionPolicy: z.enum(submissionPolicies),
  approvalLimit: z.number().int().min(1).max(1000).nullable(),
})
export type EarnStageInput = z.infer<typeof stageSchema>

const bountyFields = z.strictObject({
  title: z.string().trim().max(160),
  description: z.string().trim().max(6000),
  deliverables: z.string().trim().max(6000),
  participation: z.string().trim().max(4000),
  participationUrl: httpsLink.nullable(),
  category: z.enum(earnCategories),
  reward: z.string().trim().max(160),
  deadline: z.iso.datetime().nullable().transform((value) => new Date(value ?? 0)),
  // Null means standard. A blank string keeps a feature draft in feature mode.
  hubModule: z.string().trim().max(160).nullable(),
  githubIssueUrl: publicIssue.nullable(),
  terms: z.string().trim().max(6000).transform((value) => value || null).nullable().optional(),
  organizationId: z.string().trim().min(1).max(100).optional(),
  logoUrl: z.string().trim().min(1).max(2000).nullable().optional(),
  coverUrl: z.string().trim().min(1).max(2000).nullable().optional(),
})

function validateDraftMode({ stages = [], hubModule, githubIssueUrl }: { stages?: EarnStageInput[]; hubModule: string | null; githubIssueUrl: string | null }, ctx: z.RefinementCtx) {
  const maxPullRequestStages = hubModule === null ? 0 : 1
  if (stages.filter((stage) => stage.requiresPullRequest).length > maxPullRequestStages) {
    ctx.addIssue({ code: 'custom', path: ['stages'], message: maxPullRequestStages ? 'Choose only one stage for GitHub pull requests.' : 'A pull request stage requires a Hub feature bounty.' })
  }
  if (hubModule === null && githubIssueUrl !== null) ctx.addIssue({ code: 'custom', path: ['githubIssueUrl'], message: 'A public GitHub issue requires a Hub feature bounty.' })
}

export const bountyDraftSchema = bountyFields.extend({ stages: z.array(stageSchema).max(20).optional() })
  .superRefine(validateDraftMode)
export const bountySaveSchema = bountyFields.extend({
  stages: z.array(stageSchema.extend({ id: bountyIdSchema.optional() })).max(20).optional(),
}).superRefine(validateDraftMode)

const requiredText = (max: number, message: string) => z.string().trim().min(1, message).max(max)

// Accept selected database rows as well as parsed edits, ignoring metadata such as stage IDs.
export const bountyPublicationSchema = z.object({
  ...bountyFields.shape,
  title: requiredText(160, 'Enter a bounty title.'),
  description: requiredText(6000, 'Describe the bounty.'),
  deliverables: requiredText(6000, 'Describe the bounty deliverables.'),
  participation: requiredText(4000, 'Explain how to participate.'),
  reward: requiredText(160, 'Describe the reward.'),
  deadline: z.date().refine(isEarnDeadlineSet, 'Set a deadline.'),
  organizationId: requiredText(100, 'Choose an Earn organization.'),
  stages: z.array(z.object({
    ...stageSchema.shape,
    title: requiredText(160, 'Enter a title for each stage.'),
    deliverables: requiredText(6000, 'Describe the deliverables for each stage.'),
  })).max(20),
}).superRefine((value, ctx) => {
  validateDraftMode(value, ctx)
  const { hubModule, githubIssueUrl, participationUrl, stages, terms } = value
  if (hubModule !== null && (!hubModule || !githubIssueUrl)) {
    ctx.addIssue({ code: 'custom', path: ['githubIssueUrl'], message: 'Specify both a Hub module and a public GitHub issue for feature bounties.' })
  }
  if (!stages.length) {
    if (!participationUrl) ctx.addIssue({ code: 'custom', path: ['participationUrl'], message: 'Enter an HTTPS participation link for external submissions.' })
    return
  }
  if (!hasBountyTerms(terms)) ctx.addIssue({ code: 'custom', path: ['terms'], message: 'Native bounties need approved terms before publishing or saving live.' })
  if (hubModule !== null && !stages.some((stage) => stage.requiresPullRequest)) {
    ctx.addIssue({ code: 'custom', path: ['stages'], message: 'Choose one stage for GitHub pull requests.' })
  }
  if (stages.at(-1)?.approvalLimit === null) {
    ctx.addIssue({ code: 'custom', path: ['stages', stages.length - 1, 'approvalLimit'], message: 'Set the maximum awards for the final stage.' })
  }
})

export const bountyRevisionSchema = z.strictObject({ id: bountyIdSchema, revision: z.number().int().min(1).max(2147483646) })

export const requiredNote = z.string().trim().min(1, 'Add a reason.').max(6000)
export const revisionEvidenceSchema = z.strictObject({
  notes: z.string().trim().min(1, 'Add notes for reviewers.').max(6000, 'Use up to 6,000 characters for reviewer notes.'),
  links: z.array(httpsLink).min(1, 'Add at least one work link.').max(10, 'Enter up to 10 work links.'),
  pullRequests: z.array(z.string().trim().max(500).transform((value, ctx) => {
    const pr = githubReference(value, 'pull')
    if (pr) return pr.url
    ctx.addIssue({ code: 'custom', message: 'Enter a GitHub pull request URL.' })
    return z.NEVER
  })).max(10, 'Enter up to 10 pull request URLs.'),
  accepted: z.literal(true, { error: 'Accept the bounty terms.' }),
  termsVersion: z.number().int().min(1).max(2147483646),
  defaultTermsVersion: z.string().min(1).max(80).optional(),
}).superRefine((evidence, ctx) => {
  if (new Set(evidence.links).size !== evidence.links.length) {
    ctx.addIssue({ code: 'custom', path: ['links'], message: 'Remove duplicate work links.' })
  }
  if (new Set(evidence.pullRequests).size !== evidence.pullRequests.length) {
    ctx.addIssue({ code: 'custom', path: ['pullRequests'], message: 'Remove duplicate pull requests.' })
  }
})

export const submissionRefSchema = z.strictObject({
  bountyId: bountyIdSchema,
  id: bountyIdSchema,
  version: z.number().int().min(1).max(2147483646),
})

export const reviewSchema = submissionRefSchema.extend({
  decision: z.enum(reviewDecisions),
  feedback: z.string().trim().max(6000),
  internalNote: z.string().trim().max(6000),
}).superRefine(({ decision, feedback }, ctx) => {
  if ((decision === 'rejected' || decision === 'changes_requested') && !feedback) {
    ctx.addIssue({ code: 'custom', path: ['feedback'], message: 'Explain the decision to the contributor.' })
  }
})
