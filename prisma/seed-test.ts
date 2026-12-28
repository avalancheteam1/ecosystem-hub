// Test data for local development: `pnpm db:seed-test`.
// 105 users, 20 events (10 hackathons: 5 running, 2 past, 3 upcoming), 80 projects (solo + teams),
// hackathon submissions with reviews/awards on past ones, and Developer Tooling listings.
// Re-runnable: deletes everything it created before (users @seed.test, events evt-seed-*) and seeds again.
// Sign in as any seed user with an email code (printed in the `pnpm dev` console), e.g. builder001@seed.test.
import { existsSync } from 'node:fs'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient, type Prisma } from '@prisma/client'
import { rankEntries, weightedTotal } from '@/app/(site)/events/_lib/hackathons/judging'
import { submissionNote } from '@/app/(app)/projects/_lib/rules'
import { SEAL_NOTE } from '@/app/(site)/tooling/_lib/rules'
import { hackathonTargetName } from '@/lib/project-activity'
import { slugify } from '@/lib/slug'

if (existsSync('.env')) process.loadEnvFile('.env')
if (existsSync('.env.local')) process.loadEnvFile('.env.local')

const url = process.env.DATABASE_URL ?? ''
// Never seed a remote database by accident (Railway etc.).
if (!/@(localhost|127\.0\.0\.1|postgres|db)(:\d+)?\//.test(url) && !process.argv.includes('--force')) {
  console.error('DATABASE_URL is not a local database. Pass --force if you really mean it.')
  process.exit(1)
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) })
const DOMAIN = 'seed.test'
const EVT = 'evt-seed-'

// ponytail: tiny seeded PRNG so every run produces the same data.
let seed = 42
const rand = () => ((seed = (seed * 1664525 + 1013904223) % 2 ** 32) / 2 ** 32)
const int = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1))
const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)]
const sample = <T>(xs: readonly T[], n: number): T[] => [...xs].sort(() => rand() - 0.5).slice(0, n)

const DAY = 864e5
const now = new Date()
const at = (days: number, hour = 16) => {
  const d = new Date(now.getTime() + days * DAY)
  d.setUTCHours(hour, 0, 0, 0)
  return d
}

const FIRST = ['Ana', 'Ben', 'Chen', 'Dara', 'Emre', 'Fatima', 'Gabriel', 'Hana', 'Ivan', 'Jae', 'Kofi', 'Lena', 'Mateo', 'Nia', 'Omar', 'Priya', 'Quinn', 'Rosa', 'Sven', 'Tariq', 'Uma', 'Victor', 'Wen', 'Yara', 'Zeynep']
const LAST = ['Okafor', 'Müller', 'Silva', 'Tanaka', 'Kaya', 'Novak', 'Haddad', 'Kim', 'Rossi', 'Mensah', 'Garcia', 'Ivanova', 'Nguyen', 'Shah', 'Lindqvist']
const COUNTRIES = ['AT', 'DE', 'TR', 'NG', 'KE', 'IN', 'US', 'BR', 'VN', 'GB', 'ES', 'KR', 'AE', 'PL', 'ZA']
const ROLES = ['university', 'founder', 'developer', 'employee', 'enthusiast']
const SKILLS = ['Solidity', 'TypeScript', 'Rust', 'Go', 'Design', 'Product', 'Marketing', 'Smart contract security', 'DevRel']
const CITIES: [string, string][] = [['Vienna', 'AT'], ['Berlin', 'DE'], ['Istanbul', 'TR'], ['Lagos', 'NG'], ['Nairobi', 'KE'], ['Bengaluru', 'IN'], ['New York', 'US'], ['São Paulo', 'BR'], ['Hanoi', 'VN'], ['London', 'GB']]
const STACK = ['Solidity', 'TypeScript', 'React', 'Next.js', 'Node.js', 'Rust', 'Go', 'Foundry', 'Hardhat', 'viem', 'Avalanche L1', 'x402']
const CATEGORIES = ['Consumer', 'DeFi', 'Enterprise', 'RWA', 'Gaming', 'Social']
const WORDS = ['Snow', 'Peak', 'Glacier', 'Summit', 'Avax', 'Relay', 'Vault', 'Bridge', 'Pulse', 'Ledger', 'Nexus', 'Orbit', 'Spark', 'Forge', 'Atlas', 'Echo']
const NOUNS = ['Pay', 'Swap', 'Kit', 'Guard', 'Scan', 'Lend', 'Quest', 'Mint', 'Hub', 'Flow', 'Lab', 'DAO']

