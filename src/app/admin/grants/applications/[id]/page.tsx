import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { GrantCaseDetails, GrantDecisionHistory } from '@/app/(site)/grants/_components/grant-case'
import { GrantStatusPill } from '@/app/(site)/grants/_components/grant-status'
import { getReviewGrant } from '@/app/(site)/grants/_lib/queries'
import { BackLink } from '@/components/back-link'
import { PageHeader } from '@/components/layout/page-header'
import { requirePermission } from '@/lib/guards'
import { fromParam } from '@/lib/params'

export const metadata: Metadata = { title: 'Review grant application' }

export default async function StaffGrantPage({ params, searchParams }: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ from?: string | string[] }>
}) {
  const reviewer = await requirePermission('grants.review')
  const [{ id }, { from }] = await Promise.all([params, searchParams])
  const grant = await getReviewGrant(id)
  if (!grant) notFound()
  const canAct = grant.applicantId !== reviewer.id

  return (
    <>
      <BackLink href={'/admin/grants' + fromParam(from)}>Grant applications</BackLink>
      <PageHeader title={grant.projectName} description={`Mini Grant application from ${grant.applicantName}`}>
        <GrantStatusPill status={grant.status} />
      </PageHeader>
      <div className="max-w-3xl space-y-5">
        {!canAct && <p className="text-fg-muted">You cannot review your own application.</p>}
        <GrantDecisionHistory grant={grant} />
        <GrantCaseDetails grant={grant} staff canAct={canAct} />
      </div>
    </>
  )
}
