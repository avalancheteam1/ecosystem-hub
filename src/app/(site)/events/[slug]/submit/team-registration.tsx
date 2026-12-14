import { StatusPill } from '@/components/status-pill'
import { teamRegistrationLabel } from '../../_lib/hackathons/submissions'

/** The team of the selected project and each member's registration for this hackathon. */
export function TeamRegistration({
  team, registrations, pendingInvites,
}: {
  team: { userId: string; name: string }[]
  registrations: ReadonlyMap<string, string>
  pendingInvites: { id: string; email: string }[]
}) {
  return (
    <section aria-labelledby="team-registration-heading">
      <h3 id="team-registration-heading" className="text-sm text-fg-heading">Team registration</h3>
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
    </section>
  )
}
