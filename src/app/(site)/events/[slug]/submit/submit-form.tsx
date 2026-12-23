'use client'

import { useRef, useState, type CSSProperties, type ReactNode } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Pencil, Plus, Share2, Users } from 'lucide-react'
import { toast } from 'sonner'
import { ProjectForm } from '@/app/(app)/projects/_components/project-form'
import { buildAnswersSchema } from '@/app/(site)/events/_lib/hackathons/rules'
import type { SubmissionConfirmation } from '@/app/(site)/events/_lib/hackathons/submission-confirmation'
import { submissionState } from '@/app/(site)/events/_lib/hackathons/submission-presentation'
import { saveHackathonDraft, submitToStage } from '@/app/(site)/events/_lib/hackathons/submission-actions'
import { checkTrackSelection, MAX_SUBMISSION_TRACKS } from '@/app/(site)/events/_lib/hackathons/submissions'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { ConfirmButton } from '@/components/confirm-button'
import { ChipToggle } from '@/components/chip-toggle'
import { MAX_SPONSOR_PRIZES, sponsorPrizeLabel } from '@/app/(site)/events/_lib/hackathons/sponsor-prizes'
import { SectionCard } from '@/components/section-card'
import { StatusPill } from '@/components/status-pill'
import { AnswerFields, type AnswerField, type Answers } from '@/components/answer-fields'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Field } from '@/components/field'
import { Textarea } from '@/components/ui/textarea'
import { useActionToast } from '@/hooks/use-action-toast'
import { PROJECT_MATURITY, type ProjectMaturity } from '@/lib/project-maturity'
import { cn } from '@/lib/utils'
import { StopSharingDraftButton } from '../../_components/hackathon/participant-buttons'

type ProjectOption = { id: string; slug: string; name: string; tagline: string; imageUrl: string | null; maturity: string | null; versionNumber: number; sealed: boolean; members: number; submittedVersion: number | null; missing: string[] }

type CountryProps = { optionalProjectFields: readonly string[]; countries: { code: string; name: string }[]; defaultCountry: string | null }

function NewProjectDialog({ onCreated, primary, countries, defaultCountry, optionalProjectFields }: { onCreated: (id: string) => void; primary?: boolean } & CountryProps) {
  const [open, setOpen] = useState(false)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant={primary ? 'default' : 'outline'} size={primary ? 'default' : 'sm'}><Plus aria-hidden /> New project</Button>
      </DialogTrigger>
      {/* A long form: a stray tap outside or Escape must not close it and throw the input away. Cancel and the X still do. */}
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-5xl" onInteractOutside={(e) => e.preventDefault()} onEscapeKeyDown={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle>New project</DialogTitle>
          <DialogDescription>Create it here - it’s selected for this submission when you save. Then invite your teammates under Team registration.</DialogDescription>
        </DialogHeader>
        <ProjectForm
          optionalProjectFields={optionalProjectFields}
          countries={countries}
          defaultCountry={defaultCountry}
          onCancel={() => setOpen(false)}
          onSaved={({ id }) => {
            setOpen(false)
            onCreated(id)
          }}
        />
      </DialogContent>
    </Dialog>
  )
}

/** One step of the form: a card in the left column. */
const STEP = 'min-w-0 lg:col-start-1'

