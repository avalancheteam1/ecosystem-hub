import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { Layers } from 'lucide-react'
import { SectionHeading } from '@/components/section-heading'
import { StatusPill } from '@/components/status-pill'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { canonical } from '@/lib/metadata'

export const metadata: Metadata = {
  title: 'Grants',
  description: 'Funding for your next milestone on Avalanche.',
  ...canonical('/grants'),
}

const steps = [
  ['Prepare your Hub project', 'Choose a project you own or can edit and have a working demo link ready.'],
  ['Propose your milestones', 'Explain why your project is a good fit for a Mini Grant, how much funding you are requesting, and what you plan to deliver.'],
  ['Check your application', 'Open Your applications from the account menu to follow the review and see any next steps. Your submission uses a saved version of your project, so later project edits do not change it.'],
  ['Show what you delivered', 'If your application is approved, submit a link to the completed work for each milestone. Reviewers verify each milestone separately and can ask you for updated evidence.'],
]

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
      <section id="how-it-works" aria-labelledby="how-grants-work-heading" className="mt-12 scroll-mt-24">
        <SectionHeading id="how-grants-work-heading" title="How it works">Mini Grant applications are open year-round.</SectionHeading>
        <ol className="max-w-3xl list-decimal space-y-6 pl-6">
          {steps.map(([title, detail]) => (
            <li key={title} className="pl-2">
              <h3 className="text-lg">{title}</h3>
              <p className="mt-1 text-fg-muted">{detail}</p>
            </li>
          ))}
        </ol>
        <Button asChild className="mt-8"><Link href="/grants/mini-grants/apply">Apply for a Mini Grant</Link></Button>
      </section>
    </>
  )
}
