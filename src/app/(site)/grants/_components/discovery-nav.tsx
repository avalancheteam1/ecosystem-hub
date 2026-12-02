'use client'

import Link from 'next/link'
import { useSelectedLayoutSegments } from 'next/navigation'
import { cn } from '@/lib/utils'

const pages = [
  { href: '/grants#grant-programs', label: 'Programs', segment: null },
  { href: '/grants#how-it-works', label: 'How it works' },
]
const applicantPages = [
  { href: '/grants/applications', label: 'My applications', segment: 'applications' },
  { href: '/profile', label: 'My profile' },
]

export function DiscoveryNav({ signedIn }: { signedIn: boolean }) {
  const segments = useSelectedLayoutSegments().filter((segment) => !segment.startsWith('('))
  const active = segments[0] === 'mini-grants' ? 'applications' : (segments[0] ?? null)
  const isSubpage = segments.length > 1
  return (
    <nav aria-label="Grant pages" className="mb-8 flex flex-wrap gap-1 border-b border-line sm:mb-10">
      {(signedIn ? [...pages, ...applicantPages] : pages).map(({ href, label, segment }) => (
        <Link key={href} href={href} scroll={segment !== 'applications'} aria-current={segment === active ? (isSubpage ? 'location' : 'page') : undefined}
          className={cn('-mb-px inline-flex min-h-11 items-center border-b-2 px-3 text-sm transition-colors sm:px-4',
            segment === active ? 'border-brand text-fg-heading' : 'border-transparent text-fg-muted hover:text-fg-heading')}>
          {label}
        </Link>
      ))}
    </nav>
  )
}
