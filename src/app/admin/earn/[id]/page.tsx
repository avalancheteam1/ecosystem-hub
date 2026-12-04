import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { BackLink } from '@/components/back-link'
import { CopyButton } from '@/components/copy-button'
import { DataTable } from '@/components/data-table'
import { PageHeader } from '@/components/layout/page-header'
import { Markdown } from '@/components/markdown'
import { SectionCard } from '@/components/section-card'
import { StatusPill } from '@/components/status-pill'
import { Button } from '@/components/ui/button'
import { Pager } from '@/components/layout/pager'
import { fromParam, pageParam, withFrom } from '@/lib/params'
import { can } from '@/lib/permissions'
import { requirePermission } from '@/lib/guards'
import { isFlagOn } from '@/lib/flag-store'
import { approvedNoticeCopy } from '@/app/(site)/earn/_lib/result-notices'
import { earnIntakeStatus } from '@/app/(site)/earn/_lib/intake-rules'
import { EARN_PAGE_SIZE } from '@/app/(site)/earn/_lib/rules'
import { getResultsForPublishing, listPrivateSelections } from '@/app/(site)/earn/_lib/workflow-queries'
import { ResultsAction } from '../_components/results-action'
import { RemoveSelection } from '../_components/review-form'
import { formatUtc } from '@/lib/dates'
import { getBountyForPublishing, listEarnOrganizationOptions } from '@/app/(site)/earn/_lib/queries'
import { BountyForm } from '../_components/bounty-form'
import { PublicationButton } from '../_components/publication-button'
import { IntakeButton } from '../_components/intake-button'
import { RequestPayoutWalletButton } from '../_components/request-payout-wallet-button'

export const metadata: Metadata = { title: 'Manage bounty' }

