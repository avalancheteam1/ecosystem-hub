'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ChevronDown, ListFilter } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup,
  DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { earnFilterHref, earnStatusLabels, earnTypeLabels, type EarnFilters, type EarnView } from '../_lib/rules'

export function EarnFilterMenu({ filters, view }: { filters: EarnFilters; view: EarnView }) {
  const router = useRouter()
  const count = Number(filters.type !== 'all') + Number(filters.status !== 'open')

  function choose(next: Partial<EarnFilters>) {
    router.push(earnFilterHref(filters, next, view), { scroll: false })
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" aria-label={count ? `Filters (${count} changed)` : 'Filters'}>
          <ListFilter aria-hidden />
          Filters
          {count > 0 && <span aria-hidden className="rounded-full bg-secondary px-1.5 text-xs text-secondary-foreground">{count}</span>}
          <ChevronDown aria-hidden className="size-3.5 text-fg-muted" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-52">
        <DropdownMenuLabel className="text-fg-muted">Bounty type</DropdownMenuLabel>
        <DropdownMenuRadioGroup aria-label="Bounty type" value={filters.type} onValueChange={(type) => choose({ type: type as EarnFilters['type'] })}>
          {Object.entries(earnTypeLabels).map(([value, label]) => (
            <DropdownMenuRadioItem key={value} value={value} className="min-h-11">{label}</DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="text-fg-muted">Bounty status</DropdownMenuLabel>
        <DropdownMenuRadioGroup aria-label="Bounty status" value={filters.status} onValueChange={(status) => choose({ status: status as EarnFilters['status'] })}>
          {Object.entries(earnStatusLabels).map(([value, label]) => (
            <DropdownMenuRadioItem key={value} value={value} className="min-h-11">{label}</DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        {(count > 0 || filters.q) && <>
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild className="min-h-11"><Link href={view === 'list' ? '/earn?view=list' : '/earn'} scroll={false}>Reset search and filters</Link></DropdownMenuItem>
        </>}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
