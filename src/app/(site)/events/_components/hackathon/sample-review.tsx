'use client'

import { useState } from 'react'
import { StatusPill } from '@/components/status-pill'
import { Button } from '@/components/ui/button'

export function SampleReview({ judge = false, stage, version, demo }: {
  judge?: boolean
  stage: string
  version: number
  demo: boolean
}) {
  const [deep, setDeep] = useState(false)
  const detailed = deep || judge
  const evidence = (
    <dl className="space-y-4 text-sm">
      <div>
        <dt className="flex flex-wrap items-center gap-2 font-medium">
          Demo evidence <StatusPill tone={demo ? 'success' : 'warning'}>{demo ? 'Link provided' : 'Missing'}</StatusPill>
        </dt>
        <dd className="mt-1 text-fg-muted">
          {demo ? 'A demo link is present. The demo still needs human review.' : 'The submitted version has no demo link.'}
        </dd>
        {detailed && <dd className="mt-1 text-xs text-fg-muted">Evidence · Submitted project → Demo links</dd>}
      </div>
      <div>
        <dt className="flex flex-wrap items-center gap-2 font-medium">
          Built during the event <StatusPill tone="warning">Needs verification</StatusPill>
        </dt>
        <dd className="mt-1 text-fg-muted">
          Check which parts of the project the team built during the event.
          {detailed && ' Compare the build disclosure with dated commits. A team statement alone cannot establish when the work happened.'}
        </dd>
        {detailed && <dd className="mt-1 text-xs text-fg-muted">Evidence · Submitted project → Build disclosure</dd>}
      </div>
    </dl>
  )
  if (judge) return (
    <details open className="mt-8 rounded-xl border border-line bg-surface-1 px-4 pb-2">
      <summary className="min-h-11 cursor-pointer py-3">AI evidence notes <span className="ml-1 text-xs text-fg-muted">Sample · Version {version}</span></summary>
      <div className="pb-3">{evidence}</div>
    </details>
  )
  return (
    <section className="space-y-4 rounded-xl border border-line bg-surface-1 p-4" aria-label="Sample AI assessment">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg">{deep ? 'Deeper assessment' : 'AI evidence check'}</h3>
        <StatusPill tone={deep ? 'success' : 'neutral'}>{deep ? 'Assessment complete' : 'Quick screen complete'}</StatusPill>
      </div>
      <p className="text-sm text-fg-muted">Sample result · {stage} · Version {version}</p>
      {evidence}
      <div className="flex flex-wrap items-center gap-3">
        {!deep && <Button type="button" variant="outline" className="min-h-11" onClick={() => setDeep(true)}>Request deeper assessment</Button>}
        <span className="text-sm text-fg-muted" role="status">Sample budget · {deep ? '2' : '1'} of 5 deeper assessments used</span>
      </div>
    </section>
  )
}
