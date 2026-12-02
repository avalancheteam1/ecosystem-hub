import Link from 'next/link'
import { LayoutGrid, List } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { earnFilterHref, earnStatusLabels, earnTypeLabels, type EarnFilters, type EarnView } from '../_lib/rules'

export function EarnCatalogViews({ filters, view, page }: { filters: EarnFilters; view: EarnView; page: number }) {
  return (
    <nav aria-label="Bounty display" className="flex gap-1">
      {([{ value: 'grid', label: 'Grid', Icon: LayoutGrid }, { value: 'list', label: 'List', Icon: List }] as const).map(({ value, label, Icon }) => (
        <Button key={value} asChild variant={view === value ? 'default' : 'outline'} className={cn(
          'h-11 w-11 sm:w-auto', view === value ? 'font-medium' : 'text-fg-muted hover:border-fg-faint',
        )}>
          <Link href={earnFilterHref(filters, {}, value, page)} aria-label={label} aria-current={view === value ? 'true' : undefined} scroll={false}>
            <Icon aria-hidden /> <span className="hidden sm:inline">{label}</span>
          </Link>
        </Button>
      ))}
    </nav>
  )
}

export function EarnCatalogFilters({ filters, view }: { filters: EarnFilters; view: EarnView }) {
  return (
    <nav aria-label="Bounty filters" className="hidden self-start rounded-xl border border-line bg-surface-2 p-3 lg:block">
      {(['type', 'status'] as const).map((key) => (
        <div key={key} className="not-first:mt-3 not-first:border-t not-first:border-line not-first:pt-3">
          <h2 className="px-3 py-1 text-sm text-fg-muted">Bounty {key}</h2>
          {Object.entries(key === 'type' ? earnTypeLabels : earnStatusLabels).map(([value, label]) => (
            <Button key={value} asChild variant={filters[key] === value ? 'secondary' : 'ghost'} className="min-h-11 w-full justify-start">
              <Link href={earnFilterHref(filters, { [key]: value }, view)} aria-current={filters[key] === value ? 'true' : undefined} scroll={false}>{label}</Link>
            </Button>
          ))}
        </div>
      ))}
      {(filters.q || filters.type !== 'all' || filters.status !== 'open') && (
        <Button asChild variant="link" className="mt-2 min-h-11 w-full justify-start text-fg-body">
          <Link href={view === 'list' ? '/earn?view=list' : '/earn'} scroll={false}>Reset search and filters</Link>
        </Button>
      )}
    </nav>
  )
}
