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

function ProgramArtwork({ src, status, open = false }: { src: string; status: string; open?: boolean }) {
  return (
    <div className="relative aspect-[2/1] overflow-hidden bg-surface-1">
      <Image src={src} alt="" fill sizes="(min-width: 1280px) 605px, (min-width: 768px) 50vw, 100vw" className="object-cover" />
      <StatusPill className={`absolute top-3 left-3 bg-neutral-950 px-2.5 py-1 ${open ? 'text-green-300' : 'text-white'}`}>{status}</StatusPill>
    </div>
  )
}

function ProgramHeading({ title, cap }: { title: string; cap: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2 min-[384px]:gap-4">
      <h2 className="min-w-0 text-lg min-[384px]:text-xl lg:text-2xl">{title}</h2>
      <p className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap text-sm min-[384px]:text-base"><Layers className="hidden size-4 min-[384px]:block" aria-hidden /> Up to {cap}</p>
    </div>
  )
}

export default function GrantsPage() {
  return (
    <>
      <section id="grant-programs" aria-label="Grant programs" className="grid scroll-mt-24 gap-6 md:grid-cols-2">
        <Card className="overflow-hidden border-line bg-surface-2 pt-0">
          <ProgramArtwork src="/grants/mini.jpg" status="Open for applications" open />
          <CardContent className="px-4 lg:px-6">
            <ProgramHeading title="Mini Grants" cap="$10,000" />
            <p className="mt-6 max-w-prose text-fg-muted">For builders with a working project or prototype and a concrete Avalanche outcome. Apply anytime.</p>
            <div className="mt-6"><Button asChild><Link href="/grants/mini-grants/apply">Apply for a Mini Grant</Link></Button></div>
          </CardContent>
        </Card>
        <Card className="overflow-hidden border-line bg-surface-2 pt-0">
          <ProgramArtwork src="/grants/builder.jpg" status="Committee selected" />
          <CardContent className="px-4 lg:px-6">
            <ProgramHeading title="Accelerator Grants" cap="$30,000" />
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
      </section>
    </>
  )
}
