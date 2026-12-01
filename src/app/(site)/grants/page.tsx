import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { ArrowDown, ChevronDown, Layers, UsersRound } from 'lucide-react'
import { StatusPill } from '@/components/status-pill'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { canonical } from '@/lib/metadata'
import { DiscoveryNav } from './_components/discovery-nav'

export const metadata: Metadata = {
  title: 'Grants',
  description: 'Funding for your next milestone on Avalanche.',
  ...canonical('/grants'),
}

function ProgramDetails({ children }: { children: React.ReactNode }) {
  return (
    <details className="group mt-6">
      <summary className={buttonVariants({ variant: 'outline', className: 'min-h-11 w-fit cursor-pointer list-none [&::-webkit-details-marker]:hidden' })}>
        Program details <ChevronDown aria-hidden className="motion-safe:transition-transform group-open:rotate-180" />
      </summary>
      <div className="mt-4 space-y-3 border-t border-line pt-4 text-sm text-fg-muted">{children}</div>
    </details>
  )
}

export default function GrantsPage() {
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
            <Link href="#grant-programs">Explore programs <ArrowDown aria-hidden /></Link>
          </Button>
        </header>
        <DiscoveryNav active="/grants" />
        <section id="grant-programs" aria-label="Grant programs" className="grid scroll-mt-24 gap-6 md:grid-cols-2">
          <Card className="overflow-hidden border-line bg-surface-2 pt-0">
            <div className="relative aspect-[2/1] overflow-hidden bg-surface-1">
              <Image src="/grants/mini.jpg" alt="" fill sizes="(min-width: 1280px) 605px, (min-width: 768px) 50vw, 100vw" className="object-cover" />
            </div>
            <CardContent>
              <h2 className="text-2xl">Mini Grants</h2>
              <p className="mt-4 flex items-center gap-3"><Layers className="size-5" aria-hidden /> Up to $10,000</p>
              <div className="mt-3"><StatusPill tone="success">Open for applications</StatusPill></div>
              <p className="mt-6 max-w-prose text-fg-muted">For builders with a working project or prototype and a concrete Avalanche outcome. Apply anytime.</p>
              <div className="mt-6"><Button asChild><Link href="/grants/mini-grants/apply">Apply for a Mini Grant</Link></Button></div>
              <ProgramDetails>
                <p>Use your Hub project to share a working demo, explain what the grant would fund, and propose up to three milestones.</p>
              </ProgramDetails>
            </CardContent>
          </Card>
          <Card className="overflow-hidden border-line bg-surface-2 pt-0">
            <div className="relative aspect-[2/1] overflow-hidden bg-surface-1">
              <Image src="/grants/builder.jpg" alt="" fill sizes="(min-width: 1280px) 605px, (min-width: 768px) 50vw, 100vw" className="object-cover" />
            </div>
            <CardContent>
              <h2 className="text-2xl">Accelerator Grants</h2>
              <p className="mt-4 flex items-center gap-3"><Layers className="size-5" aria-hidden /> Planned awards up to $30,000</p>
              <div className="mt-3"><StatusPill tone="neutral">Coming later</StatusPill></div>
              <p className="mt-6 max-w-prose text-fg-muted">A planned program for Avalanche projects ready to grow. Applications are not available yet.</p>
              <ProgramDetails>
                <p className="flex items-center gap-3"><UsersRound className="size-5 shrink-0" aria-hidden /> Committee selection is planned.</p>
              </ProgramDetails>
            </CardContent>
          </Card>
        </section>
        <p className="mt-6 text-sm text-fg-muted">Applying does not guarantee funding.</p>
      </div>
    </div>
  )
}
