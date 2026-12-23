import { InviteForm } from '@/app/(app)/projects/_components/invite-form'
import { StatusPill } from '@/components/status-pill'
import { teamRegistrationLabel } from '../../_lib/hackathons/submissions'

/** The team of a project and each member's registration for this hackathon. `inviteProjectId` (owner only) adds the invite form. */
export function TeamRegistration({
  team, registrations, pendingInvites, inviteProjectId,
}: {
  team: { userId: string; name: string }[]
  registrations: ReadonlyMap<string, string>
  pendingInvites: { id: string; email: string }[]
  inviteProjectId?: string
}) {
  return (
    <section aria-label="Team registration">
      <h3 className="text-sm text-fg-heading">Team registration</h3>
      <ul className="mt-3 space-y-2 text-sm text-fg-body">
        {team.map((member) => {
          const status = registrations.get(member.userId)
          return (
            <li key={member.userId} className="flex items-start justify-between gap-3">
              <span className="min-w-0 break-words">{member.name}</span>
              <StatusPill tone={status === 'active' ? 'success' : status === 'rejected' ? 'danger' : 'warning'} className="shrink-0">{teamRegistrationLabel({ joined: true, status })}</StatusPill>
            </li>
          )
        })}
        {pendingInvites.map((invite) => (
          <li key={invite.id}>
            <span className="break-all">{invite.email}</span>
            <span className="block text-xs text-fg-muted">Invited. {teamRegistrationLabel({ joined: false })}.</span>
          </li>
        ))}
      </ul>
      {inviteProjectId && (
        <div className="mt-4 border-t border-line pt-4">
          <p className="mb-2 text-xs text-fg-muted">Invite a teammate - they accept by email and register for the hackathon themselves.</p>
          <InviteForm projectId={inviteProjectId} />
        </div>
      )}
    </section>
  )
}
