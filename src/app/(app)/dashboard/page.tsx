import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowUpRight, Award, BookOpen, CalendarDays, Coins, FolderGit2, GraduationCap, Megaphone, Trophy, Users, type LucideIcon } from 'lucide-react'
import { EventCover } from '@/components/event-cover'
import { SectionCard } from '@/components/section-card'
import { StatusPill } from '@/components/status-pill'
import { PendingInvites } from '@/app/(app)/projects/_components/pending-invites'
import { ProjectGrid } from '@/app/(app)/projects/_components/project-card'
import { listMyInvites } from '@/app/(app)/projects/_lib/queries'
import { listMyOrganizationInvites } from '@/app/(app)/projects/organizations/_lib/queries'
import { getHackathonRoles, listJudgeHackathons, listManagedHackathons } from '@/app/(site)/events/_lib/hackathons/queries'
import { advancedStageIds } from '@/app/(site)/events/_lib/hackathons/rules'
import { eventVisibility } from '@/app/(site)/events/_lib/status'
import { listMyCertificates } from '@/app/(site)/education/_lib/queries'
import { LinkCard } from '@/components/link-card'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { countryName } from '@/lib/countries'
import { formatRelative, formatShortDate } from '@/lib/dates'
import { prisma } from '@/lib/db'
import { BUILDER_HUB_URL } from '@/lib/builder-hub'
import { requireUser } from '@/lib/guards'
import { BUILDER_ROLES, hasCompleteBasicProfile } from '@/lib/profile'
import { cn, initials } from '@/lib/utils'
import { getUserGroups } from '@/lib/user-groups'
import { byActivity, TEAM_ROLES } from '@/app/(app)/projects/_lib/rules'
import { byUrgency, hackathonMoment, type HackathonMoment } from './_lib/highlights'
import { startSteps } from './_lib/start'

const STEP_ICON = { events: CalendarDays, project: FolderGit2, learn: GraduationCap, grants: Coins, team1: Users, invite: Megaphone } as Record<string, LucideIcon>

