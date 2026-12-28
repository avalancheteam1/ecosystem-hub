import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db'
import { configuredZdrRoute } from '@/lib/inference'
import { workerInferenceCheckId } from '@/lib/inference-check'
import { approvalKey, assessment, digest, type Signals } from './ai-assessment'
import { stageState } from './rules'

export const rubricOrder = [{ order: 'asc' }, { id: 'asc' }] as const

// This path also runs in the worker. Never use the cached web flag for dispatch.
export async function reviewContext(db: Prisma.TransactionClient, hackathonId?: string) {
  const id = process.env.HACKATHON_AI_STAGE_ID
  const screenLimit = Number(process.env.HACKATHON_AI_SCREEN_LIMIT)
  const deepLimit = Number(process.env.HACKATHON_AI_DEEP_LIMIT)
  if (!id || ![screenLimit, deepLimit].every((n) => Number.isSafeInteger(n) && n > 0 && n <= 2147483647)) return null
  const route = configuredZdrRoute(process.env)
  if (!route) return null
  const flag = await db.featureFlag.findUnique({ where: { key: 'hackathonAi' } })
  if (!flag?.enabled) return null
  const check = await db.inferenceWorkerCheck.findUnique({ where: { id: workerInferenceCheckId } })
  if (check?.status !== 'passed' || check.zdrFingerprint !== route.fingerprint) return null
  const stage = await db.hackathonStage.findUnique({
    where: { id, hackathonId, hackathon: { status: 'published', resultsPublishedAt: null, event: { status: 'published' } } },
    include: { criteria: { orderBy: [...rubricOrder] } },
  })
  if (!stage || !stage.criteria.length || stageState(stage, new Date()) !== 'judging') return null
  const policy = approvalKey(stage)
  if (policy !== process.env.HACKATHON_AI_APPROVAL) return null
  return { stage, screenLimit, deepLimit, route, policy }
}

type Context = NonNullable<Awaited<ReturnType<typeof reviewContext>>>

export async function reviewEntries(db: Prisma.TransactionClient, ctx: Context, filter: Prisma.StageEntryWhereInput) {
  const entries = await db.stageEntry.findMany({
    where: {
      AND: [filter], stageId: ctx.stage.id, advancedAt: null,
      submission: { hackathonId: ctx.stage.hackathonId, status: 'active' },
      projectVersion: { sealedAt: { not: null } },
    },
    select: {
      id: true, submissionId: true, submittedAt: true, updatedAt: true, projectVersionId: true, builtDuringEvent: true,
      submission: { select: { updatedAt: true, projectId: true } },
      projectVersion: { select: { projectId: true, number: true, githubRepos: true, deployedAddresses: true, demoLinks: true, videoUrl: true } },
    },
    orderBy: { id: 'asc' },
  })
  const candidates = entries.flatMap((e) => {
    const v = e.projectVersion
    if (v.projectId !== e.submission.projectId) return []
    const signals: Signals = {
      demo: v.demoLinks.length > 0, repository: v.githubRepos.length > 0, video: !!v.videoUrl,
      deployment: Array.isArray(v.deployedAddresses) && v.deployedAddresses.length > 0, disclosure: !!e.builtDuringEvent?.trim(),
    }
    const fingerprint = digest([ctx.policy, ctx.route.config.model, e.id, e.projectVersionId,
      e.submittedAt, e.updatedAt, e.submission.updatedAt, signals])
    return [{ entryId: e.id, submissionId: e.submissionId, version: v.number, fingerprint, signals }]
  })
  // Each fingerprint includes its entry ID. Skip superseded reviews, including their generated text.
  const reviews = await db.hackathonAiReview.findMany({
    where: { entryId: { in: candidates.map((e) => e.entryId) }, fingerprint: { in: candidates.map((e) => e.fingerprint) } },
    select: { id: true, fingerprint: true, deep: true, status: true, updatedAt: true, result: true },
  })
  const byVersion = Map.groupBy(reviews, (r) => r.fingerprint)
  return candidates.map((candidate) => {
    const current = byVersion.get(candidate.fingerprint) ?? []
    const quick = current.find((r) => !r.deep)
    const deep = current.find((r) => r.deep)
    const result = assessment.safeParse(deep?.result ?? quick?.result)
    const notes = result.success ? result.data.findings.map((row) => ({
      ...row, name: ctx.stage.criteria[row.criterion].name,
      present: row.source === 'other' ? null : candidate.signals[row.source],
    })) : []
    return { ...candidate, quick, deep, notes }
  })
}

export type ReviewEntry = Awaited<ReturnType<typeof reviewEntries>>[number]

// Call only after the organiser or individual assignment guard. Never return provider configuration to the client.
export async function readReviews(hackathonId: string, filter: Prisma.StageEntryWhereInput) {
  const ctx = await reviewContext(prisma, hackathonId)
  if (!ctx) return null
  const entries = await reviewEntries(prisma, ctx, filter)
  return {
    entries: new Map(entries.map((e) => [e.submissionId, e])),
    stage: ctx.stage.name, used: ctx.stage.aiAssessmentsUsed, limit: ctx.deepLimit,
    screenLimitReached: ctx.stage.aiScreensUsed >= ctx.screenLimit,
  }
}

// Serialise budget reservations across duplicate clicks and concurrent workers.
export async function lockedReviewContext(db: Prisma.TransactionClient, hackathonId?: string) {
  const id = process.env.HACKATHON_AI_STAGE_ID
  if (!id) return null
  await db.$queryRaw`SELECT id FROM hackathon_stages WHERE id = ${id} FOR UPDATE`
  return reviewContext(db, hackathonId)
}

export async function requestAssessment(hackathonId: string, entryId: string, fingerprint: string, retryScreen: boolean) {
  return prisma.$transaction(async (tx) => {
    const ctx = await lockedReviewContext(tx, hackathonId)
    if (!ctx) return 'unavailable'
    const [entry] = await reviewEntries(tx, ctx, { id: entryId })
    if (!entry || entry.fingerprint !== fingerprint) return 'unavailable'
    if (retryScreen) {
      if (entry.quick?.status !== 'failed') return 'unavailable'
      if (ctx.stage.aiScreensUsed >= ctx.screenLimit) return 'exhausted'
      await tx.hackathonStage.update({ where: { id: ctx.stage.id }, data: { aiScreensUsed: { increment: 1 } } })
      await tx.hackathonAiReview.update({ where: { id: entry.quick.id }, data: { status: 'queued' } })
      return 'queued'
    }
    if (entry.quick?.status !== 'ready') return 'unavailable'
    if (entry.deep && entry.deep.status !== 'failed') return 'duplicate'
    if (ctx.stage.aiAssessmentsUsed >= ctx.deepLimit) return 'exhausted'
    await tx.hackathonStage.update({ where: { id: ctx.stage.id }, data: { aiAssessmentsUsed: { increment: 1 } } })
    if (entry.deep) {
      await tx.hackathonAiReview.update({ where: { id: entry.deep.id }, data: { status: 'queued' } })
    } else {
      await tx.hackathonAiReview.create({ data: { entryId, fingerprint, deep: true, status: 'queued' } })
    }
    return 'queued'
  })
}
