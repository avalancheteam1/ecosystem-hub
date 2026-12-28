import { randomUUID } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { approvalKey, assess } from '@/app/(site)/events/_lib/hackathons/ai-assessment'
import { configuredZdrRoute, createChatCompletionsProvider } from '@/lib/inference'

const session = vi.hoisted(() => ({ getCurrentUser: vi.fn() }))
vi.mock('@/lib/session', () => session)
vi.mock('next/headers', () => ({ headers: async () => new Headers() }))
vi.mock('server-only', () => ({}))

const url = process.env.HACKATHON_TEST_DATABASE_URL
if (url && !new URL(url).pathname.endsWith('_test')) throw new Error('Use an isolated database ending in _test')
const baseUrl = 'https://openrouter.ai/api/v1'
const model = 'fixture'
const config = {
  AI_API_BASE_URL: baseUrl, AI_MODEL: model, AI_API_KEY: 'test',
  AI_ZDR_ROUTE: JSON.stringify({ baseUrl, model, mode: 'openrouter', expiresAt: '2099-01-01T00:00:00.000Z' }),
}
const criterion = { id: 'private', name: 'Demo', order: 0, description: null, weight: 1 }
const stage = { id: 'private', hackathonId: 'private', scaleMin: 1, scaleMax: 5, criteria: [criterion] }
const signals = { repository: false, deployment: false, video: false, disclosure: true, demo: false }
const finding = { criterion: 0, source: 'demo', question: 'Where is the demo?' }
function response(findings: unknown[] = [finding]) {
  const message = { content: JSON.stringify({ findings }) }
  return Response.json({ choices: [{ finish_reason: 'stop', message }] })
}

it('sends only rubric fields and presence signals with zero retention and rejects invalid output', async () => {
  const fetchMock = vi.fn(async (_url: unknown, _init: RequestInit) => response())
  vi.stubGlobal('fetch', fetchMock)
  try {
    const provider = createChatCompletionsProvider(configuredZdrRoute(config)!.config)
    await assess(provider, stage, signals, false)
    const body = JSON.parse(String(fetchMock.mock.calls[0][1].body))
    expect(body.provider.zdr).toBe(true)
    expect(JSON.parse(body.messages[1].content)).toEqual({
      criteria: [{ criterion: 0, name: 'Demo', description: null, weight: 1 }], signals,
    })
    for (const rows of [[], [finding, finding], [{ ...finding, score: 9 }], [{ ...finding, criterion: 1 }], [{ ...finding, question: 'https://example.test?' }]]) {
      fetchMock.mockResolvedValueOnce(response(rows))
      await expect(assess(provider, stage, signals, true)).rejects.toThrow()
    }
  } finally {
    vi.unstubAllGlobals()
  }
})