async function wipe() {
  const events = await prisma.event.findMany({ where: { lumaEventId: { startsWith: EVT } }, select: { id: true } })
  const users = { email: { endsWith: `@${DOMAIN}` } }
  const projects = { owner: users }
  await prisma.hackathon.deleteMany({ where: { eventId: { in: events.map((e) => e.id) } } }) // cascades tracks, stages, submissions, …
  await prisma.event.deleteMany({ where: { lumaEventId: { startsWith: EVT } } })
  await prisma.toolingListing.deleteMany({ where: { project: projects } })
  await prisma.project.updateMany({ where: projects, data: { currentVersionId: null } })
  await prisma.project.deleteMany({ where: projects })
  await prisma.user.deleteMany({ where: users })
}

type SeedUser = { id: string; name: string; email: string }

async function seedUsers(): Promise<SeedUser[]> {
  const data = Array.from({ length: 105 }, (_, i) => {
    const n = String(i + 1).padStart(3, '0')
    // 0-4 organisers, 5-14 judges, the rest builders
    const email = i < 5 ? `organizer${i + 1}@${DOMAIN}` : i < 15 ? `judge${i - 4}@${DOMAIN}` : `builder${n}@${DOMAIN}`
    const name = `${FIRST[i % FIRST.length]} ${LAST[(i * 7) % LAST.length]}`
    return {
      id: `seed-user-${n}`, name, email, emailVerified: true,
      country: pick(COUNTRIES), builderRoles: sample(ROLES, int(1, 2)), skills: sample(SKILLS, int(1, 3)),
      bio: `${name.split(' ')[0]} builds on Avalanche.`, githubAccount: `seed-${n}`, createdAt: at(-int(10, 300)),
    }
  })
  await prisma.user.createMany({ data })
  return data
}

async function seedEvents(organizerId: string) {
  const plain = [-60, -40, -25, -10, -3, 5, 12, 20, 35, 50].map((d, i) => {
    const [city, country] = CITIES[i]
    return { name: `team1 ${city} Meetup`, startAt: at(d, 17), endAt: at(d, 20), city, country, isOnline: false }
  })
  for (const [i, e] of plain.entries()) {
    await prisma.event.create({
      data: {
        ...e, lumaEventId: `${EVT}${i + 1}`, lumaUrl: `https://lu.ma/seed-${i + 1}`, slug: `seed-${slugify(e.name)}-${i + 1}`,
        descriptionMd: `Builders, drinks and demos in ${e.city}.`, timezone: 'UTC', status: 'published', createdById: organizerId,
      },
    })
  }
}

// Hackathon phases: running = stage open now; judging = submissions closed, reviews in progress; done = results published.
const HACKATHONS = [
  { name: 'Avalanche Summit Hack', phase: 'running', start: -10, end: 4 },
  { name: 'L1 Builders Sprint', phase: 'running', start: -5, end: 9 },
  { name: 'DeFi on Avalanche', phase: 'running', start: -3, end: 14 },
  { name: 'Campus Chain Challenge', phase: 'running', start: -14, end: 2 },
  { name: 'x402 Payments Jam', phase: 'running', start: -1, end: 6 },
  { name: 'RWA Hackathon', phase: 'judging', start: -20, end: -2 },
  { name: 'Gaming Jam Istanbul', phase: 'done', start: -70, end: -56 },
  { name: 'Consumer Apps Hack', phase: 'upcoming', start: 20, end: 34 },
  { name: 'Security Sprint', phase: 'upcoming', start: 40, end: 47 },
  { name: 'Spring Builder Series', phase: 'upcoming', start: 60, end: 88 },
] as const

