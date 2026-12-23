import { describe, expect, it } from 'vitest'
import { canEditGrant, canFundGrantMilestone, canReviewGrant, canReviewGrantMilestoneDelivery, canWithdrawGrant, GRANT_OUTCOMES, GRANT_STATUSES, grantMilestoneState, holdsGrantDecision, milestoneChanged } from '@/app/(site)/grants/_lib/rules'
import { acceptsGrantAmountInput, completeGrantSchema, decideGrantSchema, grantProjectMilestoneSchema, saveGrantDraftSchema } from '@/app/(site)/grants/_lib/schemas'
import { milestoneUpdateSchema } from '@/app/(app)/projects/_lib/schemas'

const draft = { demoUrl: '', requestedAmount: '', fundingUse: '', fit: '', xContact: '', telegram: '', extraUrl: '' }
const answers = { ...draft, demoInstructions: 'Run the demo and check the result', expectedOutcome: 'Observe five successful deployments', demoUrl: 'https://example.com/demo', requestedAmount: '1500.50', fundingUse: 'Public demo', fit: 'We maintain the project', xContact: '@builder' }
const milestone = 'project-milestone-1'
const oneFunded = [{ milestoneId: milestone, amount: '' }]

describe('continuous Mini Grants intake', () => {
  it('saves incomplete drafts but requires complete answers before submission', () => {
    expect(saveGrantDraftSchema.safeParse({ projectId: 'project', answers: draft, milestones: [] }).success).toBe(true)
    expect(completeGrantSchema.safeParse({ answers: draft, milestones: [] }).success).toBe(false)
    expect(completeGrantSchema.safeParse({ answers, milestones: [milestone], funding: oneFunded }).success).toBe(true)
  })

  it('asks for demo instructions and an expected outcome on submission', () => {
    const input = {
      answers: { ...answers, demoInstructions: 'Run the demo and check the transaction', expectedOutcome: 'Four of five builders deploy without help' },
      milestones: [milestone],
      funding: [{ milestoneId: milestone, amount: '' }],
    }
    expect(completeGrantSchema.safeParse(input).success).toBe(true)
    for (const field of ['demoInstructions', 'expectedOutcome'] as const) {
      expect(completeGrantSchema.safeParse({ ...input, answers: { ...input.answers, [field]: ' ' } }).success).toBe(false)
    }
  })

  it('requires matching positive allocations for multiple funded milestones', () => {
    const input = {
      answers: { ...answers, demoInstructions: 'Run the sample', expectedOutcome: 'Four of five deploy without help' },
      milestones: [milestone, 'second', 'evidence'],
    }
    const funding = [{ milestoneId: milestone, amount: '1000.20' }, { milestoneId: 'second', amount: '500.30' }]
    expect(completeGrantSchema.safeParse({ ...input, funding }).success).toBe(true)
    for (const invalid of [[], [funding[0], { ...funding[1], amount: '500.31' }], [funding[0], { ...funding[1], amount: '' }],
      [funding[0], { ...funding[0], amount: '500.30' }], [{ milestoneId: 'foreign', amount: '' }]]) {
      expect(completeGrantSchema.safeParse({ ...input, funding: invalid }).success).toBe(false)
    }
  })

  it('requires 1–3 complete milestones', () => {
    for (const milestones of [[], ['a', 'b', 'c', 'd'], [milestone, milestone]]) {
      expect(completeGrantSchema.safeParse({ answers, milestones, funding: oneFunded }).success).toBe(false)
    }
    expect(saveGrantDraftSchema.safeParse({ projectId: 'p', answers: draft, milestones: [milestone, milestone] }).success).toBe(false)
    expect(grantProjectMilestoneSchema.safeParse({ projectId: 'p', status: 'planned', title: 'Demo', targetDate: '2027-02-30', description: '', deliverable: 'Ship it' }).success).toBe(false)
    expect(grantProjectMilestoneSchema.safeParse({ projectId: 'p', status: 'planned', title: 'Demo', targetDate: '2027-02-28', description: '', deliverable: '' }).success).toBe(false)
    expect(grantProjectMilestoneSchema.safeParse({ projectId: 'p', status: 'planned', title: 'Demo', targetDate: '2027-02-28', description: '', deliverable: 'Ship it' }).success).toBe(true)
  })

  it('checks protocol, money and contact without requiring optional fields', () => {
    for (const patch of [{ demoUrl: 'javascript:alert(1)' }, { extraUrl: 'ftp://example.com' }, { requestedAmount: '10000.01' }, { requestedAmount: '3.001' }, { requestedAmount: '0' }, { xContact: '' }, { xContact: 'https://example.com/builder' }]) {
      expect(completeGrantSchema.safeParse({ answers: { ...answers, ...patch }, milestones: [milestone], funding: oneFunded }).success).toBe(false)
    }
    expect(completeGrantSchema.safeParse({ answers: { ...answers, xContact: 'https://x.com/builder', extraUrl: 'https://example.com', telegram: '@builder' }, milestones: [milestone], funding: oneFunded }).success).toBe(true)
    expect(milestoneUpdateSchema.safeParse({ url: 'data:text/html,test' }).success).toBe(false)
    expect(decideGrantSchema.safeParse({ id: 'case', outcome: 'REJECTED', note: ' ', submittedAt: new Date().toISOString() }).success).toBe(false)
  })

  it('rejects URL credentials in draft saves, completed applications and milestone evidence', () => {
    for (const url of ['https://test-user@example.test/demo', 'https://:test-password@example.test/demo', 'https://test-user:test-password@example.test/demo']) {
      for (const field of ['demoUrl', 'extraUrl'] as const) {
        const input = { projectId: 'project', answers: { ...answers, [field]: url }, milestones: [milestone], funding: oneFunded }
        expect(saveGrantDraftSchema.safeParse(input).success).toBe(false)
        expect(completeGrantSchema.safeParse(input).success).toBe(false)
        expect(completeGrantSchema.shape.answers.shape[field].safeParse(url).success).toBe(false)
      }
      expect(milestoneUpdateSchema.safeParse({ url }).success).toBe(false)
    }
    expect(saveGrantDraftSchema.safeParse({ projectId: 'project', answers: { ...draft, demoUrl: 'https://', telegram: '@builder' }, milestones: [] }).success).toBe(true)
    expect(milestoneUpdateSchema.safeParse({ url: ' https://example.test/work ' }).success).toBe(true)
  })
})

