'use client'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { NativeSelect } from '@/components/ui/native-select'
import { useActionToast } from '@/hooks/use-action-toast'
import { EMAIL_MODE_LABELS, EMAIL_MODES, type EmailMode } from '@/lib/email-modes'
import { setEmailMode } from '../_lib/actions'

export function EmailModeSelect({ kind, label, mode }: { kind: string; label: string; mode: EmailMode }) {
  const { pending, run } = useActionToast()
  return (
    <NativeSelect aria-label={`Mode for ${label}`} value={mode} disabled={pending} className="w-40"
      onChange={(e) => { const next = e.target.value as EmailMode; void run(() => setEmailMode({ kind, mode: next }), `${label}: ${EMAIL_MODE_LABELS[next]}`) }}>
      {EMAIL_MODES.map((m) => <option key={m} value={m}>{EMAIL_MODE_LABELS[m]}</option>)}
    </NativeSelect>
  )
}

/** The real template with made-up data. The sandbox blocks scripts and links. */
export function EmailPreview({ label, subject, html }: { label: string; subject: string; html: string }) {
  return (
    <Dialog>
      <DialogTrigger asChild><Button type="button" variant="outline" className="h-11">Preview<span className="sr-only"> {label}</span></Button></DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{label}</DialogTitle>
          <DialogDescription className="wrap-anywhere">Subject: {subject}</DialogDescription>
        </DialogHeader>
        <iframe title={`Preview of ${label}`} sandbox="" srcDoc={html} className="h-[60dvh] w-full rounded-lg border border-line bg-white" />
      </DialogContent>
    </Dialog>
  )
}
