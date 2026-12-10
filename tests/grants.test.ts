import { describe, expect, it } from 'vitest'
import { canEditGrant, canReviewGrant, canWithdrawGrant, GRANT_STATUSES, grantMilestoneState, milestoneChanged } from '@/app/(site)/grants/_lib/rules'
import { completeGrantSchema, decideGrantSchema, grantProjectMilestoneSchema, saveGrantDraftSchema } from '@/app/(site)/grants/_lib/schemas'
import { milestoneUpdateSchema } from '@/app/(app)/projects/_lib/schemas'

const draft = { demoUrl: '', requestedAmount: '', fundingUse: '', fit: '', xContact: '', telegram: '', extraUrl: '' }
const answers = { ...draft, demoUrl: 'https://example.com/demo', requestedAmount: '1500.50', fundingUse: 'Public demo', fit: 'We maintain the project', xContact: '@builder' }
const milestone = 'project-milestone-1'

describe('continuous Mini Grants intake', () => {
  it('saves incomplete drafts but requires complete answers before submission', () => {
    expect(saveGrantDraftSchema.safeParse({ projectId: 'project', answers: draft, milestones: [] }).success).toBe(true)
    expect(completeGrantSchema.safeParse({ answers: draft, milestones: [] }).success).toBe(false)
    expect(completeGrantSchema.safeParse({ answers, milestones: [milestone] }).success).toBe(true)
  })

  it('requires 1–3 complete milestones', () => {
    for (const milestones of [[], ['a', 'b', 'c', 'd'], [milestone, milestone]]) {
      expect(completeGrantSchema.safeParse({ answers, milestones }).success).toBe(false)
    }
    expect(saveGrantDraftSchema.safeParse({ projectId: 'p', answers: draft, milestones: [milestone, milestone] }).success).toBe(false)
    expect(grantProjectMilestoneSchema.safeParse({ projectId: 'p', status: 'planned', title: 'Demo', targetDate: '2027-02-30', description: '', deliverable: 'Ship it' }).success).toBe(false)
    expect(grantProjectMilestoneSchema.safeParse({ projectId: 'p', status: 'planned', title: 'Demo', targetDate: '2027-02-28', description: '', deliverable: '' }).success).toBe(false)
    expect(grantProjectMilestoneSchema.safeParse({ projectId: 'p', status: 'planned', title: 'Demo', targetDate: '2027-02-28', description: '', deliverable: 'Ship it' }).success).toBe(true)
  })

  it('checks protocol, money and contact without requiring optional fields', () => {
    for (const patch of [{ demoUrl: 'javascript:alert(1)' }, { extraUrl: 'ftp://example.com' }, { requestedAmount: '10000.01' }, { requestedAmount: '3.001' }, { requestedAmount: '0' }, { xContact: '' }, { xContact: 'https://example.com/builder' }]) {
      expect(completeGrantSchema.safeParse({ answers: { ...answers, ...patch }, milestones: [milestone] }).success).toBe(false)
    }
    expect(completeGrantSchema.safeParse({ answers: { ...answers, xContact: 'https://x.com/builder', extraUrl: 'https://example.com', telegram: '@builder' }, milestones: [milestone] }).success).toBe(true)
    expect(milestoneUpdateSchema.safeParse({ url: 'data:text/html,test' }).success).toBe(false)
    expect(decideGrantSchema.safeParse({ id: 'case', outcome: 'REJECTED', note: ' ', submittedAt: new Date().toISOString() }).success).toBe(false)
  })

  it('rejects URL credentials in draft saves, completed applications and milestone evidence', () => {
    for (const url of ['https://test-user@example.test/demo', 'https://:test-password@example.test/demo', 'https://test-user:test-password@example.test/demo']) {
      for (const field of ['demoUrl', 'extraUrl'] as const) {
        const input = { projectId: 'project', answers: { ...answers, [field]: url }, milestones: [milestone] }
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
