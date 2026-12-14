'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState, type ChangeEvent, type FormEvent } from 'react'
import { Pencil, Plus } from 'lucide-react'
import dynamic from 'next/dynamic'
import { Field } from '@/components/field'
import { SectionCard } from '@/components/section-card'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { useActionToast } from '@/hooks/use-action-toast'
import { canFundGrantMilestone } from '../_lib/rules'
import { MILESTONE_STATUS } from '@/app/(app)/projects/_lib/rules'
import { MarkdownField } from '@/components/markdown-field'
import { MilestoneDialog } from '@/components/milestone-dialog'
import { saveGrantDraft, saveGrantProjectMilestone, submitGrant } from '../_lib/actions'
import type { GrantProjectDefaults } from '../_lib/project-defaults'
import { acceptsGrantAmountInput, completeGrantSchema, grantAmountCents, grantBudgetError, type GrantAnswers } from '../_lib/schemas'
import { ApplicationChecklist } from './application-checklist'
import { formatDay as day } from '@/lib/dates'

export type ProjectMilestoneOption = { id: string; title: string; description: string | null; deliverable: string | null; targetDate: string; status: string; updatedAt: Date }
const amountInputHint = 'Use digits and a decimal point, for example 1500.00.'
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })

type GrantProjectOption = { id: string; slug: string; name: string; defaults?: GrantProjectDefaults; milestones: ProjectMilestoneOption[] }

const fields = [
  { key: 'demoUrl', label: 'Working demo URL', type: 'url', max: 2048, required: true },
  { key: 'demoInstructions', label: 'How should we try your demo?', type: 'markdown', max: 1000, required: true, hint: 'Give the shortest steps to one working feature and say what we should see. For a private demo, link a short walkthrough here.' },
  { key: 'requestedAmount', label: 'Requested amount (USD)', type: 'decimal', max: 24, required: true },
  { key: 'fundingUse', label: 'How will you use the funding?', type: 'markdown', max: 2000, required: true },
  { key: 'expectedOutcome', label: 'Expected outcome', type: 'markdown', max: 2000, required: true, hint: 'Who benefits? Give one target and say how you’ll verify it.' },
  { key: 'traction', label: 'Current usage or traction (optional)', type: 'markdown', max: 2000, hint: 'Share any usage, pilot feedback or integrations. You can use Additional link for supporting evidence.' },
  { key: 'xContact', label: 'X handle or profile URL', type: 'text', max: 100, required: true },
  { key: 'telegram', label: 'Telegram (optional)', type: 'text', max: 100 },
  { key: 'extraUrl', label: 'Additional link (optional)', type: 'url', max: 2048 },
] as const satisfies readonly { key: keyof GrantAnswers; label: string; type: string; max: number; required?: true; hint?: string }[]

const Markdown = dynamic(() => import('@/components/markdown').then((m) => m.Markdown))

// Calendar days (YYYY-MM-DD) are zone-less: format them in UTC so every viewer sees the same day.

const placeholders: Record<(typeof fields)[number]['key'], string> = {
  demoUrl: 'https://example.com/demo',
  requestedAmount: '2500',
  fundingUse: 'For example, build and test a Fuji demo and publish a setup guide.',
  demoInstructions: 'Open the demo and select Run sample. You should see a confirmed transaction on Fuji.',
  expectedOutcome: 'At least four of five first-time builders deploy on Fuji within 30 minutes without help. We’ll observe each attempt.',
  traction: 'Two workshop teams tried the prototype and both deployed on Fuji.',
  xContact: '@yourproject',
  telegram: '@yourhandle',
  extraUrl: 'https://example.com/project',
}

// Created or edited from here, a milestone is planned or in progress: done (with its delivery link) is set on the
// project page. Done milestones can still be picked, e.g. to show what was already delivered.
const GRANT_MILESTONE_STATUSES = { planned: MILESTONE_STATUS.planned, in_progress: MILESTONE_STATUS.in_progress }

