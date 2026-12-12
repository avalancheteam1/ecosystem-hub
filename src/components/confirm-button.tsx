'use client'

import { Button } from '@/components/ui/button'

/** Action behind a native confirm; red unless `destructive={false}` (e.g. a handover that isn't a loss). */
export function ConfirmButton({ message, onConfirm, children, disabled, size = 'sm', title, destructive = true, variant = 'ghost' }: { message: string; onConfirm: () => void; children: React.ReactNode; disabled?: boolean; size?: 'sm' | 'default'; title?: string; destructive?: boolean; variant?: 'ghost' | 'outline' }) {
  return (
    <Button type="button" variant={variant} size={size} disabled={disabled} title={title} className={destructive ? 'text-destructive hover:text-destructive' : undefined} onClick={() => confirm(message) && onConfirm()}>
      {children}
    </Button>
  )
}
