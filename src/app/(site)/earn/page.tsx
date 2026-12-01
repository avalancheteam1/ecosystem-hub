import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { Code2 } from 'lucide-react'
import { EmptyState } from '@/components/empty-state'
import { FilterChip } from '@/components/filter-chip'
import { Deadline } from '@/components/deadline'
import { Pager } from '@/components/layout/pager'
import { SearchForm } from '@/components/layout/search-form'
import { StatusPill } from '@/components/status-pill'
import { getCurrentUser } from '@/lib/session'
import { canonical } from '@/lib/metadata'
import { withFrom } from '@/lib/params'
import { listPublicBounties } from './_lib/queries'
import { earnCatalogFilters } from './_lib/rules'
import { EarnDirectory } from './_components/earn-directory'

export const metadata: Metadata = {
  title: 'Earn',
  description: 'Find public team1 bounties to contribute to the Avalanche ecosystem.',
  ...canonical('/earn', { title: 'Earn · team1 Ecosystem Hub', description: 'Find public team1 bounties to contribute to the Avalanche ecosystem.' }),
}

const typeLabels = { all: 'All types', standard: 'Standard', feature: 'Hub feature' } as const
const statusLabels = { open: 'Accepting submissions', closed: 'Submissions closed', announced: 'Results announced', all: 'All statuses' } as const

export default async function EarnPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { page, ...filters } = earnCatalogFilters(await searchParams)
  const { q, type, status } = filters
  const filterHref = (next: Partial<typeof filters>) => {
    const params = new URLSearchParams({ ...filters, ...next })
    if (!params.get('q')) params.delete('q')
    return `/earn?${params}`
  }
  const now = new Date()
  const [{ rows, hasMore }, user] = await Promise.all([listPublicBounties({ ...filters, page }, now), getCurrentUser()])

  return (
    <EarnDirectory signedIn={!!user}>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchForm q={q} placeholder="Search bounty titles or Hub modules" keep={{ type, status }} className="mb-0 flex-1 basis-56" />
        <div role="group" aria-label="Bounty type" className="flex flex-wrap gap-2">
          {(Object.keys(typeLabels) as (keyof typeof typeLabels)[]).map((value) => (
            <FilterChip key={value} href={filterHref({ type: value })} active={type === value}>{typeLabels[value]}</FilterChip>
          ))}
        </div>
        <div role="group" aria-label="Bounty status" className="flex flex-wrap gap-2">
          {(Object.keys(statusLabels) as (keyof typeof statusLabels)[]).map((value) => (
            <FilterChip key={value} href={filterHref({ status: value })} active={status === value}>{statusLabels[value]}</FilterChip>
          ))}
        </div>
        {(q || type !== 'all' || status !== 'open') && <Link href="/earn" className="inline-flex min-h-11 items-center text-sm underline underline-offset-4">Reset filters</Link>}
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
                  className="flex h-full flex-col rounded-xl border border-line bg-surface-2 p-6 hover:border-brand hover:shadow-glow focus-visible:border-brand focus-visible:outline-brand motion-safe:transition motion-safe:duration-200 motion-safe:hover:-translate-y-0.5"
                >
                  <div id={`bounty-status-${bounty.id}`} className="mb-3 flex flex-wrap gap-2">
                    <StatusPill tone={accepting ? 'success' : 'neutral'}>{bounty.resultsAnnouncedAt ? statusLabels.announced : accepting ? statusLabels.open : statusLabels.closed}</StatusPill>
                    {bounty.hubModule && <StatusPill tone="info"><Code2 className="mr-1 size-3" aria-hidden /> Hub feature</StatusPill>}
                  </div>
                  <div className="mb-4 flex items-start gap-3">
                    {bounty.logoUrl && <Image src={bounty.logoUrl} alt="" width={48} height={48} className="size-12 shrink-0 rounded-lg object-cover" />}
                    <div className="min-w-0">
                      <p id={`bounty-summary-${bounty.id}`} className="text-sm wrap-anywhere text-fg-muted">{bounty.organization.name} · {bounty.category}</p>
                      <h2 id={`bounty-title-${bounty.id}`} className="text-xl wrap-anywhere">{bounty.title}</h2>
                    </div>
                  </div>
                  {bounty.hubModule && <p className="mb-4 break-words text-sm text-fg-body">{bounty.hubModule}</p>}
                  <dl id={`bounty-facts-${bounty.id}`} className="mt-auto flex flex-wrap justify-between gap-x-4 gap-y-2 border-t border-line pt-4">
                    <div className="min-w-0"><dt className="text-sm text-fg-muted">Reward</dt><dd className="break-words text-fg-heading">{bounty.reward}</dd></div>
                    <div><dt className="text-sm text-fg-muted">Deadline</dt><dd><Deadline dateTime={bounty.deadline.toISOString()} /></dd></div>
                  </dl>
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
