'use client'

import { useState, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { IMPACT_CHECKPOINTS, type ImpactDay } from '../_lib/impact'

export function ImpactTabs({ initialDay, panels }: {
  initialDay: ImpactDay
  panels: Record<ImpactDay, ReactNode>
}) {
  const [day, setDay] = useState(initialDay)
  return <>
    <nav aria-label="Grant check-in" className="mb-4 grid grid-cols-3 gap-1 border-b border-line">
      {IMPACT_CHECKPOINTS.map(({ day: option, title }) => (
        <button key={option} type="button" aria-pressed={day === option} onClick={() => setDay(option)}
          className={cn('min-h-11 border-b-2 px-1 py-2 text-left text-sm', day === option ? 'border-brand text-fg-heading' : 'border-transparent text-fg-muted')}>
          <span className="block">Day {option}</span>
          <span className="text-xs">{title}</span>
        </button>
      ))}
    </nav>
    {/* Every panel stays mounted, so switching days keeps an unsent update. */}
    {IMPACT_CHECKPOINTS.map(({ day: option }) => <div key={option} hidden={day !== option}>{panels[option]}</div>)}
  </>
}
