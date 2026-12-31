'use client'

import type { ComponentProps } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils'

export function NavLink({ href, className, ...props }: Omit<ComponentProps<typeof Link>, 'href' | 'aria-current'> & { href: string }) {
  const pathname = usePathname()
  const current = pathname === href ? 'page' : pathname?.startsWith(`${href}/`) ? 'location' : undefined

  return <Link {...props} href={href} aria-current={current}
    className={cn(className, current && 'text-fg-heading underline decoration-brand underline-offset-4')} />
}
