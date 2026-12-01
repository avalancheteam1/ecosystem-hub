import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { Layers } from 'lucide-react'
import { StatusPill } from '@/components/status-pill'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { canonical } from '@/lib/metadata'

export const metadata: Metadata = {
  title: 'Grants',
  description: 'Funding for your next milestone on Avalanche.',
  ...canonical('/grants'),
}

export default function GrantsPage() {
  return (
    <>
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
          </CardContent>
        </Card>
        <Card className="overflow-hidden border-line bg-surface-2 pt-0">
          <div className="relative aspect-[2/1] overflow-hidden bg-surface-1">
            <Image src="/grants/builder.jpg" alt="" fill sizes="(min-width: 1280px) 605px, (min-width: 768px) 50vw, 100vw" className="object-cover" />
          </div>
          <CardContent>
            <h2 className="text-2xl">Accelerator Grants</h2>
            <p className="mt-4 flex items-center gap-3"><Layers className="size-5" aria-hidden /> Up to $30,000</p>
            <div className="mt-3"><StatusPill tone="neutral">Committee selected</StatusPill></div>
            <p className="mt-6 max-w-prose text-fg-muted">For startups and established projects building on Avalanche. A committee of Avalanche team members and community representatives nominates projects and votes on funding. There’s no public application, and strong projects can be fast-tracked without a Mini Grant.</p>
          </CardContent>
        </Card>
      </section>
      <p className="mt-6 text-sm text-fg-muted">Applying does not guarantee funding.</p>
    </>
  )
}
