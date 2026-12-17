'use client'

import { useId, useState, type FormEvent } from 'react'
import { Field } from '@/components/field'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { useActionToast } from '@/hooks/use-action-toast'
import { formatDay } from '@/lib/dates'
import { reviewGrantImpact, saveGrantImpactMeasure, submitGrantImpact } from '../_lib/actions'
import type { ImpactDay } from '../_lib/impact'
import { IMPACT_LIBRARY } from '../_lib/impact-library'
import type { GrantImpact } from '../_lib/impact-queries'

type Setup = Omit<GrantImpact['setup'][number], 'changeReason'> & { changeReason?: string }
type Measure = NonNullable<GrantImpact['measure']>

const impactTemplates = IMPACT_LIBRARY.flatMap(({ measures }) => measures)

function text(data: FormData, name: string) {
  return String(data.get(name) ?? '').trim()
}

export function ImpactSetupForm({ grantId, scope, latest }: { grantId: string; scope: string; latest?: Setup }) {
  const id = useId()
  const { pending, run } = useActionToast()
  const [template, setTemplate] = useState('')
  const [kind, setKind] = useState<'NUMBER' | 'STATUS'>(latest?.kind ?? 'NUMBER')
  const [agreed, setAgreed] = useState(false)
  const [question, setQuestion] = useState(latest?.question ?? '')
  const selected = impactTemplates.find((item) => item.title === template)
  const current = template === 'custom' ? undefined : selected ?? latest
  const editing = Boolean(template || latest)
  const completeDetails = Boolean(current?.title && current.question && current.definition && current.window && current.evidence &&
    (current.kind === 'STATUS' ? current.statuses.length >= 2 : current.unit))

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const confirm = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'confirm'
    const data = new FormData(event.currentTarget)
    void run(() => saveGrantImpactMeasure({
      id: grantId, loaded: latest ? `${latest.id}:${latest.updatedAt.toISOString()}` : '', confirm, agreed,
      title: text(data, 'title'), question: text(data, 'question'), kind,
      statuses: text(data, 'statuses').split('\n').map((status) => status.trim()).filter(Boolean),
      unit: text(data, 'unit'), definition: text(data, 'definition'), window: text(data, 'window'),
      baseline: text(data, 'baseline'), baselineSource: text(data, 'baselineSource'),
      target90: text(data, 'target90'), target180: text(data, 'target180'),
      evidence: text(data, 'evidence'), changeReason: text(data, 'changeReason'),
    }), confirm ? 'Measure confirmed' : 'Draft saved')
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <div className="rounded-lg border border-line p-3 text-sm">
        <p className="text-fg-heading">What the grant is meant to achieve</p>
        <p className="mt-1 whitespace-pre-wrap break-words text-fg-muted">{scope}</p>
      </div>
      <Field id={id + 'template'} label="What do you want to track?">
        <NativeSelect id={id + 'template'} value={template} onChange={(event) => {
          const value = event.target.value
          const next = value ? impactTemplates.find((item) => item.title === value) : latest
          setTemplate(value)
          setKind(next?.kind ?? 'NUMBER')
          setQuestion(next?.question ?? '')
          setAgreed(false)
        }}>
          <option value="">{latest ? 'Keep the saved measure' : 'Choose a measure'}</option>
          <option value="custom">Set up my own measure</option>
          {IMPACT_LIBRARY.map(({ category, measures }) => <optgroup key={category} label={category}>
            {measures.map(({ title }) => <option key={title}>{title}</option>)}
          </optgroup>)}
        </NativeSelect>
      </Field>
      {!editing && <p className="text-sm text-fg-muted">Pick a measure from the list to start with a ready-made question and counting rule.</p>}
      {editing && <div key={template} onChange={() => setAgreed(false)} className="space-y-4">
        {completeDetails && question && <p className="break-words text-sm text-fg-muted">{question}</p>}
        <details open={!completeDetails || undefined} className="rounded-lg border border-line px-3">
          <summary className="min-h-11 cursor-pointer py-3 text-sm text-fg-heading">How we’ll measure it</summary>
          <div className="space-y-3 pb-3">
            <Field id={id + 'title'} label="Measure name">
              <Input id={id + 'title'} name="title" defaultValue={current?.title} maxLength={120} />
            </Field>
            <Field id={id + 'question'} label="Question for the grantee">
              <Input id={id + 'question'} name="question" value={question} onChange={(event) => setQuestion(event.target.value)} maxLength={200} />
            </Field>
            <Field id={id + 'definition'} label="What counts">
              <Textarea id={id + 'definition'} name="definition" rows={2} defaultValue={current?.definition} maxLength={1500} />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id={id + 'kind'} label="How should they answer?">
                <NativeSelect id={id + 'kind'} value={kind} onChange={(event) => setKind(event.target.value === 'STATUS' ? 'STATUS' : 'NUMBER')}>
                  <option value="NUMBER">Number</option>
                  <option value="STATUS">Status</option>
                </NativeSelect>
              </Field>
              {kind === 'NUMBER' ? (
                <Field id={id + 'unit'} label="Unit" hintClassName="text-fg-muted" hint="For example, projects, minutes, or percent.">
                  <Input id={id + 'unit'} name="unit" defaultValue={current && 'unit' in current ? current.unit : ''} maxLength={40} />
                </Field>
              ) : (
                <Field id={id + 'statuses'} label="Status options" hintClassName="text-fg-muted" hint="Enter one option per line.">
                  <Textarea id={id + 'statuses'} name="statuses" rows={3} defaultValue={current && 'statuses' in current ? current.statuses.join('\n') : ''} />
                </Field>
              )}
            </div>
            <Field id={id + 'window'} label="What period should they report on?" hintClassName="text-fg-muted" hint="For example, the past 30 days or one workshop cohort.">
              <Input id={id + 'window'} name="window" defaultValue={current?.window} maxLength={160} />
            </Field>
            <Field id={id + 'evidence'} label="What should they share as evidence?">
              <Input id={id + 'evidence'} name="evidence" defaultValue={current?.evidence} maxLength={500} placeholder="A dashboard, report, or other evidence link" />
            </Field>
          </div>
        </details>
        <fieldset className="pt-2">
          <legend className="text-fg-heading">Where are they starting?</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id={id + 'baseline'} label="Starting value" hintClassName="text-fg-muted" hint="If it hasn’t been measured yet, say so." required>
              <Input id={id + 'baseline'} name="baseline" defaultValue={template ? '' : latest?.baseline} maxLength={160} />
            </Field>
            <Field id={id + 'baselineSource'} label="How do we know?" hintClassName="text-fg-muted" hint="Name the source, or say why a starting value isn’t available." required>
              <Input id={id + 'baselineSource'} name="baselineSource" defaultValue={template ? '' : latest?.baselineSource} maxLength={500} />
            </Field>
          </div>
        </fieldset>
        <fieldset className="pt-2">
          <legend className="text-fg-heading">What are they aiming for?</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id={id + 'target90'} label="Goal by day 90" hintClassName="text-fg-muted" hint="Optional">
              <Input id={id + 'target90'} name="target90" defaultValue={template ? '' : latest?.target90} maxLength={160} />
            </Field>
            <Field id={id + 'target180'} label="Goal by day 180" hintClassName="text-fg-muted" hint="Optional">
              <Input id={id + 'target180'} name="target180" defaultValue={template ? '' : latest?.target180} maxLength={160} />
            </Field>
          </div>
        </fieldset>
        {latest && (latest.confirmedAt || latest.revision > 1) && (
          <Field id={id + 'changeReason'} label="Why the measure is changing">
            <Textarea id={id + 'changeReason'} name="changeReason" rows={2} maxLength={1000} defaultValue={latest.changeReason} />
          </Field>
        )}
      </div>}
      {editing && <label htmlFor={id + 'agreed'} className="flex min-h-11 items-center gap-2 text-sm text-fg-body">
        <Checkbox id={id + 'agreed'} checked={agreed} onCheckedChange={(checked) => setAgreed(checked === true)} />
        The grantee and I agreed on this measure and how to verify it.
      </label>}
      {editing && <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="outline" disabled={pending}>Save draft</Button>
        <Button type="submit" value="confirm" disabled={pending || !agreed}>Confirm measure</Button>
      </div>}
    </form>
  )
}

