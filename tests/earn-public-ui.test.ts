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
import { earnCatalogFilters, earnCatalogView, earnFilterHref } from '@/app/(site)/earn/_lib/rules'
import { DEFAULT_EARN_ORGANIZATION_ID } from '@/app/(site)/earn/_lib/organizations'

const bounty = {
  id: '83a2f90c-8226-400c-8df0-19fe4827db49', title: 'Synthetic bounty', category: 'Development',
  organization: { id: 'synthetic-organization', name: 'Synthetic organization', logoUrl: null }, reward: 'Synthetic reward',
  deadline: new Date('2099-12-01T12:30Z'), pausedAt: null, resultsAnnouncedAt: null, logoUrl: null, coverUrl: null, hubModule: 'Hub module',
  description: '# https://example.test', deliverables: 'Test deliverables', participation: 'Test participation',
  participationUrl: null, githubIssueUrl: null, terms: null, termsVersion: 1, resultsNote: null, stages: [],
}
const params = Promise.resolve({ id: bounty.id })
const utcDeadline = '<time dateTime="2099-12-01T12:30:00.000Z">2099-12-01 12:30 UTC</time>'

it('shows search and view controls together without tabs, plus responsive filters', async () => {
  listPublicBounties.mockResolvedValueOnce({ rows: [], hasMore: false })
  const html = renderToStaticMarkup(await EarnPage({ searchParams: Promise.resolve({ q: 'a & b', type: 'feature', status: 'closed', view: 'list', page: '2' }) }))
  expect(html).toMatch(/<form role="search" class="[^"]*w-full max-w-none"/)
  expect(html).toContain('</form><nav aria-label="Bounty display"')
  expect(html).toContain('aria-label="Grid"')
  expect(html).toContain('aria-label="List" aria-current="true"')
  expect(html).not.toContain('Earn views')
  expect(html).not.toContain('My submissions')
  expect(html).toContain('type="search"')
  expect(html).toContain('name="type" value="feature"')
  expect(html).toContain('name="status" value="closed"')
  expect(html).toContain('name="view" value="list"')
  const trigger = html.match(/<button[^>]*data-slot="dropdown-menu-trigger"[^>]*>/)?.[0]
  expect(trigger).toContain('aria-label="Filters (2 changed)"')
  expect(trigger).toContain('aria-haspopup="menu"')
  expect(trigger).toContain('aria-expanded="false"')
  expect(html).toContain('<div class="col-span-2 sm:col-span-1 lg:hidden"><button')
  expect(html).toMatch(/<nav aria-label="Bounty filters" class="hidden [^"]*lg:block"/)
  expect(html).toContain('href="/earn?q=a+%26+b&amp;status=all&amp;type=feature&amp;view=list"')
  expect(html).toContain('href="/earn?view=list"')
  expect(html).toContain('href="?q=a+%26+b&amp;status=closed&amp;type=feature&amp;view=list&amp;page=1"')
  expect(html).toContain('Back to first page')
})

it('keeps search and the other filter when an option changes, without keeping the old page', () => {
  const filters = earnCatalogFilters({ q: 'a & b', type: 'feature', status: 'closed', page: '2' })
  expect(earnFilterHref(filters, { type: 'standard' })).toBe('/earn?q=a+%26+b&status=closed&type=standard')
  expect(earnFilterHref(filters, { status: 'announced' })).toBe('/earn?q=a+%26+b&status=announced&type=feature')
  expect(earnFilterHref(earnCatalogFilters({}), { status: 'all' })).toBe('/earn?status=all&type=all')
  expect(earnFilterHref(filters, { type: 'standard' }, 'list')).toBe('/earn?q=a+%26+b&status=closed&type=standard&view=list')
})

it('uses Grid by default and ignores unsupported view values', () => {
  expect(earnCatalogView(undefined)).toBe('grid')
  expect(earnCatalogView('table')).toBe('grid')
  expect(earnCatalogView(['list', 'grid'])).toBe('list')
})

