import { prisma } from '@/lib/db'
import { configuredZdrRoute } from '@/lib/inference'
import { checkInferenceConnection, workerInferenceCheckId, workerInferenceCheckTimeoutMs } from '@/lib/inference-check'
import type { Job } from '.'

export const inferenceWorkerCheckJob: Job = {
  name: 'inference-worker-check',
  description: 'Verify the worker model connection with synthetic data when requested.',
  cron: '* * * * *',
  async isDue() {
    return !!await prisma.inferenceWorkerCheck.findUnique({
      where: {
        id: workerInferenceCheckId,
        status: 'queued',
        requestedAt: { gt: new Date(Date.now() - workerInferenceCheckTimeoutMs) },
      },
      select: { id: true },
    })
  },
  async run() {
    const now = new Date()
    const check = await prisma.inferenceWorkerCheck.findUnique({ where: { id: workerInferenceCheckId } })
    if (!check || check.status !== 'queued' || now.valueOf() - check.requestedAt.valueOf() >= workerInferenceCheckTimeoutMs) return {}

    const where = { id: check.id, requestedAt: check.requestedAt }
    const claim = await prisma.inferenceWorkerCheck.updateMany({ where: { ...where, status: 'queued' }, data: { status: 'running' } })
    if (!claim.count) return {}

    const route = configuredZdrRoute(process.env)
    const outcome = await checkInferenceConnection(process.env, 'zero')
    await prisma.inferenceWorkerCheck.updateMany({
      where,
      data: { status: outcome, finishedAt: new Date(), zdrFingerprint: outcome === 'passed' ? route?.fingerprint : null },
    })
    return { outcome }
  },
}
