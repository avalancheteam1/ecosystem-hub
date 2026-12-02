import type { Metadata } from 'next'
import { EmptyState } from '@/components/empty-state'
import { Pager } from '@/components/layout/pager'
import { SearchForm } from '@/components/layout/search-form'
import { getCurrentUser } from '@/lib/session'
import { canonical } from '@/lib/metadata'
import { withFrom } from '@/lib/params'
import { cn } from '@/lib/utils'
import { listPublicBounties } from './_lib/queries'
import { earnCatalogFilters, earnCatalogView } from './_lib/rules'
import { EarnDirectory } from './_components/earn-directory'
import { EarnFilterMenu } from './_components/earn-filter-menu'
import { EarnCatalogFilters, EarnCatalogViews } from './_components/earn-catalog-controls'
import { EarnCatalogItem } from './_components/earn-catalog-item'

export const metadata: Metadata = {
  title: 'Earn',
  description: 'Find public team1 bounties to contribute to the Avalanche ecosystem.',
  ...canonical('/earn', { title: 'Earn · team1 Ecosystem Hub', description: 'Find public team1 bounties to contribute to the Avalanche ecosystem.' }),
}

export default async function EarnPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const input = await searchParams
  const { page, ...filters } = earnCatalogFilters(input)
  const { q, type, status } = filters
  const view = earnCatalogView(input.view)
  const list = view === 'list'
  const viewParams: Record<string, string> = list ? { view } : {}
  const catalogParams = { ...filters, ...viewParams }
  const now = new Date()
  const [{ rows, hasMore }, user] = await Promise.all([listPublicBounties({ ...filters, page }, now), getCurrentUser()])

  return (
    <EarnDirectory signedIn={!!user}>
      <SearchForm q={q} placeholder="Search bounties" keep={{ type, status, ...viewParams }} className="w-full max-w-none" />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 lg:justify-end">
        <div className="lg:hidden"><EarnFilterMenu filters={filters} view={view} /></div>
        <EarnCatalogViews filters={filters} view={view} page={page} />
      </div>
      <div className="grid gap-4 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-6">
        <EarnCatalogFilters filters={filters} view={view} />
        <div className="min-w-0">
          {rows.length ? (
            <ul className={cn('grid', list ? 'gap-3' : 'gap-4 md:grid-cols-2 xl:grid-cols-3')}>
              {rows.map((bounty) => (
                <EarnCatalogItem
                  key={bounty.id}
                  bounty={bounty}
                  view={view}
                  now={now}
                  href={withFrom(`/earn/${bounty.id}`, { ...catalogParams, page: page > 1 ? String(page) : undefined })}
                />
              ))}
            </ul>
          ) : <EmptyState title="No bounties match these filters">Check all statuses or try a different search.</EmptyState>}
          <div className="[&_a]:min-h-11"><Pager page={page} hasMore={hasMore} params={catalogParams} empty={!rows.length} /></div>
        </div>
      </div>
    </EarnDirectory>
  )
}