it('allows edits, review, withdrawals and evidence only in the intended states', () => {
  expect(GRANT_STATUSES.filter(canEditGrant)).toEqual(['DRAFT', 'CHANGES_REQUESTED', 'WITHDRAWN'])
  expect(GRANT_STATUSES.filter(canReviewGrant)).toEqual(['SUBMITTED'])
  expect(GRANT_STATUSES.filter(canWithdrawGrant)).toEqual(['SUBMITTED', 'CHANGES_REQUESTED'])
})

it('holds only approvals and rejections of cases in a batch', () => {
  expect(GRANT_OUTCOMES.filter((outcome) => holdsGrantDecision(outcome, true))).toEqual(['APPROVED', 'REJECTED'])
  expect(GRANT_OUTCOMES.filter((outcome) => holdsGrantDecision(outcome, false))).toEqual([])
})

it('funds only planned and in-progress milestones', () => {
  expect(['planned', 'in_progress', 'done', 'dropped', 'unknown'].filter(canFundGrantMilestone)).toEqual(['planned', 'in_progress'])
})

it('allows delivery review for funded and legacy milestones', () => {
  expect([true, false, null].filter(canReviewGrantMilestoneDelivery)).toEqual([true, null])
})

it('derives a milestone from its latest evidence and latest review', () => {
  expect(grantMilestoneState(undefined, undefined, false)).toBe('PENDING')
  expect(grantMilestoneState(undefined, { id: 'e1' }, true)).toBe('SUBMITTED')
  // A link on a milestone set back to in progress isn't waiting for review.
  expect(grantMilestoneState(undefined, { id: 'e1' }, false)).toBe('PENDING')
  expect(grantMilestoneState({ status: 'RETURNED', evidenceId: 'e1' }, { id: 'e1' }, true)).toBe('RETURNED')
  expect(grantMilestoneState({ status: 'RETURNED', evidenceId: 'e1' }, { id: 'e2' }, true)).toBe('SUBMITTED')
  // Verified is final, even if more links are added later.
  expect(grantMilestoneState({ status: 'VERIFIED', evidenceId: 'e1' }, { id: 'e2' }, true)).toBe('VERIFIED')
  const live = { title: 'A', description: null, deliverable: 'Ship', targetDate: '2027-01-01' }
  const terms = { title: 'A', description: '', deliverable: 'Ship', targetDate: '2027-01-01' }
  expect(milestoneChanged(terms, live)).toBe(false)
  expect(milestoneChanged({ ...terms, targetDate: '2027-02-01' }, live)).toBe(true)
  expect(milestoneChanged({ ...terms, deliverable: 'Ship more' }, live)).toBe(true)
})

it('accepts in-progress USD edits and rejects mixed text and currency symbols', () => {
  for (const value of ['', '0', '1500', '1500.', '1500.50', '.5']) {
    expect(acceptsGrantAmountInput(value)).toBe(true)
  }
  for (const value of ['abc', '1500x', '1e3', '1,500', '$1500', '1.2.3', '-500']) {
    expect(acceptsGrantAmountInput(value)).toBe(false)
  }
  expect(acceptsGrantAmountInput('1,50', '1,500', 'deleteContentBackward')).toBe(true)
  expect(acceptsGrantAmountInput('2x', '1,500', 'insertFromPaste')).toBe(false)
  expect(acceptsGrantAmountInput('abc', '1,500', 'deleteContentBackward')).toBe(false)
})
