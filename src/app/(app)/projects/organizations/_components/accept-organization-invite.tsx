'use client'

import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { useActionToast } from '@/hooks/use-action-toast'
import { acceptOrganizationInvite } from '../_lib/actions'

export function AcceptOrganizationInvite({ token }: { token: string }) {
  const router = useRouter()
  const { pending, run } = useActionToast()
  return (
    <Button className="min-h-11" disabled={pending} onClick={() => run(async () => {
      const result = await acceptOrganizationInvite({ token })
      if (result.ok) router.replace(`/projects/organizations/${result.data.organizationId}`)
      return result
    }, 'You joined the organization')}>Accept invite</Button>
  )
}