/** The project page's milestone form: creates (no `milestone`) or edits one of the project's milestones, saved right away. */
function ProjectMilestoneDialog({ projectId, milestone, trigger, onSaved }: { projectId: string; milestone?: ProjectMilestoneOption; trigger: React.ReactNode; onSaved?: (id: string) => void }) {
  const { pending, run } = useActionToast()
  const router = useRouter()
  const initial = milestone ? { title: milestone.title, description: milestone.description, deliverable: milestone.deliverable, targetDate: milestone.targetDate, status: milestone.status } : null
  return (
    <MilestoneDialog
      trigger={trigger}
      title={milestone ? 'Update milestone' : 'Add milestone'}
      description="Saved on your project right away: it shows on the project page, and you can use it in later applications."
      submitLabel={milestone ? 'Save milestone' : 'Add to project'}
      initial={initial ?? { title: '', description: '', deliverable: '', targetDate: '', status: 'planned' }}
      statuses={GRANT_MILESTONE_STATUSES}
      deliverableRequired
      pending={pending}
      onSubmit={async (m) => {
        let id = ''
        const ok = await run(async () => {
          const status = m.status === 'in_progress' ? 'in_progress' : 'planned'
          const result = await saveGrantProjectMilestone({ projectId, id: milestone?.id, loadedAt: milestone?.updatedAt.toISOString(), ...m, status, description: m.description ?? '', deliverable: m.deliverable ?? '' })
          if (result.ok) id = result.data.id
          return result
        }, milestone ? 'Milestone saved' : 'Milestone added to your project', () => onSaved?.(id))
        if (!ok) router.refresh() // e.g. changed elsewhere: load the latest
        return ok
      }}
    />
  )
}

