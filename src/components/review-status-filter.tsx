'use client'

import Link from 'next/link'
import { Check, ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'

export function ReviewStatusFilter({ options, label, ariaLabel, compact, scroll }: {
  options: { label: string; href: string; active: boolean }[]
  label: string
  ariaLabel?: string
  compact?: boolean
  scroll?: boolean
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" aria-label={ariaLabel} className={compact ? 'min-h-11 max-w-full px-3 sm:px-4' : undefined}>
          {compact ? <span className="min-w-0 truncate">{label}</span> : label}
          <ChevronDown aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className={compact ? 'min-w-44' : undefined}>
        {options.map(({ href, label, active }) => (
          <DropdownMenuItem key={href} asChild className="min-h-11">
            <Link href={href} scroll={scroll} aria-current={active ? 'true' : undefined}>
              <span className="inline-flex size-4 shrink-0" aria-hidden>{active && <Check />}</span>
              {label}
            </Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
