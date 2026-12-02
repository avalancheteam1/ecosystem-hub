'use client'

import Link from 'next/link'
import { Check, ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'

export function ReviewStatusFilter({ options, active }: {
  options: { value: string; label: string; href: string }[]
  active: string
}) {
  const label = options.find((option) => option.value === active)?.label
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" aria-label={`Filter by status: ${label}`}>
          {label} <ChevronDown aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {options.map((option) => (
          <DropdownMenuItem key={option.value} asChild className="min-h-11">
            <Link href={option.href} scroll={false} aria-current={option.value === active ? 'true' : undefined}>
              <span className="inline-flex size-4 shrink-0" aria-hidden>{option.value === active && <Check />}</span>
              {option.label}
            </Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
