'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { ConfirmButton } from '@/components/confirm-button'
import { FormDialog } from '@/components/form-dialog'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useActionToast } from '@/hooks/use-action-toast'
import { initials } from '@/lib/utils'
import { enableOrganizationInvites, removeMember, revokeInvite, setMemberRole, transferOwnership } from '../_lib/actions'
import { PROJECT_ROLES, type ProjectRole } from '../_lib/rules'
import { InviteForm, RoleSelect } from './invite-form'

type Member = { userId: string; role: string; user: { name: string; email: string; image: string | null } }
type Invite = { id: string; email: string; role: string }
type LinkedOrganization = { invitesPaused: boolean; canTransfer: boolean }

const roleLabel = (r: string) => PROJECT_ROLES[r as ProjectRole]?.label ?? r

function OwnershipDialog({ projectId, member, organization }: { projectId: string; member: Member; organization: LinkedOrganization }) {
  const [includeOrganization, setIncludeOrganization] = useState(false)
  const { pending, run } = useActionToast()
  return (
    <FormDialog
      trigger={<Button type="button" size="sm" variant="ghost" className="min-h-11">Make owner</Button>}
      title={`Make ${member.user.name} the project owner?`}
      description="You’ll become a Writer. Pending organization invitations will close."
      submitLabel="Make owner"
      showCancel
      pending={pending}
      onOpenChange={(open) => { if (!open) setIncludeOrganization(false) }}
      onSubmit={() => run(() => transferOwnership({ projectId, userId: member.userId, transferOrganization: includeOrganization }), 'Ownership transferred')}
    >
      {organization.canTransfer && <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={includeOrganization} onChange={(event) => setIncludeOrganization(event.target.checked)} /> Also transfer organization administration</label>}
      <p className="rounded-lg border border-line p-3 text-sm text-fg-body">{includeOrganization ? `${member.user.name} will become the organization admin. You’ll become an organization member.` : 'Organization invitations will pause until the incoming project owner enables them from Team.'}</p>
    </FormDialog>
  )
}

export function TeamPanel({ projectId, members, invites, meId, organization }: { projectId: string; members: Member[]; invites: Invite[]; meId: string; organization?: LinkedOrganization }) {
  const router = useRouter()
  const { pending, run } = useActionToast()
  const iAmOwner = members.some((m) => m.userId === meId && m.role === 'owner')

  return (
    <div className="space-y-5">
      <ul className="space-y-3">
        {members.map((m) => (
          <li key={m.userId} className="flex flex-wrap items-center gap-x-3">
            <Avatar className="size-9">
              {m.user.image && <AvatarImage src={m.user.image} alt="" />}
              <AvatarFallback className="bg-surface-hover text-xs">{initials(m.user.name)}</AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm text-fg-heading">{m.user.name}{m.userId === meId && <span className="text-fg-faint"> (you)</span>}</p>
              <p className="truncate text-xs text-fg-muted">{m.user.email}</p>
            </div>
            {m.role === 'owner' || !iAmOwner ? (
              <Badge variant="secondary">{roleLabel(m.role)}</Badge>
            ) : (
              <RoleSelect label={`Role of ${m.user.name}`} value={m.role} disabled={pending} onChange={(r) => run(() => setMemberRole({ projectId, userId: m.userId, role: r }), `${m.user.name} is now ${PROJECT_ROLES[r].label.toLowerCase()}`)} />
            )}
            {iAmOwner && m.role !== 'owner' ? (
              <div className="flex basis-full pl-9">
                {organization ? <OwnershipDialog projectId={projectId} member={m} organization={organization} /> : <ConfirmButton destructive={false} disabled={pending} message={`Make ${m.user.name} the owner? You stay on the team.`} onConfirm={() => run(() => transferOwnership({ projectId, userId: m.userId }), 'Ownership transferred')}>Make owner</ConfirmButton>}
                <ConfirmButton disabled={pending} message={`Remove ${m.user.name}’s access to this project? Organization membership is managed separately.`} onConfirm={() => run(() => removeMember({ projectId, userId: m.userId }), 'Project access removed')}>Remove project access</ConfirmButton>
              </div>
            ) : m.userId === meId && m.role !== 'owner' ? (
              <div className="flex basis-full pl-9">
                <ConfirmButton disabled={pending} message="Leave this project? Organization membership is managed separately." onConfirm={() => run(() => removeMember({ projectId, userId: meId }), 'You left the project', () => router.push('/projects'))}>Leave project</ConfirmButton>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      {iAmOwner && organization?.invitesPaused && (
        <div className="space-y-2 border-t border-line pt-4">
          <p className="text-sm text-fg-muted">Organization invitations that grant project access are paused.</p>
          <ConfirmButton variant="outline" size="default" destructive={false} disabled={pending} message="Allow the linked organization admin to grant Reader access to this project through invitations?" onConfirm={() => run(() => enableOrganizationInvites({ projectId }), 'Organization invitations enabled')}>Enable organization invitations</ConfirmButton>
        </div>
      )}
      {iAmOwner && invites.length > 0 && (
        <ul className="space-y-2 border-t border-line pt-4">
          {invites.map((i) => (
            <li key={i.id} className="flex items-center justify-between gap-3 text-sm">
              <span className="truncate text-fg-muted">{i.email} <span className="text-fg-faint">- invited as {roleLabel(i.role).toLowerCase()}</span></span>
              <Button variant="ghost" size="sm" disabled={pending} onClick={() => run(() => revokeInvite({ inviteId: i.id }), 'Invite revoked')}>Revoke</Button>
            </li>
          ))}
        </ul>
      )}
      {iAmOwner && (
        <div className="border-t border-line pt-4"><InviteForm projectId={projectId} withRole /></div>
      )}
      <p className="text-xs text-fg-faint">Readers can view the project. Writers can also edit it and submit it to hackathons. The owner also manages the team.</p>
    </div>
  )
}