export function ImpactSubmissionForm({ grantId, measure, day, previousId, firstReportDate }: {
  grantId: string; measure: Measure; day: ImpactDay; previousId: string | null; firstReportDate: string
}) {
  const id = useId()
  const { pending, run } = useActionToast()
  const [tooEarly, setTooEarly] = useState(false)
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    void run(() => submitGrantImpact({
      id: grantId, measureId: measure.id, previousId, day, value: tooEarly ? null : text(data, 'value'),
      fromDate: text(data, 'fromDate'), throughDate: text(data, 'throughDate'),
      evidenceUrl: text(data, 'evidenceUrl'), note: text(data, 'note'),
    }), 'Check-in submitted')
  }
  return (
    <form onSubmit={submit} className="space-y-3">
      {day === 30 && <label htmlFor={id + 'tooEarly'} className="flex min-h-11 items-center gap-2 text-sm text-fg-body">
        <Checkbox id={id + 'tooEarly'} checked={tooEarly} onCheckedChange={(checked) => setTooEarly(checked === true)} /> Too early to measure
      </label>}
      {!tooEarly && <Field id={id + 'value'} label={measure.question} hintClassName="text-fg-muted" hint={measure.kind === 'NUMBER' ? `Report in ${measure.unit}.` : undefined} required>
        {measure.kind === 'NUMBER'
          ? <Input id={id + 'value'} name="value" inputMode="decimal" maxLength={80} required />
          : <NativeSelect id={id + 'value'} name="value" required defaultValue=""><option value="">Choose a status</option>{measure.statuses.map((status) => <option key={status}>{status}</option>)}</NativeSelect>}
      </Field>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id={id + 'fromDate'} label="Dates covered · from" hintClassName="text-fg-muted" hint={`Choose ${formatDay(firstReportDate)} or later.`} required>
          <Input id={id + 'fromDate'} name="fromDate" type="date" min={firstReportDate} required />
        </Field>
        <Field id={id + 'throughDate'} label="Dates covered · through" required>
          <Input id={id + 'throughDate'} name="throughDate" type="date" min={firstReportDate} required />
        </Field>
      </div>
      <Field id={id + 'evidence'} label="Evidence link" hintClassName="text-fg-muted" hint={measure.evidence} required={!tooEarly}>
        <Input id={id + 'evidence'} name="evidenceUrl" type="url" maxLength={2048} required={!tooEarly} />
      </Field>
      <Field id={id + 'note'} label="Your update" required><Textarea id={id + 'note'} name="note" rows={3} maxLength={2000} required /></Field>
      <Button type="submit" disabled={pending}>Submit update</Button>
    </form>
  )
}