it.each([undefined, 'list'])('keeps state and accessible bounty links in %s view', async (view) => {
  listPublicBounties.mockResolvedValueOnce({ rows: [bounty], hasMore: true })
  const html = renderToStaticMarkup(await EarnPage({ searchParams: Promise.resolve({ q: 'module', type: 'feature', view, page: '2' }) }))
  const query = 'q=module&status=open&type=feature'
  const viewQuery = view ? '&view=list' : ''
  const from = `?${query}${viewQuery}&page=2`
  expect(html).toContain(view ? '<ul class="grid gap-3">' : '<ul class="grid gap-4 md:grid-cols-2 xl:grid-cols-3">')
  const active = view ? 'List' : 'Grid'
  const inactive = view ? 'Grid' : 'List'
  expect(html.match(new RegExp(`<a\\b[^>]*aria-label="${active}"[^>]*>`))?.[0]).toContain('data-variant="default"')
  expect(html.match(new RegExp(`<a\\b[^>]*aria-label="${inactive}"[^>]*>`))?.[0]).toContain('data-variant="outline"')
  expect(html).toContain(`href="?${`${query}${viewQuery}&page=3`.replaceAll('&', '&amp;')}"`)
  expect(html).toContain(`href="/earn?${`${query}${view ? '' : '&view=list'}&page=2`.replaceAll('&', '&amp;')}"`)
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

const cover = '/uploads/bounty-covers/cover.webp'
const issuer = '/uploads/organization-logos/issuer.webp'
const legacy = '/uploads/bounty-logos/legacy.webp'
const team1Logo = '/logos/Team1_Symbol_Main.svg'

it('marks a paused bounty as not accepting new submissions', async () => {
  listPublicBounties.mockResolvedValueOnce({ rows: [{ ...bounty, pausedAt: new Date('2026-12-01T00:00Z') }], hasMore: false })
  const html = renderToStaticMarkup(await EarnPage({ searchParams: Promise.resolve({ status: 'closed', view: 'list' }) }))
  expect(html).toContain('New submissions paused</span>')
  expect(html).not.toMatch(/text-success[^>]*>Accepting submissions/)
})

it.each([
  { coverUrl: cover, issuerLogo: issuer, legacyLogo: legacy, expectedLogo: issuer },
  { coverUrl: null, issuerLogo: null, legacyLogo: legacy, expectedLogo: legacy },
  { coverUrl: null, issuerLogo: null, legacyLogo: null, expectedLogo: team1Logo },
  { coverUrl: cover, issuerLogo: null, legacyLogo: null, expectedLogo: null },
  { coverUrl: null, issuerLogo: null, legacyLogo: null, expectedLogo: null },
])('renders optional cover and issuer media: %j', async ({ coverUrl, issuerLogo, legacyLogo, expectedLogo }) => {
  const listing = { ...bounty, coverUrl, logoUrl: legacyLogo, organization: {
    ...bounty.organization, logoUrl: issuerLogo,
    id: expectedLogo === team1Logo ? DEFAULT_EARN_ORGANIZATION_ID : bounty.organization.id,
  } }
  listPublicBounties.mockResolvedValueOnce({ rows: [listing], hasMore: false })
  listPublicBounties.mockResolvedValueOnce({ rows: [listing], hasMore: false })
  getPublicBounty.mockResolvedValueOnce(listing)
  const catalog = renderToStaticMarkup(await EarnPage({ searchParams: Promise.resolve({}) }))
  const list = renderToStaticMarkup(await EarnPage({ searchParams: Promise.resolve({ view: 'list' }) }))
  const detail = renderToStaticMarkup(await BountyPage({ params, searchParams: Promise.resolve({}) }))
  expect(catalog).toContain(encodeURIComponent('/earn/earn-backdrop.webp'))
  for (const html of [catalog, list, detail]) {
    expect(html).toContain('Synthetic organization · Development')
    const images = html.match(/<img\b[^>]*>/g) ?? []
    const coverImage = images.find((img) => img.includes(encodeURIComponent(cover)))
    if (coverUrl) expect(coverImage).toMatch(/alt=""[^>]*width="1600" height="900"/)
    else expect(coverImage).toBeUndefined()

    const logos = images.filter((img) => [encodeURIComponent(issuer), encodeURIComponent(legacy), team1Logo].some((url) => img.includes(url)))
    if (expectedLogo) {
      expect(logos).toHaveLength(1)
      expect(logos[0]).toContain(expectedLogo === team1Logo ? team1Logo : encodeURIComponent(expectedLogo))
      expect(logos[0]).toMatch(/alt=""[^>]*width="32" height="32"/)
    } else {
      expect(logos).toHaveLength(0)
      expect(html).toMatch(/<span aria-hidden="true"[^>]*>SO<\/span>/)
    }
  }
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
