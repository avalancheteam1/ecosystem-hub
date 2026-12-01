import type { Metadata } from 'next'
import Link from 'next/link'
import { DataTable } from '@/components/data-table'
import { PageHeader } from '@/components/layout/page-header'
import { Button } from '@/components/ui/button'
import { requireUser } from '@/lib/guards'
import { DiscoveryNav } from '../_components/discovery-nav'
import { GrantStatusPill } from '../_components/grant-status'
import { listApplicantGrants } from '../_lib/queries'

export const metadata: Metadata = { title: 'My grant applications', robots: { index: false } }

export default async function ApplicantGrantList() {
  const user = await requireUser()
  const grants = await listApplicantGrants(user.id)

  return (
    <div className="container-page py-10 sm:py-16">
      <PageHeader title="My applications" description="Resume a draft, check a decision, or submit evidence for an approved milestone.">
        <Button asChild><Link href="/grants/mini-grants/apply">New application</Link></Button>
      </PageHeader>
      <DiscoveryNav active="/grants/applications" />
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
    </div>
  )
}