export function GrantApplicationForm({ projects, selectedProject, createProjectHref, application }: {
  projects: GrantProjectOption[]
  selectedProject?: string
  createProjectHref?: string
  application?: { id: string; projectId: string; answers: GrantAnswers; milestones: string[]; funding: Record<string, string | null>; resubmit?: boolean; versionNumber?: number }
}) {
  const router = useRouter()
  const { pending, run } = useActionToast()
  const [projectId, setProjectId] = useState(application?.projectId ?? selectedProject ?? (projects.length === 1 ? projects[0].id : ''))
  const [answerEdits, setAnswerEdits] = useState<Partial<GrantAnswers>>({})
  const project = projects.find(({ id }) => id === projectId)
  const projectDefaults = project?.defaults
  const fieldAnswers = Object.fromEntries(fields.map(({ key }) => [key, answerEdits[key] ?? application?.answers[key] ?? (key === 'demoUrl' || key === 'xContact' || key === 'telegram' ? projectDefaults?.[key] : undefined) ?? ''])) as Omit<GrantAnswers, 'fit'>
  const answers: GrantAnswers = { ...fieldAnswers, fit: application?.answers.fit ?? '' }
  // The picked project milestones, in order. Their text lives on the project.
  const [milestones, setMilestones] = useState<string[]>(application?.milestones ?? [])
  const [allocations, setAllocations] = useState<Record<string, string | null>>(application?.funding ?? {})
  const [error, setError] = useState('')
  const [amountInputError, setAmountInputError] = useState<string>()
  const [choice, setChoice] = useState('')
  const picked = milestones.flatMap((id) => project?.milestones.find((m) => m.id === id) ?? [])
  const funding = picked.flatMap(({ id, status }) => canFundGrantMilestone(status) && allocations[id] !== null
    ? [{ milestoneId: id, amount: (allocations[id] ?? '').trim() }]
    : [])
  const total = grantAmountCents(answers.requestedAmount.trim())
  const allocated = funding.reduce((sum, { amount }) => sum + (grantAmountCents(amount) ?? 0), 0)
  const budgetError = grantBudgetError(answers.requestedAmount.trim(), funding)
  const unused = project?.milestones.filter(({ id, status }) => status !== 'dropped' && !milestones.includes(id)) ?? []
  function editAmount(event: ChangeEvent<HTMLInputElement>, previous: string, save: (value: string) => void) {
    const { id, value } = event.currentTarget
    const inputType = (event.nativeEvent as InputEvent).inputType
    setAmountInputError(acceptsGrantAmountInput(value) ? undefined : id)
    if (acceptsGrantAmountInput(value, previous, inputType)) save(value)
  }

  function pick(id: string) {
    setError('')
    setMilestones((ids) => ids.includes(id) || ids.length >= 3 ? ids : [...ids, id])
  }

  function remove(id: string) {
    setError('')
    setMilestones((ids) => ids.filter((pickedId) => pickedId !== id))
  }

  // Milestones belong to their project: switching projects starts the selection over.
  function chooseProject(id: string) {
    setError('')
    setProjectId(id)
    setAmountInputError(undefined)
    setMilestones([])
    setAllocations({})
    setChoice('')
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    const submitter = (event.nativeEvent as SubmitEvent).submitter
    const isDraft = submitter instanceof HTMLButtonElement && submitter.value === 'draft'
    if (!projectId) {
      setError('Choose a project to continue.')
      return
    }
    // From state, not FormData: the Markdown fields have no `name`.
    const trimmed = Object.fromEntries(fields.map(({ key }) => [key, answers[key].trim()])) as Omit<GrantAnswers, 'fit'>
    const input = { id: application?.id, projectId, answers: { ...trimmed, fit: application?.answers.fit ?? '' }, milestones, funding }
    if (!isDraft) {
      const parsed = completeGrantSchema.safeParse(input)
      if (!parsed.success) {
        const issue = parsed.error.issues[0]
        const [section, key] = issue.path
        if (section !== 'answers') return setError(`${issue.message}.`)
        const label = fields.find((item) => item.key === key)?.label
        setError(issue.code === 'too_small' ? `${label} is required.` : `${label}: ${issue.message}.`)
        return
      }
      const unusable = picked.findIndex((m) => m.status === 'dropped')
      if (unusable !== -1) return setError(`Milestone ${unusable + 1} was dropped on the project. Remove it or choose another.`)
      const missing = picked.findIndex((m) => !m.deliverable?.trim())
      if (missing !== -1) return setError(`Milestone ${missing + 1} needs a deliverable: edit it and explain what you will ship and how we can verify it.`)
    }
    void run(async () => {
      const result = await (isDraft ? saveGrantDraft(input) : submitGrant(input))
      if (result.ok) router.push(`/grants/applications/${result.data.id}`)
      return result
    }, isDraft ? 'Draft saved' : 'Application submitted')
  }

  return (
    <form method="post" className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_18rem] lg:gap-8 xl:grid-cols-[minmax(0,1fr)_21rem]" onSubmit={handleSubmit} onChange={() => { if (error) setError('') }}>
      <ApplicationChecklist projectChosen={Boolean(projectId)} projectLocked={Boolean(application)} answers={answers} milestones={picked} budgetError={budgetError} />
      <fieldset disabled={pending} className="min-w-0 space-y-5 lg:col-start-1 lg:row-start-1 [&_:is(input,textarea,select)]:scroll-mt-24">
        <SectionCard title="Project and application details" className="space-y-5">
          {application ? null : (
            <Field id="grant-project" label="Hub project" required>
              <div className="flex items-center gap-2 sm:gap-3">
                <NativeSelect id="grant-project" className="min-w-0 flex-1" required value={projectId} onChange={(event) => chooseProject(event.target.value)}>
                  <option value="">Choose a project</option>
                  {projects.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                </NativeSelect>
                {createProjectHref && <Button asChild variant="outline" className="px-2.5 sm:px-4"><Link href={createProjectHref}><Plus aria-hidden /> New project</Link></Button>}
              </div>
            </Field>
          )}
          {fields.map(({ key, label, type, max, ...options }) => {
            const inputValue = {
              value: answers[key],
              onChange: (event: ChangeEvent<HTMLInputElement>) => {
                const save = (value: string) => setAnswerEdits((edits) => ({ ...edits, [key]: value }))
                if (type === 'decimal') editAmount(event, answers[key], save)
                else save(event.currentTarget.value)
              },
            }
            if (type === 'markdown') return (
              <MarkdownField key={key} id={key} label={label} required={'required' in options} hint={'hint' in options ? options.hint : 'Markdown works.'} rows={key === 'fundingUse' || key === 'expectedOutcome' ? 4 : 3} maxLength={max} placeholder={placeholders[key]}
                value={answers[key]} onChange={(value) => setAnswerEdits((edits) => ({ ...edits, [key]: value }))} />
            )
            return <Field key={key} id={key} label={label} required={'required' in options}>
              <Input
                id={key}
                name={key}
                type={type === 'url' ? 'url' : 'text'}
                inputMode={type === 'decimal' ? 'decimal' : undefined}
                aria-describedby={amountInputError === key ? `${key}-format` : undefined}
                maxLength={max}
                required={'required' in options}
                placeholder={placeholders[key]}
                {...inputValue}
              />
              {amountInputError === key && <p id={`${key}-format`} role="status" className="text-sm text-destructive">{amountInputHint}</p>}
            </Field>
          })}
        </SectionCard>
        <SectionCard title="Milestones" description="Choose one to three project milestones. Fund at least one with work still to do. You can include completed milestones as evidence." className="space-y-4">
          {!project ? <p className="text-sm text-fg-muted">Choose a project first.</p> : (
            <div id="grant-milestones" className="scroll-mt-24 space-y-4">
              {milestones.length < 3 && (
                <div className="flex flex-wrap items-end gap-3">
                  {unused.length > 0 && (
                    <Field id="grant-milestone-picker" label={`Milestones of ${project.name}`} className="min-w-0 flex-1 basis-64">
                      <NativeSelect id="grant-milestone-picker" value={choice} onChange={(event) => setChoice(event.target.value)}>
                        <option value="">Choose a milestone to add…</option>
                        {unused.map((m) => <option key={m.id} value={m.id}>{m.title} · {m.status === 'done' ? 'done' : day(m.targetDate)}</option>)}
                      </NativeSelect>
                    </Field>
                  )}
                  {unused.length > 0 && <Button type="button" disabled={!choice} onClick={() => { pick(choice); setChoice('') }}><Plus aria-hidden /> Add</Button>}
                  <ProjectMilestoneDialog projectId={project.id} onSaved={pick} trigger={<Button type="button" variant="outline"><Plus aria-hidden /> New milestone</Button>} />
                </div>
              )}
              {unused.length === 0 && picked.length === 0 && <p className="text-sm text-fg-muted">Your project has no milestones to choose from yet. Add one with New milestone: it is saved on the project and added here.</p>}
              {picked.length > 0 && (
                <ol className="space-y-3">
                  {picked.map((m, index) => (
                    <li key={m.id} className="rounded-lg border border-line p-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="text-base">{index + 1}. {m.title}</h3>
                          <p className="meta mt-1">{m.status === 'done' ? 'Done' : m.status === 'dropped' ? 'Dropped on the project' : `Target ${day(m.targetDate)}`}</p>
                          {m.status === 'dropped' && <p className="mt-2 text-sm text-destructive">Dropped on the project: remove it or choose another.</p>}
                        </div>
                        <div className="-mr-2 flex gap-1">
                          {m.status in GRANT_MILESTONE_STATUSES ? <ProjectMilestoneDialog key={`${m.id}-${m.updatedAt.toISOString()}`} projectId={project.id} milestone={m} trigger={<Button type="button" variant="ghost" size="sm"><Pencil aria-hidden /> Update</Button>} /> : (
                            <Button asChild variant="ghost" size="sm"><Link href={`/projects/${project.slug}#milestones`} target="_blank">Update on project</Link></Button>
                          )}
                          <Button type="button" variant="ghost" size="sm" onClick={() => remove(m.id)}>Remove</Button>
                        </div>
                      </div>
                      {m.description && <Markdown className="mt-2 text-sm text-fg-muted">{m.description}</Markdown>}
                      {m.deliverable
                        ? <div className="mt-2 text-sm"><p className="text-fg-heading">Deliverable and how we’ll verify it</p><Markdown className="text-fg-body">{m.deliverable}</Markdown></div>
                        : <p className="mt-2 text-sm text-warning">No deliverable yet. Edit the milestone to explain what you will ship and how we can verify it.</p>}
                      {m.status in GRANT_MILESTONE_STATUSES && (
                        <div className="mt-3 space-y-3 border-t border-line pt-2">
                          <label htmlFor={`grant-fund-${m.id}`} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                            <Checkbox id={`grant-fund-${m.id}`} checked={allocations[m.id] !== null}
                              onCheckedChange={(checked) => {
                                setError('')
                                setAllocations((values) => ({ ...values, [m.id]: checked ? '' : null }))
                              }} />
                            Request funding for this milestone
                          </label>
                          {funding.length > 1 && allocations[m.id] !== null && (
                            <Field id={`grant-amount-${m.id}`} label="Requested for this milestone (USD)" required>
                              <Input id={`grant-amount-${m.id}`} className="max-w-40" inputMode="decimal" placeholder="1500.00" maxLength={24} required value={allocations[m.id] ?? ''}
                                aria-describedby={amountInputError === `grant-amount-${m.id}` ? `grant-amount-${m.id}-format` : undefined}
                                onChange={(event) => editAmount(event, allocations[m.id] ?? '', (value) => setAllocations((values) => ({ ...values, [m.id]: value })))} />
                              {amountInputError === `grant-amount-${m.id}` && <p id={`grant-amount-${m.id}-format`} role="status" className="text-sm text-destructive">{amountInputHint}</p>}
                            </Field>
                          )}
                        </div>
                      )}
                      {m.status === 'done' && <p className="mt-3 text-sm text-fg-muted">Completed · evidence only</p>}
                    </li>
                  ))}
                </ol>
              )}
              {picked.length > 0 && (
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 rounded-lg border border-line p-3 text-sm">
                  <p className="font-medium text-fg-heading">Milestone budget</p>
                  <div className="text-fg-muted" aria-live="polite">
                    {funding.length === 0 ? 'Choose a milestone to fund.'
                      : funding.length === 1 ? total ? `${usd.format(total / 100)} assigned automatically` : 'The total request goes to the funded milestone.'
                        : <>{usd.format(allocated / 100)}{total ? ` of ${usd.format(total / 100)}` : ''} allocated</>}
                  </div>
                  {funding.length > 1 && <p className="w-full text-fg-muted">The milestone amounts must add up to your total request.</p>}
                </div>
              )}
            </div>
          )}
        </SectionCard>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {application?.resubmit && application.versionNumber && <p className="text-sm text-fg-muted">Resubmitting sends version {application.versionNumber} of your project as it is now.</p>}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" value="submit" disabled={pending}>{application?.resubmit ? 'Resubmit application' : 'Submit application'}</Button>
          <Button type="submit" value="draft" variant="outline" formNoValidate disabled={pending}>Save draft</Button>
        </div>
      </fieldset>
    </form>
  )
}
