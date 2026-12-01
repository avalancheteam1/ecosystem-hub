import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { BackLink } from '@/components/back-link'
import { PageHeader } from '@/components/layout/page-header'
import { requireUser } from '@/lib/guards'
import { GrantApplicationForm } from '../../_components/application-form'
import { WithdrawGrantButton } from '../../_components/case-actions'
import { GrantCaseDetails, GrantDecisionHistory } from '../../_components/grant-case'
import { GrantStatusPill } from '../../_components/grant-status'
import { getApplicantGrant, type GrantCase } from '../../_lib/queries'
import { canEditGrant, canWithdrawGrant } from '../../_lib/rules'

export const metadata: Metadata = { title: 'Grant application', robots: { index: false } }

function nextStep(grant: GrantCase) {
  switch (grant.status) {
    case 'DRAFT': return 'Complete the required fields and submit your application when it is ready.'
    case 'SUBMITTED': return 'Your application is with the Grants team. No action is needed while they review it.'
    case 'CHANGES_REQUESTED': return 'Read the reviewer’s note, update the application, and submit it again.'
    case 'REJECTED': return 'The Grants team did not approve this application. See their note below.'
    case 'WITHDRAWN': return 'You withdrew this application. It is no longer in review.'
    case 'APPROVED': {
      if (grant.milestones.every((milestone) => milestone.status === 'VERIFIED')) return 'The Grants team has verified all your milestones.'
      if (grant.milestones.some((milestone) => milestone.status === 'PENDING' || milestone.status === 'RETURNED')) return 'Submit evidence as you finish each milestone. Check for reviewer notes on any returned evidence.'
      return 'The Grants team is reviewing your milestone evidence. No action is needed right now.'
    }
  }
}

export default async function ApplicantGrantPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser()
  const { id } = await params
  const grant = await getApplicantGrant(user.id, id)
  if (!grant) notFound()

  return (
    <div className="container-page py-10 sm:py-16">
      <BackLink href="/grants/applications">My applications</BackLink>
      <PageHeader title={grant.projectName} description={nextStep(grant)}>
        <span className="inline-flex items-center"><GrantStatusPill status={grant.status} /></span>
        {canWithdrawGrant(grant.status) && <WithdrawGrantButton id={grant.id} />}
      </PageHeader>
      <div className="max-w-3xl space-y-5">
        <Link href={`/projects/${grant.projectSlug}`} className="inline-flex min-h-11 items-center text-sm underline underline-offset-4">Open Hub project</Link>
        <GrantDecisionHistory grant={grant} />
        {canEditGrant(grant.status) ? (
          <GrantApplicationForm projects={[]} application={{
            id: grant.id,
            projectId: grant.projectId,
            answers: grant.answers,
            milestones: grant.milestones.map(({ title, description }) => ({ title, description })),
            resubmit: grant.status === 'CHANGES_REQUESTED',
          }} />
        ) : <GrantCaseDetails grant={grant} canAct />}
      </div>
    </div>
  )
}
