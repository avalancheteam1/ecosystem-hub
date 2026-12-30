import { describe, expect, it } from 'vitest'
import { grantExternalHref } from '@/app/(site)/grants/_lib/links'
import * as grantRules from '@/app/(site)/grants/_lib/rules'
import { grantBatchDays, grantBatchWindow, grantReviewBatchOption, grantReviewFrom, grantReviewParams, grantXHref, UNASSIGNED_GRANT_BATCH_OPTION } from '@/app/(site)/grants/_lib/review'
import { fromParam, withFrom } from '@/lib/params'

const firstBatchId = 'c000000000000000000000001'
const secondBatchId = 'c000000000000000000000002'

describe('grant review display rules', () => {
  it('recuses the applicant and every current project member, but not another reviewer', () => {
    expect(grantRules.canActOnGrant('owner', 'owner', false)).toBe(false)
    expect(grantRules.canActOnGrant('owner', 'team-member', true)).toBe(false)
    expect(grantRules.canActOnGrant('owner', 'reviewer', false)).toBe(true)
  })
  it('only links parsed HTTP(S) URLs without credentials', () => {
    expect(grantExternalHref('https://example.test/a?b=c#d')).toBe('https://example.test/a?b=c#d')
    for (const value of ['javascript:alert(1)', '//example.test', 'https://', 'file:///etc/hosts', 'https://name:secret@example.test']) {
      expect(grantExternalHref(value)).toBeNull()
    }
  })

  it('normalizes only valid X handles and profile URLs', () => {
    for (const value of ['some_user', '@some_user', 'https://www.twitter.com/some_user/', 'https://x.com/some_user']) {
      expect(grantXHref(value)).toBe('https://x.com/some_user')
    }
    for (const value of ['https://x.com.example.test/some_user', 'https://x.com/user/status/4', 'user?redirect=outside']) {
      expect(grantXHref(value)).toBeNull()
    }
  })

  it('parses review list context', () => {
    expect(grantReviewParams({ stage: 'shortlist', q: 'match', ai: 'suggested', status: 'APPROVED', batch: secondBatchId })).toEqual({ suggested: false, stage: 'shortlist', q: 'match', status: undefined, page: 1, batch: secondBatchId })
    expect(grantReviewParams({ stage: ['winners', 'shortlist'] }).stage).toBe('winners')
    expect(grantReviewParams({ stage: 'unknown' }).stage).toBe('applications')
    expect(grantReviewParams({ q: [' Project & name ', 'ignore'], status: 'SUBMITTED', page: '2', ai: 'suggested', batch: [firstBatchId, secondBatchId] })).toEqual({ suggested: true, stage: 'applications', q: 'Project & name', status: 'SUBMITTED', page: 2, batch: firstBatchId })
    expect(grantReviewParams({ status: 'DRAFT', page: 'invalid' })).toEqual({ suggested: false, stage: 'applications', q: undefined, status: undefined, page: 1 })
    expect(grantReviewParams({ batch: 'unassigned' }).batch).toBe('unassigned')
    for (const batch of ['2027-Q2', 'Q1 2027', 'c123']) {
      expect(grantReviewParams({ batch }).batch).toBeUndefined()
    }
  })

  it('includes the final UTC day, including leap day, and displays the same days on edit', () => {
    const window = grantBatchWindow('2028-02-29', '2028-02-29')
    expect(window).toEqual({ startsAt: new Date('2028-02-29T00:00:00Z'), endsAt: new Date('2028-03-01T00:00:00Z') })
    expect(grantBatchDays(window)).toEqual({ firstDay: '2028-02-29', lastDay: '2028-02-29' })
    expect(grantReviewBatchOption({ id: 'a', name: 'Unassigned', ...window }).label)
      .toBe('Unassigned (29 Feb 2028 to 29 Feb 2028 UTC)')
    expect(grantReviewBatchOption({ id: 'b', name: 'Unassigned', ...grantBatchWindow('2028-03-01', '2028-03-02') }).label)
      .toBe('Unassigned (1 Mar 2028 to 2 Mar 2028 UTC)')
    expect(UNASSIGNED_GRANT_BATCH_OPTION).toBe('Unassigned (no batch)')
  })

  it('round-trips full-length multibyte searches with review filters', () => {
    const filters = { q: '界'.repeat(100), status: 'SUBMITTED', batch: secondBatchId, page: '10000' }
    const detailHref = withFrom('/admin/grants/applications/sample', filters)
    const from = new URL(detailHref, 'https://hub.example').searchParams.get('from')!
    expect(fromParam(from)).toBe('')
    expect(grantReviewFrom(from)).toBe(from)
    expect(grantReviewParams(Object.fromEntries(new URLSearchParams(grantReviewFrom(from))))).toEqual({
      ...filters, suggested: false, stage: 'applications', page: 10_000,
    })
    expect(grantReviewFrom([from, '?q=other'])).toBe(from)
    expect(grantReviewFrom('/admin')).toBe('')
    expect(grantReviewFrom('?' + 'a'.repeat(1024))).toBe('')
  })
})
