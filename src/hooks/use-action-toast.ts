'use client'

import { useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { confirmEmails } from '@/components/email-confirm-dialog'
import { reloadIfStale } from '@/components/layout/stale-deploy-reload'
import type { EmailConfirmation } from '@/lib/action-error'
import { captureClientError } from '@/lib/monitoring-client'

type Result<T> = { ok: true; data?: T } | { ok: false; error: string; confirmEmails?: EmailConfirmation }

/** Run a server action with pending state, toast the outcome, refresh server data on success. */
export function useActionToast() {
  const router = useRouter()
  const [pending, start] = useTransition()
  /**
   * Resolves true on success (FormDialog closes only then). An action that sends emails gets `emailsConfirmed` from
   * `fn`'s argument: set on the second call, after the person confirmed the recipients.
   */
  const run = <T,>(fn: (emailsConfirmed?: string) => Promise<Result<T>>, success: string | ((data: T) => string), onOk?: () => void) =>
    new Promise<boolean>((resolve) =>
      start(async () => {
        let res: Result<T>
        try {
          res = await fn()
          // Asked again if the recipients changed meanwhile.
          while (!res.ok && res.confirmEmails) {
            if (!(await confirmEmails(res.confirmEmails))) return resolve(false)
            res = await fn(res.confirmEmails.token)
          }
        } catch (err) {
          // A dropped connection must not reach the error boundary: it replaces the page and the form is gone.
          if (!reloadIfStale(err)) {
            toast.error('Couldn’t reach the server - check your connection and try again.')
            captureClientError(err as Error) // the form survives now, but we still want to see how often this happens
          }
          return resolve(false)
        }
        if (!res.ok) {
          toast.error(res.error)
          return resolve(false)
        }
        toast.success(typeof success === 'string' ? success : success(res.data as T))
        onOk?.()
        router.refresh()
        resolve(true)
      }),
    )
  return { pending, run }
}
