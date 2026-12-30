import type { HackathonAiReview, Prisma } from '@prisma/client'
import { prisma } from '@/lib/db'
import { createChatCompletionsProvider } from '@/lib/inference'
import type { Job } from '@/lib/jobs'
import { assess } from '../hackathons/ai-assessment'
import { lockedReviewContext, reviewContext, reviewEntries } from '../hackathons/ai-review'

async function claim() {
  return prisma.$transaction(async (tx) => {
    const ctx = await lockedReviewContext(tx)
    if (!ctx) return null
    const stageId = ctx.stage.id
    // A worker can disappear after reservation. Never silently spend another deep assessment.
    await tx.hackathonAiReview.updateMany({
      where: { entry: { stageId }, status: 'running', updatedAt: { lt: new Date(Date.now() - 120_000) } },
      data: { status: 'failed' },
    })
    const entries = await reviewEntries(tx, ctx, {})
    const queued = entries.find((e) => e.deep?.status === 'queued' && e.quick?.status === 'ready')
    if (queued?.deep) {
      return tx.hackathonAiReview.update({ where: { id: queued.deep.id }, data: { status: 'running' } })
    }
    const retry = entries.find((e) => e.quick?.status === 'queued')?.quick
    if (retry) return tx.hackathonAiReview.update({ where: { id: retry.id }, data: { status: 'running' } })
    if (ctx.stage.aiScreensUsed >= ctx.screenLimit) return null
    const next = entries.find((e) => !e.quick)
    if (!next) return null
    await tx.hackathonStage.update({ where: { id: stageId }, data: { aiScreensUsed: { increment: 1 } } })
    return tx.hackathonAiReview.create({
      data: { entryId: next.entryId, fingerprint: next.fingerprint, deep: false, status: 'running' },
    })
  })
}

async function current(db: Prisma.TransactionClient, work: HackathonAiReview) {
  const ctx = await reviewContext(db)
  if (!ctx) return null
  const [entry] = await reviewEntries(db, ctx, { id: work.entryId })
  if (!entry || entry.fingerprint !== work.fingerprint) return null
  const review = work.deep ? entry.deep : entry.quick
  return review?.status === 'running' && review.updatedAt.getTime() === work.updatedAt.getTime() ? { ctx, entry } : null
}

export const hackathonAiReviewJob: Job = {
  name: 'hackathon-ai-review',
  description: 'Screen submitted evidence and process organiser requests for the approved hackathon stage.',
  cron: '* * * * *',
  async run() {
    if (!process.env.HACKATHON_AI_STAGE_ID) return { outcome: 'disabled' }
    const work = await claim()
    if (!work) return { outcome: 'idle' }
    const where = { id: work.id, status: 'running', updatedAt: work.updatedAt }
    const live = await current(prisma, work)
    if (!live) {
      await prisma.hackathonAiReview.updateMany({ where, data: { status: 'failed' } })
      return { outcome: 'blocked' }
    }
    let result
    try {
      result = await assess(createChatCompletionsProvider(live.ctx.route.config), live.ctx.stage, live.entry.signals, work.deep)
    } catch {
      await prisma.hackathonAiReview.updateMany({ where, data: { status: 'failed' } })
      return { outcome: 'failed', failed: ['Assessment unavailable'] }
    }
    return prisma.$transaction(async (tx) => {
      const fresh = await current(tx, work)
      const saved = await tx.hackathonAiReview.updateMany({
        where, data: fresh ? { status: 'ready', result } : { status: 'failed' },
      })
      return { outcome: fresh && saved.count ? 'completed' : 'superseded' }
    }, { isolationLevel: 'Serializable' })
  },
}