export default async function ManageBountyPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ page?: string | string[]; from?: string | string[] }> }) {
  const user = await requirePermission('earn.publish')
  const bounty = await getBountyForPublishing((await params).id)
  if (!bounty) notFound()
  const published = Boolean(bounty.publishedAt)
  const earnOn = await isFlagOn('earn')
  const search = await searchParams
  const page = pageParam(search.page)
  const from = fromParam(search.from)
  const { publishedAt, id, resultsAnnouncedAt, cancelledAt, cancellationReason, ...draft } = bounty
  const editable = !cancelledAt && !resultsAnnouncedAt
  const result = (published || editable) && bounty.stages.length ? await getResultsForPublishing(id, page) : null
  const organizations = editable ? await listEarnOrganizationOptions() : []
  const activity = !!resultsAnnouncedAt || !!result?.submitted
  const now = new Date()
  const early = bounty.deadline > now
  const intake = earnIntakeStatus(bounty, now)
  const final = bounty.stages.at(-1)
  const canReview = can(user, 'earn.review')
  const selections = published && editable && final && canReview && can(user, 'earn.finalize') ? await listPrivateSelections(id, page) : null
  const noticeCopyAvailable = published && editable && final ? approvedNoticeCopy() !== null : false
  return (
    <>
      <BackLink href={`/admin/earn${from}`}>Earn publishing</BackLink>
      <PageHeader title={bounty.title} description={cancelledAt ? `Cancelled ${formatUtc(cancelledAt)}` : publishedAt ? `Published ${formatUtc(publishedAt)}${earnOn ? '' : ' · Earn is turned off'}` : 'Private draft'}>
        {earnOn && published && !cancelledAt && <Button asChild variant="outline"><Link href={`/earn/${bounty.id}`}>View public brief</Link></Button>}
      </PageHeader>
      <div className="space-y-6">
        <SectionCard title="Publication" description={published && editable ? 'You can edit this brief until results are announced.' : !published ? 'Publishing uses the last saved draft.' : undefined}>
          {cancelledAt ? <p className="whitespace-pre-wrap break-words">Staff reason · {cancellationReason}</p> : (
            <div className="flex flex-wrap items-center gap-3">
              {published && activity ? <p>This bounty has recorded activity and must stay published.</p> : <PublicationButton key={bounty.revision} id={id} revision={bounty.revision} published={published} />}
              {published && user.isSuperAdmin && !resultsAnnouncedAt && <ResultsAction action="cancel" id={id} revision={bounty.revision} />}
            </div>
          )}
        </SectionCard>
        {published && !cancelledAt && <SectionCard title="Submission intake" description="Pausing intake keeps the bounty public and does not block eligible revisions. External submission links are not controlled by the Hub.">
          <div className="flex flex-wrap items-center gap-3">
            <p>{intake === 'open' ? 'Accepting new submissions' : intake === 'paused' ? 'New submissions paused' : 'Submissions closed'}</p>
            {(intake === 'open' || intake === 'paused') && <IntakeButton id={id} revision={bounty.revision} paused={intake === 'paused'} />}
          </div>
        </SectionCard>}
        {!editable && bounty.stages.length > 0 && <SectionCard title="Stages">
          <ol className="space-y-3">{bounty.stages.map((stage) => <li key={stage.id} className="break-words">
            <p>{stage.position}. {stage.title}{stage.requiresPullRequest ? ' · GitHub PR' : ''}</p>
            {stage.deliverables && <Markdown className="wrap-anywhere text-sm">{stage.deliverables}</Markdown>}
          </li>)}</ol>
        </SectionCard>}
        {published && result && !cancelledAt && <SectionCard title={resultsAnnouncedAt ? 'Announced awards' : 'Results'}>
          {resultsAnnouncedAt ? <p className="mb-4 text-sm text-fg-body">Announced {formatUtc(resultsAnnouncedAt)}</p> : (
            <div className="mb-4 space-y-1 text-sm text-fg-body">
              <p>{selections && `${selections.total} privately selected · `}{result.submitted} total entries</p>
              <p>{final?.approvalLimit == null ? 'Final-stage approval limit is unset.' : `Final-stage approval limit: ${final.approvalLimit}`}</p>
              <p>{noticeCopyAvailable ? 'Approved result notices are configured.' : 'Result notices are unavailable until approved copy is available.'}</p>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {canReview && <Button asChild variant="outline"><Link href={`/admin/earn/review?bounty=${id}`}>Review submissions</Link></Button>}
            {user.isSuperAdmin && !resultsAnnouncedAt && selections && <ResultsAction action="announce" id={id} revision={bounty.revision} selected={selections.total} deadline={formatUtc(bounty.deadline)} early={early} />}
          </div>
          {selections && <div className="mt-4">
            <h3 className="text-lg">Private selections</h3>
            <DataTable id="admin-earn-selections" noun={['selection', 'selections']} total={selections.total} empty="No private selections on this page."
              columns={[
                { key: 'name', label: 'Contributor', hideable: false },
                { key: 'revision', label: 'Revision' },
                { key: 'actions', label: 'Actions' },
              ]}
              rows={selections.rows.map((entry, index) => {
                const entryLabel = `${entry.contributor.name}, revision ${entry.revision} (selection ${index + 1})`
                return { id: entry.id, cells: {
                  name: entry.contributor.name,
                  revision: entry.revision,
                  actions: <div className="flex flex-wrap gap-2">
                    <Button asChild variant="outline" className="min-h-11">
                      <Link href={`${withFrom(`/admin/earn/review/${entry.id}`, { bounty: id, status: 'approved' })}#remove-selection`} aria-label={`Review selection for ${entryLabel}`}>Review selection</Link>
                    </Button>
                    {entry.canRemove && <RemoveSelection key={entry.version} bountyId={id} id={entry.id} version={entry.version} entryLabel={entryLabel} />}
                  </div>,
                } }
              })}
            />
            <div className="[&_a]:min-h-11"><Pager page={page} hasMore={selections.hasMore} params={{ from }} total={selections.total} pageSize={EARN_PAGE_SIZE} empty={!selections.rows.length} /></div>
          </div>}
          {resultsAnnouncedAt && <div className="mt-4">
            <DataTable id="admin-earn-awards" noun={['award', 'awards']} total={result.total} empty="No awards on this page."
              columns={[
                { key: 'name', label: 'Contributor', hideable: false },
                { key: 'reward', label: 'Reward' },
                { key: 'status', label: 'Reward status' },
                { key: 'wallet', label: 'Wallet verification' },
                { key: 'note', label: 'Staff note' },
                { key: 'actions', label: 'Actions' },
              ]}
              rows={result.rows.map((award) => {
                const requested = !!award.payoutWalletRequestedAt
                const verified = !!award.payoutWalletVerifiedAt
                return { id: award.id, cells: {
                  name: award.submission?.contributor.name ?? 'Former contributor',
                  reward: award.reward,
                  status: award.rewardedAt ? `Recorded ${formatUtc(award.rewardedAt)}` : 'Awaiting external reward',
                  wallet: <div className="space-y-1">
                    <StatusPill tone={verified ? 'success' : requested ? 'info' : 'neutral'}>
                      {verified ? 'Verified' : requested ? 'Requested' : 'Not requested'}
                    </StatusPill>
                    <p className="text-sm text-fg-muted">Avalanche C-Chain</p>
                    {verified && award.payoutWalletAddress && <div className="flex items-center gap-2">
                      <code className="wrap-anywhere text-xs">{award.payoutWalletAddress}</code>
                      <CopyButton value={award.payoutWalletAddress} label="Copy verified wallet address" size="icon" />
                    </div>}
                  </div>,
                  note: award.rewardNote && <p className="whitespace-pre-wrap wrap-anywhere">{award.rewardNote}</p>,
                  actions: !award.rewardedAt && <div className="flex flex-wrap gap-2">
                    {!requested && award.submission?.id && <RequestPayoutWalletButton id={award.id} bountyId={id} />}
                    {(!requested || verified) && <ResultsAction action="reward" id={award.id} bountyId={id} />}
                  </div>,
                } }
              })}
            />
          </div>}
          {resultsAnnouncedAt && <div className="[&_a]:min-h-11"><Pager page={page} hasMore={result.hasMore} params={{ from }} total={result.total} pageSize={EARN_PAGE_SIZE} empty={!result.rows.length} /></div>}
        </SectionCard>}
        {editable && <BountyForm key={bounty.revision} id={id} initial={draft} organizations={organizations} published={published} stagesLocked={activity} />}
      </div>
    </>
  )
}
