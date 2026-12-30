import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Flag, Pencil } from 'lucide-react'
import { Markdown } from '@/components/markdown'
import { ProjectVersionView } from '@/components/project-version-view'
import { SectionCard } from '@/components/section-card'
import { StatusPill } from '@/components/status-pill'
import { Button } from '@/components/ui/button'
import { formatShortDate } from '@/lib/dates'
import { requireUser } from '@/lib/guards'
import { getCurrentUser } from '@/lib/session'
import { MilestonesPanel } from '../_components/milestones'
import { SealVersionButton } from '../_components/seal-version-button'
import { TeamPanel } from '../_components/team-panel'
import { getProjectForMember, listProjectActivityForTeam } from '../_lib/queries'
import { canEditProject, versionLabel, wasReplaced, type MilestoneStatus } from '../_lib/rules'
import { CreateOrganizationButton } from '../organizations/_components/create-organization-button'

const VISIBLE_VERSIONS = 3

type Activity = Awaited<ReturnType<typeof listProjectActivityForTeam>>[number]
// An open Mini Grant application pins the version it was submitted with. Only the applicant can open it.
type Grant = { id: string; status: string; projectVersionId: string | null; applicantId: string }
type Ctx = { slug: string; listed: string | null; pending: string | null; grants: Grant[]; viewerId: string; canEdit: boolean }
const GRANT_BADGE: Record<string, { label: string; tone: 'info' | 'success' | 'warning' }> = {
  SUBMITTED: { label: 'In Mini Grant review', tone: 'info' },
  CHANGES_REQUESTED: { label: 'Mini Grant: clarification requested', tone: 'warning' },
  APPROVED: { label: 'Mini Grant approved', tone: 'success' },
}

