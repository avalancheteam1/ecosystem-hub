'use client'

import { useState } from 'react'
import { Field } from '@/components/field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useActionToast } from '@/hooks/use-action-toast'
import { inviteOrganizationTeammate, revokeOrganizationInvite } from '../_lib/actions'

export function OrganizationInvites({ organizationId, canInvite, invites }: { organizationId: string; canInvite: boolean; invites: { id: string; email: string }[] }) {
  const [email, setEmail] = useState('')
  const { pending, run } = useActionToast()
  return (
    <>
      {canInvite && (
        <form className="flex flex-wrap items-end gap-3 border-t border-line pt-4" onSubmit={(event) => {
          event.preventDefault()
          void run((emailsConfirmed) => inviteOrganizationTeammate({ organizationId, email, emailsConfirmed }), 'Invitation created', () => setEmail(''))
        }}>
          <Field id="organization-invite-email" label="Teammate email" className="min-w-0 flex-1 basis-52">
            <Input id="organization-invite-email" type="email" className="h-11" autoComplete="off" required maxLength={320} value={email} onChange={(event) => setEmail(event.target.value)} />
          </Field>
          <Button type="submit" className="min-h-11" disabled={pending}>Invite teammate</Button>
          <p className="basis-full text-sm text-fg-muted">New teammates can also view the linked project.</p>
        </form>
      )}
      {invites.length > 0 && (
        <ul className="space-y-2 border-t border-line pt-3" aria-label="Pending invitations">
          {invites.map((invite) => (
            <li key={invite.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="min-w-0 break-all text-fg-muted">{invite.email} <span className="text-fg-faint">· Pending</span></span>
              <Button variant="ghost" className="min-h-11" aria-label={`Revoke invitation for ${invite.email}`} disabled={pending} onClick={() => run(() => revokeOrganizationInvite({ organizationId, inviteId: invite.id }), 'Invitation revoked')}>Revoke</Button>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
