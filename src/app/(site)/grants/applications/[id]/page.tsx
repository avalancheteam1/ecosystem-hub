import type { Metadata } from 'next'
import Link from 'next/link'
import { PencilLine } from 'lucide-react'
import { notFound } from 'next/navigation'
import { BackLink } from '@/components/back-link'
import { PageHeader } from '@/components/layout/page-header'
import { ProjectVersionView } from '@/components/project-version-view'
import { SectionCard } from '@/components/section-card'
import { Button } from '@/components/ui/button'
import { requireUser } from '@/lib/guards'
import { GrantApplicationForm } from '../../_components/application-form'
import { UpdateGrantVersionButton, WithdrawGrantButton } from '../../_components/case-actions'
import { GrantCaseDetails, GrantDecisionHistory } from '../../_components/grant-case'
import { GrantImpactCase } from '../../_components/grant-impact'
import { GrantStatusPill } from '../../_components/grant-status'
import { getSubmittedGrantProject } from '../../_lib/applicant-queries'
import { getApplicantGrant, getGrantProjectMilestones, type GrantCase } from '../../_lib/queries'
import { canEditGrant, canReviewGrantMilestoneDelivery, canUpdateGrantVersion, canWithdrawGrant } from '../../_lib/rules'

export const metadata: Metadata = { title: 'Grant application', robots: { index: false } }

function nextStep(grant: GrantCase) {
  switch (grant.status) {
    case 'DRAFT': return 'Complete the required fields and submit your application when it is ready.'
    case 'SUBMITTED': return 'Your application is with the Grants team. No action is needed while they review it.'
    case 'CHANGES_REQUESTED': return 'Funding has not been approved. Read the reviewer’s note under Decisions, update your application to answer the questions or provide the requested details, then select Resubmit application.'
    case 'REJECTED': return 'The Grants team did not approve this application. See their note below.'
    case 'WITHDRAWN': return 'This application is no longer in review. You can save private edits and resubmit it when you are ready.'
    case 'APPROVED': {
      if (grant.milestones.filter((milestone) => canReviewGrantMilestoneDelivery(milestone.fundingRequested)).every((milestone) => milestone.state === 'VERIFIED')) return 'The Grants team has verified all your funded milestones.'
      if (grant.milestones.some((milestone) => canReviewGrantMilestoneDelivery(milestone.fundingRequested) && (milestone.state === 'PENDING' || milestone.state === 'RETURNED'))) return 'Mark each funded milestone done on your project with its delivery link as you finish it. Check for reviewer notes on any returned milestone.'
      return 'The Grants team is reviewing your delivery links. No action is needed right now.'
    }
  }
}

export default async function ApplicantGrantPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser()
  const { id } = await params
  const grant = await getApplicantGrant(user.id, id)
  if (!grant) notFound()
  // The project can still be sent with a newer version: by (re)submitting, or by updating a submission in review.
  // Editing and newer versions need the applicant on the team; a former member only follows the application.
  const projectOpen = grant.onTeam && grant.status !== 'APPROVED' && grant.status !== 'REJECTED'
  const changed = grant.onTeam && !!grant.currentVersion && grant.currentVersion.id !== grant.projectVersionId
  const [submittedProject, projectMilestones] = await Promise.all([
    grant.decisions.length && grant.projectVersionId ? getSubmittedGrantProject(grant.projectId, grant.projectVersionId) : null,
    canEditGrant(grant.status) && grant.onTeam ? getGrantProjectMilestones(grant.projectId) : [],
  ])

  const draftAmounts = grant.draftFunding === undefined
    ? undefined
    : new Map(grant.draftFunding.map(({ milestoneId, amount }) => [milestoneId, amount]))
  const funding = Object.fromEntries(grant.milestones.flatMap(({ projectMilestoneId, live, fundingRequested, requestedAmountCents }) => {
    if (!projectMilestoneId || !live) return []
    if (draftAmounts) return [[projectMilestoneId, draftAmounts.get(projectMilestoneId) ?? null]]
    return fundingRequested === null ? [] : [[projectMilestoneId, fundingRequested && requestedAmountCents !== null ? String(requestedAmountCents / 100) : null]]
  }))

  return (
    <div>
      <BackLink href="/grants/applications">Back to applications</BackLink>
      <PageHeader as="h2" title={grant.projectName}>
        {/* Edit, then come back here: the case page then offers to send the new version. */}
        {projectOpen && (
          <Button asChild>
            <Link href={`/projects/${grant.projectSlug}/edit?${new URLSearchParams({ next: `/grants/applications/${grant.id}` })}`}><PencilLine aria-hidden /> Edit project</Link>
          </Button>
        )}
        <Button asChild variant={projectOpen ? 'outline' : 'default'}>
          <Link href={`/projects/${grant.projectSlug}`}>View in Hub</Link>
        </Button>
      </PageHeader>
      <SectionCard className="mb-5">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h2 className="text-lg">Application status</h2>
            <GrantStatusPill status={grant.status} />
          </div>
          {canWithdrawGrant(grant.status) && <WithdrawGrantButton id={grant.id} />}
        </div>
        <p className="mt-3 text-fg-muted">{nextStep(grant)}</p>
        {grant.submittedVersionNumber && <p className="mt-2 text-sm text-fg-muted">Submitted with version {grant.submittedVersionNumber} of your project.</p>}
        {/* The project moved on since this submission: offer to send the newer version (only while in review). */}
        {grant.onTeam && canUpdateGrantVersion(grant.status) && !changed && (
          <p className="mt-2 text-sm text-fg-muted">To send a newer version, edit your project. You can then update this submission here.</p>
        )}
        {canUpdateGrantVersion(grant.status) && changed && grant.currentVersion && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning/40 bg-warning/10 p-3">
            <p className="text-sm text-fg-body">Your project changed since you submitted it. Send version {grant.currentVersion.number} so reviewers see the latest.</p>
            <UpdateGrantVersionButton id={grant.id} number={grant.currentVersion.number} />
          </div>
        )}
      </SectionCard>
      <div className="mb-5 space-y-5 empty:hidden">
        <GrantDecisionHistory grant={grant} />
        {submittedProject && (
          <SectionCard title="Submitted Hub project" description={`Version ${submittedProject.number}. Later project edits are not shown here.`}>
            <ProjectVersionView version={submittedProject} />
          </SectionCard>
        )}
      </div>
      {canEditGrant(grant.status) ? (
        // Keyed by the last save: a saved draft remounts with its rows linked to the project milestones it created.
        <GrantApplicationForm key={grant.updatedAt.toISOString()} projects={[{ id: grant.projectId, slug: grant.projectSlug, name: grant.projectName, milestones: projectMilestones }]} application={{
          id: grant.id,
          projectId: grant.projectId,
          answers: grant.answers,
          // Milestones deleted from the project since the last save drop out.
          milestones: grant.milestones.flatMap(({ projectMilestoneId, live }) => live && projectMilestoneId ? [projectMilestoneId] : []),
          funding,
          resubmit: grant.status === 'CHANGES_REQUESTED' || grant.status === 'WITHDRAWN',
          versionNumber: grant.currentVersion?.number,
        }} />
      ) : <div className="space-y-5">
        <GrantCaseDetails grant={grant} canAct />
        {grant.status === 'APPROVED' && <GrantImpactCase grantId={grant.id} scope={grant.answers.fundingUse} canWrite={grant.onTeam} />}
      </div>}
    </div>
  )
}
