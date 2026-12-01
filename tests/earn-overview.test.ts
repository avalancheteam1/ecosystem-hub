import { expect, it, vi } from 'vitest'
import type { Permission } from '@/lib/permissions'

const counts = vi.hoisted(() => ({ bounties: vi.fn(), submissions: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/db', () => ({ prisma: { earnBounty: { count: counts.bounties }, earnSubmission: { count: counts.submissions } } }))
vi.mock('@/lib/guards', () => ({}))

import { earnOverview } from '@/app/(site)/earn/_lib/overview'

it('only loads the draft and open review counts allowed by the corresponding page permissions', async () => {
  const visible = (permissions: Permission[]) => earnOverview.filter(({ show }) => show({ isSuperAdmin: false, permissions: new Set(permissions) }))
  expect(visible([])).toHaveLength(0)

  counts.bounties.mockResolvedValue(1)
  const publisher = visible(['earn.publish'])
  expect(publisher).toHaveLength(1)
  expect(await publisher[0]!.load()).toEqual({ stats: [{ label: 'Bounty drafts', value: 1, href: '/admin/earn?status=draft' }] })
  expect(counts.bounties).toHaveBeenCalledWith({ where: { publishedAt: null, cancelledAt: null } })
  expect(counts.submissions).not.toHaveBeenCalled()

  counts.submissions.mockResolvedValue(4)
  const reviewer = visible(['earn.review'])
  expect(reviewer).toHaveLength(1)
  expect(await reviewer[0]!.load()).toEqual({ todos: [{ label: 'Submissions waiting for review', count: 4, href: '/admin/earn/review' }] })
  expect(counts.submissions).toHaveBeenCalledWith({ where: {
    status: { in: ['pending', 'needs_review'] }, stage: { bounty: expect.objectContaining({ cancelledAt: null, resultsAnnouncedAt: null }) },
  } })
  expect(counts.bounties).toHaveBeenCalledTimes(1)
})
