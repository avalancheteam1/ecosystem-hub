'use client'

import type { ReactNode } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'

/** The team of one project behind a quiet link in the hackathon hero; the content (registrations, invite form) comes from the server. */
export function TeamDialog({ name, label, ariaLabel, children }: { name: string; label: string; ariaLabel?: string; children: ReactNode }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button type="button" aria-label={ariaLabel} className="inline-flex min-h-11 cursor-pointer items-center text-fg-heading underline decoration-brand underline-offset-4">{label}</button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Team {name}</DialogTitle>
          <DialogDescription>The project you submit is your team.</DialogDescription>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  )
}
