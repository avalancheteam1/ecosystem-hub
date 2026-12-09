'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'
import { Plus } from 'lucide-react'
import { Field } from '@/components/field'
import { SectionCard } from '@/components/section-card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { useActionToast } from '@/hooks/use-action-toast'
import { saveGrantDraft, submitGrant } from '../_lib/actions'
import type { GrantProjectDefaults } from '../_lib/project-defaults'
import { completeGrantSchema, type GrantAnswers } from '../_lib/schemas'
import { ApplicationChecklist } from './application-checklist'

type Milestone = { title: string; description: string }
type GrantProjectOption = { id: string; name: string; defaults: GrantProjectDefaults }

const fields = [
  { key: 'demoUrl', label: 'Working demo URL', type: 'url', max: 2048, required: true },
  { key: 'requestedAmount', label: 'Requested amount (USD)', type: 'decimal', max: 24, required: true },
  { key: 'fundingUse', label: 'How will you use the funding?', type: 'textarea', max: 2000, required: true },
  { key: 'fit', label: 'Why is this project a good fit for a Mini Grant?', type: 'textarea', max: 2000, required: true },
  { key: 'xContact', label: 'X handle or profile URL', type: 'text', max: 100, required: true },
  { key: 'telegram', label: 'Telegram (optional)', type: 'text', max: 100 },
  { key: 'extraUrl', label: 'Additional link (optional)', type: 'url', max: 2048 },
] as const satisfies readonly { key: keyof GrantAnswers; label: string; type: string; max: number; required?: true }[]

const emptyMilestone = { title: '', description: '' }
const placeholders: Record<keyof GrantAnswers, string> = {
  demoUrl: 'https://example.com/demo',
  requestedAmount: '2500',
  fundingUse: 'For example, build and test a Fuji demo and publish a setup guide.',
  fit: 'For example, explain how your work helps Avalanche builders or users.',
  xContact: '@yourproject',
  telegram: '@yourhandle',
  extraUrl: 'https://example.com/project',
}
export function GrantApplicationForm({ projects, selectedProject, createProjectHref, application }: {
  projects: GrantProjectOption[]
  selectedProject?: string
  createProjectHref?: string
  application?: { id: string; projectId: string; answers: GrantAnswers; milestones: Milestone[]; resubmit?: boolean; versionNumber?: number }
}) {
  const router = useRouter()
  const { pending, run } = useActionToast()
  const [projectId, setProjectId] = useState(application?.projectId ?? selectedProject ?? (projects.length === 1 ? projects[0].id : ''))
  const [answerEdits, setAnswerEdits] = useState<Partial<GrantAnswers>>({})
  const projectDefaults = projects.find(({ id }) => id === projectId)?.defaults
  const answers = Object.fromEntries(fields.map(({ key }) => [key, answerEdits[key] ?? application?.answers[key] ?? (key === 'demoUrl' || key === 'xContact' ? projectDefaults?.[key] : undefined) ?? ''])) as GrantAnswers
  const [milestones, setMilestones] = useState(application?.milestones.length ? application.milestones : [emptyMilestone])
  const [error, setError] = useState('')

  function updateMilestone(index: number, patch: Partial<Milestone>) {
    setMilestones((items) => items.map((item, i) => i === index ? { ...item, ...patch } : item))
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
    const data = new FormData(event.currentTarget)
    const answers = Object.fromEntries(fields.map(({ key }) => [key, String(data.get(key) ?? '').trim()])) as GrantAnswers
    const input = { id: application?.id, projectId, answers, milestones }
    if (!isDraft) {
      const parsed = completeGrantSchema.safeParse(input)
      if (!parsed.success) {
        const issue = parsed.error.issues[0]
        const [section, key, field] = issue.path
        const label = section === 'answers'
          ? fields.find((item) => item.key === key)?.label
          : typeof key === 'number' ? `Milestone ${key + 1} ${field === 'title' ? 'title' : 'deliverable'}` : 'Milestones'
        setError(issue.code === 'too_small' ? `${label} is required.` : `${label}: ${issue.message}.`)
        return
      }
    }
    void run(async () => {
      const result = await (isDraft ? saveGrantDraft(input) : submitGrant(input))
      if (result.ok) router.push(`/grants/applications/${result.data.id}`)
      return result
    }, isDraft ? 'Draft saved' : 'Application submitted')
  }

  return (
    <form method="post" className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_18rem] lg:gap-8 xl:grid-cols-[minmax(0,1fr)_21rem]" onSubmit={handleSubmit}>
      <ApplicationChecklist projectChosen={Boolean(projectId)} projectLocked={Boolean(application)} answers={answers} milestones={milestones} />
      <fieldset disabled={pending} className="min-w-0 space-y-5 lg:col-start-1 lg:row-start-1 [&_:is(input,textarea,select)]:scroll-mt-24">
        <SectionCard title="Project and application details" className="space-y-5">
          {application ? null : (
            <Field id="grant-project" label="Hub project" required>
              <div className="flex items-center gap-2 sm:gap-3">
                <NativeSelect id="grant-project" className="min-w-0 flex-1" required value={projectId} onChange={(event) => setProjectId(event.target.value)}>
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
              onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
                const value = event.target.value
                setAnswerEdits((edits) => ({ ...edits, [key]: value }))
              },
            }
            return <Field key={key} id={key} label={label} required={'required' in options}>
              {type === 'textarea' ? (
                <Textarea id={key} name={key} maxLength={max} required placeholder={placeholders[key]} {...inputValue} />
              ) : (
                <Input
                  id={key}
                  name={key}
                  type={type === 'url' ? 'url' : 'text'}
                  inputMode={type === 'decimal' ? 'decimal' : undefined}
                  maxLength={max}
                  required={'required' in options}
                  placeholder={placeholders[key]}
                  {...inputValue}
                />
              )}
            </Field>
          })}
        </SectionCard>
        <SectionCard title="Milestones" description="Add one to three milestones. Give each a title and describe what you will deliver." className="space-y-5">
          {milestones.map(({ title, description }, index) => (
            <fieldset key={index} className="space-y-4 rounded-lg border border-line p-4">
              <legend className="px-2">Milestone {index + 1}</legend>
              <Field id={`milestone-title-${index}`} label="Title" required>
                <Input id={`milestone-title-${index}`} required maxLength={160} placeholder="For example, launch wallet integration on Fuji" value={title} onChange={(event) => updateMilestone(index, { title: event.target.value })} />
              </Field>
              <Field id={`milestone-description-${index}`} label="Deliverable" required>
                <Textarea id={`milestone-description-${index}`} required maxLength={2000} placeholder="For example, publish a Fuji demo where users can connect a wallet and send a test transaction, with a link to the setup guide." value={description} onChange={(event) => updateMilestone(index, { description: event.target.value })} />
              </Field>
              {milestones.length > 1 && <Button type="button" variant="ghost" onClick={() => setMilestones((items) => items.filter((_, i) => i !== index))}>Remove milestone {index + 1}</Button>}
            </fieldset>
          ))}
          {milestones.length < 3 && <Button type="button" variant="outline" onClick={() => setMilestones((items) => [...items, emptyMilestone])}>Add a milestone</Button>}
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
