import { describe, expect, it } from 'vitest'
import { grantExternalHref } from '@/app/(site)/grants/_lib/links'
import * as grantRules from '@/app/(site)/grants/_lib/rules'
import { grantReviewParams, grantUtcTime, grantXHref } from '@/app/(site)/grants/_lib/review'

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

  it('parses review list context and clearly identifies UTC', () => {
    expect(grantReviewParams({ q: [' Project & name ', 'ignore'], status: 'SUBMITTED', page: '2' })).toEqual({ q: 'Project & name', status: 'SUBMITTED', page: 2 })
    expect(grantReviewParams({ status: 'DRAFT', page: 'invalid' })).toEqual({ q: undefined, status: undefined, page: 1 })
    expect(grantUtcTime(new Date('2026-12-02T18:17:36.000Z'))).toBe('2026-12-02 18:17 UTC')
  })
})
