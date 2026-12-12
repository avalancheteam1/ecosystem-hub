import { describe, expect, it } from 'vitest'
import { canReleaseGrantBatch, canRetryGrantEmail } from '@/app/(site)/grants/_lib/batch-release-rules'

describe('grant batch release controls', () => {
  const ready = { intakeClosed: true, ready: 2, previewRevision: 'current', blockedRevision: null }

  it('requires a closed quarter and at least one ready decision', () => {
    expect(canReleaseGrantBatch(ready)).toBe(true)
    expect(canReleaseGrantBatch({ ...ready, intakeClosed: false })).toBe(false)
    expect(canReleaseGrantBatch({ ...ready, ready: 0 })).toBe(false)
  })

  it('keeps a stale or unconfirmed release blocked until the preview revision changes', () => {
    const blocked = { ...ready, blockedRevision: 'current' }
    expect(canReleaseGrantBatch(blocked)).toBe(false)
    expect(canReleaseGrantBatch({ ...blocked, previewRevision: 'new' })).toBe(true)
  })

  it('blocks retries during a request and keeps just the unconfirmed cases locked', () => {
    expect(canRetryGrantEmail('first', 'release', [])).toBe(false)
    expect(canRetryGrantEmail('first', 'second', [])).toBe(false)
    expect(canRetryGrantEmail('first', null, ['first'])).toBe(false)
    expect(canRetryGrantEmail('second', null, ['first'])).toBe(true)
  })
})