export function ImpactReviewForm({ grantId, submissionId }: { grantId: string; submissionId: string }) {
  const id = useId()
  const { pending, run } = useActionToast()
  const [needsClarification, setNeedsClarification] = useState(false)
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    void run(() => reviewGrantImpact({
      id: grantId, submissionId, outcome: needsClarification ? 'CLARIFICATION' : 'VERIFIED',
      message: text(data, 'message'), nextAction: text(data, 'nextAction'),
    }), 'Follow-up saved')
  }
  return (
    <form onSubmit={submit} className="space-y-3 rounded-lg border border-line p-3">
      <h4 className="text-fg-heading">team1 follow-up</h4>
      <Field id={id + 'outcome'} label="Review outcome">
        <NativeSelect id={id + 'outcome'} value={needsClarification ? 'CLARIFICATION' : 'VERIFIED'} onChange={(event) => setNeedsClarification(event.target.value === 'CLARIFICATION')}>
          <option value="VERIFIED">Verified</option>
          <option value="CLARIFICATION">Needs clarification</option>
        </NativeSelect>
      </Field>
      <Field id={id + 'message'} label="Message for the grantee" required={needsClarification}>
        <Textarea id={id + 'message'} name="message" rows={2} maxLength={2000} required={needsClarification} />
      </Field>
      <Field id={id + 'next'} label="Next action" hintClassName="text-fg-muted" hint="Staff only.">
        <Textarea id={id + 'next'} name="nextAction" rows={2} maxLength={2000} />
      </Field>
      <Button type="submit" disabled={pending}>Save follow-up</Button>
    </form>
  )
}
