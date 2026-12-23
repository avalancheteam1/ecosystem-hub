'use client'

import { useRouter } from 'next/navigation'
import { ConfirmButton } from '@/components/confirm-button'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useActionToast } from '@/hooks/use-action-toast'
import { initials } from '@/lib/utils'
import { removeMember, revokeInvite, setMemberRole, transferOwnership } from '../_lib/actions'
import { PROJECT_ROLES, type ProjectRole } from '../_lib/rules'
import { InviteForm, RoleSelect } from './invite-form'

type Member = { userId: string; role: string; user: { name: string; email: string; image: string | null } }
type Invite = { id: string; email: string; role: string }

const roleLabel = (r: string) => PROJECT_ROLES[r as ProjectRole]?.label ?? r

export function TeamPanel({ projectId, members, invites, meId }: { projectId: string; members: Member[]; invites: Invite[]; meId: string }) {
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
                <ConfirmButton destructive={false} disabled={pending} message={`Make ${m.user.name} the owner? You stay on the team.`} onConfirm={() => run(() => transferOwnership({ projectId, userId: m.userId }), 'Ownership transferred')}>Make owner</ConfirmButton>
                <ConfirmButton disabled={pending} message={`Remove ${m.user.name} from the team?`} onConfirm={() => run(() => removeMember({ projectId, userId: m.userId }), 'Removed from the team')}>Remove</ConfirmButton>
              </div>
            ) : m.userId === meId && m.role !== 'owner' ? (
              <div className="flex basis-full pl-9">
                <ConfirmButton disabled={pending} message="Leave this project?" onConfirm={() => run(() => removeMember({ projectId, userId: meId }), 'You left the project', () => router.push('/projects'))}>Leave</ConfirmButton>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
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
