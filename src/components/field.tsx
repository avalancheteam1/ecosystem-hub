import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'

export function RequiredMark({ forPublication = false }: { forPublication?: boolean }) {
  return <><span aria-hidden className="text-destructive">*</span>{forPublication && <span className="sr-only"> (required to publish)</span>}</>
}

/** Label + control + hint, the standard form row. */
export function Field({ id, label, hint, hintClassName, required, requiredForPublication, children, className }: { id: string; label: string; hint?: string; hintClassName?: string; required?: boolean; requiredForPublication?: boolean; children: React.ReactNode; className?: string }) {
  return (
    <div className={`space-y-2 ${className ?? ''}`}>
      <Label htmlFor={id}>{label}{(required || requiredForPublication) && <RequiredMark forPublication={requiredForPublication} />}</Label>
      {children}
      {hint && <p className={cn("text-xs text-fg-faint", hintClassName)}>{hint}</p>}
    </div>
  )
}
