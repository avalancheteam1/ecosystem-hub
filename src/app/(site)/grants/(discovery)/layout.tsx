import type { ReactNode } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { ArrowDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DiscoveryNav } from '../_components/discovery-nav'

export default function GrantsDiscoveryLayout({ children }: { children: ReactNode }) {
  return (
    <div className="relative isolate">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[clamp(31rem,56vw,47rem)] overflow-hidden">
        <Image src="/grants/grants-backdrop.webp" alt="" fill sizes="100vw" preload className="object-cover object-[72%_center] opacity-10 sm:object-center dark:opacity-85" />
        <div className="absolute inset-0 bg-linear-to-b from-background/45 via-background/20 to-background" />
      </div>
      <div className="container-page pb-14 sm:pb-20">
        <header className="mx-auto flex min-h-[21rem] max-w-5xl flex-col items-center justify-center gap-5 px-1 py-12 text-center sm:min-h-[26rem] sm:gap-6 sm:py-16">
          <h1 className="text-[clamp(3rem,8vw,7.5rem)] leading-[0.9] font-medium tracking-[-0.045em] uppercase dark:bg-linear-to-b dark:from-fg-heading dark:to-fg-muted dark:bg-clip-text dark:text-transparent">
            Builder Grants
          </h1>
          <p className="max-w-[34ch] text-lg text-fg-heading sm:text-2xl">Funding for your next milestone on Avalanche.</p>
          <Button asChild size="lg" className="mt-1 rounded-full px-6">
            <Link href="/grants#grant-programs">Explore programs <ArrowDown aria-hidden /></Link>
          </Button>
        </header>
        <DiscoveryNav />
        {children}
      </div>
    </div>
  )
}