async function seedHackathons(users: SeedUser[]) {
  const organizers = users.slice(0, 5)
  const judges = users.slice(5, 15)
  const out = []
  for (const [i, h] of HACKATHONS.entries()) {
    const n = 11 + i
    const [city, country] = CITIES[i % CITIES.length]
    const online = i % 3 === 0
    const event = await prisma.event.create({
      data: {
        lumaEventId: `${EVT}${n}`, lumaUrl: `https://lu.ma/seed-${n}`, slug: `seed-${slugify(h.name)}`, name: h.name,
        descriptionMd: `${h.name} - build on Avalanche, win prizes.`, startAt: at(h.start, 9), endAt: at(h.end, 18), timezone: 'UTC',
        city: online ? null : city, country: online ? null : country, isOnline: online, status: 'published', createdById: organizers[0].id,
      },
    })
    const organizer = organizers[i % organizers.length]
    const hJudges = [judges[(i * 2) % 10], judges[(i * 2 + 1) % 10], judges[(i * 2 + 2) % 10]]
    const hackathon = await prisma.hackathon.create({
      data: {
        eventId: event.id, status: 'published', tagline: `Ship something real in ${h.end - h.start} days`,
        aboutMd: `## About\n\n${h.name} brings builders together to ship on Avalanche.`, rulesMd: 'Be kind. Build during the event. Open-source your code.',
        registrationOpensAt: at(h.start - 30), registrationClosesAt: at(h.end - 1), teamSizeMin: 1, teamSizeMax: 4,
        prizePool: '$10,000', timezone: 'UTC', resultsPublishedAt: h.phase === 'done' ? at(h.end + 5) : null,
        tracks: { create: ['Infrastructure', 'Consumer', 'Open'].map((name, order) => ({ name, order, descriptionMd: `${name} track` })) },
        organizers: { create: { email: organizer.email, userId: organizer.id, termsAcceptedAt: at(h.start - 31) } },
        judges: { create: hJudges.map((j) => ({ email: j.email, userId: j.id, termsAcceptedAt: at(h.start - 20) })) },
        stages: {
          create: {
            ...(h.phase === 'judging' && { id: 'seed-review-stage' }),
            order: 1, name: 'Submission', opensAt: at(h.start, 9), closesAt: at(h.end, 18), judgingClosedAt: h.phase === 'done' ? at(h.end + 4) : null,
            criteria: { create: (h.phase === 'judging'
              ? [['Demo evidence', 1], ['Built during the event', 1]]
              : [['Technical execution', 2], ['Innovation', 1], ['Use of Avalanche', 1]]).map(([name, weight], order) => ({ name: name as string, weight: weight as number, order })) },
          },
        },
      },
      include: { tracks: true, stages: { include: { criteria: true } }, judges: true },
    })
    const prizes = await Promise.all([
      ...[['1st place', '$5,000'], ['2nd place', '$3,000'], ['3rd place', '$1,000']].map(([title, amount], k) =>
        prisma.hackathonPrize.create({ data: { hackathonId: hackathon.id, placement: k + 1, title, amount, order: k } })),
      prisma.hackathonPrize.create({ data: { hackathonId: hackathon.id, kind: 'sponsor', sponsor: 'Core Wallet', title: 'Best Core integration', amount: '$1,000', order: 3 } }),
    ])
    out.push({ ...h, event, hackathon, prizes })
  }
  return out
}

function versionData(name: string, number: number, tooling: boolean) {
  const slugName = slugify(name)
  return {
    number, name, shortDescription: `${name} makes Avalanche easier to use.`,
    fullDescription: `## ${name}\n\n${name} is a project built on Avalanche.\n\n- Fast\n- Cheap\n- Open source`,
    techDescription: 'Contracts in Solidity (Foundry), frontend in Next.js with viem.', techStack: sample(STACK, int(2, 5)),
    categories: tooling ? ['Developer Tooling'] : sample(CATEGORIES, int(1, 2)), maturity: tooling ? pick(['live', 'established']) : pick(['idea', 'prototype', 'mvp', 'testnet']),
    country: pick(COUNTRIES), githubRepos: [`https://github.com/seed-org/${slugName}`], demoLinks: [`https://${slugName}.example.com`],
    websiteUrl: `https://${slugName}.example.com`,
  }
}

