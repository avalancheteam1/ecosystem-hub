import type { Metadata } from 'next'
import Link from 'next/link'
import { DataTable } from '@/components/data-table'
import { Button } from '@/components/ui/button'
import { requireUser } from '@/lib/guards'
import { GrantStatusPill } from '../../_components/grant-status'
import { grantSubmissionRequirements } from '../../_lib/rules'
import { listApplicantGrants } from '../../_lib/queries'

export const metadata: Metadata = { title: 'Your Mini Grant applications', robots: { index: false } }

export default async function ApplicantGrantList() {
  const user = await requireUser()
  const grants = await listApplicantGrants(user.id)

  return (
    <section aria-labelledby="your-applications-heading">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 id="your-applications-heading" className="text-3xl tracking-tight">Your Mini Grant applications</h2>
          <p className="mt-2 text-fg-muted">Resume a draft, check a decision, or follow the deliveries of an approved milestone.</p>
          <p className="mt-2 max-w-2xl text-sm text-fg-muted">{grantSubmissionRequirements}</p>
        </div>
        <Button asChild><Link href="/grants/mini-grants/apply">New application</Link></Button>
      </div>
      <DataTable
        id="my-grant-applications"
        noun={['application', 'applications']}
        empty="You haven't started a Mini Grant application yet."
        columns={[
          { key: 'project', label: 'Project', hideable: false },
          { key: 'status', label: 'Status' },
          { key: 'updated', label: 'Last updated' },
        ]}
        rows={grants.map((grant) => ({
          id: grant.id,
          label: grant.projectName,
          cells: {
            project: <Link href={`/grants/applications/${grant.id}`} className="text-fg-heading hover:underline">{grant.projectName}</Link>,
            status: <GrantStatusPill status={grant.status} />,
            updated: grant.updatedAt.toISOString().slice(0, 10),
          },
        }))}
      />
    </section>
  )
}
