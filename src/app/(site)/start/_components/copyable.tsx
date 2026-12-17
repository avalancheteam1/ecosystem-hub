import { CopyButton } from '@/components/copy-button'

/** An inline value (address, RPC URL, chain ID) with a copy button; 44px tap target on phones. */
export function Copyable({ value, label }: { value: string; label: string }) {
  return (
    <span className="inline-flex max-w-full min-w-0 items-center gap-1 font-mono text-sm text-fg-heading">
      <span className="min-w-0 [overflow-wrap:anywhere]">{value}</span>
      <CopyButton value={value} label={`Copy ${label}`} className="size-11 shrink-0 lg:size-8" />
    </span>
  )
}
