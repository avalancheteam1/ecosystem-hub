import type { Metadata } from 'next'
import Link from 'next/link'
import { PageHeader } from '@/components/layout/page-header'
import { Button } from '@/components/ui/button'
import { canonical } from '@/lib/metadata'
import { DiscoveryNav } from '../_components/discovery-nav'

export const metadata: Metadata = {
  title: 'How grants work',
  description: 'What to prepare for a Mini Grant and what to expect after submitting.',
  ...canonical('/grants/how-it-works'),
}

const steps = [
  ['Prepare your Hub project', 'Choose a project you own or can edit and have a working demo link ready.'],
  ['Propose your milestones', 'Explain why your project is a good fit for a Mini Grant, how much funding you are requesting, and what you plan to deliver.'],
  ['Check your application', 'Open My applications to follow the review and see any next steps. Your submission uses a saved version of your project, so later project edits do not change it.'],
  ['Show what you delivered', 'If your application is approved, submit a link to the completed work for each milestone. Reviewers verify each milestone separately and can ask you for updated evidence.'],
]

export default function HowGrantsWorkPage() {
  return (
    <div className="container-page py-10 sm:py-16">
      <PageHeader title="How grants work" description="Mini Grant applications are open year-round." />
      <DiscoveryNav active="/grants/how-it-works" />
      <ol className="max-w-3xl list-decimal space-y-6 pl-6">
        {steps.map(([title, detail]) => (
          <li key={title} className="pl-2">
            <h2 className="text-lg">{title}</h2>
            <p className="mt-1 text-fg-muted">{detail}</p>
          </li>
        ))}
      </ol>
      <div className="mt-8 flex flex-wrap gap-3">
        <Button asChild><Link href="/grants/mini-grants/apply">Apply for a Mini Grant</Link></Button>
        <Button asChild variant="outline"><Link href="/grants/applications">My applications</Link></Button>
      </div>
    </div>
  )
}
