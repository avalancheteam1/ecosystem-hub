import type { Metadata } from 'next'
import Link from 'next/link'
import { getGrantAiCalibration } from '@/app/(site)/grants/_lib/ai-calibration'
import { PageHeader } from '@/components/layout/page-header'
import { BackLink } from '@/components/back-link'
import { SectionCard } from '@/components/section-card'
import { requirePermission } from '@/lib/guards'

export const metadata: Metadata = { title: 'Shortlist calibration' }

export default async function GrantCalibrationPage() {
  const reviewer = await requirePermission('grants.review')
  const calibration = await getGrantAiCalibration(reviewer.id)
  const metrics = [
    ['Shortlisted by staff', calibration.total],
    ['Also surfaced by AI', calibration.surfaced],
    ['Missed by AI', calibration.misses.length],
    ['No comparable assessment', calibration.unassessed],
  ] as const

  return (
    <>
      <BackLink href="/admin/grants">Grants</BackLink>
      <PageHeader title="Shortlist calibration" description="Compare AI suggestions with the staff shortlist for applications in review. Only the latest submitted revision counts." />
      <SectionCard title="Current reviewer shortlist">
        {calibration.total === 0 ? (
          <p className="text-sm text-fg-muted">No shortlisted applications to compare.</p>
        ) : (
          <>
            <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {metrics.map(([label, count]) => (
                <div key={label} className="flex flex-col-reverse rounded-lg border border-line p-3">
                  <dt className="mt-1 text-sm text-fg-muted">{label}</dt>
                  <dd className="text-xl tabular-nums">{count}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-4 text-sm text-fg-muted">
              AI uses applicant-reported project evidence and available public source checks. A missed case shows why the AI did not suggest it.
            </p>
            {calibration.misses.length > 0 && (
              <details className="mt-4 border-t border-line">
                <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium">Review missed cases</summary>
                <ul className="divide-y divide-line">
                  {calibration.misses.map(({ id, project, gaps }) => (
                    <li key={id} className="py-2 text-sm">
                      <Link href={`/admin/grants/applications/${id}`} className="inline-flex min-h-11 items-center text-fg-heading hover:underline">{project}</Link>
                      <ul className="list-disc space-y-1 pl-4 text-fg-muted">
                        {gaps.map((gap) => <li key={gap}>{gap}</li>)}
                      </ul>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </>
        )}
      </SectionCard>
      {calibration.suggestedElsewhere.length > 0 && (
        <SectionCard className="mt-4" title="AI suggestions outside the shortlist"
          description="Up to 10 recent suggestions for applications that staff have yet to shortlist.">
          <ul className="divide-y divide-line">
            {calibration.suggestedElsewhere.map(({ id, project }) => (
              <li key={id}><Link href={`/admin/grants/applications/${id}`} className="inline-flex min-h-11 items-center text-sm text-fg-heading hover:underline">{project}</Link></li>
            ))}
          </ul>
        </SectionCard>
      )}
    </>
  )
}