function VersionItem({ v, activities, c }: { v: { id: string; number: number; note: string | null; sealedAt: Date | null; updatedAt: Date; stageEntries: unknown[] }; activities: Activity[]; c: Ctx }) {
  const submitted = activities.length > 0 || v.stageEntries.length > 0
  const replaced = wasReplaced({ ...v, entries: v.stageEntries.length })
  const live = c.listed === v.id
  const inReview = c.pending === v.id
  return (
    <li className="relative">
      {submitted ? (
        <Flag aria-hidden className="absolute top-0.5 -left-[29px] size-4 rounded-sm bg-surface-2 fill-brand text-brand" />
      ) : (
        <span aria-hidden className={`absolute top-1.5 -left-[25px] size-2.5 rounded-full border ${v.sealedAt ? 'border-line bg-surface-0' : 'border-brand bg-brand'}`} />
      )}
      <p className="flex flex-wrap items-center gap-2">
        <Link href={`/projects/${c.slug}/versions/${v.number}`} className="text-sm text-fg-heading hover:underline">{versionLabel(v)}</Link>
        {live && <Link href={`/tooling/${c.slug}`} className="hover:opacity-80"><StatusPill tone="success">Live on Developer Tooling</StatusPill></Link>}
        {inReview && (c.canEdit ? <Link href="/tooling/submit" className="hover:opacity-80"><StatusPill tone="info">In Developer Tooling review</StatusPill></Link> : <StatusPill tone="info">In Developer Tooling review</StatusPill>)}
        {c.grants.filter((g) => g.projectVersionId === v.id && GRANT_BADGE[g.status]).map((g) => {
          const pill = <StatusPill tone={GRANT_BADGE[g.status]!.tone}>{GRANT_BADGE[g.status]!.label}</StatusPill>
          return g.applicantId === c.viewerId ? <Link key={g.id} href={`/grants/applications/${g.id}`} className="hover:opacity-80">{pill}</Link> : <span key={g.id}>{pill}</span>
        })}
      </p>
      {activities.length > 0 ? (
        // What happened to this version in hackathons, Developer Tooling, …, newest first; each opens where it happened.
        <ul className="mt-1 space-y-1 text-sm text-fg-muted">
          {activities.map((a) => (
            <li key={a.id}>
              {a.href ? <Link href={a.href} className="text-fg-body underline-offset-2 hover:text-brand hover:underline">{a.target}</Link> : <span className="text-fg-body">{a.target}</span>}: {a.event}
              <span className="text-fg-faint"> · {formatShortDate(a.createdAt, 'UTC')}{a.by && ` · ${a.by}`}</span>
              {a.reason && <span className="block text-fg-faint">“{a.reason}”</span>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-fg-muted">
          {v.sealedAt ? v.note : 'Your current edits - not saved as a version yet'}
          {replaced && <span className="text-fg-faint"> · replaced by a later version</span>}
        </p>
      )}
      <p className="meta">{formatShortDate(v.sealedAt ?? v.updatedAt, 'UTC')}</p>
    </li>
  )
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const user = await getCurrentUser()
  const project = user ? await getProjectForMember((await params).slug, user.id) : null
  return { title: project?.currentVersion?.name ?? 'Project', robots: { index: false } }
}

export default async function ProjectPage({ params }: { params: Promise<{ slug: string }> }) {
  const user = await requireUser()
  const { slug } = await params
  const project = await getProjectForMember(slug, user.id)
  if (!project?.currentVersion) notFound()
  const myRole = project.members.find((m) => m.userId === user.id)!.role
  const canEdit = canEditProject(myRole)
  const ctx: Ctx = { slug, listed: project.toolingListing?.approvedVersionId ?? null, pending: project.toolingListing?.pendingVersionId ?? null, grants: project.grantApplications, viewerId: user.id, canEdit }
  const byVersion = Map.groupBy(await listProjectActivityForTeam(project, user.id), (a) => a.versionId ?? '')
  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_340px]">
      <section className="min-w-0 rounded-xl border border-line bg-surface-2 p-6 sm:p-8">
        <div className="mb-6 flex items-center justify-between gap-4">
          <p className="meta">{versionLabel(project.currentVersion)}</p>
          {canEdit && <Button asChild variant="outline" size="sm"><Link href={`/projects/${slug}/edit`}><Pencil aria-hidden /> Edit</Link></Button>}
        </div>
        <ProjectVersionView version={project.currentVersion} />
      </section>
      <aside className="space-y-6">
        {project.organization?.members.length ? (
          <SectionCard title="Organization">
            <Button asChild variant="outline" className="min-h-11 w-full justify-start">
              <Link href={`/projects/organizations/${project.organization.id}`}><span className="truncate">{project.organization.organization.name}</span></Link>
            </Button>
          </SectionCard>
        ) : !project.organization && myRole === 'owner' && (
          <SectionCard title="Organization">
            <CreateOrganizationButton projectId={project.id} projectName={project.currentVersion.name} />
          </SectionCard>
        )}
        <section className="rounded-xl border border-line bg-surface-2 p-6">
          <h2 className="mb-4 text-lg">Team</h2>
          <TeamPanel projectId={project.id} meId={user.id} members={project.members} invites={myRole === 'owner' ? project.invites : []} organization={myRole === 'owner' && project.organization ? { invitesPaused: project.organization.invitesPaused, canTransfer: project.organization.members[0]?.role === 'admin' } : undefined} />
        </section>
        <section id="milestones" className="scroll-mt-24 rounded-xl border border-line bg-surface-2 p-6">
          <h2 className="mb-1 text-lg">Milestones</h2>
          <p className="mb-4 text-sm text-fg-muted">{canEdit ? 'Your roadmap - changes save right away.' : 'The team’s roadmap.'}</p>
          <MilestonesPanel projectId={project.id} readOnly={!canEdit} milestones={project.milestones.map((m) => ({ ...m, status: m.status as MilestoneStatus, rendered: m.description && <Markdown className="mt-1.5 text-sm text-fg-muted">{m.description}</Markdown>, renderedDeliverable: m.deliverable && <Markdown className="text-fg-muted">{m.deliverable}</Markdown> }))} />
        </section>
        <section className="rounded-xl border border-line bg-surface-2 p-6">
          <h2 className="mb-1 text-lg">Versions</h2>
          <p className="mb-4 text-sm text-fg-muted">Edits change your draft. Saving it as a version, or submitting it to a hackathon, seals it - sealed versions never change.</p>
          {canEdit && !project.currentVersion.sealedAt && <SealVersionButton projectId={project.id} number={project.currentVersion.number} />}
          <ol className="relative space-y-4 border-l border-line pl-5">
            {project.versions.slice(0, VISIBLE_VERSIONS).map((v) => <VersionItem key={v.id} v={v} activities={byVersion.get(v.id) ?? []} c={ctx} />)}
          </ol>
          {project.versions.length > VISIBLE_VERSIONS && (
            // Native disclosure: older versions stay one click away without client JS.
            <details className="group">
              <summary className="mt-4 flex min-h-11 cursor-pointer list-none items-center text-sm text-fg-muted hover:text-fg-heading [&::-webkit-details-marker]:hidden">
                <span className="group-open:hidden">… show {project.versions.length - VISIBLE_VERSIONS} older {project.versions.length - VISIBLE_VERSIONS === 1 ? 'version' : 'versions'}</span>
                <span className="hidden group-open:inline">Show fewer</span>
              </summary>
              <ol className="relative space-y-4 border-l border-line pl-5">
                {project.versions.slice(VISIBLE_VERSIONS).map((v) => <VersionItem key={v.id} v={v} activities={byVersion.get(v.id) ?? []} c={ctx} />)}
              </ol>
            </details>
          )}
        </section>
      </aside>
    </div>
  )
}
