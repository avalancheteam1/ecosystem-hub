'use client'

import { useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { acceptInvite } from '../_lib/actions'
import { PROJECT_ROLES, type ProjectRole } from '../_lib/rules'

export function AcceptInvite({ token }: { token: string }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  return (
    <Button
      size="lg"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await acceptInvite({ token })
          if (!res.ok) return void toast.error(res.error)
          toast.success(`Project access · ${PROJECT_ROLES[res.data.role as ProjectRole]?.label ?? res.data.role}`)
          router.push(`/projects/${res.data.slug}`)
        })
      }
    >
      Join the team
    </Button>
  )
}
