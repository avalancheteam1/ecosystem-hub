import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'

type PublicQueries = typeof import('@/app/(site)/earn/_lib/queries')
const { getPublicBounty, listPublicBounties } = vi.hoisted(() => ({
  getPublicBounty: vi.fn<PublicQueries['getPublicBounty']>(),
  listPublicBounties: vi.fn<PublicQueries['listPublicBounties']>(),
}))
vi.mock('@/app/(site)/earn/_lib/queries', () => ({ getPublicBounty, listPublicBounties }))
vi.mock('@/app/(site)/earn/_lib/workflow-queries', () => ({ getAwardSummary: vi.fn() }))
vi.mock('@/app/(site)/earn/_lib/workflow-actions', () => ({ reviseStage: vi.fn(), submitStage: vi.fn() }))
vi.mock('@/lib/session', () => ({ getCurrentUser: async () => null }))
vi.mock('next/navigation', async (original) => ({
  ...await original<typeof import('next/navigation')>(),
  useRouter: () => ({ replace: vi.fn() }),
  usePathname: () => '/earn',
}))

import BountyPage, { generateMetadata } from '@/app/(site)/earn/[id]/page'
import EarnPage from '@/app/(site)/earn/page'

const bounty = {
  id: '83a2f90c-8226-400c-8df0-19fe4827db49', title: 'Synthetic bounty', category: 'Development',
  organization: { name: 'Synthetic organization' }, reward: 'Synthetic reward',
  deadline: new Date('2099-12-01T12:30Z'), resultsAnnouncedAt: null, logoUrl: null, hubModule: 'Hub module',
  description: '# https://example.test', deliverables: 'Test deliverables', participation: 'Test participation',
  participationUrl: null, githubIssueUrl: null, terms: null, termsVersion: 1, resultsNote: null, stages: [],
}
const params = Promise.resolve({ id: bounty.id })
const utcDeadline = '<time dateTime="2099-12-01T12:30:00.000Z">2099-12-01 12:30 UTC</time>'

it('keeps search and the other filter when a chip changes, without keeping the old page', async () => {
  listPublicBounties.mockResolvedValueOnce({ rows: [], hasMore: false })
  const html = renderToStaticMarkup(await EarnPage({ searchParams: Promise.resolve({ q: 'a & b', type: 'feature', status: 'closed', page: '2' }) }))
  expect(html).toContain('type="search"')
  expect(html).toContain('name="type" value="feature"')
  expect(html).toContain('name="status" value="closed"')
  expect(html).toContain('href="/earn?q=a+%26+b&amp;status=closed&amp;type=standard"')
  expect(html).toContain('href="/earn?q=a+%26+b&amp;status=announced&amp;type=feature"')
  expect(html).toContain('Back to first page')
})

it('names the bounty card by its heading and describes it by its context, reward and deadline', async () => {
  listPublicBounties.mockResolvedValueOnce({ rows: [bounty], hasMore: false })
  const html = renderToStaticMarkup(await EarnPage({ searchParams: Promise.resolve({ q: 'module', type: 'feature', page: '2' }) }))
  const from = '?q=module&status=open&type=feature&page=2'
  expect(html).toContain(`href="/earn/${bounty.id}?from=${encodeURIComponent(from)}"`)
  expect(html).toContain(`aria-labelledby="bounty-title-${bounty.id}"`)
  const ids = html.match(/aria-describedby="(bounty-status-[^"]+)"/)?.[1].split(' ')
  expect(ids).toHaveLength(3)
  for (const id of ids ?? []) expect(html).toContain(`id="${id}"`)
  expect(html).toMatch(/class="[^"]*text-success[^"]*">Accepting submissions/)
  expect(html).toContain(utcDeadline)
  getPublicBounty.mockResolvedValueOnce(bounty)
  const detail = renderToStaticMarkup(await BountyPage({ params, searchParams: Promise.resolve({ from }) }))
  expect(detail).toContain(utcDeadline)
  expect(detail).toContain(`href="/earn${from.replaceAll('&', '&amp;')}"`)
})

it.each([bounty.description, '[Guide](https://example.test)', '![Artwork](https://example.test/image.webp)'])('uses bounty details as the metadata fallback for %s', async (description) => {
  getPublicBounty.mockResolvedValueOnce({ ...bounty, description })
  const metadata = await generateMetadata({ params })
  expect(metadata.description).toBe('Synthetic organization · Development · Synthetic reward')
  expect(metadata.openGraph?.description).toBe(metadata.description)
})

it('keeps prose and link labels in the page description when the brief has text', async () => {
  getPublicBounty.mockResolvedValueOnce({ ...bounty, description: 'Read the [guide](https://example.test) first.' })
  expect((await generateMetadata({ params })).description).toBe('Read the guide first.')
})
