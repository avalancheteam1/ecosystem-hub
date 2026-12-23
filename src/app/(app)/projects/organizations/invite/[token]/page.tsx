import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { SectionCard } from '@/components/section-card'
import { requireUser } from '@/lib/guards'
import { AcceptOrganizationInvite } from '../../_components/accept-organization-invite'
import { getOrganizationInvitation } from '../../_lib/queries'

export const metadata: Metadata = { title: 'Organization invitation', robots: { index: false } }

export default async function OrganizationInvitationPage({ params }: { params: Promise<{ token: string }> }) {
  const user = await requireUser()
  const { token } = await params
  const invite = await getOrganizationInvitation(token, user.id)
  if (invite?.accepted) redirect(`/projects/organizations/${invite.organizationId}`)
  return (
    <SectionCard className="mx-auto max-w-lg space-y-4 sm:p-8">
      <h1 className="break-words text-2xl">{invite ? `Join ${invite.name}` : 'This invitation is unavailable'}</h1>
      {invite ? (
        <>
          <p className="text-fg-muted">{invite.isProjectMember ? `You’ll join the organization and keep your current access to ${invite.projectName}.` : `You’ll join the organization and get Reader access to ${invite.projectName}.`}</p>
          <AcceptOrganizationInvite token={token} />
        </>
      ) : <p className="text-fg-muted">Sign in with the verified email that received the invitation. If the link has expired or been revoked, ask the organization admin to send a new one.</p>}
    </SectionCard>
  )
}
