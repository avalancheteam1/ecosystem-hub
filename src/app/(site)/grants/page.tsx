import type { Metadata } from 'next'
import Link from 'next/link'
import { PageHeader } from '@/components/layout/page-header'
import { SectionCard } from '@/components/section-card'
import { Button } from '@/components/ui/button'
import { canonical } from '@/lib/metadata'

export const metadata: Metadata = {
  title: 'Grants',
  description: 'Mini Grants support concrete milestones for builders in the Avalanche ecosystem.',
  ...canonical('/grants'),
}

export default function GrantsPage() {
  return (
    <div className="container-page py-10 sm:py-16">
      <PageHeader title="Grants" description="Get support to deliver a concrete outcome for the Avalanche ecosystem." />
      <SectionCard title="Mini Grants" description="Apply with a project and a working demo. Applications are open year-round.">
        <p className="max-w-prose text-fg-body">Use your Hub project to explain what you want to fund and propose up to three milestones. Applying does not guarantee funding.</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Button asChild><Link href="/grants/mini-grants/apply">Apply for a Mini Grant</Link></Button>
          <Button asChild variant="outline"><Link href="/grants/how-it-works">How it works</Link></Button>
          <Button asChild variant="ghost"><Link href="/grants/applications">My applications</Link></Button>
        </div>
      </SectionCard>
    </div>
  )
}