export const metadata: Metadata = { title: 'Dashboard', robots: { index: false } }

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  const user = await requireUser()
  const welcome = (await searchParams).welcome === '1'
  const rolesP = getHackathonRoles(user.id)
  const [u, allProjects, myHackathons, onboardings, { groups }, invites, organizationInvites, judging, organising, certificates] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { name: true, country: true, builderRoles: true, image: true } }),
    prisma.project.findMany({
      where: { archivedAt: null, members: { some: { userId: user.id } } },
      select: {
        id: true,
        slug: true,
        currentVersion: { select: { name: true, logoUrl: true, maturity: true, updatedAt: true, fullDescription: true, techDescription: true, techStack: true, githubRepos: true, demoLinks: true, websiteUrl: true } },
        milestones: { where: { status: { in: ['planned', 'in_progress'] } }, orderBy: { targetDate: 'asc' }, take: 1, select: { title: true, targetDate: true } },
      },
    }),
    prisma.participant.findMany({
      where: { userId: user.id, status: { in: ['active', 'pending'] } },
      select: {
        id: true,
        status: true,
        hackathon: {
          select: {
            status: true,
            resultsPublishedAt: true,
            // Latest prize announcement; resultsPublishedAt only covers results published before per-prize publication.
            prizes: { where: { publishedAt: { not: null } }, orderBy: { publishedAt: 'desc' }, take: 1, select: { publishedAt: true } },
            timezone: true,
            event: { select: { name: true, slug: true, coverUrl: true, startAt: true, status: true } },
            stages: { orderBy: { order: 'asc' }, select: { id: true, name: true, opensAt: true, closesAt: true, judgingClosedAt: true, advancedOnly: true } },
            submissions: {
              // Same filter as getMySubmissions (events/_lib/hackathons/queries.ts) - keep them in step.
              where: { status: { not: 'withdrawn' }, project: { members: { some: { userId: user.id, role: { in: TEAM_ROLES } } } } },
              select: { status: true, entries: { select: { stageId: true, advancedAt: true } } },
            },
          },
        },
      },
    }),
    prisma.referral.count({ where: { referrerId: user.id } }),
    getUserGroups(user.id),
    listMyInvites(user.id),
    listMyOrganizationInvites(user.id),
    rolesP.then((r) => (r.judge ? listJudgeHackathons(user.id) : [])),
    rolesP.then((r) => (r.organizer ? listManagedHackathons(user, false) : [])),
    listMyCertificates(user.id),
  ])
  // Unpublished hackathons too, as long as their page opens (by link at least) - same rule as /events/[slug].
  const hackathons = myHackathons.filter((p) => eventVisibility(p.hackathon.event.status, p.hackathon.status) !== 'hidden')
  // ponytail: sorts all of the user's projects in memory - fine for a handful, paginate if builders get dozens
  const projects = allProjects.filter((p) => p.currentVersion).sort((a, b) => byActivity(a.currentVersion!, b.currentVersion!)).slice(0, 6)
  // Nothing joined or created yet: lead with next steps instead of empty lists.
  const fresh = projects.length === 0 && hackathons.length === 0 && invites.length === 0 && organizationInvites.length === 0 && judging.length === 0 && organising.length === 0
  // Judge and organiser work, same counts as /judge and /manage.
  const work = [
    ...judging.map((j) => {
      const open = j.assignments.filter((a) => !a.entry.stage.judgingClosedAt)
      const todo = open.filter((a) => !a.review?.submittedAt).length
      return { key: `j-${j.id}`, href: `/judge/${j.hackathonId}`, image: j.hackathon.event.coverUrl, title: j.hackathon.event.name, meta: `Judge - ${todo ? `${todo} to review` : open.length ? 'all done' : 'nothing assigned yet'}`, hot: todo > 0 }
    }),
    ...organising.map((h) => ({ key: `o-${h.id}`, href: `/manage/hackathons/${h.id}`, image: h.event.coverUrl, title: h.event.name, meta: `Organiser - ${h.status === 'published' ? 'live' : 'draft'}`, hot: false })),
  ]
  const leadGroups = groups.filter((g) => g.lead)
  const now = new Date()
  const nextUp = hackathons
    .flatMap((p) => {
      const h = p.hackathon
      const submitted = new Set(h.submissions.filter((s) => s.status === 'active').flatMap((s) => s.entries.map((e) => e.stageId)))
      const moment = hackathonMoment(h.stages, h.prizes[0]?.publishedAt ?? h.resultsPublishedAt, h.event.startAt, submitted, now, advancedStageIds(h.submissions))
      return moment ? [{ ...moment, id: p.id, pending: p.status === 'pending', event: h.event, timezone: h.timezone }] : []
    })
    .sort(byUrgency)
  const first = u.name.split(' ')[0]
  const meta = [countryName(u.country), u.builderRoles.map((r) => BUILDER_ROLES.find((x) => x.id === r)?.name).join(', ')].filter(Boolean)
  return (
    <div className="space-y-10">
      <header className="flex flex-wrap items-center gap-5">
        <Avatar className="size-16 border border-line max-sm:hidden">
          {u.image && <AvatarImage src={u.image} alt="" />}
          <AvatarFallback className="bg-surface-hover text-lg">{initials(u.name)}</AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <h1 className={cn('text-3xl sm:text-4xl', !welcome && 'truncate')}>{welcome ? <>Welcome to the team1 Ecosystem Hub, {first}<span className="text-brand">.</span></> : `Hi, ${first}`}</h1>
          <p className={cn('mt-1 text-fg-muted', !welcome && 'truncate')}>{welcome ? 'You’re in. Glad to have you - here’s where to start.' : meta.length ? meta.join(' - ') : user.email}</p>
        </div>
        <Button asChild variant="outline"><Link href="/profile">Edit profile</Link></Button>
      </header>

      {!hasCompleteBasicProfile(u) && (
        <p className="rounded-lg border border-warning/40 bg-warning/10 p-4 text-sm">
          Add your country and roles to your <Link href="/profile" className="underline decoration-brand underline-offset-2">profile</Link> - you need them to join hackathons.
        </p>
      )}

      <PendingInvites invites={invites} organizationInvites={organizationInvites} />

      {fresh && (
        <section aria-labelledby="start-here">
          <h2 id="start-here" className="text-xl">Start here</h2>
          <ul className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {startSteps(u.builderRoles).map((s, i) => {
              const Icon = STEP_ICON[s.id] ?? Trophy
              const cls = 'group flex h-full flex-col rounded-xl border border-line bg-surface-2 p-6 transition duration-200 hover:-translate-y-0.5 hover:border-brand hover:shadow-glow'
              const body = (
                <>
                  <span className="flex items-start justify-between gap-3">
                    <span className="grid size-10 place-items-center rounded-lg border border-line bg-surface-1 text-brand"><Icon className="size-5" aria-hidden /></span>
                    <ArrowUpRight className="arrow-nudge size-5 text-fg-faint" aria-hidden />
                  </span>
                  <span className="mt-5 text-lg text-fg-heading">{s.title}</span>
                  <span className="mt-1.5 text-sm text-fg-muted">{s.body}</span>
                </>
              )
              return (
                <li key={s.id} className="animate-fade-in-up" style={{ animationDelay: `${i * 80}ms` }}>
                  {s.external ? <a href={s.href} target="_blank" rel="noopener noreferrer" className={cls}>{body}</a> : <Link href={s.href} className={cls}>{body}</Link>}
                </li>
              )
            })}
            <li className="animate-fade-in-up sm:col-span-2 lg:col-span-4" style={{ animationDelay: '320ms' }}>
              <Link href="/education" className="group relative flex flex-col gap-5 overflow-hidden rounded-xl border border-line bg-surface-2 p-6 transition duration-200 hover:-translate-y-0.5 hover:border-brand hover:shadow-glow sm:flex-row sm:items-center sm:p-8">
                <span aria-hidden className="pointer-events-none absolute -top-24 right-[-5%] h-64 w-64 rounded-full bg-brand/15 blur-[90px]" />
                <span aria-hidden className="dot-grid pointer-events-none absolute inset-0 opacity-20 [mask-image:linear-gradient(to_left,black,transparent_70%)]" />
                <span className="relative grid size-12 shrink-0 place-items-center rounded-lg border border-line bg-surface-1 text-brand"><GraduationCap className="size-6" aria-hidden /></span>
                <span className="relative flex-1">
                  <span className="block text-xl text-fg-heading">Learn what it takes to build<span className="text-brand">.</span></span>
                  <span className="mt-1.5 block text-sm text-fg-muted">team1 academies, hands-on workshops and Avalanche Academy courses - free, at your own pace.</span>
                </span>
                <span className="relative inline-flex min-h-11 items-center gap-2 text-sm text-fg-body group-hover:text-fg-heading">
                  Explore education <ArrowUpRight className="arrow-nudge size-5 text-fg-faint group-hover:text-brand" aria-hidden />
                </span>
              </Link>
            </li>
          </ul>
        </section>
      )}

      {nextUp.length > 0 && (
        <section aria-labelledby="next-up">
          <h2 id="next-up" className="text-xl">Next up</h2>
          <ul className="mt-5 grid gap-5 lg:grid-cols-2">
            {nextUp.map((h, i) => (
              <li key={h.id} className="animate-fade-in-up" style={{ animationDelay: `${i * 80}ms` }}>
                <HackathonCard h={h} now={now} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {work.length > 0 && (
        <section aria-labelledby="hackathon-work">
          <h2 id="hackathon-work" className="text-xl">Judging and organising</h2>
          <ul className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {work.map((w) => (
              <li key={w.key}><LinkCard href={w.href} image={w.image} title={w.title} meta={w.meta} metaClassName={w.hot ? 'text-brand' : undefined} /></li>
            ))}
          </ul>
        </section>
      )}

      {!fresh && (
        <section aria-labelledby="your-projects">
          <div className="flex items-center justify-between gap-3">
            <h2 id="your-projects" className="text-xl">Your projects</h2>
            {projects.length > 0 && <Button asChild size="sm" variant="ghost"><Link href="/projects">All projects</Link></Button>}
          </div>
          <div className="mt-5"><ProjectGrid projects={projects} now={now} /></div>
        </section>
      )}

      {certificates.length > 0 && (
        <section aria-labelledby="your-certificates">
          <h2 id="your-certificates" className="text-xl">Your certificates</h2>
          <ul className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {certificates.map((c) => (
              <li key={c.id}><LinkCard href={`/education/certificates/${c.id}`} image={null} icon={Award} title={c.courseTitle} meta={`Issued ${formatShortDate(c.issuedAt, 'UTC', now)}`} /></li>
            ))}
          </ul>
        </section>
      )}

      {!fresh && <ReferralsCard onboardings={onboardings} leadGroups={leadGroups} />}
      {fresh && leadGroups.length > 0 && <ReferralsCard onboardings={onboardings} leadGroups={leadGroups} />}

      <p className="flex gap-3 text-sm text-fg-faint"><BookOpen className="mt-0.5 size-4 shrink-0" aria-hidden /><span>Courses and bounties show up here once they launch. Meanwhile: docs, the Academy and dev tools are on the <a href={BUILDER_HUB_URL} target="_blank" rel="noreferrer" className="underline decoration-brand underline-offset-2 hover:text-fg-heading">Avalanche Builder Hub</a>.</span></p>
    </div>
  )
}

function ReferralsCard({ onboardings, leadGroups }: { onboardings: number; leadGroups: { group: { id: string; slug: string; name: string } }[] }) {
  return (
    <SectionCard title="Referrals" actions={<Button asChild size="sm" variant="ghost"><Link href="/referrals">Your codes</Link></Button>}>
      <p className="flex items-center gap-3 text-sm text-fg-muted">
        <Megaphone className="size-5 text-brand" aria-hidden />
        {onboardings === 0 ? 'Share your referral link and bring builders to the hub.' : `You onboarded ${onboardings} builder${onboardings === 1 ? '' : 's'}.`}
      </p>
      {leadGroups.length > 0 && (
        <ul className="mt-4 divide-y divide-line">
          {leadGroups.map((g) => (
            <li key={g.group.id}><Link href={`/groups/${g.group.slug}`} className="flex min-h-12 items-center text-fg-body hover:text-fg-heading">{g.group.name} - group stats</Link></li>
          ))}
        </ul>
      )}
    </SectionCard>
  )
}

type NextUp = HackathonMoment & { pending: boolean; event: { name: string; slug: string; coverUrl: string | null }; timezone: string }

function HackathonCard({ h, now }: { h: NextUp; now: Date }) {
  const when = h.at && `${formatShortDate(h.at, h.timezone, now)} · ${formatRelative(h.at, now)}`
  const headline =
    h.state === 'open' ? (h.submitted ? 'Submitted - you can still update it' : 'Submissions are open')
    : h.state === 'upcoming' ? (h.stage ? 'Submissions open soon' : 'Starts soon')
    : h.state === 'judging' ? (h.submitted ? 'Judges are reviewing your project' : 'Judging in progress')
    : 'Results are out'
  const detail = h.state === 'open' ? `${h.stage} closes ${when}` : h.state === 'upcoming' ? `${h.stage ?? 'Kick-off'} - ${when}` : h.state === 'results' ? `Published ${formatRelative(h.at!, now)}` : h.stage
  return (
    <div className="relative flex h-full gap-5 rounded-xl border border-line bg-surface-2 p-5 transition duration-200 hover:-translate-y-0.5 hover:border-brand hover:shadow-glow">
      <EventCover src={h.event.coverUrl} className="size-20 shrink-0 sm:size-24" />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/events/${h.event.slug}`} className="truncate text-lg text-fg-heading after:absolute after:inset-0 after:rounded-xl">{h.event.name}</Link>
          {h.pending && <StatusPill tone="warning">Awaiting approval</StatusPill>}
          {h.submitted && <StatusPill tone="success">Submitted</StatusPill>}
        </div>
        <p className={cn('mt-1', h.state === 'open' && !h.submitted ? 'text-brand' : 'text-fg-body')}>{headline}</p>
        {detail && <p className="text-sm text-fg-muted">{detail}</p>}
        <div className="relative mt-auto flex flex-wrap gap-2 pt-4">
          {h.state === 'open' && !h.pending && (
            <Button asChild size="sm" variant={h.submitted ? 'outline' : 'default'}><Link href={`/events/${h.event.slug}/submit`}>{h.submitted ? 'Update submission' : 'Submit your project'}</Link></Button>
          )}
          <Button asChild size="sm" variant="ghost"><Link href={`/events/${h.event.slug}`}>{h.state === 'results' ? 'See results' : 'Hackathon page'}</Link></Button>
        </div>
      </div>
    </div>
  )
}
