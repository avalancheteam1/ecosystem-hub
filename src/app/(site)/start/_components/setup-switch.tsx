'use client'

import { Fragment, useState } from 'react'
import { SegmentedControl } from '@/components/segmented-control'
import { NativeSelect } from '@/components/ui/native-select'
import type { SetupOption } from '../_lib/content'
import { CodeBlock } from './code-block'

/** Pick an option (your coding agent, a deploy target) with the hub's segmented control; its steps show below.
 *  Alternatives are separated by "or", a sequence just stacks. */
export function SetupSwitch({ label, options }: { label: string; options: SetupOption[] }) {
  const [id, setId] = useState(options[0].id)
  const o = options.find((x) => x.id === id) ?? options[0]
  return (
    <div>
      {/* A select until every option fits on one row: from sm for up to 4 options, from xl for the 7 agents
          (SegmentedControl is for short lists and can't shrink below its labels; checked at 1024 and 1100px). */}
      <NativeSelect aria-label={label} value={id} onChange={(e) => setId(e.target.value)} className={options.length > 4 ? 'xl:hidden' : 'sm:hidden'}>
        {options.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
      </NativeSelect>
      <SegmentedControl label={label} value={id} onChange={setId} options={options.map((x) => ({ value: x.id, label: x.label }))}
        className={options.length > 4 ? 'hidden xl:flex' : 'hidden sm:flex'} />
      <div className="mt-6 space-y-3">
        {o.steps.map((s, i) => (
          <Fragment key={`${o.id}-${i}`}>
            {i > 0 && o.alternatives && (
              <p className="flex items-center gap-3 py-1 font-mono text-xs text-fg-faint">
                <span aria-hidden className="h-px flex-1 bg-line" />or<span aria-hidden className="h-px flex-1 bg-line" />
              </p>
            )}
            <div>
              <p className="mb-2 text-sm text-fg-body">{s.text}</p>
              {s.code && <CodeBlock value={s.code} label={`${o.label}: ${s.text}`} />}
            </div>
          </Fragment>
        ))}
      </div>
      {o.note && <p className="mt-4 text-sm text-fg-muted">{o.note}</p>}
    </div>
  )
}
