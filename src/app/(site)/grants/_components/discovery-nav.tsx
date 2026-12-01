import Link from 'next/link'
import { cn } from '@/lib/utils'

const pages = [
  { href: '/grants', label: 'Programs' },
  { href: '/grants/applications', label: 'My applications' },
  { href: '/grants/how-it-works', label: 'How it works' },
] as const

export function DiscoveryNav({ active }: { active: (typeof pages)[number]['href'] }) {
  return (
    <nav aria-label="Grant pages" className="mb-8 flex flex-wrap gap-1 border-b border-line sm:mb-10">
      {pages.map(({ href, label }) => (
        <Link key={href} href={href} aria-current={href === active ? 'page' : undefined}
          className={cn('-mb-px inline-flex min-h-11 items-center border-b-2 px-3 text-sm transition-colors sm:px-4',
            href === active ? 'border-brand text-fg-heading' : 'border-transparent text-fg-muted hover:text-fg-heading')}>
          {label}
        </Link>
      ))}
    </nav>
  )
}
