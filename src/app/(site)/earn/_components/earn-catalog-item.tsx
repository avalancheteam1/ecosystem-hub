import Link from 'next/link'
import { Code2 } from 'lucide-react'
import { Deadline } from '@/components/deadline'
import { StatusPill } from '@/components/status-pill'
import { cn } from '@/lib/utils'
import { earnIntakeStatus } from '../_lib/intake-rules'
import type { listPublicBounties } from '../_lib/queries'
import { earnStatusLabels as statusLabels, type EarnView } from '../_lib/rules'
import { BountyAttribution, BountyCover } from './bounty-media'

type Bounty = Awaited<ReturnType<typeof listPublicBounties>>['rows'][number]

export function EarnCatalogItem({ bounty, href, view, now }: { bounty: Bounty; href: string; view: EarnView; now: Date }) {
  const list = view === 'list'
  const status = earnIntakeStatus(bounty, now)
  return (
    <li className="min-w-0">
      <Link
        href={href}
        aria-labelledby={`bounty-title-${bounty.id}`}
        aria-describedby={`bounty-status-${bounty.id} bounty-summary-${bounty.id} bounty-facts-${bounty.id}`}
        className={cn('flex h-full rounded-xl border border-line bg-surface-2 hover:border-brand hover:shadow-glow focus-visible:border-brand focus-visible:outline-brand motion-safe:transition motion-safe:duration-200 motion-safe:hover:-translate-y-0.5', list ? 'sm:items-center' : 'flex-col')}
      >
        {bounty.coverUrl && (
          <BountyCover
            src={bounty.coverUrl}
            sizes={list ? '(min-width: 640px) 160px, 80px' : '(min-width: 1280px) 33vw, (min-width: 768px) 50vw, 100vw'}
            className={list ? 'my-4 ml-4 w-20 shrink-0 self-start rounded-lg sm:w-40 sm:self-center' : 'rounded-t-[11px] border-b border-line'}
          />
        )}
        <div className={cn('flex min-w-0 flex-1 flex-col', list ? 'p-4 xl:flex-row xl:items-center xl:gap-6' : 'p-6')}>
          <div className={cn('mb-4 min-w-0 space-y-2', list && 'xl:mb-0 xl:flex-1')}>
            <div id={`bounty-status-${bounty.id}`} className="flex flex-wrap gap-2">
              <StatusPill tone={status === 'open' ? 'success' : 'neutral'}>{status === 'paused' ? 'New submissions paused' : statusLabels[status]}</StatusPill>
              {bounty.hubModule && <StatusPill tone="info"><Code2 className="mr-1 size-3" aria-hidden /> Hub feature</StatusPill>}
            </div>
            <BountyAttribution bounty={bounty} id={`bounty-summary-${bounty.id}`} />
            <h2 id={`bounty-title-${bounty.id}`} className="text-xl wrap-anywhere">{bounty.title}</h2>
            {bounty.hubModule && <p className="wrap-anywhere text-sm text-fg-body">{bounty.hubModule}</p>}
          </div>
          <dl id={`bounty-facts-${bounty.id}`} className={cn('mt-auto flex flex-wrap justify-between gap-x-4 gap-y-2 border-t border-line pt-4', list && 'xl:mt-0 xl:w-2/5 xl:border-t-0 xl:border-l xl:pt-0 xl:pl-4')}>
            <div className="min-w-0"><dt className="text-sm text-fg-muted">Reward</dt><dd className="wrap-anywhere text-fg-heading">{bounty.reward}</dd></div>
            <div><dt className="text-sm text-fg-muted">Deadline</dt><dd><Deadline dateTime={bounty.deadline.toISOString()} /></dd></div>
          </dl>
        </div>
      </Link>
    </li>
  )
}
