'use client'

import { useState } from 'react'
import { ArrowDown, ArrowRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

type SetupStep = { id: string; title: string; body: string; action: React.ReactNode }

/** The first steps as a list (left) and the picked step with its action (right); "Next" walks on.
 *  `next` is the step after them, a section further down: listed as a link that scrolls there. */
export function SetupSteps({ steps, next }: { steps: SetupStep[]; next: { href: string; title: string } }) {
  const [i, setI] = useState(0)
  const step = steps[i]
  return (
    <div className="grid overflow-hidden rounded-xl border border-line bg-surface-2 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <div role="group" aria-label="Setup steps" className="divide-y divide-line border-b border-line lg:border-r lg:border-b-0">
        {steps.map((s, n) => (
          <button
            key={s.id}
            type="button"
            aria-pressed={n === i}
            aria-controls="setup-step"
            onClick={() => setI(n)}
            className={cn(
              'flex min-h-16 w-full items-center gap-4 border-l-2 px-5 py-4 text-left transition-colors sm:px-6',
              n === i ? 'border-l-brand bg-surface-hover text-fg-heading' : 'border-l-transparent text-fg-muted hover:text-fg-heading',
            )}
          >
            <span className={cn('font-mono text-sm tabular-nums', n === i ? 'text-brand' : 'text-fg-faint')}>{String(n + 1).padStart(2, '0')}</span>
            <span className="text-lg">{s.title}</span>
          </button>
        ))}
        <a href={next.href} className="flex min-h-16 w-full items-center gap-4 border-l-2 border-l-transparent px-5 py-4 text-fg-muted transition-colors hover:text-fg-heading sm:px-6">
          <span className="font-mono text-sm text-fg-faint tabular-nums">{String(steps.length + 1).padStart(2, '0')}</span>
          <span className="text-lg">{next.title}</span>
          <ArrowDown className="ml-auto size-4 shrink-0" aria-hidden />
        </a>
      </div>
      <div id="setup-step" className="flex flex-col p-6 sm:p-8">
        <p className="meta">Step {i + 1} of {steps.length + 1}</p>
        <h3 className="mt-2 text-2xl">{step.title}</h3>
        <p className="mt-3 max-w-[52ch] text-fg-muted">{step.body}</p>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          {step.action}
          {/* both branches are a <button>, so focus stays on it when the last step swaps in */}
          {i < steps.length - 1
            ? <Button type="button" variant="ghost" onClick={() => setI(i + 1)}>Next: {steps[i + 1].title} <ArrowRight aria-hidden /></Button>
            : <Button type="button" variant="ghost" onClick={() => { location.hash = next.href }}>Next: {next.title} <ArrowDown aria-hidden /></Button>}
        </div>
      </div>
    </div>
  )
}
