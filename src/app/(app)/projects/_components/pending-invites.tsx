'use client'

import Link from 'next/link'
import { useState } from 'react'
import { SectionCard } from '@/components/section-card'
import { StatusPill } from '@/components/status-pill'
import { Button } from '@/components/ui/button'
import { useActionToast } from '@/hooks/use-action-toast'
import { acceptInviteById } from '../_lib/actions'
import { PROJECT_ROLES, type ProjectRole } from '../_lib/rules'
import { acceptOrganizationInviteById } from '../organizations/_lib/actions'

type Invite = { id: string; role: string; project: { currentVersion: { name: string } | null } }
type OrganizationInvite = { id: string; organizationName: string; projectName: string; projectRole?: string }
const roleLabel = (role: string) => PROJECT_ROLES[role as ProjectRole]?.label ?? role

/** Open invites to my email, accepted in place (the emailed link keeps working too). */
export function PendingInvites({ invites, organizationInvites }: { invites: Invite[]; organizationInvites: OrganizationInvite[] }) {
  const { pending, run } = useActionToast()
  const [accepted, setAccepted] = useState<{ name: string; organizationId?: string; projectSlug: string | null; role?: string } | null>(null)
  const [acceptedIds, setAcceptedIds] = useState<string[]>([])
  if (!invites.length && !organizationInvites.length && !accepted) return null
  return (
    <SectionCard title="Invitations">
      {accepted && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line p-3">
          <p>{accepted.name} <StatusPill tone="success">{accepted.role ? roleLabel(accepted.role) : 'Member'}</StatusPill></p>
          <div className="flex flex-wrap gap-2">
            {accepted.organizationId && <Button asChild size="sm" variant="outline" className="min-h-11"><Link href={`/projects/organizations/${accepted.organizationId}`}>Open organization</Link></Button>}
            {accepted.projectSlug && <Button asChild size="sm" className="min-h-11"><Link href={`/projects/${accepted.projectSlug}`}>Open project</Link></Button>}
          </div>
        </div>
      )}
      <ul className="divide-y divide-line">
        {organizationInvites.filter((invite) => !acceptedIds.includes(invite.id)).map((invite) => (
          <li key={invite.id} className="flex min-h-12 flex-wrap items-center justify-between gap-3 py-2">
            <div className="min-w-0 break-words">
              <p>{invite.organizationName} <StatusPill>Organization</StatusPill></p>
              <p className="text-sm text-fg-muted">Join as Member · {invite.projectRole ? `Keep ${roleLabel(invite.projectRole)} access to ${invite.projectName}` : `View ${invite.projectName} as Reader`}</p>
            </div>
            <Button size="sm" className="min-h-11" disabled={pending} onClick={() => run(async () => {
              const result = await acceptOrganizationInviteById({ inviteId: invite.id })
              if (result.ok) {
                setAccepted({ ...result.data, name: invite.organizationName })
                setAcceptedIds((ids) => [...ids, invite.id])
              }
              return result
            }, 'You joined the organization')}>Accept invite</Button>
          </li>
        ))}
        {invites.filter((invite) => !acceptedIds.includes(invite.id)).map((i) => (
          <li key={i.id} className="flex min-h-12 flex-wrap items-center justify-between gap-3 py-2">
            <div className="min-w-0 break-words">
              <p>{i.project.currentVersion?.name ?? 'A project'} <StatusPill>Project</StatusPill></p>
              <p className="text-sm text-fg-muted">Invited as {roleLabel(i.role)}</p>
            </div>
            <Button size="sm" variant="outline" className="min-h-11" disabled={pending} onClick={() => run(async () => {
              const result = await acceptInviteById({ inviteId: i.id })
              if (result.ok) {
                setAccepted({ name: i.project.currentVersion?.name ?? 'Project', projectSlug: result.data.slug, role: result.data.role })
                setAcceptedIds((ids) => [...ids, i.id])
              }
              return result
            }, 'Project invitation accepted')}>Accept invite</Button>
          </li>
        ))}
      </ul>
    </SectionCard>
  )
}
