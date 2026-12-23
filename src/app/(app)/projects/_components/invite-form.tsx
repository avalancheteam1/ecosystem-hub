'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { useActionToast } from '@/hooks/use-action-toast'
import { inviteMember } from '../_lib/actions'
import { ASSIGNABLE_ROLES, PROJECT_ROLES } from '../_lib/rules'

export type Assignable = (typeof ASSIGNABLE_ROLES)[number]

export function RoleSelect({ value, onChange, disabled, label }: { value: string; onChange: (r: Assignable) => void; disabled?: boolean; label: string }) {
  return (
    <NativeSelect aria-label={label} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value as Assignable)} className="w-auto shrink-0">
      {ASSIGNABLE_ROLES.map((r) => <option key={r} value={r}>{PROJECT_ROLES[r].label}</option>)}
    </NativeSelect>
  )
}

/**
 * Owner-only: invite someone by email. Without `withRole` the invite is for a writer, i.e. a hackathon teammate.
 * No <form> on purpose: it also sits inside the hackathon submission form, and forms can't nest. Enter in the field
 * invites (and must not submit the outer form); the email is validated by the action.
 */
export function InviteForm({ projectId, withRole }: { projectId: string; withRole?: boolean }) {
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<Assignable>('writer')
  const { pending, run } = useActionToast()
  const invite = () => {
    if (pending || !email.trim()) return
    run((emailsConfirmed) => inviteMember({ projectId, email, role, emailsConfirmed }), ({ emailed }) => emailed ? `Invite sent to ${email}` : `Invited ${email} - no email sent, they can accept on their dashboard`, () => setEmail(''))
  }
  return (
    <div role="group" aria-label="Invite a teammate" className="flex flex-wrap gap-2">
      <Input type="email" placeholder="teammate@email.com" aria-label="Teammate email" value={email} onChange={(e) => setEmail(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); invite() } }} className="h-11 basis-full" />
      {withRole && <RoleSelect label="Role" value={role} onChange={setRole} />}
      <Button type="button" disabled={pending || !email.trim()} onClick={invite} className="h-11 flex-1">Invite</Button>
    </div>
  )
}
