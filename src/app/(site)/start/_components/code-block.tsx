import { CopyButton } from '@/components/copy-button'
import { cn } from '@/lib/utils'

/** Terminal-style code with a copy button. Multi-line code keeps its lines and scrolls sideways; a one-line value wraps only where it must. */
export function CodeBlock({ value, label, className }: { value: string; label: string; className?: string }) {
  const multiline = value.includes('\n')
  return (
    <div className={cn('flex items-start gap-2 rounded-lg border border-line bg-surface-1 py-2 pr-2 pl-4', className)}>
      <pre className={cn('min-w-0 flex-1 py-1.5 font-mono text-sm leading-relaxed text-fg-body', multiline ? 'overflow-x-auto whitespace-pre' : 'whitespace-pre-wrap [overflow-wrap:anywhere]')}><code>{value}</code></pre>
      <CopyButton value={value} label={`Copy ${label}`} className="size-11 shrink-0 sm:size-8" />
    </div>
  )
}
