import type { Metadata } from 'next'
import { PageHeader } from '@/components/layout/page-header'
import { SectionCard } from '@/components/section-card'
import { StatusPill } from '@/components/status-pill'
import { formatUtc } from '@/lib/dates'
import { prisma } from '@/lib/db'
import { emailDef, emailMode, EMAILS, type EmailKind } from '@/lib/emails'
import { requireSuperAdmin } from '@/lib/guards'
import { EmailModeSelect, EmailPreview } from './_components/email-controls'

export const metadata: Metadata = { title: 'Emails' }

export default async function EmailsPage() {
  await requireSuperAdmin()
  const rows = await prisma.emailSetting.findMany()
  const users = await prisma.user.findMany({ where: { id: { in: rows.flatMap((r) => (r.updatedById ? [r.updatedById] : [])) } }, select: { id: true, name: true } })
  const byKind = new Map(rows.map((r) => [r.kind, r]))
  const groups = Map.groupBy(Object.keys(EMAILS) as EmailKind[], (kind) => emailDef(kind).group)
  return (
    <>
      <PageHeader title="Emails" description="Every email the hub sends. Changes take effect right away." />
      <dl className="mb-6 grid gap-x-3 gap-y-1 text-sm text-fg-muted sm:grid-cols-[auto_1fr]">
        <dt className="text-fg-heading">Active</dt><dd>The email is sent.</dd>
        <dt className="text-fg-heading">Confirmation</dt><dd>Whoever triggers it sees the recipients first and has to confirm. If they cancel, nothing happens.</dd>
        <dt className="text-fg-heading">Off</dt><dd>The action still works, but no email goes out.</dd>
      </dl>
      <div className="grid gap-6">
        {[...groups].map(([group, kinds]) => (
          <SectionCard key={group} title={group}>
            <ul className="divide-y divide-line">
              {kinds.map((kind) => {
                const def = emailDef(kind)
                const row = byKind.get(kind)
                const by = row?.updatedById ? users.find((u) => u.id === row.updatedById)?.name ?? 'a deleted user' : null
                const { subject, html } = def.render(def.sample)
                return (
                  <li key={kind} className="flex flex-wrap items-center justify-between gap-4 py-4 first:pt-0 last:pb-0">
                    <div className="min-w-0 flex-1 basis-64">
                      <h3 className="text-fg-heading">{def.label}</h3>
                      <p className="mt-1 text-sm text-fg-muted">When: {def.trigger}</p>
                      <p className="text-sm text-fg-muted">To: {def.recipients}</p>
                      {!def.locked && <p className="mt-1 text-xs text-fg-faint">{row ? `Last changed ${formatUtc(row.updatedAt)}${by ? ` by ${by}` : ''}` : 'Never changed'}</p>}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <EmailPreview label={def.label} subject={subject} html={html.replace('cid:logo', '/email/Team1_Text_Main.png')} />
                      {def.locked ? <StatusPill tone="success">Always active</StatusPill> : <EmailModeSelect kind={kind} label={def.label} mode={emailMode(kind, row?.mode)} />}
                    </div>
                  </li>
                )
              })}
            </ul>
          </SectionCard>
        ))}
      </div>
    </>
  )
}
