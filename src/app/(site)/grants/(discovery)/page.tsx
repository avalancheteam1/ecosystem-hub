import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { ArrowUpRight, Layers } from 'lucide-react'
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
  ['Prepare your Hub project', 'Choose a project you own or can edit and have a working demo and short instructions ready.'],
  ['Propose your milestones', 'Set a measurable outcome, choose at least one milestone with work still to do, and split the request if you’re funding more than one.'],
  ['Check your application', 'Open Your Mini Grant applications from the account menu to follow the review and see any next steps. Your submission uses a saved version of your project, so later project edits do not change it.'],
  ['Show what you delivered', 'If your application is approved, set each funded milestone to Done on your project and add the delivery link. Reviewers verify each funded milestone separately and can ask for a newer link.'],
]

function ProgramArtwork({ src, status, open = false, action }: { src: string; status: string; open?: boolean; action?: ReactNode }) {
  return (
    <div className="relative aspect-[2/1] overflow-hidden bg-surface-1">
      <Image src={src} alt="" fill sizes="(min-width: 1280px) 605px, (min-width: 768px) 50vw, 100vw" className="object-cover" />
      <StatusPill className="absolute top-3 left-3 gap-1.5 border border-line bg-surface-0 px-2.5 py-1 text-fg-heading">
        {open && <span aria-hidden className="size-2 rounded-full bg-success" />}
        {status}
      </StatusPill>
      {action && <div className="absolute right-3 bottom-3 sm:right-4 sm:bottom-4">{action}</div>}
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
        {/* The whole card is the link; the pill only looks like a button (no link inside a link). */}
        <Link href="/grants/applications" aria-label="Apply for a Mini Grant" className="group block rounded-xl">
          <Card className="h-full overflow-hidden border-line bg-surface-2 pt-0 transition group-hover:-translate-y-0.5 group-hover:border-brand group-hover:shadow-glow">
            <ProgramArtwork
              src="/grants/mini.webp"
              status="Open for applications"
              open
              action={
                <Button asChild className="gap-3 rounded-full bg-black pr-1.5 pl-4 font-medium text-white shadow-lg group-hover:bg-black/80">
                  <span>
                    Apply for a Mini Grant
                    <span className="grid size-8 place-items-center rounded-full bg-primary text-primary-foreground">
                      <ArrowUpRight aria-hidden />
                    </span>
                  </span>
                </Button>
              }
            />
            <CardContent className="px-4 lg:px-6">
              <ProgramHeading title="Mini Grants" cap="$10,000" />
              <p className="mt-6 max-w-prose text-base leading-relaxed text-fg-body">Mini Grants help builders take a working Avalanche project or prototype to its next milestone. That could mean shipping a feature, improving a developer tool, or getting your first version into users’ hands. Apply anytime with a working demo and a clear plan for what the funding would help you deliver.</p>
            </CardContent>
          </Card>
        </Link>
        <Card className="overflow-hidden border-line bg-surface-2 pt-0">
          <ProgramArtwork src="/grants/builder.webp" status="Committee selected" />
          <CardContent className="px-4 lg:px-6">
            <ProgramHeading title="Accelerator Grants" cap="$30,000" />
            <p className="mt-6 max-w-prose text-base leading-relaxed text-fg-body">For startups and established projects building on Avalanche. A committee of Avalanche team members and community representatives nominates projects and votes on funding. There’s no public application, and strong projects can be fast-tracked without a Mini Grant.</p>
          </CardContent>
        </Card>
      </section>
      <section id="how-it-works" aria-labelledby="how-grants-work-heading" className="mt-12 scroll-mt-24">
        <SectionHeading id="how-grants-work-heading" title="How it works" />
        <ol role="list" className="grid list-none gap-6 md:grid-cols-2 lg:grid-cols-4">
          {steps.map(([title, detail], index) => (
            <li key={title} className="relative grid grid-cols-[auto_1fr] items-start gap-x-4 lg:block lg:not-last:after:absolute lg:not-last:after:inset-s-10 lg:not-last:after:-inset-e-6 lg:not-last:after:top-5 lg:not-last:after:border-t lg:not-last:after:border-line">
              <span aria-hidden="true" className="grid size-10 place-items-center rounded-full border border-line bg-surface-2 font-medium text-fg-heading">{index + 1}</span>
              <div className="lg:mt-4">
                <h3 className="text-lg">{title}</h3>
                <p className="mt-1 text-fg-muted">{detail}</p>
              </div>
            </li>
          ))}
        </ol>
        <p className="mt-8 text-sm text-fg-muted">Applying does not guarantee funding.</p>
      </section>
    </>
  )
}
