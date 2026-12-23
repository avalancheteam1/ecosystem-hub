import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { CalendarDays, ExternalLink, MapPin } from 'lucide-react'
import { EventCover } from '@/components/event-cover'
import { Markdown } from '@/components/markdown'
import { Button } from '@/components/ui/button'
import { formatEventRange } from '@/lib/dates'
import { canonical, plainText } from '@/lib/metadata'
import { ensureReferralCode } from '@/lib/referral-codes'
import { getCurrentUser } from '@/lib/session'
import { ShareDialog } from '@/components/share-dialog'
import { EventManageLinks } from '../_components/event-manage-links'
import { HackathonView } from '../_components/hackathon/hackathon-view'
import { getMySubmissions, getPublicHackathon, listMySharedDrafts, getMyTeamToForm } from '../_lib/hackathons/queries'
import { acceptsNewTeams } from '../_lib/hackathons/rules'
import { blocksPublish } from '../_lib/portal'
import { getPublicEvent } from '../_lib/queries'

type Props = { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [event, user] = await Promise.all([params.then((p) => getPublicEvent(p.slug)), getCurrentUser()])
  if (!event) return {}
  // Same arguments as the page, so the cache()d hackathon query runs once per request.
  const hackathon = await getPublicHackathon(event.id, user?.id ?? null)
  return {
    title: event.name,
    description: hackathon?.tagline || (!blocksPublish(event) && plainText(event.descriptionMd ?? '')) || `${event.name} - a team1 event for builders in the Avalanche ecosystem.`,
    ...canonical(`/events/${event.slug}`, event.coverUrl ? { images: [event.coverUrl] } : undefined),
    ...(event.visibility === 'link' && { robots: { index: false } }),
  }
}

export default async function EventPage({ params }: Props) {
  const [found, user] = await Promise.all([params.then((p) => getPublicEvent(p.slug)), getCurrentUser()])
  if (!found) notFound()
  // private portal event: never its address, description or (private) Luma link - city + date only
  const event = blocksPublish(found) ? { ...found, fullAddress: null, descriptionMd: null, lumaUrl: null } : found
  const [hackathon, refCode] = await Promise.all([getPublicHackathon(event.id, user?.id ?? null), user ? ensureReferralCode(user.id) : null])
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://hub.team1.network'
  const share = (
    <ShareDialog
      url={`${siteUrl}/events/${event.slug}${refCode ? `?ref=${refCode}` : ''}`}
      title={event.name}
      filename={`team1-${event.slug}${refCode ? `-${refCode}` : ''}`}
      referred={!!refCode}
      signedIn={!!user}
    />
  )
  if (hackathon) {
    // Pending registrants too: only the submitter must be registered, so a teammate may already have submitted.
    const [mine, sharedDrafts] = await Promise.all([
      user && (hackathon.joined || hackathon.registration === 'pending') ? getMySubmissions(hackathon.id, user.id) : [],
      user ? listMySharedDrafts(hackathon.id, user.id) : [],
    ])
    // Registered (or waiting for approval: inviting doesn't need it), a stage a new team can still enter, and a team still to form (one submission per person unless more are allowed).
    const formingTeam = user && (hackathon.joined || hackathon.registration === 'pending') && acceptsNewTeams(hackathon.stages, new Date()) && (hackathon.allowMultipleSubmissions || !mine.length)
    const myTeam = formingTeam ? await getMyTeamToForm(hackathon.id, user.id, [...mine.map((m) => m.projectId), ...sharedDrafts.map((d) => d.projectId)]) : null
    return (
      <HackathonView event={event} h={hackathon} signedIn={!!user} mine={mine} sharedDrafts={sharedDrafts} myTeam={myTeam} share={share} manage={<EventManageLinks eventId={event.id} user={user} />} />
    )
  }
  const ended = (event.endAt ?? event.startAt) < new Date()
  return (
    <>
      <EventManageLinks eventId={event.id} user={user} />
      <div className="container-page py-10 sm:py-16">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,380px)_1fr] lg:gap-14">
          <div className="lg:sticky lg:top-24 lg:self-start">
            <EventCover src={event.coverUrl} />
          </div>
          <div className="min-w-0">
            <h1 className="text-3xl leading-tight sm:text-5xl">{event.name}</h1>
            <dl className="mt-8 space-y-4">
              <div className="flex gap-4">
                <dt className="grid size-11 shrink-0 place-items-center rounded-lg border border-line bg-surface-1">
                  <CalendarDays className="size-5 text-brand" aria-label="When" />
                </dt>
                <dd className="self-center text-fg-body">{formatEventRange(event.startAt, event.endAt, event.timezone)}</dd>
              </div>
              <div className="flex gap-4">
                <dt className="grid size-11 shrink-0 place-items-center rounded-lg border border-line bg-surface-1">
                  <MapPin className="size-5 text-brand" aria-label="Where" />
                </dt>
                <dd className="self-center text-fg-body">{event.isOnline ? 'Online' : (event.fullAddress ?? event.city ?? 'See Luma for the location')}</dd>
              </div>
            </dl>
            <div className="mt-8 flex flex-wrap gap-3">
              {!ended && event.lumaUrl && (
                <Button asChild size="lg">
                  <a href={event.lumaUrl} target="_blank" rel="noreferrer">
                    Register on Luma <ExternalLink aria-hidden />
                  </a>
                </Button>
              )}
              {share}
            </div>
            {event.descriptionMd && (
              <section className="mt-12 border-t border-line pt-10">
                <h2 className="sr-only">About this event</h2>
                <Markdown>{event.descriptionMd}</Markdown>
              </section>
            )}
          </div>
        </div>
      </div>
    </>
  )
}
