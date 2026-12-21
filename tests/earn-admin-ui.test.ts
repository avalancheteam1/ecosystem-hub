import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, expect, it, vi } from 'vitest'

type WorkflowQueries = typeof import('@/app/(site)/earn/_lib/workflow-queries')
const { listReviewQueue } = vi.hoisted(() => ({ listReviewQueue: vi.fn<WorkflowQueries['listReviewQueue']>() }))
vi.mock('@/app/(site)/earn/_lib/workflow-queries', () => ({
  EARN_REVIEW_SORTS: ['contributor', 'bounty', 'stage', 'revision', 'status', 'updated'],
  getResultsForPublishing: vi.fn(async () => ({ submitted: 8, selected: 0, rows: [], total: 0, hasMore: false })),
  listPrivateSelections: vi.fn(async () => ({ rows: [], total: 42, hasMore: false })),
  listReviewQueue,
}))
vi.mock('@/app/(site)/earn/_lib/queries', () => ({
  getBountyForPublishing: vi.fn(async () => ({
    id: '83a2f90c-8226-400c-8df0-19fe4827db49', title: 'Test bounty', revision: 1,
    deadline: new Date('2026-10-12T12:50Z'), publishedAt: new Date('2026-10-10T12:50Z'),
    stages: [{ id: 'stage', position: 1, title: 'Stage', approvalLimit: 50 }],
  })),
  listEarnOrganizationOptions: vi.fn(async () => []),
}))
vi.mock('@/lib/flag-store', () => ({ isFlagOn: async () => true }))
vi.mock('@/app/(site)/earn/_lib/result-notices', () => ({ approvedNoticeCopy: () => null }))
vi.mock('@/app/admin/earn/_components/bounty-form', () => ({ BountyForm: () => null }))
vi.mock('@/app/admin/earn/_components/publication-button', () => ({ PublicationButton: () => null }))
vi.mock('@/app/admin/earn/_components/intake-button', () => ({ IntakeButton: () => null }))
vi.mock('@/app/admin/earn/_components/results-action', () => ({ ResultsAction: vi.fn(() => null) }))
vi.mock('@/app/admin/earn/_components/request-payout-wallet-button', () => ({ RequestPayoutWalletButton: vi.fn(() => null) }))
vi.mock('@/app/admin/earn/_components/review-form', () => ({ RemoveSelection: () => null }))
vi.mock('@/components/review-status-filter', async (original) => ({
  ReviewStatusFilter: vi.fn((await original<typeof import('@/components/review-status-filter')>()).ReviewStatusFilter),
}))
vi.mock('@/lib/guards', () => ({ requirePermission: vi.fn() }))
vi.mock('next/navigation', async (original) => ({
  ...await original<typeof import('next/navigation')>(),
  useRouter: () => ({ replace: vi.fn() }),
  usePathname: () => '/admin/earn/review',
  useSearchParams: () => new URLSearchParams(),
}))

import ReviewQueue from '@/app/admin/earn/review/page'
import { ReviewStatusFilter } from '@/components/review-status-filter'
import ManageBountyPage from '@/app/admin/earn/[id]/page'
import { getResultsForPublishing, listPrivateSelections } from '@/app/(site)/earn/_lib/workflow-queries'
import { getBountyForPublishing } from '@/app/(site)/earn/_lib/queries'
import { ResultsAction } from '@/app/admin/earn/_components/results-action'
import { RequestPayoutWalletButton } from '@/app/admin/earn/_components/request-payout-wallet-button'
import { requirePermission } from '@/lib/guards'
import type { Permission } from '@/lib/permissions'

const bounty = '83a2f90c-8226-400c-8df0-19fe4827db49'
const entry = {
  id: '955b53cd-0571-49f0-af07-b48040fe8005', status: 'approved' as const, revision: 3,
  updatedAt: new Date('2026-10-12T12:50Z'), stage: { title: 'Stage', bounty: { title: 'Bounty' } },
  contributor: { name: 'Test contributor' },
}
const staff = (...permissions: Permission[]): Awaited<ReturnType<typeof requirePermission>> => ({
  id: 'staff', name: 'Test staff', email: 'staff@example.test', image: null, hasSecondFactor: true,
  isSuperAdmin: false, superAdminNeedsSecondFactor: false, permissions: new Set(permissions),
})

beforeEach(() => vi.clearAllMocks())

