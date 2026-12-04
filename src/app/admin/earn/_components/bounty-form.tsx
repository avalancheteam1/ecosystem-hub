'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { DateTimeInput, toUtcIso } from '@/components/date-time-input'
import { Field } from '@/components/field'
import { ImageUploadField } from '@/components/image-upload-field'
import { MarkdownField } from '@/components/markdown-field'
import { SectionCard } from '@/components/section-card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { useActionToast } from '@/hooks/use-action-toast'
import { utcToZoned } from '@/lib/timezones'
import { DEFAULT_EARN_ORGANIZATION_ID } from '@/app/(site)/earn/_lib/organizations'
import { hasBountyTerms } from '@/app/(site)/earn/_lib/bounty-terms'
import { createBountyDraft, saveBountyDraft } from '@/app/(site)/earn/_lib/actions'
import { blankStage, StageFields, type DraftStage } from './stage-fields'
import { earnCategories, isEarnDeadlineSet, type EarnStageInput } from '@/app/(site)/earn/_lib/schemas'

type Draft = {
  revision: number
  title: string
  description: string
  deliverables: string
  participation: string
  participationUrl: string | null
  category: string
  reward: string
  deadline: Date
  hubModule: string | null
  githubIssueUrl: string | null
  terms: string | null
  organizationId: string
  organization: { name: string }
  coverUrl: string | null
  stages: (EarnStageInput & { id: string })[]
}

