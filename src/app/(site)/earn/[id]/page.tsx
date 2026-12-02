import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { cache } from 'react'
import { ExternalLink } from 'lucide-react'
import { BackLink } from '@/components/back-link'
import { Deadline } from '@/components/deadline'
import { PageHeader } from '@/components/layout/page-header'
import { Markdown } from '@/components/markdown'
import { SectionCard } from '@/components/section-card'
import { StatusPill } from '@/components/status-pill'
import { fromParam, pageParam, textParam } from '@/lib/params'
import { BountyStages } from '../_components/bounty-stages'
import { BountyAttribution, BountyCover } from '../_components/bounty-media'
import { getAwardSummary } from '../_lib/workflow-queries'
import { formatUtc } from '@/lib/dates'
import { canonical, plainText } from '@/lib/metadata'
import { getPublicBounty } from '../_lib/queries'
import { earnIntakeStatus } from '../_lib/intake-rules'
import { hasBountyTerms } from '../_lib/bounty-terms'

const getBounty = cache(getPublicBounty)

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const bounty = await getBounty((await params).id)
  if (!bounty) return {}
  const prose = plainText(bounty.description.replace(/!?\[[^\]]*\]\([^)]*\)|<https?:\/\/[^>]+>/g, ''))
  const description = prose
    ? plainText(bounty.description)
    : `${bounty.organization.name} · ${bounty.category} · ${bounty.reward}`
  return { title: bounty.title, description, ...canonical(`/earn/${bounty.id}`, { title: bounty.title, description }) }
}

export default async function BountyPage({ params, searchParams }: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ stage?: string | string[]; page?: string | string[]; from?: string | string[] }>
}) {
  const bounty = await getBounty((await params).id)
  if (!bounty) notFound()
  const intake = earnIntakeStatus(bounty, new Date())
  const open = intake === 'open'
  const { stage, page, from } = await searchParams
  const catalogQuery = fromParam(from)
  const awardCount = bounty.resultsAnnouncedAt ? await getAwardSummary(bounty.id) : 0
  const status = intake === 'announced' ? 'Results announced' : open ? 'Accepting submissions' : intake === 'paused' ? 'New submissions paused' : 'Submissions closed'

  return (
    <div className="container-page py-10 sm:py-14 [&_h1]:wrap-anywhere">
      <BackLink href={`/earn${catalogQuery}`}>{catalogQuery ? 'Back to bounties' : 'All bounties'}</BackLink>
      <div className="mb-3"><BountyAttribution bounty={bounty} /></div>
      <PageHeader title={bounty.title}>
        <StatusPill tone={open ? 'success' : 'neutral'}>{status}</StatusPill>
      </PageHeader>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-6">
          {bounty.coverUrl && <BountyCover src={bounty.coverUrl} sizes="(min-width: 1280px) 888px, (min-width: 1024px) calc(100vw - 392px), (min-width: 640px) calc(100vw - 48px), calc(100vw - 32px)" className="rounded-xl border border-line" />}
          <SectionCard title="The bounty"><Markdown className="max-w-[70ch] wrap-anywhere">{bounty.description}</Markdown></SectionCard>
          <SectionCard title="What to deliver"><Markdown className="max-w-[70ch] wrap-anywhere">{bounty.deliverables}</Markdown></SectionCard>
          {bounty.resultsAnnouncedAt && <SectionCard title="Results announced">
            <p>{awardCount ? `${awardCount} ${awardCount === 1 ? 'award' : 'awards'}` : 'No awards were selected.'}</p>
            {bounty.resultsNote && <Markdown className="mt-2 max-w-[70ch] wrap-anywhere">{bounty.resultsNote}</Markdown>}
            <p className="mt-2 text-sm text-fg-muted">Contributors can check their own submissions for award details.</p>
          </SectionCard>}
          {intake === 'paused' && <p className="text-sm text-fg-body">New submissions are paused.{bounty.stages.length > 0 && ' Eligible revisions can still be submitted from your receipts.'}</p>}
          {bounty.stages.length > 0 && hasBountyTerms(bounty.terms) ? (
            <BountyStages instructions={bounty.participation} githubIssueUrl={bounty.githubIssueUrl} id={bounty.id} stages={bounty.stages} active={textParam(stage, 36)} page={pageParam(page)} from={catalogQuery || undefined} open={open} resultsAnnounced={!!bounty.resultsAnnouncedAt} terms={bounty.terms} termsVersion={bounty.termsVersion} />
          ) : <SectionCard title="How to participate">
            {open ? (
              <>
                <Markdown className="max-w-[70ch] wrap-anywhere">{bounty.participation}</Markdown>
                {bounty.participationUrl && (
                  <a href={bounty.participationUrl} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex min-h-11 items-center gap-2 underline underline-offset-4">
                    Open participation link <ExternalLink className="size-4" aria-hidden /><span className="sr-only"> (opens in a new tab)</span>
                  </a>
                )}
              </>
            ) : <p>{intake === 'closed' ? 'This bounty’s deadline has passed.' : intake === 'paused' ? 'The participation link is unavailable while intake is paused.' : 'Results have been announced.'}</p>}
          </SectionCard>}
        </div>
        <aside className="min-w-0 space-y-6" aria-label="Bounty details">
          <SectionCard>
            <dl className="space-y-4">
              <div>
                <dt className="text-sm text-fg-muted">Submission deadline</dt>
                <dd className="text-fg-heading"><Deadline dateTime={bounty.deadline.toISOString()} /></dd>
                {bounty.resultsAnnouncedAt ? (
                  <dd className="mt-1 text-sm">Announced <time dateTime={bounty.resultsAnnouncedAt.toISOString()}>{formatUtc(bounty.resultsAnnouncedAt)}</time>.</dd>
                ) : intake === 'closed' && bounty.stages.length > 0 && (
                  <dd className="mt-1 text-sm">Review is underway. Results will appear here when announced.</dd>
                )}
              </div>
              <div>
                <dt className="text-sm text-fg-muted">Reward</dt>
                <dd className="break-words text-2xl text-fg-heading">{bounty.reward}</dd>
              </div>
            </dl>
          </SectionCard>
          {bounty.hubModule && bounty.githubIssueUrl && (
            <SectionCard title="Hub feature">
              <p className="break-words">{bounty.hubModule}</p>
              <a href={bounty.githubIssueUrl} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex min-h-11 items-center gap-2 underline underline-offset-4">
                Read GitHub issue <ExternalLink className="size-4" aria-hidden /><span className="sr-only"> (opens in a new tab)</span>
              </a>
            </SectionCard>
          )}
        </aside>
      </div>
    </div>
  )
}
