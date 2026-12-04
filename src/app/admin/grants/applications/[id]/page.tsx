import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { GrantCaseDetails, GrantDecisionHistory } from '@/app/(site)/grants/_components/grant-case'
import { GrantStatusPill } from '@/app/(site)/grants/_components/grant-status'
import { getNextReviewGrant, getReviewGrant } from '@/app/(site)/grants/_lib/queries'
import { grantReviewParams, grantUtcTime } from '@/app/(site)/grants/_lib/review'
import { BackLink } from '@/components/back-link'
import { PageHeader } from '@/components/layout/page-header'
import { Button } from '@/components/ui/button'
import { requirePermission } from '@/lib/guards'
import { fromParam, withFrom } from '@/lib/params'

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
  const backQuery = fromParam(from)
  const fromQuery = new URLSearchParams(backQuery)
  const context = grantReviewParams(Object.fromEntries(fromQuery))
  const latestDecision = grant.decisions[0]
  const next = canAct && grant.submittedAt && latestDecision?.outcome === grant.status
    ? await getNextReviewGrant({ id, submittedAt: grant.submittedAt, reviewerId: reviewer.id, ...context })
    : null
  const nextHref = next && withFrom(`/admin/grants/applications/${next.id}`, {
    status: context.status, q: context.q, page: context.page > 1 ? String(context.page) : undefined,
  })

  return (
    <>
      <BackLink href={'/admin/grants' + backQuery}>Grant applications</BackLink>
      <PageHeader title={grant.projectName} description={`Mini Grant application from ${grant.applicantName}`}>
        <GrantStatusPill status={grant.status} />
      </PageHeader>
      <div className="max-w-3xl space-y-5">
        {grant.submittedAt && <p className="text-sm text-fg-muted">Submitted <time dateTime={grant.submittedAt.toISOString()}>{grantUtcTime(grant.submittedAt)}</time></p>}
        {!canAct && <p className="text-fg-muted">You cannot review your own application.</p>}
        <GrantDecisionHistory grant={grant} decisionReviewers={grant.decisionReviewers} />
        <GrantCaseDetails grant={grant} staff canAct={canAct} />
        {nextHref && <Button asChild variant="secondary"><Link href={nextHref}>Review next</Link></Button>}
      </div>
    </>
  )
}