export function BountyForm({ id: preallocatedId, initial, organizations, published = false, stagesLocked = false }: {
  id: string; initial?: Draft; organizations: { id: string; name: string }[]; published?: boolean; stagesLocked?: boolean
}) {
  const router = useRouter()
  const { pending, run } = useActionToast()
  const [id] = useState(preallocatedId)
  const [deadline, setDeadline] = useState(() => utcToZoned(initial && isEarnDeadlineSet(initial.deadline) ? initial.deadline : undefined, 'UTC'))
  const savedStages = initial?.stages
  const [submissions, setSubmissions] = useState<'hub' | 'external' | 'confirmed-external'>(!initial || initial.stages.length > 0 ? 'hub' : 'external')
  const native = submissions === 'hub'
  const confirmExternal = !!savedStages?.length
  const [removedStageIds, setRemovedStageIds] = useState<string[]>([])
  const [termsMissing, setTermsMissing] = useState(false)
  const [stages, setStages] = useState<DraftStage[]>(() => initial?.stages.length
    ? initial.stages.map((stage) => ({ ...stage, key: stage.id }))
    : [blankStage('first', 'Submission')])
  const [feature, setFeature] = useState(initial ? initial.hubModule !== null : false)
  const [coverUrl, setCoverUrl] = useState(initial?.coverUrl ?? null)
  const [markdown, setMarkdown] = useState({
    description: initial?.description ?? '',
    deliverables: initial?.deliverables ?? '',
    participation: initial?.participation ?? '',
    terms: initial?.terms ?? '',
  })
  function editMarkdown(field: keyof typeof markdown, value: string) {
    setMarkdown((current) => ({ ...current, [field]: value }))
  }

  function changeSubmissions(mode: typeof submissions) {
    if (stagesLocked || (mode === 'external' && confirmExternal)) return
    setSubmissions(mode)
    setTermsMissing(false)
  }

  function removeStage(stage: DraftStage) {
    if (stagesLocked) return
    setStages((current) => current.filter((item) => item.key !== stage.key))
    const stageId = stage.id
    if (stageId) setRemovedStageIds((current) => current.includes(stageId) ? current : [...current, stageId])
  }

  const defaultOrganization = organizations.find((org) => org.id === DEFAULT_EARN_ORGANIZATION_ID)
  const savedOrganizationUnavailable = initial && !organizations.some((org) => org.id === initial.organizationId)

  return (
    <form className="space-y-6" onSubmit={async (event) => {
      event.preventDefault()
      const form = event.currentTarget
      const terms = native ? markdown.terms.trim() || null : null
      if (published && native && !hasBountyTerms(terms)) {
        setTermsMissing(true)
        requestAnimationFrame(() => (form.querySelector<HTMLElement>('#earn-terms') ?? form.querySelector<HTMLElement>('#earn-terms-error'))?.focus())
        return
      }
      const fields = new FormData(form)
      const text = (name: string) => String(fields.get(name) ?? '').trim()
      const prStage = stages.find((stage) => stage.requiresPullRequest)?.key ?? stages.at(-1)?.key
      const organizationId = text('organizationId')
      const draft = {
        title: text('title'),
        description: markdown.description.trim(),
        deliverables: markdown.deliverables.trim(),
        participation: markdown.participation.trim(),
        participationUrl: text('participationUrl') || null,
        reward: text('reward'),
        category: text('category') as typeof earnCategories[number],
        deadline: deadline ? toUtcIso(deadline, 'UTC') || deadline : null,
        hubModule: feature ? text('hubModule') : null,
        githubIssueUrl: feature ? text('githubIssueUrl') || null : null,
        terms,
        organizationId: organizationId && organizationId !== initial?.organizationId ? organizationId : undefined,
        coverUrl: initial && coverUrl === initial.coverUrl ? undefined : coverUrl,
        stages: native ? stages.map((stage) => ({
          ...(initial && stage.id ? { id: stage.id } : {}),
          title: stage.title, deliverables: stage.deliverables, submissionPolicy: stage.submissionPolicy, approvalLimit: stage.approvalLimit,
          requiresPrevApproval: stage.requiresPrevApproval,
          requiresPullRequest: stagesLocked ? stage.requiresPullRequest : feature && stage.key === prStage,
        })) : [],
      }
      if (initial) {
        const confirmedRemovals = submissions === 'confirmed-external' ? initial.stages.map((stage) => stage.id) : removedStageIds
        const { stages: nextStages, ...brief } = draft
        const stagesChanged = nextStages.length !== initial.stages.length || nextStages.some((stage, index) => {
          const saved = initial.stages[index]
          return stage.id !== saved.id || (Object.keys(stage) as (keyof typeof stage)[]).some((field) => stage[field] !== saved[field])
        })
        await run(() => saveBountyDraft({
          id, revision: initial.revision,
          draft: !published || stagesChanged || confirmedRemovals.length ? draft : brief,
          ...(confirmedRemovals.length ? { removedStageIds: confirmedRemovals } : {}),
        }), published ? 'Bounty saved' : 'Draft saved')
      } else {
        await run(() => createBountyDraft({ id, draft }), 'Draft created', () => router.push(`/admin/earn/${id}`))
      }
    }}>
      <SectionCard title="Bounty brief">
        <div className="grid gap-5 sm:grid-cols-2">
          <p className="text-sm text-fg-muted sm:col-span-2">{published ? 'Fields marked * are required to save changes.' : 'Fields marked * are required to publish. You can save an incomplete draft.'}</p>
          <Field id="title" label="Title" required={published} requiredForPublication={!published} className="sm:col-span-2"><Input id="title" name="title" defaultValue={initial?.title} maxLength={160} required={published} className="h-11" /></Field>
          <Field id="earn-organization" label="Organization" required className="sm:col-span-2">
            <NativeSelect id="earn-organization" name="organizationId" defaultValue={initial?.organizationId ?? defaultOrganization?.id ?? ''}>
              {!initial && !defaultOrganization && <option value="">team1 (default)</option>}
              {savedOrganizationUnavailable && <option value={initial.organizationId}>{initial.organization.name} (current)</option>}
              {organizations.map((org) => <option key={org.id} value={org.id}>{org.name}</option>)}
            </NativeSelect>
            <p className="text-sm text-fg-muted">The optional issuer logo is shared by its bounties. <Link href="/admin/earn/organizations" className="underline underline-offset-4">Manage organization logos</Link></p>
          </Field>
          <ImageUploadField kind="earn-cover" ownerId={id} value={coverUrl} onChange={setCoverUrl} label="Bounty cover (optional)" className="sm:col-span-2" />
          <div className="space-y-5 sm:col-span-2">
            <MarkdownField id="description" label="Description" value={markdown.description} onChange={(value) => editMarkdown('description', value)} maxLength={6000} rows={4} required={published} requiredForPublication={!published} />
            <MarkdownField id="deliverables" label="Deliverables" value={markdown.deliverables} onChange={(value) => editMarkdown('deliverables', value)} maxLength={6000} rows={3} required={published} requiredForPublication={!published} />
            <MarkdownField id="participation" label="How to participate" hint="Explain where contributors should send their work and include any applicable terms." value={markdown.participation} onChange={(value) => editMarkdown('participation', value)} maxLength={4000} rows={3} required={published} requiredForPublication={!published} />
          </div>
          <Field id="participation-url" label={native ? 'Participation link (optional)' : 'External participation link'} required={published && !native} requiredForPublication={!published && !native} className="sm:col-span-2">
            <Input id="participation-url" name="participationUrl" type="url" defaultValue={initial?.participationUrl ?? ''} maxLength={2000} required={published && !native} className="h-11" />
            {!native && <p className="text-sm text-fg-muted">An HTTPS link is required to publish an external bounty.</p>}
          </Field>
          <Field id="reward" label="Reward" required={published} requiredForPublication={!published}><Input id="reward" name="reward" defaultValue={initial?.reward} maxLength={160} required={published} className="h-11" /></Field>
          <Field id="deadline" label="Deadline" required={published} requiredForPublication={!published}><DateTimeInput id="deadline" value={deadline} onChange={setDeadline} timeZone="UTC" required={published} /></Field>
          <Field id="category" label="Work type" required>
            <NativeSelect id="category" name="category" required defaultValue={initial?.category ?? 'Development'}>{earnCategories.map((category) => <option key={category}>{category}</option>)}</NativeSelect>
          </Field>
          <Field id="bounty-type" label="Bounty type" required>
            <NativeSelect id="bounty-type" value={feature ? 'feature' : 'standard'} required disabled={stagesLocked} onChange={(event) => setFeature(event.target.value === 'feature')}>
              <option value="standard">Standard bounty</option>
              <option value="feature">Hub feature</option>
            </NativeSelect>
          </Field>
          {feature && (
            <>
              <Field id="hub-module" label="Hub module" required={published} requiredForPublication={!published}>
                <Input id="hub-module" name="hubModule" defaultValue={initial?.hubModule ?? ''} maxLength={160} required={published} className="h-11" />
              </Field>
              <Field id="github-issue" label="Public GitHub issue" required={published} requiredForPublication={!published}>
                <Input id="github-issue" name="githubIssueUrl" type="url" defaultValue={initial?.githubIssueUrl ?? ''} maxLength={500} required={published} className="h-11" />
                <p className="text-sm text-fg-muted">Hub features need both a module and an issue to publish. Verify the issue is accessible while signed out and approved for public sharing.</p>
              </Field>
            </>
          )}
        </div>
      </SectionCard>
      <StageFields enabled={native} onEnabled={(enabled) => changeSubmissions(enabled ? 'hub' : 'external')}
        onConfirmExternal={confirmExternal ? () => changeSubmissions('confirmed-external') : undefined}
        stages={stages} onStages={setStages} onRemove={removeStage} feature={feature}
        terms={markdown.terms} termsMissing={termsMissing} onTermsChange={(value) => {
          editMarkdown('terms', value)
          setTermsMissing(false)
        }} published={published} locked={stagesLocked} />
      <Button type="submit" disabled={pending}>{pending ? 'Saving…' : published ? 'Save changes' : 'Save draft'}</Button>
    </form>
  )
}
