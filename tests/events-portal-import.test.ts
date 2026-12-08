import assert from 'node:assert/strict'
import { test, vi } from 'vitest'
import { eventsPortalImportJob } from '@/app/(site)/events/_lib/jobs/events-portal-import'

const { findMany, listPortalEvents, upsertEvent } = vi.hoisted(() => ({
  findMany: vi.fn(),
  listPortalEvents: vi.fn(),
  upsertEvent: vi.fn(),
}))
vi.mock('@/lib/db', () => ({ prisma: { event: { findMany } } }))
vi.mock('@/lib/audit', () => ({ recordAudit: vi.fn() }))
vi.mock('@/app/(site)/events/_lib/portal', () => ({ listPortalEvents, PortalAuthError: class extends Error {} }))
vi.mock('@/app/(site)/events/_lib/sync', () => ({ upsertEvent }))

test('portal import reports new rows rather than successful upserts', async () => {
  vi.useFakeTimers() // skip the job's 500ms pause between events
  findMany.mockResolvedValue([])
  listPortalEvents.mockResolvedValue({
    data: [{ id: 'evt-new' }, { id: 'evt-already-imported' }, { id: 'evt-failed' }],
    nextCursor: null,
  })
  upsertEvent
    .mockResolvedValueOnce({ created: true, event: { id: 'new', lumaEventId: 'evt-new', name: 'New event', status: 'published' } })
    .mockResolvedValueOnce({ created: false }) // Another import created the row after the initial read.
    .mockRejectedValueOnce(new Error('Event unavailable'))

  const run = eventsPortalImportJob.run()
  await vi.runAllTimersAsync()
  vi.useRealTimers()
  assert.deepEqual(await run, {
    imported: 1,
    failed: [{ id: 'evt-failed', error: 'Event unavailable' }],
  })
})
