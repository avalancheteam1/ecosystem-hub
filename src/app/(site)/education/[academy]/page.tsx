import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowRight, ArrowUpRight, Award, BookOpen, Layers, ListChecks, PlayCircle } from 'lucide-react'
import { BackLink } from '@/components/back-link'
import { StatusPill } from '@/components/status-pill'
import { Button } from '@/components/ui/button'
import { canonical } from '@/lib/metadata'
import { getCurrentUser } from '@/lib/session'
import { SyncLocalProgress } from '../_components/sync-local-progress'
import { getAcademy, lessonCounts, progressLessons, sumCounts } from '../_lib/content'
import { getCertificateIds, getProgress } from '../_lib/queries'
import { academyHref, countLine, courseHref, noun, progressOf } from '../_lib/rules'

type Props = { params: Promise<{ academy: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const academy = getAcademy((await params).academy)
  if (!academy) return {}
  return { title: academy.title, description: academy.description, ...canonical(academyHref(academy)) }
}

// Each step shows only when the academy has that kind of content.
type Has = { videos: number; flashcards: number }
const HOW = [
  { icon: BookOpen, title: 'Read', body: 'Written lessons with the code and commands to build along.', show: (h: Has) => h.videos === 0 },
  { icon: PlayCircle, title: 'Watch', body: 'Short videos from founders, investors and operators - between the reading, where they fit.', show: (h: Has) => h.videos > 0 },
  { icon: Layers, title: 'Review', body: 'Flashcards with the key terms of each module, each with a real-world example.', show: (h: Has) => h.flashcards > 0 },
  { icon: ListChecks, title: 'Test', body: 'Quiz questions check every module. Wrong answer? You get a hint and another try.', show: () => true },
]

export default async function AcademyPage({ params }: Props) {
  const academy = getAcademy((await params).academy)
  if (!academy) notFound()
  const counts = lessonCounts(academy)
  const lessons = progressLessons(academy)
  const user = await getCurrentUser()
  const [progress, certIds] = user ? await Promise.all([getProgress(user.id, academy.slug), getCertificateIds(user.id, academy.slug)]) : [null, null]
  const overall = progress && progressOf(progress, lessons)
  const total = sumCounts(counts, lessons.map((l) => l.href))
  const modules = academy.courses.reduce((n, c) => n + c.modules.length, 0)

  return (
    <>
      {user && <SyncLocalProgress academy={academy.slug} />}
      <section className="relative overflow-hidden border-b border-line">
        <div aria-hidden className="pointer-events-none absolute -top-40 right-[-10%] h-[36rem] w-[36rem] rounded-full bg-brand/15 blur-[120px]" />
        <div aria-hidden className="dot-grid pointer-events-none absolute inset-0 opacity-30 [mask-image:linear-gradient(to_bottom,black,transparent_85%)]" />
        <div className="container-page relative pt-8 pb-16 sm:pb-24">
          <BackLink href="/education">Education</BackLink>
          <div className="mt-6 grid gap-12 lg:grid-cols-12 lg:items-end">
            <div className="lg:col-span-7">
              <p className="meta animate-fade-in-up">Academy · free · no sign-in needed</p>
              <h1 className="animate-fade-in-up mt-4 text-[clamp(2.75rem,7vw,5rem)] leading-[1.02] tracking-[-0.02em] [animation-delay:80ms]">
                {academy.title}<span className="text-brand">.</span>
              </h1>
              <p className="animate-fade-in-up mt-5 text-xl text-fg-heading [animation-delay:160ms] sm:text-2xl">{academy.tagline}</p>
              <p className="animate-fade-in-up mt-4 max-w-[56ch] text-lg text-fg-body [animation-delay:200ms]">{academy.description}</p>
              <div className="animate-fade-in-up mt-10 flex flex-col gap-3 [animation-delay:280ms] sm:flex-row">
                <Button asChild size="lg"><Link href={overall?.resume ?? lessons[0].href}>{overall?.started ? 'Continue where you left off' : 'Start the first course'} <ArrowRight aria-hidden /></Link></Button>
                <Button asChild size="lg" variant="outline"><a href="#curriculum">See the curriculum</a></Button>
              </div>
            </div>
            <dl className="animate-fade-in-up grid grid-cols-2 overflow-hidden rounded-xl border border-line bg-surface-2/80 backdrop-blur-sm [animation-delay:320ms] lg:col-span-5 [&>div]:border-line [&>div:nth-child(even)]:border-l [&>div:nth-child(n+3)]:border-t">
              {([[academy.courses.length, 'course'], [modules, 'module'], total.videos ? [total.videos, 'video'] : [total.lessons, 'lesson'], [total.quizzes, 'quiz question']] satisfies [number, string][]).map(([n, w]) => [n, noun(n, w)] as const).map(([n, label]) => (
                <div key={label} className="flex flex-col-reverse p-5 sm:p-6">
                  <dt className="meta mt-1">{label}</dt>
                  <dd className="font-heading text-4xl font-medium tracking-[-0.03em] text-fg-heading tabular-nums sm:text-5xl">{n}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </section>

      <section id="curriculum" className="container-page scroll-mt-20 py-16 sm:py-24">
        <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
          <h2 className="text-[clamp(2rem,4vw,3rem)] leading-[1.05] tracking-[-0.012em]">The curriculum<span className="text-brand">.</span></h2>
          <p className="meta">{academy.courses.length > 1 ? `${academy.courses.length} courses · in order, or pick the one you need` : countLine([[academy.courses.length, 'course']])}</p>
        </div>
        <ol className="relative space-y-5">
          <span aria-hidden className="absolute top-14 bottom-14 left-[27px] hidden w-px bg-brand/40 sm:block" />
          {academy.courses.map((c, i) => {
            const cLessons = lessons.filter((l) => l.course === c)
            const t = sumCounts(counts, cLessons.map((l) => l.href))
            const p = progress && progressOf(progress, cLessons)
            return (
              <li key={c.slug} className="relative sm:pl-20">
                <span aria-hidden className="absolute top-7 left-0 hidden size-14 place-items-center rounded-full border border-brand bg-surface-0 font-heading text-lg font-medium text-fg-heading tabular-nums sm:grid">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <Link href={courseHref(academy, c)} className="group grid gap-6 rounded-xl border border-line bg-surface-2 p-6 transition duration-200 hover:-translate-y-0.5 hover:border-brand hover:shadow-glow sm:p-8 lg:grid-cols-[1fr_minmax(0,22rem)] lg:gap-10">
                  <div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                      <p className="meta"><span className="sm:hidden">Course {i + 1} · </span>{countLine([[c.modules.length, 'module'], [t.lessons, 'lesson'], [t.videos, 'video']])}</p>
                      {certIds?.has(c.slug) ? <StatusPill tone="success"><Award aria-hidden /> Certificate earned</StatusPill> : p?.started && <StatusPill tone="brand">{p.done} / {p.total} done</StatusPill>}
                    </div>
                    <h3 className="mt-3 flex items-start justify-between gap-4 text-2xl sm:text-3xl">
                      {c.title}
                      <ArrowUpRight className="arrow-nudge mt-1 size-6 shrink-0 text-brand" aria-hidden />
                    </h3>
                    <p className="mt-3 max-w-[60ch] text-fg-muted">{c.description}</p>
                  </div>
                  <ul className="space-y-2 self-center border-t border-line pt-5 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-8">
                    {c.modules.map((m) => (
                      <li key={m.slug} className="flex items-baseline gap-3 text-sm">
                        <span className="meta w-20 shrink-0">{m.label}</span>
                        <span className="text-fg-body">{m.title}</span>
                      </li>
                    ))}
                  </ul>
                </Link>
              </li>
            )
          })}
        </ol>
      </section>

      <section className="border-t border-line bg-surface-1/50">
        <div className="container-page py-16 sm:py-20">
          <h2 className="text-2xl">How each module works</h2>
          <ol className="mt-8 grid gap-8 sm:grid-cols-3">
            {HOW.filter((h) => h.show({ videos: total.videos, flashcards: Object.keys(academy.flashcards).length })).map(({ icon: Icon, title, body }, i) => (
              <li key={title} className="flex gap-4">
                <span className="grid size-11 shrink-0 place-items-center rounded-lg border border-line bg-surface-2"><Icon className="size-5 text-brand" aria-hidden /></span>
                <div>
                  <p className="meta">Step {i + 1}</p>
                  <h3 className="mt-1 text-lg">{title}</h3>
                  <p className="mt-1 text-fg-muted">{body}</p>
                </div>
              </li>
            ))}
          </ol>
          {academy.credit && (
            <p className="mt-12 text-sm text-fg-muted">
              Course content adapted from the <a href={academy.credit.url} className="underline underline-offset-4 hover:text-fg-heading">{academy.credit.name}</a>, used under the {academy.credit.license}.
            </p>
          )}
        </div>
      </section>
    </>
  )
}
