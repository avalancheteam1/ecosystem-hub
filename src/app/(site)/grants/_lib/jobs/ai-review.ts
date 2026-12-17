import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db'
import { FLAGS } from '@/lib/flags'
import { configuredZdrRoute, createChatCompletionsProvider, InferenceError } from '@/lib/inference'
import { workerInferenceCheckId } from '@/lib/inference-check'
import type { Job } from '@/lib/jobs'
import { logger } from '@/lib/logger'
import { assessGrantProject } from '../ai-assessment'
import { grantInferenceEvidence } from '../ai-evidence'
import { grantAiReviewable, grantAiReviewableSql, grantAiDailyLimit, grantAiRetryLimit, grantAiSettingsId, grantAiUsageDay } from '../ai-review-policy'
import { grantClaimFindingsSchema } from '../ai-source-findings'
import { verifyGrantSources } from './source-verification'

const maxAttempts = 1 + grantAiRetryLimit
const leaseMs = 120_000

function currentDueReviews(now: Date) {
  return Prisma.sql`
    FROM grant_ai_reviews r
    JOIN grant_applications g ON g.id = r."applicationId" AND g."submittedAt" = r."submittedAt"
    WHERE ${grantAiReviewableSql} AND r.status IN ('queued', 'running') AND r."nextAttemptAt" <= ${now}
  `
}

async function claimReview(fingerprint: string) {
  return prisma.$transaction(async (tx) => {
    const [check] = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM inference_worker_checks
      WHERE id = ${workerInferenceCheckId} AND status = 'passed' AND "zdrFingerprint" = ${fingerprint}
      FOR SHARE
    `
    if (!check) return null
    // All workers reserve against the same budget row. Pausing takes this lock too.
    const [settings] = await tx.$queryRaw<{ enabled: boolean; usageDay: Date | null; attempts: number }[]>`
      SELECT enabled, "usageDay", attempts FROM grant_ai_review_settings WHERE id = ${grantAiSettingsId} FOR UPDATE
    `
    if (!settings?.enabled) return null
    const flag = await tx.featureFlag.findUnique({ where: { key: 'grants' }, select: { enabled: true } })
    if (!(flag?.enabled ?? FLAGS.grants.default)) return null

    const now = new Date()
    const usageDay = grantAiUsageDay(now)
    const used = settings.usageDay?.valueOf() === usageDay.valueOf() ? settings.attempts : 0
    await tx.grantAiReview.updateMany({
      where: { status: 'running', nextAttemptAt: { lte: now }, attempts: { gte: maxAttempts } },
      data: { status: 'failed' },
    })
    if (used >= grantAiDailyLimit) return null

    const [review] = await tx.$queryRaw<{ applicationId: string; submittedAt: Date }[]>`
      SELECT r."applicationId", r."submittedAt"
      ${currentDueReviews(now)} AND r.attempts < ${maxAttempts}
      ORDER BY r."nextAttemptAt", r."submittedAt", r."applicationId"
      LIMIT 1 FOR SHARE OF g
    `
    if (!review) return null

    const application = await tx.grantApplication.findUniqueOrThrow({
      where: { id: review.applicationId },
      select: {
        status: true, submittedAt: true, answers: true,
        projectVersion: { select: { sealedAt: true, maturity: true, deployedAddresses: true, websiteUrl: true, socials: true, githubRepos: true } },
        milestones: { orderBy: { position: 'asc' }, select: { deliverable: true, targetDate: true } },
      },
    })
    const where = { applicationId_submittedAt: review }
    if (!grantInferenceEvidence(application).length) {
      await tx.grantAiReview.update({ where, data: { status: 'insufficient_evidence' } })
      return null
    }

    const claim = await tx.grantAiReview.update({
      where,
      data: { status: 'running', attempts: { increment: 1 }, nextAttemptAt: new Date(now.valueOf() + leaseMs) },
      select: { attempts: true, sourceFindings: true },
    })
    await tx.grantAiReviewSettings.update({ where: { id: grantAiSettingsId }, data: { usageDay, attempts: used + 1 } })
    return { application, review, attempts: claim.attempts, sourceFindings: claim.sourceFindings, usageDay }
  })
}

export const grantAiReviewJob: Job = {
  name: 'grants-ai-review',
  description: 'Assess current submitted Mini Grants revisions within the daily attempt limit.',
  cron: '* * * * *',
  async isDue() {
    const route = configuredZdrRoute(process.env)
    if (!route) return false
    const test = await prisma.inferenceWorkerCheck.findUnique({
      where: { id: workerInferenceCheckId, status: 'passed', zdrFingerprint: route.fingerprint },
      select: { id: true },
    })
    if (!test) return false
    const now = new Date()
    const [due] = await prisma.$queryRaw<{ ready: boolean }[]>`
      SELECT EXISTS (
        SELECT 1 ${currentDueReviews(now)} AND EXISTS (
          SELECT 1 FROM grant_ai_review_settings
          WHERE id = ${grantAiSettingsId} AND enabled
            AND ("usageDay" IS DISTINCT FROM ${now.toISOString().slice(0, 10)}::date OR attempts < ${grantAiDailyLimit})
        ) AND COALESCE((SELECT enabled FROM feature_flags WHERE key = 'grants'), ${FLAGS.grants.default})
      ) AS ready
    `
    return due?.ready ?? false
  },
  async run() {
    const route = configuredZdrRoute(process.env)
    if (!route) return {}
    const claim = await claimReview(route.fingerprint)
    if (!claim) return {}

    const where = { ...claim.review, status: 'running', attempts: claim.attempts }
    const current = { ...where, application: { submittedAt: claim.review.submittedAt, ...grantAiReviewable } }
    let result
    try {
      const savedFindings = grantClaimFindingsSchema.safeParse(claim.sourceFindings)
      const findings = savedFindings.success ? savedFindings.data.findings : await verifyGrantSources(claim.application)
      if (!savedFindings.success) {
        const saved = await prisma.grantAiReview.updateMany({ where: current, data: { sourceFindings: { version: 2, findings } } })
        if (!saved.count) return { outcome: 'superseded' }
      }
      result = await assessGrantProject(createChatCompletionsProvider(route.config), claim.application, findings)
    } catch (error) {
      if (error instanceof InferenceError && error.code === 'zdr_required') {
        await prisma.$transaction(async (tx) => {
          // Use the same lock order as the reservation path.
          await tx.grantAiReviewSettings.updateMany({
            where: { id: grantAiSettingsId, usageDay: claim.usageDay, attempts: { gt: 0 } },
            data: { attempts: { decrement: 1 } },
          })
          await tx.grantAiReview.updateMany({ where, data: { status: 'queued', attempts: { decrement: 1 }, nextAttemptAt: new Date() } })
        })
        return { outcome: 'zdr_blocked' }
      }
      const retry = error instanceof InferenceError && error.retryable && claim.attempts < maxAttempts
      await prisma.grantAiReview.updateMany({
        where,
        data: retry
          ? { status: 'queued', nextAttemptAt: new Date(Date.now() + 60_000 * claim.attempts) }
          : { status: 'failed' },
      })
      if (!(error instanceof InferenceError)) logger.error({ err: error }, '[grants-ai-review] assessment failed')
      return { outcome: retry ? 'retry_scheduled' : 'failed' }
    }
    const saved = await prisma.grantAiReview.updateMany({
      where: current,
      data: result
        ? { status: 'ready', assessment: result.data, rubricVersion: result.rubricVersion, model: result.model }
        : { status: 'insufficient_evidence' },
    })
    return { outcome: saved.count ? 'completed' : 'superseded' }
  },
}
