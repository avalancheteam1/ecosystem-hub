import Link from 'next/link'
import { ArrowRight, Check, LockKeyhole } from 'lucide-react'
import { Pager } from '@/components/layout/pager'
import { Markdown } from '@/components/markdown'
import { SectionCard } from '@/components/section-card'
import { Button } from '@/components/ui/button'
import { getCurrentUser } from '@/lib/session'
import { formatUtc } from '@/lib/dates'
import { getContributorProgress } from '../_lib/workflow-queries'
import { contributorStatus, newSubmissionError, type StageGate } from '../_lib/stage-rules'
import { SubmissionForm } from './submission-form'
import { SubmissionStatusPill } from './submission-status-pill'

type Stage = StageGate & { deliverables: string; requiresPullRequest: boolean }

export async function BountyStages({ id, stages, active, page, from, open, resultsAnnounced, instructions, githubIssueUrl, terms, termsVersion }: {
  id: string; stages: Stage[]; active?: string; page: number; from?: string; open: boolean; resultsAnnounced: boolean; instructions: string; githubIssueUrl: string | null; terms: string | null; termsVersion: number
}) {
  const user = await getCurrentUser()
  const stage = stages.find((item) => item.id === active) ?? stages[0]
  const finalId = stages.at(-1)?.id
  const isFinal = stage.id === finalId
  const progress = user ? await getContributorProgress(id, stage.id, page) : { attempts: [], rows: [], hasMore: false, eligibleParents: [] }
  const blocked = open ? newSubmissionError(stage, isFinal, progress.attempts) : 'Submissions are closed.'
  const stageParams = (stageId: string) => ({ stage: stageId, ...(from && { from }) })
  const stageHref = (stageId: string) => `?${new URLSearchParams(stageParams(stageId))}`
  const signIn = `/sign-in?next=${encodeURIComponent(`/earn/${id}${stageHref(stage.id)}`)}`

  return (
    <div className="space-y-6">
      <SectionCard title={stages.length > 1 ? 'Bounty stages' : 'Submission'}>
        <Markdown className="mb-4 wrap-anywhere">{instructions}</Markdown>
        {stages.length > 1 && <ol className="mb-5 grid gap-3 sm:grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))]">
          {stages.map((item, index) => {
            const previous = stages[index - 1]
            const locked = previous && !progress.attempts.some((entry) => entry.stageId === previous.id && entry.status === 'approved')
            const approved = item.id !== finalId && progress.attempts.some((entry) => entry.stageId === item.id && entry.status === 'approved')
            const Icon = approved ? Check : locked ? LockKeyhole : ArrowRight
            return (
              <li key={item.id} className="min-w-0">
                <Link href={stageHref(item.id)} aria-current={item.id === stage.id ? 'step' : undefined} className={`flex h-full min-h-11 flex-col gap-2 rounded-lg border p-4 text-fg-body ${item.id === stage.id ? 'border-brand bg-surface-2' : 'border-line bg-surface-1 hover:border-brand'}`}>
                  <span className="flex justify-between gap-2 text-sm">Stage {item.position}{item.id === finalId ? ' · Final' : ''}<Icon className="size-4" aria-hidden /></span>
                  <span className="break-words font-medium text-fg-heading">{item.title}</span>
                  {item.requiresPullRequest && <span className="text-sm">GitHub PR</span>}
                  {(approved || locked) && <span className="text-sm">{approved ? 'Approved' : `Unlocks after approval of “${previous.title}”.`}</span>}
                </Link>
              </li>
            )
          })}
        </ol>}
        <h3 className="mb-2 text-lg">{stage.title}</h3>
        {stage.deliverables && <Markdown className="wrap-anywhere">{stage.deliverables}</Markdown>}
        {open && blocked && <p className="mt-3 text-sm text-fg-body">{blocked}</p>}
        {open && !user && <Button asChild className="mt-4"><Link href={signIn}>Sign in to contribute</Link></Button>}
      </SectionCard>
      {progress.rows.length > 0 && <SectionCard title="Your submissions">
        <ul className="divide-y divide-line">
          {progress.rows.map((entry) => (
            <li key={entry.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
              <Link href={`/earn/${id}/receipts/${entry.id}`} className="flex min-h-11 flex-col justify-center gap-0.5">
                <span className="break-words underline underline-offset-4">{stage.title} · revision {entry.revision}</span>
                <span className="text-sm text-fg-muted">Submitted <time dateTime={entry.createdAt.toISOString()}>{formatUtc(entry.createdAt)}</time></span>
              </Link>
              <SubmissionStatusPill label={contributorStatus(entry.status, { final: isFinal, announced: resultsAnnounced, awarded: !!entry.award, cancelled: false })} />
            </li>
          ))}
        </ul>
        <div className="[&_a]:min-h-11 [&_a]:min-w-11"><Pager page={page} hasMore={progress.hasMore} params={stageParams(stage.id)} /></div>
      </SectionCard>}
      {!progress.rows.length && page > 1 && (
        <div className="[&_a]:min-h-11 [&_a]:min-w-11"><Pager page={page} hasMore={false} params={stageParams(stage.id)} empty /></div>
      )}
      {user && !blocked && <SectionCard title="Submit stage work">
        <SubmissionForm key={stage.id} bountyId={id} stageId={stage.id} requiresPullRequest={stage.requiresPullRequest} githubIssueUrl={githubIssueUrl} terms={terms} termsVersion={termsVersion}
          eligibleParents={stage.id === stages[0].id ? undefined : progress.eligibleParents} />
      </SectionCard>}
    </div>
  )
}
