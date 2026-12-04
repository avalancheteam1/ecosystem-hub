import { describe, expect, it } from 'vitest'
import { canEditGrant, canReviewGrant, canSubmitDelivery, canWithdrawGrant, GRANT_STATUSES } from '@/app/(site)/grants/_lib/rules'
import { completeGrantSchema, decideGrantSchema, saveGrantDraftSchema, submitDeliverySchema } from '@/app/(site)/grants/_lib/schemas'

const draft = { demoUrl: '', requestedAmount: '', fundingUse: '', fit: '', xContact: '', telegram: '', extraUrl: '' }
const answers = { ...draft, demoUrl: 'https://example.com/demo', requestedAmount: '1500.50', fundingUse: 'Public demo', fit: 'We maintain the project', xContact: '@builder' }
const milestone = { title: 'Release prototype', description: 'Publish an end-to-end demo' }

describe('continuous Mini Grants intake', () => {
  it('saves incomplete drafts but requires complete answers before submission', () => {
    expect(saveGrantDraftSchema.safeParse({ projectId: 'project', answers: draft, milestones: [] }).success).toBe(true)
    expect(completeGrantSchema.safeParse({ answers: draft, milestones: [] }).success).toBe(false)
    expect(completeGrantSchema.safeParse({ answers, milestones: [milestone] }).success).toBe(true)
  })

  it('requires 1–3 complete milestones', () => {
    for (const milestones of [[], [milestone, milestone, milestone, milestone], [{ title: '  ', description: 'Some details' }]]) {
      expect(completeGrantSchema.safeParse({ answers, milestones }).success).toBe(false)
    }
  })

  it('checks protocol, money and contact without requiring optional fields', () => {
    for (const patch of [{ demoUrl: 'javascript:alert(1)' }, { extraUrl: 'ftp://example.com' }, { requestedAmount: '10000.01' }, { requestedAmount: '3.001' }, { requestedAmount: '0' }, { xContact: '' }, { xContact: 'https://example.com/builder' }]) {
      expect(completeGrantSchema.safeParse({ answers: { ...answers, ...patch }, milestones: [milestone] }).success).toBe(false)
    }
    expect(completeGrantSchema.safeParse({ answers: { ...answers, xContact: 'https://x.com/builder', extraUrl: 'https://example.com', telegram: '@builder' }, milestones: [milestone] }).success).toBe(true)
    expect(submitDeliverySchema.safeParse({ id: 'case', milestoneId: 'milestone', evidence: 'data:text/html,test' }).success).toBe(false)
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
      expect(submitDeliverySchema.safeParse({ id: 'case', milestoneId: 'milestone', evidence: url }).success).toBe(false)
    }
    expect(saveGrantDraftSchema.safeParse({ projectId: 'project', answers: { ...draft, demoUrl: 'https://', telegram: '@builder' }, milestones: [] }).success).toBe(true)
    expect(submitDeliverySchema.safeParse({ id: 'case', milestoneId: 'milestone', evidence: ' https://example.test/work ' }).success).toBe(true)
  })
})

it('allows edits, review, withdrawals and evidence only in the intended states', () => {
  expect(GRANT_STATUSES.filter(canEditGrant)).toEqual(['DRAFT', 'CHANGES_REQUESTED', 'WITHDRAWN'])
  expect(GRANT_STATUSES.filter(canReviewGrant)).toEqual(['SUBMITTED'])
  expect(GRANT_STATUSES.filter(canWithdrawGrant)).toEqual(['SUBMITTED', 'CHANGES_REQUESTED'])
  expect(GRANT_STATUSES.filter((status) => canSubmitDelivery(status, 'PENDING'))).toEqual(['APPROVED'])
  expect(['PENDING', 'SUBMITTED', 'VERIFIED', 'RETURNED'].filter((milestoneStatus) => canSubmitDelivery('APPROVED', milestoneStatus))).toEqual(['PENDING', 'RETURNED'])
})
