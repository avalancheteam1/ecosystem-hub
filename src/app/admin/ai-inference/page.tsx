import type { Metadata } from 'next'
import { PageHeader } from '@/components/layout/page-header'
import { SectionCard } from '@/components/section-card'
import { StatusPill } from '@/components/status-pill'
import { approvalKey } from '@/app/(site)/events/_lib/hackathons/ai-assessment'
import { reviewContext, rubricOrder } from '@/app/(site)/events/_lib/hackathons/ai-review'
import { grantAiDailyLimit, grantAiRetryLimit, grantAiSettingsId, grantAiUsageDay } from '@/app/(site)/grants/_lib/ai-review-policy'
import { formatUtc } from '@/lib/dates'
import { prisma } from '@/lib/db'
import { isFlagOn } from '@/lib/flag-store'
import { requireSuperAdmin } from '@/lib/guards'
import { inferenceConfigurationStatus } from '@/lib/inference'
import { workerInferenceCheckId, workerInferenceCheckState } from '@/lib/inference-check'
import { ReviewToggle } from './_components/review-toggle'
import { WorkerCheck } from './_components/worker-check'
import { TestConnection } from './_components/test-connection'

export const metadata: Metadata = { title: 'AI inference' }

export default async function AiInferencePage() {
  await requireSuperAdmin()
  const [check, settings, grantsOn] = await Promise.all([
    prisma.inferenceWorkerCheck.findUnique({ where: { id: workerInferenceCheckId } }),
    prisma.grantAiReviewSettings.findUnique({ where: { id: grantAiSettingsId } }),
    isFlagOn('grants'),
  ])
  const stageId = process.env.HACKATHON_AI_STAGE_ID
  const stage = stageId ? await prisma.hackathonStage.findUnique({
    where: { id: stageId }, include: { criteria: { orderBy: [...rubricOrder] }, hackathon: { select: { event: { select: { name: true } } } } },
  }) : null
  const active = stage && await reviewContext(prisma)
  const now = new Date()
  const worker = workerInferenceCheckState(check, now)
  const enabled = settings?.enabled ?? false
  const used = settings?.usageDay?.valueOf() === grantAiUsageDay(now).valueOf() ? settings.attempts : 0
  const config = inferenceConfigurationStatus(process.env)
  const configured = config.state === 'configured'
  const status = { configured: 'Configured', unconfigured: 'Not configured', invalid: 'Needs attention' }[config.state]

  return (
    <>
      <PageHeader title="AI inference" description="View the model connection and the Hub features that use it." />
      <div className="grid gap-4">
        <SectionCard
          title="Model connection"
          description="Managed in deployment settings"
          actions={<StatusPill tone={config.state === 'invalid' ? 'warning' : 'neutral'}>{status}</StatusPill>}
        >
          {configured ? (
            <dl className="mb-5 grid gap-4 text-sm sm:grid-cols-2">
              <div><dt className="text-fg-muted">Adapter</dt><dd className="mt-1">Chat Completions</dd></div>
              <div><dt className="text-fg-muted">Endpoint origin</dt><dd className="mt-1 break-all font-mono">{config.origin}</dd></div>
              <div><dt className="text-fg-muted">Model</dt><dd className="mt-1 break-all font-mono">{config.model}</dd></div>
              <div><dt className="text-fg-muted">API key</dt><dd className="mt-1">{config.keySet ? 'Set in deployment' : 'Not set (local connection)'}</dd></div>
            </dl>
          ) : (
            <p className="mb-5 text-sm text-fg-muted">
              Check <code>AI_API_BASE_URL</code>, <code>AI_MODEL</code>, and <code>AI_API_KEY</code> in deployment settings to test the connection.
            </p>
          )}
          <div className="space-y-4">
            <TestConnection available={configured} />
            <WorkerCheck {...worker} finishedAt={check?.finishedAt ? formatUtc(check.finishedAt) : undefined} />
          </div>
        </SectionCard>
        <SectionCard title="External verification" description="Source checks run in the Grants worker for each submitted revision.">
          <dl className="space-y-3 text-sm">
            <div>
              <dt className="font-medium">Project website and submitted demo</dt>
              <dd className="text-fg-muted">Checks public HTTPS page availability. No credential required.</dd>
            </div>
            <div>
              <dt className="font-medium">Project X account or post</dt>
              <dd className="text-fg-muted">
                Set the optional <code className="break-all">GRANTS_X_BEARER_TOKEN</code> secret on the worker to enable X reads.
                At most one X read is issued per review attempt, within the daily Grants review limit.
              </dd>
            </div>
          </dl>
        </SectionCard>
        <SectionCard
          title="Automatic Grants review"
          description="Runs on new submissions and submitted updates."
          actions={<StatusPill tone={enabled && grantsOn && worker.state === 'passed' && used < grantAiDailyLimit ? 'success' : 'warning'}>
            {!enabled ? 'Paused' : !grantsOn ? 'Mini Grants off' : worker.state !== 'passed' ? 'Worker test required' : used >= grantAiDailyLimit ? 'Daily limit reached' : 'Enabled'}
          </StatusPill>}
        >
          <div className="grid gap-3 text-sm">
            <div className="flex flex-wrap justify-between gap-2">
              <label htmlFor="grant-attempts">Daily attempt limit (UTC)</label>
              <strong>{used} of {grantAiDailyLimit} attempts</strong>
            </div>
            <progress id="grant-attempts" value={used} max={grantAiDailyLimit} className="h-2 w-full overflow-hidden rounded-full bg-surface-hover [&::-moz-progress-bar]:bg-info [&::-webkit-progress-bar]:bg-surface-hover [&::-webkit-progress-value]:bg-info" />
            <div className="flex flex-wrap justify-between gap-2">
              <span>Retries per submitted revision</span><strong>Up to {grantAiRetryLimit}</strong>
            </div>
            <p className="text-fg-muted">
              Retries count toward the daily limit. Queued reviews wait while paused or at the limit. Staff can keep reviewing and shortlisting.
            </p>
            <p className="text-fg-muted">
              Reviews wait for an approved zero data retention route. Test the worker after changing its endpoint, model, key, or route approval.
            </p>
            {!enabled && (!grantsOn || worker.state !== 'passed') && (
              <p className="text-fg-muted">Enable Mini Grants and pass the worker test to resume.</p>
            )}
            <div><ReviewToggle enabled={enabled} canResume={grantsOn && worker.state === 'passed'} /></div>
          </div>
        </SectionCard>
        {stageId && (
          <SectionCard title="Hackathon evidence checks" actions={<StatusPill tone={active ? 'success' : 'warning'}>{active ? 'Enabled' : 'Paused'}</StatusPill>}>
            {stage ? (
              <div className="space-y-2 text-sm">
                <p>{stage.hackathon.event.name} · {stage.name}</p>
                <p>{stage.aiScreensUsed} quick screens and {stage.aiAssessmentsUsed} deeper assessments used</p>
                <p>Review the rubric and evidence indicators with the privacy owner before setting HACKATHON_AI_APPROVAL.</p>
                <code className="block break-all">{approvalKey(stage)}</code>
                <p>Requires judging to be open, both attempt limits, a verified zero retention route and the hackathon AI feature flag.</p>
              </div>
            ) : <p>Check HACKATHON_AI_STAGE_ID in deployment settings.</p>}
          </SectionCard>
        )}
      </div>
    </>
  )
}
