'use client'

import { useState } from 'react'
import { RequiredMark } from '@/components/field'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'

/**
 * Markdown textarea with Write / Preview - use for every Markdown field. Behaves like a textarea: controlled
 * (`value` + `onChange`) or uncontrolled (`defaultValue`), with `name` it is in the form's FormData, and `required`
 * is validated by the browser even while Preview is open (the textarea stays mounted, only hidden).
 * `rows`: lines shown while empty; the textarea grows with its content and Preview keeps the same height.
 */
export function MarkdownField({ id, name, label, hint, value, defaultValue, onChange, rows = 8, maxLength, placeholder, required, requiredForPublication }: {
  id: string
  name?: string
  label: string
  hint?: string
  value?: string
  defaultValue?: string
  onChange?: (v: string) => void
  rows?: number
  maxLength?: number
  placeholder?: string
  required?: boolean
  requiredForPublication?: boolean
}) {
  const [own, setOwn] = useState(defaultValue ?? '')
  const text = value ?? own
  const [tab, setTab] = useState('write')
  // Keep failed preview downloads local so the stale-deploy handler cannot reload the form.
  const [md, setMd] = useState<typeof import('@/components/markdown') | null>(null)
  const [failed, setFailed] = useState(false)
  const load = () => {
    if (md) return
    setFailed(false)
    void import('@/components/markdown').then(setMd, () => setFailed(true))
  }
  const over = !!maxLength && text.length > maxLength
  const minHeight = `calc(${rows}lh + 1rem)`
  const helpId = `${id}-markdown-help`
  return (
    <Tabs value={tab} onValueChange={(next) => { setTab(next); if (next === 'preview') load() }}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <Label htmlFor={id}>{label}{(required || requiredForPublication) && <RequiredMark forPublication={requiredForPublication} />}</Label>
        <TabsList aria-label={`${label} editor`} className="shrink-0 border border-line group-data-[orientation=horizontal]/tabs:h-auto">
          <TabsTrigger value="write" className="h-auto min-h-11 min-w-11 shrink-0">Write</TabsTrigger>
          <TabsTrigger value="preview" className="h-auto min-h-11 min-w-11 shrink-0" onPointerEnter={load} onFocus={load}>Preview</TabsTrigger>
        </TabsList>
      </div>
      <TabsContent value="write" tabIndex={-1} forceMount hidden={tab !== 'write'}>
        {/* ponytail: no native maxLength - it silently cuts off pastes; the counter turns red and the server rejects instead. */}
        <Textarea
          id={id} name={name} value={text} onChange={(e) => { setOwn(e.target.value); onChange?.(e.target.value) }}
          // An invalid field while Preview is open: show Write so the browser can point at it.
          onInvalid={() => setTab('write')}
          rows={rows} aria-describedby={helpId} aria-invalid={over || undefined} placeholder={placeholder} required={required}
          style={{ minHeight }} className="font-mono text-[13px] leading-relaxed"
        />
      </TabsContent>
      <TabsContent value="preview" className="rounded-lg border border-line bg-surface-1 p-4 focus-visible:outline-2 focus-visible:outline-ring" style={{ minHeight }}>
        {!text.trim() ? (
          <p className="text-sm text-fg-faint">Nothing to preview yet.</p>
        ) : md ? (
          <md.Markdown>{text}</md.Markdown>
        ) : failed ? (
          <div role="alert" className="space-y-3 text-sm text-fg-muted">
            <p>The preview didn&apos;t load - check your connection. Your text is safe.</p>
            <Button type="button" variant="outline" className="min-h-11" onClick={load}>Try again</Button>
          </div>
        ) : (
          <p className="text-sm text-fg-faint">Loading preview…</p>
        )}
      </TabsContent>
      <div className="flex items-start justify-between gap-3">
        <p id={helpId} className="text-xs text-fg-faint">{hint ? `${hint} ` : ''}Markdown: **bold**, *italic*, [link](https://…), - lists, ## headings.</p>
        {maxLength && (
          <span aria-live="polite" className={cn('shrink-0 text-xs tabular-nums', over ? 'text-destructive' : 'text-fg-faint')}>
            {text.length.toLocaleString('en-US')}/{maxLength.toLocaleString('en-US')}{over && ' - too long'}
          </span>
        )}
      </div>
    </Tabs>
  )
}