describe.skipIf(!url)('Hackathon AI PostgreSQL', () => {
  it('gates dispatch, reserves once, checks organiser access and discards stale results', async () => {
    vi.stubEnv('DATABASE_URL', url)
    const id = randomUUID()
    const { prisma: db } = await import('@/lib/db')
    const { readReviews } = await import('@/app/(site)/events/_lib/hackathons/ai-review')
    const { requestHackathonAssessment } = await import('@/app/(site)/events/_lib/hackathons/ai-actions')
    const { hackathonAiReviewJob: job } = await import('@/app/(site)/events/_lib/jobs/hackathon-ai-review')
    const fetchMock = vi.fn(async () => response())
    vi.stubGlobal('fetch', fetchMock)
    const now = new Date()
    const startAt = new Date(+now - 10000)
    const endAt = new Date(+now - 5000)
    const email = id + '@example.test'
    const read = async () => (await readReviews(id, { id }))?.entries.get(id)
    let checkCreated = false
    let flagCreated = false
    try {
      for (const [k,v] of Object.entries(config)) vi.stubEnv(k,v)
      vi.stubEnv('HACKATHON_AI_STAGE_ID', id)
      vi.stubEnv('HACKATHON_AI_SCREEN_LIMIT', '3')
      vi.stubEnv('HACKATHON_AI_DEEP_LIMIT', '1')
      await db.user.create({ data: { id, name: id, email } })
      await db.event.create({ data: { id, slug: id, name: id, lumaEventId: id, lumaUrl: 'https://example.test', status: 'published', timezone: 'UTC', startAt, endAt } })
      await db.hackathon.create({ data: { id, eventId: id, status: 'published' } })
      const round = await db.hackathonStage.create({ data: { id, name: id, order: 0, hackathonId: id, opensAt: startAt, closesAt: endAt,
        criteria: { create: { name: 'Demo', weight: 1, order: 0 } } }, include: { criteria: true } })
      await db.project.create({ data: { id, slug: id, ownerId: id } })
      await db.projectVersion.create({ data: { id, projectId: id, name: id, shortDescription: id, fullDescription: id, number: 2, sealedAt: now } })
      await db.submission.create({ data: { id, projectId: id, hackathonId: id, createdById: id } })
      await db.stageEntry.create({ data: { id, submissionId: id, stageId: id, projectVersionId: id, teamSnapshot: [], submittedAt: startAt } })
      vi.stubEnv('HACKATHON_AI_APPROVAL', approvalKey(round))
      await job.run()
      await db.featureFlag.create({ data: { key: 'hackathonAi', enabled: true } })
      flagCreated = true
      await job.run()
      expect(fetchMock).not.toHaveBeenCalled()
      await db.inferenceWorkerCheck.create({ data: { id: 'worker', status: 'passed', requestedAt: now, zdrFingerprint: configuredZdrRoute(config)!.fingerprint } })
      checkCreated = true
      await Promise.all([job.run(), job.run()])
      expect(fetchMock).toHaveBeenCalledTimes(1)
      const entry = await read()
      expect(entry?.notes[0]).toMatchObject({ name: 'Demo', present: false })
      const input = { entryId: id, hackathonId: id, fingerprint: entry!.fingerprint }
      session.getCurrentUser.mockResolvedValue({ id, permissions: new Set(), isSuperAdmin: false })
      expect((await requestHackathonAssessment(input)).ok).toBe(false)
      await db.hackathonOrganizer.create({ data: { hackathonId: id, email, userId: id, termsAcceptedAt: now } })
      const calls = await Promise.all([requestHackathonAssessment(input), requestHackathonAssessment(input)])
      expect(calls.filter((c) => c.ok)).toHaveLength(1)
      await job.run()
      expect((await read())?.deep?.status).toBe('ready')
      await db.stageEntry.update({ where: { id }, data: { builtDuringEvent: 'New disclosure' } })
      expect((await read())?.notes).toEqual([])
      expect((await requestHackathonAssessment(input)).ok).toBe(false)
      fetchMock.mockResolvedValueOnce(response([]))
      expect(await job.run()).toMatchObject({ outcome: 'failed' })
      const retry = { ...input, retryScreen: true, fingerprint: (await read())!.fingerprint }
      expect((await requestHackathonAssessment(retry)).ok).toBe(true)
      expect((await requestHackathonAssessment(retry)).ok).toBe(false)
      fetchMock.mockImplementationOnce(async () => {
        await db.hackathonStage.update({ where: { id }, data: { judgingClosedAt: new Date() } })
        return response()
      })
      expect(await job.run()).toMatchObject({ outcome: 'superseded' })
      expect(await read()).toBeUndefined()
      expect(await db.hackathonAiReview.count({ where: { entryId: id, status: 'ready' } })).toBe(2)
    } finally {
      if (flagCreated) await db.featureFlag.delete({ where: { key: 'hackathonAi' } })
      if (checkCreated) await db.inferenceWorkerCheck.delete({ where: { id: 'worker' } })
      await db.auditLog.deleteMany({ where: { actorId: id } })
      await db.submission.deleteMany({ where: { id } })
      await db.hackathon.deleteMany({ where: { id } })
      await db.event.deleteMany({ where: { id } })
      await db.project.deleteMany({ where: { id } })
      await db.user.deleteMany({ where: { id } })
      await db.$disconnect()
      vi.unstubAllEnvs()
      vi.unstubAllGlobals()
    }
  })
})
