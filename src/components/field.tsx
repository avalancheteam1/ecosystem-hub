import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'

/** Label + control + hint, the standard form row. */
export function Field({ id, label, hint, hintClassName, required, children, className }: { id: string; label: string; hint?: string; hintClassName?: string; required?: boolean; children: React.ReactNode; className?: string }) {
  return (
    <div className={`space-y-2 ${className ?? ''}`}>
      <Label htmlFor={id}>{label}{required && <span aria-hidden className="text-destructive">*</span>}</Label>
      {children}
      {hint && <p className={cn("text-xs text-fg-faint", hintClassName)}>{hint}</p>}
    </div>
  )
}