async function main() {
  await wipe()
  const users = await seedUsers()
  await seedEvents(users[0].id)
  const hackathons = await seedHackathons(users)
  const builders = users.slice(15)
  const reviewer = users[0] // acts as tooling reviewer in the history

  // participants per hackathon (unique per user)
  const joined = new Map<string, Set<string>>()
  const join = async (hackathonId: string, userIds: string[], when: Date) => {
    const set = joined.get(hackathonId) ?? new Set()
    joined.set(hackathonId, set)
    const fresh = userIds.filter((u) => !set.has(u))
    fresh.forEach((u) => set.add(u))
    if (fresh.length) await prisma.participant.createMany({ data: fresh.map((userId) => ({ hackathonId, userId, termsAcceptedAt: when, createdAt: when })) })
  }

  // hackathons with started stages get submissions: 5 running + judging + done = 7 × 6 = 42 projects (12..53)
  const withSubmissions = hackathons.filter((h) => h.phase !== 'upcoming')
  const entriesByHackathon = new Map<string, { entryId: string; submissionId: string; submittedAt: Date; sponsor: boolean }[]>()

  for (let p = 0; p < 80; p++) {
    const owner = builders[p % builders.length]
    const isTeam = p % 8 < 3 // ~30 teams, ~50 solo
    const team = isTeam ? sample(builders.filter((b) => b.id !== owner.id), int(1, 3)) : []
    const tooling = p < 12
    const name = `${WORDS[p % WORDS.length]}${NOUNS[Math.floor(p / WORDS.length) % NOUNS.length]}${p >= WORDS.length * NOUNS.length ? p : ''}`
    const created = at(-int(30, 200))
    const project = await prisma.project.create({
      data: {
        slug: `${slugify(name)}-s${String(p).padStart(2, '0')}`, ownerId: owner.id, createdAt: created,
        members: { create: [{ userId: owner.id, role: 'owner' }, ...team.map((m, k) => ({ userId: m.id, role: k === 2 ? 'reader' : 'writer' }))] },
      },
    })
    const writers = [owner, ...team.filter((_, k) => k !== 2)]
    const newVersion = (number: number, sealed: Date | null, note: string | null, omitDemo = false) =>
      prisma.projectVersion.create({ data: { projectId: project.id, createdById: owner.id, createdAt: created, sealedAt: sealed, note, ...versionData(name, number, tooling), ...(omitDemo && { demoLinks: [] }) } })
    const activity = (data: Omit<Prisma.ProjectActivityCreateManyInput, 'projectId'>[]) =>
      prisma.projectActivity.createMany({ data: data.map((d) => ({ ...d, projectId: project.id })) })
    let current

    if (tooling) {
      // 0-5 approved · 6-7 approved + newer version pending · 8-9 pending · 10-11 rejected
      const v1Sealed = at(-int(20, 60))
      const v1 = await newVersion(1, v1Sealed, SEAL_NOTE)
      current = v1
      const listing = await prisma.toolingListing.create({ data: { projectId: project.id, submittedAt: v1Sealed, submittedById: owner.id, consentAt: v1Sealed, consentById: owner.id } })
      const base = { program: 'tooling', targetId: listing.id, targetName: 'Developer Tooling' }
      await activity([{ ...base, versionId: v1.id, event: 'submitted', actorId: owner.id, createdAt: v1Sealed }])
      const decided = new Date(v1Sealed.getTime() + 2 * DAY)
      if (p < 8) {
        await prisma.toolingListing.update({ where: { id: listing.id }, data: { approvedVersionId: v1.id, approvedAt: decided, approvedById: reviewer.id } })
        await activity([{ ...base, versionId: v1.id, event: 'approved', actorId: reviewer.id, createdAt: decided }])
      }
      if (p >= 6 && p < 10) {
        const sealed = at(-int(1, 5))
        const pending = p < 8 ? await newVersion(2, sealed, SEAL_NOTE) : v1
        current = pending
        await prisma.toolingListing.update({ where: { id: listing.id }, data: { pendingVersionId: pending.id, submittedAt: sealed, consentAt: sealed } })
        if (p < 8) await activity([{ ...base, versionId: pending.id, event: 'submitted', actorId: owner.id, createdAt: sealed }])
      }
      if (p >= 10) {
        const reason = 'Please add setup docs to the README.'
        await prisma.toolingListing.update({ where: { id: listing.id }, data: { rejectedVersionId: v1.id, rejectedAt: decided, rejectedById: reviewer.id, rejectReason: reason } })
        await activity([{ ...base, versionId: v1.id, event: 'rejected', actorId: reviewer.id, reason, createdAt: decided }])
      }
    } else if (p < 12 + withSubmissions.length * 6) {
      const h = withSubmissions[Math.floor((p - 12) / 6)]
      const stage = h.hackathon.stages[0]
      const submittedAt = new Date(Math.min(stage.opensAt.getTime() + int(1, 4) * DAY, now.getTime() - 3600e3))
      const target = hackathonTargetName(h.event.name, stage.name, 1)
      const v1 = await newVersion(1, submittedAt, submissionNote(target), h.phase === 'judging' && p % 2 === 0)
      current = p % 4 === 0 ? await newVersion(2, null, null) : v1 // some kept editing after submitting
      await join(h.hackathon.id, writers.map((w) => w.id), new Date(submittedAt.getTime() - DAY))
      const sponsor = p % 2 === 0
      const sub = await prisma.submission.create({
        data: {
          hackathonId: h.hackathon.id, projectId: project.id, trackIds: [pick(h.hackathon.tracks).id], createdById: owner.id, createdAt: submittedAt,
          sponsorPrizeIds: sponsor ? [h.prizes[3].id] : [],
          entries: { create: { stageId: stage.id, projectVersionId: v1.id, submittedAt, teamSnapshot: writers.map((w) => ({ userId: w.id, name: w.name })), builtDuringEvent: 'Everything except the idea.' } },
        },
        include: { entries: true },
      })
      await activity([{ program: 'hackathon', targetId: h.hackathon.id, targetName: target, versionId: v1.id, event: 'submitted', actorId: owner.id, createdAt: submittedAt }])
      const list = entriesByHackathon.get(h.hackathon.id) ?? []
      list.push({ entryId: sub.entries[0].id, submissionId: sub.id, submittedAt, sponsor })
      entriesByHackathon.set(h.hackathon.id, list)
    } else {
      current = await newVersion(1, null, null) // plain draft, never submitted
    }
    await prisma.project.update({ where: { id: project.id }, data: { currentVersionId: current.id } })
  }

  // extra registrations without a project (also on upcoming hackathons)
  for (const h of hackathons) await join(h.hackathon.id, sample(builders, int(8, 15)).map((b) => b.id), at(Math.min(h.start, 0) - 2))

  // reviews: judging = some submitted, done = all submitted + awards
  for (const h of hackathons.filter((x) => x.phase === 'judging' || x.phase === 'done')) {
    const stage = h.hackathon.stages[0]
    const entries = entriesByHackathon.get(h.hackathon.id) ?? []
    const totals = new Map<string, number[]>()
    for (const judge of h.hackathon.judges) {
      for (const e of entries) {
        const assignment = await prisma.judgeAssignment.create({ data: { judgeId: judge.id, entryId: e.entryId } })
        if (h.phase === 'judging' && rand() < 0.5) continue // not reviewed yet
        const scores = Object.fromEntries(stage.criteria.map((c) => [c.id, int(stage.scaleMin + 3, stage.scaleMax)]))
        const total = weightedTotal(scores, stage.criteria, stage.scaleMax, stage.scaleMin)
        await prisma.review.create({ data: { assignmentId: assignment.id, scores, total, comment: 'Solid work, clear demo.', submittedAt: at(h.end + 1) } })
        if (total !== null) totals.set(e.entryId, [...(totals.get(e.entryId) ?? []), total])
      }
    }
    if (h.phase !== 'done') continue
    const ranked = rankEntries(entries.map((e) => ({ entryId: e.entryId, submittedAt: e.submittedAt, totals: totals.get(e.entryId) ?? [] })))
    const subOf = (entryId: string) => entries.find((e) => e.entryId === entryId)!
    for (const [k, r] of ranked.slice(0, 3).entries()) await prisma.award.create({ data: { prizeId: h.prizes[k].id, placement: k + 1, submissionId: subOf(r.entryId).submissionId } })
    const sponsorWinner = ranked.find((r) => subOf(r.entryId).sponsor)
    if (sponsorWinner) await prisma.award.create({ data: { prizeId: h.prizes[3].id, placement: 1, submissionId: subOf(sponsorWinner.entryId).submissionId } })
  }

  const counts = await Promise.all([
    prisma.user.count({ where: { email: { endsWith: `@${DOMAIN}` } } }),
    prisma.event.count({ where: { lumaEventId: { startsWith: EVT } } }),
    prisma.hackathon.count({ where: { event: { lumaEventId: { startsWith: EVT } } } }),
    prisma.project.count({ where: { owner: { email: { endsWith: `@${DOMAIN}` } } } }),
    prisma.submission.count({ where: { hackathon: { event: { lumaEventId: { startsWith: EVT } } } } }),
    prisma.toolingListing.count({ where: { project: { owner: { email: { endsWith: `@${DOMAIN}` } } } } }),
  ])
  console.log(`Seeded: ${counts[0]} users, ${counts[1]} events, ${counts[2]} hackathons, ${counts[3]} projects, ${counts[4]} submissions, ${counts[5]} tooling listings`)
  console.log(`Sign in e.g. as organizer1@${DOMAIN}, judge1@${DOMAIN} or builder016@${DOMAIN} (email code in the dev console).`)
}

main()
  .catch((err) => {
    console.error(err)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