export function SubmitForm(props: {
  submitPath: string
  hackathonName: string
  confirmation: SubmissionConfirmation | null
  teamNames: string[]
  projectLinks: string[]
  hackathonId: string
  stageId: string
  submissionStatus: string | null
  submittedAtLabel: string | null
  draftShared: boolean
  projects: ProjectOption[]
  /** Selected project (`?project=`); the page re-renders with its existing submission. */
  projectId: string
  /** false = the project is fixed (advanced team, or one submission per person). */
  canCreate: boolean
  /** teamIssues of the selected project: `blockers` = the server will refuse (team size), `warnings` = it won't (unregistered teammates). */
  /** Server-rendered registration status of the selected project's team. */
  teamRegistration?: ReactNode
  blockers: string[]
  warnings: string[]
  tracks: { id: string; name: string }[]
  sponsorPrizes: { id: string; title: string; sponsor: string | null; amount: string | null; description: string | null; eligibilityHint: string | null }[]
  initialSponsorPrizeIds: string[]
  chooseTracks: boolean
  requireTrackSelection: boolean
  initialTrackIds: string[]
  fields: AnswerField[]
  initialAnswers: Answers
  initialPreexisting: boolean
  initialBuilt: string
  submittedVersion: number | null
} & CountryProps) {
  const router = useRouter()
  const projectId = props.projectId
  const setProjectId = (id: string) => router.replace(`${props.submitPath}?project=${encodeURIComponent(id)}`, { scroll: false })
  const [trackIds, setTrackIds] = useState(props.initialTrackIds)
  const [sponsorPrizeIds, setSponsorPrizeIds] = useState(props.initialSponsorPrizeIds)
  const [answers, setAnswers] = useState<Answers>(props.initialAnswers)
  const [preexistingIdea, setPreexisting] = useState(props.initialPreexisting)
  const [builtDuringEvent, setBuilt] = useState(props.initialBuilt)
  const { pending, run } = useActionToast()
  const project = props.projects.find((p) => p.id === projectId)
  const submitButton = useRef<HTMLButtonElement>(null)
  const [preview, setPreview] = useState<{ confirmation: SubmissionConfirmation; name: string; number: number; teamNames: string[]; links: string[] } | null>(null)
  const back = encodeURIComponent(`${props.submitPath}?project=${projectId}`)

  const showTracks = props.chooseTracks && props.tracks.length > 0
  // Form sections in the left column; the summary column spans them all.
  const rows = 3 + Number(showTracks) + Number(props.sponsorPrizes.length > 0) + Number(props.fields.length > 0)
  const state = project ? submissionState(project, props.submissionStatus, props.submittedVersion, props.draftShared) : null

  if (!props.projects.length || !project || !state) {
    return (
      <div className="rounded-xl border border-line bg-surface-2 p-8 text-center">
        <p className="text-fg-body">You need a project to submit. Create one - your teammates join it by invite.</p>
        <div className="mt-6"><NewProjectDialog primary onCreated={setProjectId} optionalProjectFields={props.optionalProjectFields} countries={props.countries} defaultCountry={props.defaultCountry} /></div>
      </div>
    )
  }

  return (
    <>
    <form
      className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-x-8"
      onSubmit={(e) => {
        // The "New project" dialog and its milestone dialogs are React children of this form: their submit
        // events bubble up here through the portal and would submit the selected project too.
        if (e.target !== e.currentTarget) return
        e.preventDefault()
        if (props.chooseTracks) {
          const tracks = checkTrackSelection(trackIds, props.tracks.map((t) => t.id), props.requireTrackSelection)
          if (!tracks.ok) return void toast.error(tracks.reason)
        }
        if (props.submissionStatus === 'disqualified') return void toast.error('This submission was disqualified')
        if (!project || !props.confirmation) return
        const parsed = buildAnswersSchema(props.fields).safeParse(answers)
        if (!parsed.success) {
          const issue = parsed.error.issues[0]
          const control = document.getElementById(`ans-${String(issue?.path[0])}`)
          if (control instanceof HTMLFieldSetElement) control.querySelector('button')?.focus()
          else control?.focus()
          return void toast.error(issue?.message ?? 'Check your answers')
        }
        if (preexistingIdea && !builtDuringEvent.trim()) {
          document.getElementById('built')?.focus()
          return void toast.error('Explain what you built during the hackathon')
        }
        setPreview({ confirmation: props.confirmation, name: project.name, number: project.versionNumber, teamNames: props.teamNames, links: props.projectLinks })
      }}
    >
      <SectionCard className={STEP} title="Project" actions={props.canCreate && <NewProjectDialog onCreated={setProjectId} optionalProjectFields={props.optionalProjectFields} countries={props.countries} defaultCountry={props.defaultCountry} />}>
        <div role="radiogroup" aria-label="Project" className="grid gap-3">
          {props.projects.map((p) => (
            <label key={p.id} className={cn('flex cursor-pointer items-center gap-4 rounded-xl border p-4 transition-colors', projectId === p.id ? 'border-brand bg-brand/5' : 'border-line hover:border-fg-faint')}>
              <input type="radio" name="project" className="accent-[var(--color-brand)]" checked={projectId === p.id} onChange={() => setProjectId(p.id)} />
              {p.imageUrl && (
                // eslint-disable-next-line @next/next/no-img-element -- own CDN upload
                <img src={p.imageUrl} alt="" className="size-12 shrink-0 rounded-lg border border-line object-cover" />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="truncate text-fg-heading">{p.name}</p>
                  {p.submittedVersion && (p.submittedVersion === p.versionNumber && p.sealed
                    ? <StatusPill tone="success">Submitted · v{p.submittedVersion}</StatusPill>
                    : <StatusPill tone="warning">Submitted v{p.submittedVersion} · changed since</StatusPill>)}
                </div>
                <p className="truncate text-sm text-fg-muted">{p.tagline}</p>
                <p className="mt-1 text-xs text-fg-body">Stage: {PROJECT_MATURITY[p.maturity as ProjectMaturity]?.label ?? <span className="text-destructive">not set</span>}</p>
              </div>
              <p className="shrink-0 text-right text-xs text-fg-faint">Version {p.versionNumber}{p.sealed ? '' : ' · draft'}<br />{p.members} {p.members === 1 ? 'member' : 'members'}</p>
            </label>
          ))}
        </div>
        {project.missing.length > 0 && (
          <div role="alert" className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
            <p className="min-w-0 flex-1 basis-56">This project isn&apos;t complete yet - missing: {project.missing.join(', ')}.</p>
            <Button asChild variant="outline" size="sm"><Link href={`/projects/${project.slug}/edit?next=${back}`}><Pencil aria-hidden /> Complete project</Link></Button>
          </div>
        )}
      </SectionCard>

      {/* Everything about the selected project in one place: what judges get, who is on the team, what organisers see.
          After the project picker on small screens, a sticky column next to the form from lg. */}
      <aside aria-labelledby="submit-summary" className="min-w-0 lg:col-start-2 lg:row-start-1 lg:[grid-row-end:span_var(--rows)]" style={{ '--rows': rows } as CSSProperties}>
        <div className="divide-y divide-line rounded-xl border border-line bg-surface-2 lg:sticky lg:top-24 lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto">
          <div className="p-5">
            <h2 id="submit-summary" className="text-sm text-fg-heading">Your submission</h2>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
              <p className="min-w-0 break-words text-lg text-fg-heading">{project.name}</p>
              <StatusPill tone={state.tone}>{state.label}</StatusPill>
            </div>
            <p role={props.submissionStatus === 'disqualified' ? 'alert' : undefined} className="mt-2 text-sm text-fg-body">{state.note}</p>
            {props.submittedAtLabel && <p className="mt-1 text-sm text-fg-muted">Last submitted {props.submittedAtLabel}.</p>}
            <Button asChild variant="outline" size="sm" className="mt-3"><Link href={`/projects/${project.slug}/edit?next=${back}`}><Pencil aria-hidden /> Edit project</Link></Button>
          </div>
          <div className="p-5">
            {props.teamRegistration}
            {/* Shown, never enforced here: the check ran when the page loaded and a teammate may have fixed it since - the server decides on submit. */}
            {props.blockers.length > 0 && (
              <div role="alert" className="mt-3 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
                <p>This team can&apos;t submit yet:</p>
                <ul className="mt-1 list-disc space-y-1 pl-5">{props.blockers.map((b) => <li key={b}>{b}</li>)}</ul>
              </div>
            )}
            {props.warnings.map((w) => <p key={w} className="mt-3 text-xs text-fg-muted">{w}</p>)}
            <Button asChild variant="outline" size="sm" className="mt-3"><Link href={`/projects/${project.slug}`}><Users aria-hidden /> Manage team</Link></Button>
          </div>
          {/* Sharing is about the project, not this form: tracks and answers are only saved on submit. */}
          {!props.submissionStatus && (
            <div className="p-5 text-sm">
              {props.draftShared ? (
                <>
                  <h3 role="status" className="text-fg-heading">Shared with organisers</h3>
                  <p className="mt-1 text-fg-muted">They see this project&apos;s current version and team until you submit or stop sharing. Judges never see it.</p>
                  <div className="mt-3"><StopSharingDraftButton outlined hackathonId={props.hackathonId} projectId={projectId} name={project.name} disabled={pending} /></div>
                </>
              ) : (
                <>
                  <h3 className="text-fg-heading">Not ready to submit?</h3>
                  <p className="mt-1 text-fg-muted">Share a draft so the organisers can follow your progress. Judges never see it, and it doesn&apos;t count as a submission.</p>
                  <div className="mt-3">
                    <ConfirmButton destructive={false} variant="outline" disabled={pending}
                      message="Share this project's current version and team with the organisers? They can see later edits until you submit or stop sharing. This does not submit the project."
                      onConfirm={() => void run(() => saveHackathonDraft({ hackathonId: props.hackathonId, projectId }), 'Draft shared. Your project is not submitted.')}>
                      <Share2 aria-hidden /> Share draft with organisers
                    </ConfirmButton>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </aside>

      {showTracks && (
        <SectionCard className={STEP} title={<>Tracks{props.requireTrackSelection ? <span className="text-brand"> *</span> : ' (optional)'}</>}
          description={`${props.requireTrackSelection ? 'Pick at least one.' : 'You can submit without entering a track.'}${props.tracks.length > MAX_SUBMISSION_TRACKS ? ` Pick up to ${MAX_SUBMISSION_TRACKS} tracks.` : ''}`}>
          <ChipToggle label="Tracks" options={props.tracks.map((t) => ({ value: t.id, label: t.name }))} value={trackIds} onChange={setTrackIds} />
        </SectionCard>
      )}

      {props.sponsorPrizes.length > 0 && (
        <SectionCard className={STEP} title="Sponsor prizes (optional)" description="These choices are separate from tracks.">
          <div role="group" aria-label="Sponsor prizes" className="space-y-3">
            {props.sponsorPrizes.map((p) => {
              const selected = sponsorPrizeIds.includes(p.id)
              return (
                <div key={p.id} className="text-sm">
                  <label className="flex min-h-11 items-start gap-3">
                    <Checkbox className="mt-0.5" checked={selected} disabled={!selected && sponsorPrizeIds.length >= MAX_SPONSOR_PRIZES} onCheckedChange={(checked) => setSponsorPrizeIds((ids) => checked === true ? [...ids, p.id] : ids.filter((id) => id !== p.id))} />
                    <span>{sponsorPrizeLabel(p)}{p.amount && <span className="text-fg-muted"> - {p.amount}</span>}{p.eligibilityHint && <span className="block text-fg-muted">{p.eligibilityHint}</span>}</span>
                  </label>
                  {/* Native disclosure outside the label, so opening the details never toggles the checkbox. */}
                  {p.description && (
                    <details className="pl-7">
                      <summary className="flex min-h-11 cursor-pointer items-center text-fg-muted hover:text-fg-heading">Details</summary>
                      <p className="whitespace-pre-line text-fg-body">{p.description}</p>
                    </details>
                  )}
                </div>
              )
            })}
            {sponsorPrizeIds.length >= MAX_SPONSOR_PRIZES && <p role="status" className="text-sm text-fg-muted">That&apos;s the limit: a team can opt in to {MAX_SPONSOR_PRIZES} sponsor prizes. Untick one to pick another.</p>}
          </div>
        </SectionCard>
      )}

      <SectionCard className={STEP} title="Built during the hackathon?">
        <div className="space-y-3">
          <label className="flex items-start gap-3 text-sm">
            <Checkbox className="mt-0.5" checked={preexistingIdea} onCheckedChange={(c) => setPreexisting(c === true)} />
            <span>This project is based on a pre-existing idea or codebase</span>
          </label>
          {preexistingIdea && (
            <Field id="built" label="Explain what was built during the hackathon" required hint="Clearly separate pre-existing work from new contributions, and mention significant changes or optimisations.">
              <Textarea id="built" required rows={5} value={builtDuringEvent} onChange={(e) => setBuilt(e.target.value)} maxLength={5000} placeholder="New features, functionality or improvements developed during this event." />
            </Field>
          )}
        </div>
      </SectionCard>

      {props.fields.length > 0 && (
        <SectionCard className={STEP} title="Questions">
          <AnswerFields fields={props.fields} value={answers} onChange={setAnswers} />
        </SectionCard>
      )}

      <div className="lg:col-start-1"><Button ref={submitButton} type="submit" size="lg" disabled={pending || !props.confirmation || !!project.missing.length || props.submissionStatus === 'disqualified'}>{props.submittedVersion ? 'Update submission' : 'Submit project'}</Button></div>
    </form>
    <Dialog open={!!preview} onOpenChange={(open) => { if (!open && !pending) setPreview(null) }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto" onCloseAutoFocus={(event) => {
        event.preventDefault()
        submitButton.current?.focus()
      }}>
        <DialogHeader>
          <DialogTitle>Confirm {props.submittedVersion ? 'submission update' : 'submission'}</DialogTitle>
          <DialogDescription>Review the version and team judges will see for {props.hackathonName}.</DialogDescription>
        </DialogHeader>
        {preview && <div className="space-y-3 text-sm">
          <p><strong className="text-fg-heading">{preview.name}</strong> · Version {preview.number}</p>
          <p>Team: {preview.teamNames.join(', ')}</p>
          {preview.links.length > 0 && <ul aria-label="Project links" className="space-y-1">
            {[...new Set(preview.links)].map((url) => <li key={url} className="break-all">{url}</li>)}
          </ul>}
        </div>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" disabled={pending} onClick={() => setPreview(null)}>Back to form</Button>
          <Button type="button" disabled={pending || !preview} onClick={() => {
            if (!preview) return
            run(async () => {
              const result = await submitToStage({ hackathonId: props.hackathonId, stageId: props.stageId, projectId, confirmation: preview.confirmation, trackIds, sponsorPrizeIds: props.sponsorPrizes.length ? sponsorPrizeIds : undefined, answers, preexistingIdea, builtDuringEvent })
              if (result.ok) router.push(`/events/${result.data.slug}`)
              // The preview may be stale (project or team changed): back to the form with fresh data.
              else { setPreview(null); router.refresh() }
              return result
            }, props.submittedVersion ? 'Submission updated' : 'Submitted')
          }}>Confirm {props.submittedVersion ? 'update' : 'submission'}</Button>
        </div>
      </DialogContent>
    </Dialog>
    </>
  )
}
