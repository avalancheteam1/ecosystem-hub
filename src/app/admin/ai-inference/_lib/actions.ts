'use server'

import { z } from 'zod'
import { grantAiSettingsId } from '@/app/(site)/grants/_lib/ai-review-policy'
import { action, ActionError } from '@/lib/action'
import { recordAudit } from '@/lib/audit'
import { prisma } from '@/lib/db'
import { isFlagOn } from '@/lib/flag-store'
import { checkInferenceConnection, inferenceCheckMessages, workerInferenceCheckId, workerInferenceCheckTimeoutMs } from '@/lib/inference-check'
import { rateLimit } from '@/lib/rate-limit'

const empty = z.strictObject({})

export const testInferenceConnection = action({ schema: empty, permission: 'superAdmin' }, async (_, user) => {
  const limit = rateLimit('admin:inference-test', { limit: 3, windowMs: 60_000 })
  if (!limit.ok) throw new ActionError(`Too many connection tests. Try again in ${limit.retryAfterSeconds} seconds.`)

  const outcome = await checkInferenceConnection(process.env)
  await recordAudit({ actorId: user.id, action: 'inference.test', entityType: 'InferenceConnection', after: { outcome } })
  if (outcome !== 'passed') throw new ActionError(inferenceCheckMessages[outcome])
  return null
})

export const requestWorkerInferenceCheck = action({ schema: empty, permission: 'superAdmin' }, async (_, user) => {
  const now = new Date()
  const queued = await prisma.$transaction(async (tx) => {
    await tx.inferenceWorkerCheck.createMany({
      data: { id: workerInferenceCheckId, status: 'idle', requestedAt: now },
      skipDuplicates: true,
    })
    return tx.inferenceWorkerCheck.updateMany({
      where: {
        id: workerInferenceCheckId,
        OR: [
          { status: { notIn: ['queued', 'running'] } },
          { requestedAt: { lte: new Date(now.valueOf() - workerInferenceCheckTimeoutMs) } },
        ],
      },
      data: { status: 'queued', requestedAt: now, finishedAt: null, zdrFingerprint: null },
    })
  })
  if (!queued.count) throw new ActionError('A worker test is already pending.')
  await recordAudit({ actorId: user.id, action: 'inference.test_worker', entityType: 'InferenceConnection', after: { outcome: 'queued' } })
  return null
})

export const setGrantAiReviewEnabled = action({ schema: z.strictObject({ enabled: z.boolean() }), permission: 'superAdmin' }, async ({ enabled }, user) => {
  if (enabled && !await isFlagOn('grants')) throw new ActionError('Enable Mini Grants before resuming automatic review.')

  const before = await prisma.$transaction(async (tx) => {
    if (enabled) {
      const [check] = await tx.$queryRaw<{ status: string; zdrFingerprint: string | null }[]>`
        SELECT status, "zdrFingerprint" FROM inference_worker_checks WHERE id = ${workerInferenceCheckId} FOR SHARE
      `
      if (check?.status !== 'passed' || !check.zdrFingerprint) {
        throw new ActionError('Pass the worker connection test on an approved zero data retention route before resuming.')
      }
    }
    await tx.grantAiReviewSettings.createMany({ data: { id: grantAiSettingsId }, skipDuplicates: true })
    const changed = await tx.grantAiReviewSettings.updateMany({
      where: { id: grantAiSettingsId, enabled: !enabled }, data: { enabled },
    })
    return changed.count ? { enabled: !enabled } : null
  })
  if (before) await recordAudit({
    actorId: user.id,
    action: 'grants.ai_review.set',
    entityType: 'GrantAiReviewSettings',
    entityId: grantAiSettingsId,
    before,
    after: { enabled },
  })
  return null
})
