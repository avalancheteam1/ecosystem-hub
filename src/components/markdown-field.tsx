'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'

/**
 * Markdown textarea with Write / Preview - use for every Markdown field. Behaves like a textarea: controlled
 * (`value` + `onChange`) or uncontrolled (`defaultValue`), with `name` it is in the form's FormData, and `required`
 * is validated by the browser even while Preview is open (the textarea stays mounted, only hidden).
 * `rows`: lines shown while empty; the textarea grows with its content and Preview keeps the same height.
 */
export function MarkdownField({ id, name, label, hint, value, defaultValue, onChange, rows = 8, maxLength, placeholder, required }: {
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
}) {
  const [own, setOwn] = useState(defaultValue ?? '')
  const text = value ?? own
  const [tab, setTab] = useState<'write' | 'preview'>('write')
  // The parser only loads when someone opens Preview (preloaded on hover/focus of the tab). Loaded by hand, not with
  // next/dynamic: a failed download (flaky connection) has to stay in this field. Thrown, it reaches StaleDeployReload,
  // which reloads the page and wipes the form around it.
  const [md, setMd] = useState<typeof import('@/components/markdown') | null>(null)
  const [failed, setFailed] = useState(false)
  const load = () => {
    if (md) return
    setFailed(false)
    void import('@/components/markdown').then(setMd, () => setFailed(true))
  }
  const over = !!maxLength && text.length > maxLength
  const minHeight = `calc(${rows}lh + 1rem)`
  return (
    <div className="space-y-2">
      <div className="flex items-end justify-between gap-3">
        <Label htmlFor={id}>{label}{required && <span aria-hidden className="text-destructive">*</span>}</Label>
        <div role="tablist" aria-label={`${label} editor`} className="flex rounded-lg border border-line p-0.5 text-xs">
          {(['write', 'preview'] as const).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => { setTab(t); if (t === 'preview') load() }} onPointerEnter={t === 'preview' ? load : undefined} onFocus={t === 'preview' ? load : undefined} className={cn('min-h-7 rounded-md px-3 capitalize transition-colors', tab === t ? 'bg-surface-hover text-fg-heading' : 'text-fg-muted hover:text-fg-heading')}>
              {t}
            </button>
          ))}
        </div>
      </div>
      {/* ponytail: no native maxLength - it silently cuts off pastes; the counter turns red and the server rejects instead. */}
      <Textarea
        id={id} name={name} value={text} onChange={(e) => { setOwn(e.target.value); onChange?.(e.target.value) }}
        // An invalid field while Preview is open: show Write so the browser can point at it.
        onInvalid={() => setTab('write')}
        hidden={tab === 'preview'} rows={rows} aria-invalid={over || undefined} placeholder={placeholder} required={required}
        style={{ minHeight }} className={cn('font-mono text-[13px] leading-relaxed', tab === 'preview' && 'hidden')}
      />
      {tab === 'preview' && (
        <div className="rounded-lg border border-line bg-surface-1 p-4" style={{ minHeight }}>
          {!text.trim() ? (
            <p className="text-sm text-fg-faint">Nothing to preview yet.</p>
          ) : md ? (
            <md.Markdown>{text}</md.Markdown>
          ) : failed ? (
            <div role="alert" className="space-y-3 text-sm text-fg-muted">
              <p>The preview didn&apos;t load - check your connection. Your text is safe.</p>
              <Button type="button" variant="outline" size="sm" onClick={load}>Try again</Button>
            </div>
          ) : (
            <p className="text-sm text-fg-faint">Loading preview…</p>
          )}
        </div>
      )}
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs text-fg-faint">{hint ? `${hint} ` : ''}Markdown: **bold**, *italic*, [link](https://…), - lists, ## headings.</p>
        {maxLength && (
          <span aria-live="polite" className={cn('shrink-0 text-xs tabular-nums', over ? 'text-destructive' : 'text-fg-faint')}>
            {text.length.toLocaleString('en-US')}/{maxLength.toLocaleString('en-US')}{over && ' - too long'}
          </span>
        )}
      </div>
    </div>
  )
}