it('keeps the active review filters in pagination and detail links, but resets the page when changing a filter', async () => {
  listReviewQueue.mockResolvedValueOnce({ rows: [entry], total: 240, hasMore: true })
  const html = renderToStaticMarkup(await ReviewQueue({ searchParams: Promise.resolve({
    q: 'a & b', status: 'approved', bounty, sort: 'contributor', dir: 'desc', page: '2',
  }) }))
  expect(requirePermission).toHaveBeenCalledWith('earn.review')
  expect(listReviewQueue).toHaveBeenCalledWith({ page: 2, q: 'a & b', status: 'approved', bountyId: bounty, sort: { key: 'contributor', dir: 'desc' } })
  expect(html).toContain('name="status" value="approved"')
  expect(html).toContain('aria-label="Filter by status: Approved"')
  expect(html).not.toContain('role="menuitem"')
  const { options, scroll } = vi.mocked(ReviewStatusFilter).mock.calls[0][0]
  expect(scroll).toBe(false)
  expect(options.filter(({ active }) => active).map(({ label }) => label)).toEqual(['Approved'])
  expect(options.map(({ href }) => new URL(href, 'https://example.test').searchParams.get('status'))).toEqual([null, 'pending', 'needs_review', 'changes_requested', 'approved', 'rejected', 'withdrawn'])
  expect(options.find(({ label }) => label === 'Rejected')?.href).toBe(`/admin/earn/review?q=a+%26+b&status=rejected&bounty=${bounty}&sort=contributor&dir=desc`)
  expect(html).toContain('href="/admin/earn/review?q=a+%26+b&amp;status=approved&amp;sort=contributor&amp;dir=desc"')
  expect(html).toContain(`href="?q=a+%26+b&amp;status=approved&amp;bounty=${bounty}&amp;sort=contributor&amp;dir=desc&amp;page=3"`)
  expect(html).toContain(`href="/admin/earn/review/${entry.id}?from=${encodeURIComponent(`?q=a+%26+b&status=approved&bounty=${bounty}&sort=contributor&dir=desc&page=2`)}"`)
})

it.each(['pending', 'needs_review'] as const)('supports a direct link to %s without losing search context', async (status) => {
  listReviewQueue.mockResolvedValueOnce({ rows: [], total: 0, hasMore: false })
  const html = renderToStaticMarkup(await ReviewQueue({ searchParams: Promise.resolve({ status, q: 'sample' }) }))
  expect(listReviewQueue).toHaveBeenCalledWith(expect.objectContaining({ status, q: 'sample' }))
  expect(html).toContain(`name="status" value="${status}"`)
  const active = vi.mocked(ReviewStatusFilter).mock.calls[0][0].options.filter((option) => option.active)
  expect(active.map(({ href }) => href)).toEqual([`/admin/earn/review?q=sample&status=${status}`])
})

it('offers a direct recovery link from an empty page without clearing the bounty scope', async () => {
  listReviewQueue.mockResolvedValueOnce({ rows: [], total: 0, hasMore: false })
  const html = renderToStaticMarkup(await ReviewQueue({ searchParams: Promise.resolve({ bounty, page: '9' }) }))
  expect(html).toContain('Nothing on page 9')
  expect(html).toContain(`href="?bounty=${bounty}&amp;page=1">Back to first page`)
})

it('only reads and renders the private selection count for publishers with review and finalization permissions', async () => {
  const props = { params: Promise.resolve({ id: bounty }), searchParams: Promise.resolve({}) }
  vi.mocked(requirePermission).mockResolvedValueOnce(staff('earn.publish', 'earn.review'))
  const publisherHtml = renderToStaticMarkup(await ManageBountyPage(props))
  expect(publisherHtml).toContain('8 total entries')
  expect(publisherHtml).not.toContain('privately selected')
  expect(listPrivateSelections).not.toHaveBeenCalled()

  vi.mocked(requirePermission).mockResolvedValueOnce(staff('earn.publish', 'earn.review', 'earn.finalize'))
  const finalizerHtml = renderToStaticMarkup(await ManageBountyPage(props))
  expect(finalizerHtml).toContain('42 privately selected')
  expect(listPrivateSelections).toHaveBeenCalledWith(bounty, 1)
})

it('requests a wallet only for an eligible award and holds reward recording while verification is pending', async () => {
  const announced = new Date('2026-10-12T13:00Z')
  const address = '0x0000000000000000000000000000000000000001'
  const award = {
    reward: 'Test reward', rewardNote: null, rewardedAt: null,
    payoutWalletRequestedAt: null, payoutWalletVerifiedAt: null, payoutWalletAddress: null,
    submission: { id: entry.id, contributor: entry.contributor },
  }
  vi.mocked(requirePermission).mockResolvedValueOnce(staff('earn.publish'))
  const draft = (await getBountyForPublishing(bounty))!
  vi.mocked(getBountyForPublishing).mockResolvedValueOnce({ ...draft, resultsAnnouncedAt: announced })
  vi.mocked(getResultsForPublishing).mockResolvedValueOnce({ submitted: 5, selected: 5, total: 5, hasMore: false, rows: [
    { ...award, id: 'unrequested' },
    { ...award, id: 'pending', payoutWalletRequestedAt: announced },
    { ...award, id: 'verified', payoutWalletRequestedAt: announced, payoutWalletVerifiedAt: announced, payoutWalletAddress: address },
    { ...award, id: 'former', submission: null },
    { ...award, id: 'recorded', rewardedAt: announced },
  ] })

  const html = renderToStaticMarkup(await ManageBountyPage({ params: Promise.resolve({ id: bounty }), searchParams: Promise.resolve({}) }))
  expect(requirePermission).toHaveBeenCalledWith('earn.publish')
  for (const status of ['Not requested', 'Requested', 'Verified']) expect(html).toContain(`>${status}<`)
  expect(html).toContain('Avalanche C-Chain')
  expect(html).toContain(address)
  expect(html).toContain('aria-label="Copy verified wallet address"')
  expect(vi.mocked(RequestPayoutWalletButton).mock.calls.map(([props]) => props)).toEqual([{ id: 'unrequested', bountyId: bounty }])
  expect(vi.mocked(ResultsAction).mock.calls.map(([props]) => props)).toEqual(
    ['unrequested', 'verified', 'former'].map((id) => ({ action: 'reward', id, bountyId: bounty })),
  )
})
