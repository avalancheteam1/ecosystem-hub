'use client'

import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import type { EmailConfirmation } from '@/lib/action-error'

type Request = EmailConfirmation & { answer: (ok: boolean) => void }
let show: ((request: Request) => void) | null = null

/** Asks before emails go out; false when cancelled (or the dialog isn't mounted). Called by `useActionToast`. */
export const confirmEmails = (confirmation: EmailConfirmation) =>
  new Promise<boolean>((resolve) => (show ? show({ ...confirmation, answer: resolve }) : resolve(false)))

/** Mounted once in the root layout. */
export function EmailConfirmDialog() {
  const [request, setRequest] = useState<Request | null>(null)
  useEffect(() => {
    show = (next) => setRequest((open) => { open?.answer(false); return next })
    return () => { show = null }
  }, [])
  const answer = (ok: boolean) => {
    request?.answer(ok)
    setRequest(null)
  }
  const count = request?.recipients.length ?? 0
  const emails = `${count} ${count === 1 ? 'email' : 'emails'}`
  return (
    <Dialog open={!!request} onOpenChange={(open) => { if (!open) answer(false) }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Send {emails}?</DialogTitle>
          <DialogDescription>&ldquo;{request?.label}&rdquo; will be sent to the {count === 1 ? 'address' : 'addresses'} below. If you cancel, nothing is sent or changed.</DialogDescription>
        </DialogHeader>
        <ul tabIndex={0} aria-label="Recipients" className="max-h-60 overflow-y-auto rounded-lg border border-line p-3 text-sm text-fg-body">
          {request?.recipients.map((to, i) => <li key={i} className="py-0.5 wrap-anywhere">{to}</li>)}
        </ul>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => answer(false)}>Cancel</Button>
          <Button type="button" onClick={() => answer(true)}>Send {emails}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
