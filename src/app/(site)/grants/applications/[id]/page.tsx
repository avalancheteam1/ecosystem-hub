import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { BackLink } from '@/components/back-link'
import { PageHeader } from '@/components/layout/page-header'
import { ProjectVersionView } from '@/components/project-version-view'
import { SectionCard } from '@/components/section-card'
import { requireUser } from '@/lib/guards'
import { GrantApplicationForm } from '../../_components/application-form'
import { WithdrawGrantButton } from '../../_components/case-actions'
import { GrantCaseDetails, GrantDecisionHistory } from '../../_components/grant-case'
import { GrantStatusPill } from '../../_components/grant-status'
import { getSubmittedGrantProject } from '../../_lib/applicant-queries'
import { getApplicantGrant, type GrantCase } from '../../_lib/queries'
import { canEditGrant, canWithdrawGrant } from '../../_lib/rules'

export const metadata: Metadata = { title: 'Grant application', robots: { index: false } }

function nextStep(grant: GrantCase) {
  switch (grant.status) {
    case 'DRAFT': return 'Complete the required fields and submit your application when it is ready.'
    case 'SUBMITTED': return 'Your application is with the Grants team. No action is needed while they review it.'
    case 'CHANGES_REQUESTED': return 'Read the reviewer’s note, update the application, and submit it again.'
    case 'REJECTED': return 'The Grants team did not approve this application. See their note below.'
    case 'WITHDRAWN': return 'This application is no longer in review. You can save private edits and resubmit it when you are ready.'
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
  const submittedProject = grant.decisions.length && grant.projectVersionId
    ? await getSubmittedGrantProject(grant.projectId, grant.projectVersionId)
    : null

  return (
    <div>
      <BackLink href="/grants/applications">Back to applications</BackLink>
      <PageHeader as="h2" title={grant.projectName}>
        <Link href={`/projects/${grant.projectSlug}`} className="inline-flex min-h-11 items-center text-sm underline underline-offset-4">My project</Link>
      </PageHeader>
      <SectionCard className="mb-5" title="Application status" actions={canWithdrawGrant(grant.status) && <WithdrawGrantButton id={grant.id} />}>
        <GrantStatusPill status={grant.status} />
        <p className="mt-3 text-fg-muted">{nextStep(grant)}</p>
      </SectionCard>
      <div className="mb-5 max-w-3xl space-y-5 empty:hidden">
        <GrantDecisionHistory grant={grant} />
        {submittedProject && (
          <SectionCard title="Submitted Hub project" description={`Version ${submittedProject.number}. Later project edits are not shown here.`}>
            <ProjectVersionView version={submittedProject} />
          </SectionCard>
        )}
      </div>
      {canEditGrant(grant.status) ? (
        <GrantApplicationForm projects={[]} application={{
          id: grant.id,
          projectId: grant.projectId,
          answers: grant.answers,
          milestones: grant.milestones.map(({ title, description }) => ({ title, description })),
          resubmit: grant.status === 'CHANGES_REQUESTED' || grant.status === 'WITHDRAWN',
        }} />
      ) : <div className="max-w-3xl"><GrantCaseDetails grant={grant} canAct /></div>}
    </div>
  )
}
