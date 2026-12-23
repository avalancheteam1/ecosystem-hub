'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'

/**
 * A dialog wrapping one form. `onSubmit` returns true to close (e.g. when the
 * action succeeded). Reuse this instead of hand-rolling Dialog + form.
 */
export function FormDialog({
  trigger,
  title,
  titleClassName,
  description,
  submitLabel,
  pending,
  onSubmit,
  onOpenChange,
  children,
  wide,
  destructive,
  showCancel,
}: {
  trigger: React.ReactNode
  title: string
  titleClassName?: string
  description?: string
  submitLabel: string
  pending?: boolean
  onSubmit: () => Promise<boolean> | boolean | void
  onOpenChange?: (open: boolean) => void
  children: React.ReactNode
  wide?: boolean
  destructive?: boolean
  showCancel?: boolean
}) {
  const [open, setOpen] = useState(false)
  const change = (o: boolean) => {
    setOpen(o)
    onOpenChange?.(o)
  }
  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className={`max-h-[90dvh] overflow-y-auto ${wide ? 'sm:max-w-4xl' : 'sm:max-w-lg'}`}>
        <DialogHeader>
          <DialogTitle className={titleClassName}>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <form
          id={`form-${title}`}
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault()
            // The dialog is portalled, but React still bubbles its submit to a form it sits in (e.g. "New milestone"
            // inside the grant application): that form must not submit too.
            e.stopPropagation()
            if ((await onSubmit()) !== false) change(false)
          }}
        >
          {children}
        </form>
        <DialogFooter>
          {showCancel && <DialogClose asChild><Button type="button" variant="outline" className="min-h-11" disabled={pending}>Cancel</Button></DialogClose>}
          <Button type="submit" form={`form-${title}`} disabled={pending} variant={destructive ? 'destructive' : 'default'} className={destructive ? 'min-h-11 bg-destructive text-white hover:bg-destructive dark:bg-destructive dark:hover:bg-destructive' : undefined}>{submitLabel}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
