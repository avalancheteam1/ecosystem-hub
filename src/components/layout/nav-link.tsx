'use client'

import type { ComponentProps } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

export function NavLink({ href, ...props }: Omit<ComponentProps<typeof Link>, 'href' | 'aria-current'> & { href: string }) {
  const pathname = usePathname()
  const current = pathname === href ? 'page' : pathname?.startsWith(`${href}/`) ? 'location' : undefined

  return <Link {...props} href={href} aria-current={current} />
}
