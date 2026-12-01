import type { Metadata } from 'next'
import Link from 'next/link'
import { Code2 } from 'lucide-react'
import { EmptyState } from '@/components/empty-state'
import { Deadline } from '@/components/deadline'
import { Pager } from '@/components/layout/pager'
import { SearchForm } from '@/components/layout/search-form'
import { StatusPill } from '@/components/status-pill'
import { getCurrentUser } from '@/lib/session'
import { canonical } from '@/lib/metadata'
import { withFrom } from '@/lib/params'
import { listPublicBounties } from './_lib/queries'
import { earnCatalogFilters, earnStatusLabels as statusLabels } from './_lib/rules'
import { EarnDirectory } from './_components/earn-directory'
import { EarnFilterMenu } from './_components/earn-filter-menu'
import { BountyAttribution, BountyCover } from './_components/bounty-media'

export const metadata: Metadata = {
  title: 'Earn',
  description: 'Find public team1 bounties to contribute to the Avalanche ecosystem.',
  ...canonical('/earn', { title: 'Earn · team1 Ecosystem Hub', description: 'Find public team1 bounties to contribute to the Avalanche ecosystem.' }),
}

export default async function EarnPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { page, ...filters } = earnCatalogFilters(await searchParams)
  const { q, type, status } = filters
  const now = new Date()
  const [{ rows, hasMore }, user] = await Promise.all([listPublicBounties({ ...filters, page }, now), getCurrentUser()])

  return (
    <EarnDirectory signedIn={!!user}>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchForm q={q} placeholder="Search bounties" keep={{ type, status }} className="mb-0 min-w-0 flex-1 basis-36" />
        <EarnFilterMenu filters={filters} />
      </div>
      {rows.length ? (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((bounty) => {
            const accepting = !bounty.resultsAnnouncedAt && bounty.deadline > now
            return (
              <li key={bounty.id} className="min-w-0">
                <Link
                  href={withFrom(`/earn/${bounty.id}`, { ...filters, page: page > 1 ? String(page) : undefined })}
                  aria-labelledby={`bounty-title-${bounty.id}`}
                  aria-describedby={`bounty-status-${bounty.id} bounty-summary-${bounty.id} bounty-facts-${bounty.id}`}
                  className="flex h-full flex-col rounded-xl border border-line bg-surface-2 hover:border-brand hover:shadow-glow focus-visible:border-brand focus-visible:outline-brand motion-safe:transition motion-safe:duration-200 motion-safe:hover:-translate-y-0.5"
                >
                  {bounty.coverUrl && <BountyCover src={bounty.coverUrl} sizes="(min-width: 1280px) 400px, (min-width: 768px) 50vw, 100vw" className="rounded-t-[11px] border-b border-line" />}
                  <div className="flex flex-1 flex-col p-6">
                    <div id={`bounty-status-${bounty.id}`} className="mb-3 flex flex-wrap gap-2">
                      <StatusPill tone={accepting ? 'success' : 'neutral'}>{bounty.resultsAnnouncedAt ? statusLabels.announced : accepting ? statusLabels.open : statusLabels.closed}</StatusPill>
                      {bounty.hubModule && <StatusPill tone="info"><Code2 className="mr-1 size-3" aria-hidden /> Hub feature</StatusPill>}
                    </div>
                    <div className="mb-4 space-y-1">
                      <BountyAttribution bounty={bounty} id={`bounty-summary-${bounty.id}`} />
                      <h2 id={`bounty-title-${bounty.id}`} className="text-xl wrap-anywhere">{bounty.title}</h2>
                    </div>
                    {bounty.hubModule && <p className="mb-4 break-words text-sm text-fg-body">{bounty.hubModule}</p>}
                    <dl id={`bounty-facts-${bounty.id}`} className="mt-auto flex flex-wrap justify-between gap-x-4 gap-y-2 border-t border-line pt-4">
                      <div className="min-w-0"><dt className="text-sm text-fg-muted">Reward</dt><dd className="break-words text-fg-heading">{bounty.reward}</dd></div>
                      <div><dt className="text-sm text-fg-muted">Deadline</dt><dd><Deadline dateTime={bounty.deadline.toISOString()} /></dd></div>
                    </dl>
                  </div>
                </Link>
              </li>
            )
          })}
        </ul>
      ) : <EmptyState title="No bounties match these filters">Check all statuses or try a different search.</EmptyState>}
      <div className="[&_a]:min-h-11"><Pager page={page} hasMore={hasMore} params={filters} empty={!rows.length} /></div>
    </EarnDirectory>
  )
}
