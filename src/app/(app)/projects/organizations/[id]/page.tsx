import type { Metadata } from 'next'
import Link from 'next/link'
import { BackLink } from '@/components/back-link'
import { PageHeader } from '@/components/layout/page-header'
import { SectionCard } from '@/components/section-card'
import { StatusPill } from '@/components/status-pill'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { denyAccess, denyContext, requireUser } from '@/lib/guards'
import { initials } from '@/lib/utils'
import { PROJECT_ROLES } from '../../_lib/rules'
import { OrganizationInvites } from '../_components/organization-invites'
import { RemoveOrganizationMember } from '../_components/remove-organization-member'
import { getOrganizationForMember } from '../_lib/queries'

export const metadata: Metadata = { title: 'Organization', robots: { index: false } }

export default async function ProjectOrganizationPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser()
  const { id } = await params
  const organization = await getOrganizationForMember(id, user.id)
  if (!organization) denyAccess(user, await denyContext())
  const { project } = organization
  return (
    <>
      <BackLink href="/projects">Your projects</BackLink>
      <div className="min-w-0 [overflow-wrap:anywhere]">
        <PageHeader title={organization.name}>
          <Badge variant="secondary">{organization.isAdmin ? 'Admin' : 'Member'}</Badge>
        </PageHeader>
      </div>
      <div className="grid max-w-3xl gap-6">
        {project && (
          <SectionCard title="Linked project">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-fg-heading">{project.name}</span>
              <div className="flex flex-wrap items-center gap-3">
                <Badge variant="secondary">{PROJECT_ROLES[project.role as keyof typeof PROJECT_ROLES]?.label ?? project.role}</Badge>
                <Button asChild variant="outline" className="min-h-11"><Link href={`/projects/${project.slug}`}>Open project</Link></Button>
              </div>
            </div>
          </SectionCard>
        )}
        {!project && (
          <SectionCard title="Linked project">
            <StatusPill>{organization.projectArchived ? 'Project archived' : 'Project access unavailable'}</StatusPill>
          </SectionCard>
        )}
        <SectionCard title="Members" className="space-y-5">
          <ul className="space-y-3">
            {organization.members.map((member) => (
              <li key={member.userId} className="flex flex-wrap items-center gap-3">
                <Avatar className="size-9">
                  {member.user.image && <AvatarImage src={member.user.image} alt="" />}
                  <AvatarFallback className="bg-surface-hover text-xs">{initials(member.user.name)}</AvatarFallback>
                </Avatar>
                <span className="min-w-0 flex-1 break-words text-sm text-fg-heading">{member.user.name}{member.userId === user.id && <span className="text-fg-faint"> (you)</span>}</span>
                <Badge variant="secondary">{member.role === 'admin' ? 'Admin' : 'Member'}</Badge>
                {member.role !== 'admin' && (organization.isAdmin || member.userId === user.id) && (
                  <RemoveOrganizationMember organizationId={id} userId={member.userId} name={member.user.name} leaving={member.userId === user.id} losesReaderAccess={member.losesReaderAccess} />
                )}
              </li>
            ))}
          </ul>
          {organization.isAdmin && organization.invitesPaused && !organization.projectArchived && <p className="text-sm text-fg-muted">Invitations are paused. The project owner can enable them from Team.</p>}
          {organization.isAdmin && <OrganizationInvites organizationId={id} canInvite={project !== null && !organization.invitesPaused} invites={organization.invites} />}
        </SectionCard>
      </div>
    </>
  )
}
