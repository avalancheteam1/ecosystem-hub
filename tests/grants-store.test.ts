import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PrismaClient } from '@prisma/client'

vi.mock('server-only', () => ({}))
const prepareGrantResultEmails = vi.hoisted(() => vi.fn())
vi.mock('@/app/(site)/grants/_lib/result-emails', () => ({ prepareGrantResultEmails }))
vi.mock('@/app/(site)/grants/_lib/jobs/public-page-check', () => ({ checkPublicPage: vi.fn(async () => 'page_responded') }))

const url = process.env.GRANTS_TEST_DATABASE_URL
if (url && !new URL(url).pathname.endsWith('_test')) throw new Error('GRANTS_TEST_DATABASE_URL must point to a database ending in _test')

const prefix = 'grant-test-' + randomUUID()
const owner = prefix + '-owner'
const reviewer = prefix + '-reviewer'
const reader = prefix + '-reader'
const projectId = prefix + '-project'
const versionId = prefix + '-version'
const answers = {
  demoInstructions: 'Try the example and confirm it runs', expectedOutcome: 'Observe five successful runs', traction: '',
  demoUrl: 'https://example.com/demo', requestedAmount: '2000.50', fundingUse: 'Private funding detail', fit: 'We maintain the code',
  xContact: '@private_handle', telegram: '', extraUrl: '',
}
const terms = [{ title: 'Prototype', targetDate: '2027-01-15', description: 'A first demo', deliverable: 'Ship a demo', status: 'planned' as const }, { title: 'Docs', targetDate: '2027-02-15', description: '', deliverable: 'Document the work', status: 'planned' as const }]
/** `milestones`: the main project's two milestones, recreated before each test. */
const draft = { projectId, answers, milestones: [] as string[] }
let prisma: PrismaClient
let store: typeof import('@/app/(site)/grants/_lib/store')
let queries: typeof import('@/app/(site)/grants/_lib/queries')
let writeGrantRelease: typeof import('@/app/(site)/grants/_lib/release').writeGrantRelease

const projects = [projectId]

function createBatch(name: string, firstDay: string, lastDay: string) {
  return store.writeGrantReviewBatch({ name: prefix + name, firstDay, lastDay }, reviewer)
}

/** A further project owned by `owner`, for tests that need more than one application (one per project). */
async function extraProject() {
  const id = `${projectId}-${projects.length}`
  projects.push(id)
  await prisma.project.create({ data: { id, ownerId: owner, slug: id, members: { create: [{ userId: owner, role: 'owner' }] } } })
  await prisma.projectVersion.create({ data: { id: `${id}-version`, projectId: id, number: 1, name: 'Grant sample', shortDescription: 'Sample', fullDescription: 'A sample project' } })
  await prisma.project.update({ where: { id }, data: { currentVersionId: `${id}-version` } })
  return id
}

/** Two milestones on `project`, created from the application form as an applicant would. */
async function milestonesOf(project = projectId) {
  const ids: string[] = []
  for (const t of terms) ids.push((await store.writeGrantProjectMilestone({ projectId: project, ...t }, owner)).id)
  return ids
}

/** Evidence the team adds on the project milestone behind `grantMilestoneId` (projects area). */
async function addEvidence(grantMilestoneId: string) {
  const { projectMilestoneId } = await prisma.grantMilestone.findUniqueOrThrow({ where: { id: grantMilestoneId } })
  await new Promise((resolve) => setTimeout(resolve, 5)) // strictly after any earlier review
  // As on the project page: a delivery link comes with the done status.
  await prisma.projectMilestone.update({ where: { id: projectMilestoneId! }, data: { status: 'done' } })
  return prisma.projectMilestoneEvidence.create({ data: { milestoneId: projectMilestoneId!, url: 'https://example.com/private-evidence' } })
}

const grantMilestones = (applicationId: string) => prisma.grantMilestone.findMany({ where: { applicationId }, orderBy: { position: 'asc' } })

function submitWithFunding(input: Parameters<typeof store.writeGrantSubmission>[0], actorId: string) {
  const funding = input.milestones.map((milestoneId, index) => ({ milestoneId, amount: index === 0 ? '1000' : '1000.50' }))
  return store.writeGrantSubmission({ ...input, funding }, actorId)
}

async function submitted(project = projectId) {
  const milestones = project === projectId ? draft.milestones : await milestonesOf(project)
  const { id } = await store.writeGrantDraft({ ...draft, projectId: project, milestones }, owner)
  await submitWithFunding({ ...draft, projectId: project, id, milestones }, owner)
  const row = await prisma.grantApplication.findUniqueOrThrow({ where: { id } })
  return { id, submittedAt: row.submittedAt!.toISOString() }
}

/** Decides a case and releases it on its own, for tests about what comes after the result. Its batch stays as it was. */
async function decideAndRelease(input: Parameters<typeof store.writeGrantDecision>[0], actorId: string) {
  const { id } = input
  const { reviewBatchId, updatedAt } = await prisma.grantApplication.findUniqueOrThrow({ where: { id } })
  const batch = await prisma.grantReviewBatch.create({ data: { name: `${prefix}-release`, startsAt: new Date('2020-01-01'), endsAt: new Date('2020-02-01') } })
  await prisma.grantApplication.update({ where: { id }, data: { reviewBatchId: batch.id, updatedAt } })
  try {
    await store.writeGrantDecision(input, actorId)
    const held = await prisma.grantDecision.findFirstOrThrow({ where: { applicationId: id, state: 'HELD' } })
    await writeGrantRelease({ batchId: batch.id, decisionIds: [held.id] }, reviewer)
  } finally {
    await prisma.grantApplication.update({ where: { id }, data: { reviewBatchId } })
    await prisma.grantReviewBatch.delete({ where: { id: batch.id } })
  }
}

/** A shortlisted case in a review batch, as it is right before an approval. */
async function shortlistedInBatch() {
  const batch = await createBatch('Held', '2027-01-01', '2027-03-31')
  const sample = await submitted()
  await prisma.grantApplication.update({ where: { id: sample.id }, data: { reviewBatchId: batch.id } })
  await store.writeGrantShortlist({ ...sample, expectedShortlistedAt: null, shortlisted: true }, reviewer)
  return { batch, sample, approval: { ...sample, outcome: 'APPROVED' as const, note: 'Secret approval note', internalNote: 'Secret staff note' } }
}

/** Makes a newer unsealed version current, like editing the project after submitting. */
async function newerVersion(name: string) {
  const { _max } = await prisma.projectVersion.aggregate({ where: { projectId }, _max: { number: true } })
  const id = `${versionId}-${name}`
  await prisma.projectVersion.create({ data: { id, projectId, number: (_max.number ?? 1) + 1, name: 'Grant sample', shortDescription: 'Sample', fullDescription: 'Updated' } })
  await prisma.project.update({ where: { id: projectId }, data: { currentVersionId: id } })
}

const states = async (applicationId: string) => (await prisma.grantDecision.findMany({ where: { applicationId }, orderBy: { createdAt: 'asc' }, select: { state: true } })).map(({ state }) => state)

describe.skipIf(!url)('Grants PostgreSQL', () => {
  beforeAll(async () => {
    vi.stubEnv('DATABASE_URL', url)
    ;({ prisma } = await import('@/lib/db'))
    store = await import('@/app/(site)/grants/_lib/store')
    queries = await import('@/app/(site)/grants/_lib/queries')
    ;({ writeGrantRelease } = await import('@/app/(site)/grants/_lib/release'))
    await prisma.user.createMany({ data: [owner, reviewer, reader].map((id) => ({ id, name: id, email: id + '@example.test' })) })
    await prisma.project.create({ data: { id: projectId, ownerId: owner, slug: projectId, members: { create: [{ userId: owner, role: 'owner' }, { userId: reader, role: 'reader' }] } } })
    await prisma.projectVersion.create({ data: {
      id: versionId, projectId, number: 1, name: 'Grant sample', shortDescription: 'Sample', fullDescription: 'A sample project',
      demoLinks: [answers.demoUrl], socials: [{ tag: 'x', url: 'https://x.com/project' }],
    } })
    await prisma.project.update({ where: { id: projectId }, data: { currentVersionId: versionId } })
  })

  afterAll(async () => {
    if (!prisma) return
    await prisma.auditLog.deleteMany({ where: { actorId: { in: [owner, reviewer, reader] } } })
    await prisma.grantApplication.deleteMany({ where: { projectId: { in: projects } } })
    await prisma.project.updateMany({ where: { id: { in: projects } }, data: { currentVersionId: null } })
    await prisma.project.deleteMany({ where: { id: { in: projects } } })
    await prisma.user.deleteMany({ where: { id: { in: [owner, reviewer, reader] } } })
    await prisma.$disconnect()
    vi.unstubAllEnvs()
  })

  beforeEach(async () => {
    draft.milestones = await milestonesOf()
  })

  afterEach(async () => {
    await prisma?.grantApplication.deleteMany({ where: { projectId: { in: projects } } })
    await prisma?.grantReviewBatch.deleteMany({ where: { name: { startsWith: prefix } } })
    await prisma?.projectMilestone.deleteMany({ where: { projectId: { in: projects } } })
  })

  it('keeps impact drafts and follow-ups private and preserves the measure behind every response', async () => {
    const sample = await submitted()
    const { id } = sample
    const { getGrantImpact } = await import('@/app/(site)/grants/_lib/impact-queries')
    const measure = {
      id, loaded: '', confirm: false, agreed: false, title: 'Repeat projects',
      question: 'How many projects used it twice?', kind: 'NUMBER' as const, unit: 'projects', statuses: [],
      definition: 'Independent projects with two builds.', window: '30 days', baseline: '0',
      baselineSource: 'Owner measurement', target90: '2', target180: '2', evidence: 'CI runs', changeReason: '',
    }
    await expect(store.writeGrantImpactMeasure(measure, reviewer)).rejects.toThrow('Approve the grant')
    await store.writeGrantShortlist({ ...sample, expectedShortlistedAt: null, shortlisted: true }, reviewer)
    await decideAndRelease({ ...sample, outcome: 'APPROVED', note: 'Approved.' }, reviewer)
    await expect(store.writeGrantImpactMeasure(measure, reader)).rejects.toThrow('project you belong to')
    await store.writeGrantImpactMeasure(measure, reviewer)
    expect(await getGrantImpact(id, false)).toMatchObject({ measure: null, setup: [], acceptedAt: null, submissions: [], ownerName: null })
    const staffImpact = await getGrantImpact(id, true)
    expect(staffImpact.ownerName).toBe(reviewer)
    const [saved] = staffImpact.setup
    const loaded = `${saved.id}:${saved.updatedAt.toISOString()}`
    await expect(store.writeGrantImpactMeasure({ ...measure, confirm: true, agreed: true }, reviewer)).rejects.toThrow('changed since')
    await store.writeGrantImpactMeasure({ ...measure, loaded, confirm: true, agreed: true }, reviewer)
    const update = {
      id, measureId: saved.id, previousId: null, day: 30 as const, value: '0',
      fromDate: '2020-03-01', throughDate: '2020-03-30', evidenceUrl: 'https://example.test/usage', note: 'No repeat use yet.',
    }
    await expect(store.writeGrantImpactSubmission(update, reader)).rejects.toThrow('Application not found')
    await expect(store.writeGrantImpactSubmission({ ...update, throughDate: '2999-01-01' }, owner)).rejects.toThrow('in the future')
    const { checkIns } = await queries.getGrantReviewCounts()
    const winner = async () => (await queries.listReviewGrants({ reviewerId: reviewer, stage: 'winners', q: owner })).rows.find((row) => row.id === id)
    expect(await winner()).toMatchObject({ checkInWaiting: false })
    // The days are only suggestions: an update is fine before the milestones are verified.
    await store.writeGrantImpactSubmission({ ...update, day: 90 }, owner)
    expect((await queries.getGrantReviewCounts()).checkIns).toBe(checkIns + 1)
    expect(await winner()).toMatchObject({ checkInWaiting: true })
    const [early] = (await getGrantImpact(id, true)).submissions
    await store.writeGrantImpactReview({ id, submissionId: early.id, outcome: 'VERIFIED', message: '', nextAction: '' }, reviewer)
    expect((await queries.getGrantReviewCounts()).checkIns).toBe(checkIns)
    expect(await winner()).toMatchObject({ checkInWaiting: false })
    const [first, last] = await grantMilestones(id)
    for (const [milestone, verifiedOn] of [[first, '2020-02-01'], [last, '2020-03-01']] as const) {
      const evidence = await addEvidence(milestone.id)
      await store.writeGrantDeliveryReview({ id, milestoneId: milestone.id, evidenceId: evidence.id, outcome: 'VERIFIED', note: 'Delivered.' }, reviewer)
      await prisma.grantDelivery.updateMany({ where: { milestoneId: milestone.id }, data: { createdAt: new Date(verifiedOn) } })
      if (milestone.id === first.id) expect((await getGrantImpact(id, false)).acceptedAt).toBeNull()
    }
    expect((await getGrantImpact(id, false)).acceptedAt).toEqual(new Date('2020-03-01'))
    const attempts = await Promise.allSettled([store.writeGrantImpactSubmission(update, owner), store.writeGrantImpactSubmission(update, owner)])
    expect(attempts.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected'])
    const [firstResponse] = (await getGrantImpact(id, true)).submissions
    const review = { id, submissionId: firstResponse.id, outcome: 'CLARIFICATION' as const, message: 'Please verify the dates.', nextAction: 'Private follow-up.' }
    await expect(store.writeGrantImpactReview(review, owner)).rejects.toThrow('your own application')
    await store.writeGrantImpactReview(review, reviewer)
    expect((await getGrantImpact(id, false)).submissions[0]).toMatchObject({ value: '0', review: { outcome: 'CLARIFICATION', message: review.message } })
    expect((await getGrantImpact(id, false)).submissions[0].review).not.toHaveProperty('nextAction')
    const [confirmed] = (await getGrantImpact(id, true)).setup
    const revision = { ...measure, loaded: `${confirmed.id}:${confirmed.updatedAt.toISOString()}`, confirm: true, agreed: true }
    await expect(store.writeGrantImpactMeasure(revision, reviewer)).rejects.toThrow('Explain why')
    await store.writeGrantImpactMeasure({ ...revision, title: 'Repeat deployments', changeReason: 'Measure real deployment usage.' }, reviewer)
    await expect(store.writeGrantImpactSubmission({ ...update, previousId: firstResponse.id }, owner)).rejects.toThrow('changed since')
    const newMeasure = (await getGrantImpact(id, false)).measure!
    await store.writeGrantImpactSubmission({ ...update, measureId: newMeasure.id, previousId: firstResponse.id }, owner)
    const [newResponse, oldResponse] = (await getGrantImpact(id, true)).submissions
    expect(newResponse.measure.title).toBe('Repeat deployments')
    expect(oldResponse.measure.title).toBe('Repeat projects')
    await expect(store.writeGrantImpactReview(review, reviewer)).rejects.toThrow('changed since')
    await store.writeGrantImpactReview({ ...review, submissionId: newResponse.id, outcome: 'VERIFIED' }, reviewer)
    await expect(store.writeGrantImpactSubmission({ ...update, measureId: newMeasure.id, previousId: newResponse.id }, owner)).rejects.toThrow('changed since')

    const departingStaff = await prisma.user.create({
      data: { id: prefix + '-departing', name: 'Former reviewer', email: prefix + '-departing@example.test' },
    })
    try {
      await prisma.grantImpactMeasure.update({ where: { id: newMeasure.id }, data: { ownerId: departingStaff.id } })
      await prisma.grantImpactReview.update({ where: { submissionId: newResponse.id }, data: { reviewerId: departingStaff.id } })
    } finally {
      await prisma.user.delete({ where: { id: departingStaff.id } })
    }
    const afterDeletion = await getGrantImpact(id, true)
    expect(afterDeletion.ownerName).toBeNull()
    expect(afterDeletion.submissions[0].review?.outcome).toBe('VERIFIED')
    expect(await prisma.grantImpactReview.findUnique({ where: { submissionId: newResponse.id } })).toMatchObject({ reviewerId: null })
  })

  it('claims only the current submitted revision, respects pause and cap, and bounds retries', async () => {
    const { grantAiReviewJob } = await import('@/app/(site)/grants/_lib/jobs/ai-review')
    const { checkPublicPage } = await import('@/app/(site)/grants/_lib/jobs/public-page-check')
    const { inferenceWorkerCheckJob } = await import('@/lib/jobs/inference-worker-check')
    const { grantAiDailyLimit, grantAiSettingsId, grantAiUsageDay } = await import('@/app/(site)/grants/_lib/ai-review-policy')
    const { sample: { id }, approval } = await shortlistedInBatch()
    // The test fixture opts into metadata that can be assessed without sending private fields.
    await prisma.projectVersion.update({ where: { id: versionId }, data: { maturity: 'prototype' } })
    const key = { id: grantAiSettingsId }
    const lookup = () => prisma.grantAiReview.findFirstOrThrow({ where: { applicationId: id }, orderBy: { submittedAt: 'desc' } })
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => new Response(null, { status: 503 }))
    vi.stubEnv('AI_API_BASE_URL', 'http://127.0.0.1:1234/v1')
    vi.stubEnv('AI_MODEL', 'fixture')
    vi.stubEnv('GRANTS_X_BEARER_TOKEN', '')
    const route = JSON.stringify({ mode: 'provider-enforced', baseUrl: 'http://127.0.0.1:1234/v1', model: 'fixture', expiresAt: '2099-01-01T00:00:00Z' })
    vi.stubEnv('AI_ZDR_ROUTE', route)
    vi.stubGlobal('fetch', fetcher)
    try {
      expect(await lookup()).toMatchObject({ status: 'queued', attempts: 0 })
      expect(await grantAiReviewJob.isDue!()).toBe(false)
      await grantAiReviewJob.run()
      expect(fetcher).not.toHaveBeenCalled()

      await prisma.featureFlag.create({ data: { key: 'grants', enabled: true } })
      await prisma.grantAiReviewSettings.create({
        data: { ...key, enabled: true, usageDay: grantAiUsageDay(new Date()), attempts: grantAiDailyLimit },
      })
      expect(await grantAiReviewJob.isDue!()).toBe(false)
      await grantAiReviewJob.run()
      expect(fetcher).not.toHaveBeenCalled()

      await prisma.grantAiReviewSettings.update({
        where: key, data: { usageDay: new Date('2000-01-01'), attempts: grantAiDailyLimit },
      })
      const old = await lookup()
      const previous = new Date(old.submittedAt.valueOf() - 1)
      await prisma.grantAiReview.create({ data: { applicationId: id, submittedAt: previous } })
      const requestedAt = new Date()
      await prisma.inferenceWorkerCheck.create({ data: { id: 'worker', status: 'queued', requestedAt } })
      vi.stubEnv('AI_ZDR_ROUTE', undefined)
      expect(await inferenceWorkerCheckJob.run()).toEqual({ outcome: 'zdr_required' })
      expect(fetcher).not.toHaveBeenCalled()
      vi.stubEnv('AI_ZDR_ROUTE', route)
      await prisma.inferenceWorkerCheck.update({ where: { id: 'worker' }, data: { status: 'queued' } })
      fetcher.mockResolvedValueOnce(Response.json({ choices: [{
        finish_reason: 'stop', message: { content: JSON.stringify({ result: 'hub-connection-test' }) },
      }] }))
      expect(await inferenceWorkerCheckJob.run()).toEqual({ outcome: 'passed' })
      fetcher.mockClear()
      vi.stubEnv('AI_API_KEY', 'rotated')
      expect(await grantAiReviewJob.isDue!()).toBe(false)
      await grantAiReviewJob.run()
      expect(fetcher).not.toHaveBeenCalled()
      expect(await lookup()).toMatchObject({ status: 'queued', attempts: 0 })
      vi.stubEnv('AI_API_KEY', undefined)
      await store.writeGrantDecision(approval, reviewer)
      expect(await grantAiReviewJob.isDue!()).toBe(false)
      await grantAiReviewJob.run()
      expect(fetcher).not.toHaveBeenCalled()
      expect(await lookup()).toMatchObject({ status: 'queued', attempts: 0 })
      const held = await prisma.grantDecision.findFirstOrThrow({ where: { applicationId: id, state: 'HELD' } })
      await store.writeGrantDecisionTakeBack({ id, decisionId: held.id }, reviewer)
      expect(await grantAiReviewJob.isDue!()).toBe(true)
      await Promise.all([grantAiReviewJob.run(), grantAiReviewJob.run()])
      expect(fetcher).toHaveBeenCalledTimes(1)
      const request = String(fetcher.mock.calls[0][1]?.body)
      expect(request).toContain('Prototype')
      expect(request).toContain('Submitted demo check: Page responded')
      expect(request).not.toContain('private')
      expect(request).not.toContain(id)
      expect(request).not.toContain(answers.demoUrl)
      expect(request).not.toContain('https://x.com/project')
      expect(await lookup()).toMatchObject({
        status: 'queued', attempts: 1,
        sourceFindings: { version: 2, findings: [
          { source: 'demo', href: answers.demoUrl, outcome: 'page_responded' },
          { source: 'x_account', href: 'https://x.com/project', outcome: 'credential_required' },
        ] },
      })
      expect(await prisma.grantAiReviewSettings.findUniqueOrThrow({ where: key })).toMatchObject({ attempts: 1 })

      for (let attempt = 2; attempt <= 3; attempt++) {
        await prisma.grantAiReview.update({
          where: { applicationId_submittedAt: { applicationId: id, submittedAt: old.submittedAt } },
          data: { nextAttemptAt: new Date(0) },
        })
        await grantAiReviewJob.run()
        expect(await lookup()).toMatchObject({ attempts: attempt, status: attempt === 3 ? 'failed' : 'queued' })
      }
      await grantAiReviewJob.run()
      expect(fetcher).toHaveBeenCalledTimes(3)
      expect(checkPublicPage).toHaveBeenCalledTimes(1)
      expect(await prisma.grantAiReview.findUnique({ where: { applicationId_submittedAt: { applicationId: id, submittedAt: previous } } }))
        .toMatchObject({ attempts: 0 })
    } finally {
      vi.unstubAllGlobals()
      vi.stubEnv('AI_API_BASE_URL', undefined)
      vi.stubEnv('AI_MODEL', undefined)
      vi.stubEnv('AI_ZDR_ROUTE', undefined)
      vi.stubEnv('AI_API_KEY', undefined)
      vi.stubEnv('GRANTS_X_BEARER_TOKEN', undefined)
      await prisma.inferenceWorkerCheck.deleteMany({ where: { id: 'worker' } })
      await prisma.featureFlag.deleteMany({ where: { key: 'grants' } })
      await prisma.grantAiReviewSettings.deleteMany({ where: key })
      await prisma.projectVersion.update({ where: { id: versionId }, data: { maturity: null } })
    }
  })

  it('only surfaces shortlist suggestions for the current submitted revision and eligible reviewers', async () => {
    const { getCurrentGrantAssessment, grantSuggestedRevisions } = await import('@/app/(site)/grants/_lib/ai-review-queries')
    const { getGrantAiCalibration } = await import('@/app/(site)/grants/_lib/ai-calibration')
    const sample = await submitted()
    const { id } = sample
    const review = await prisma.grantAiReview.findFirstOrThrow({ where: { applicationId: id } })
    const { submittedAt } = review
    const rating = { rating: 'credible', evidenceIds: [1], explanation: 'Fixture evidence' }
    await prisma.grantAiReview.update({
      where: { applicationId_submittedAt: { applicationId: id, submittedAt } },
      data: {
        status: 'ready', rubricVersion: 'mini-grants-v4',
        assessment: { avalancheFit: { ...rating, rating: 'strong' }, impact: rating, progress: rating, delivery: rating },
        sourceFindings: [{ source: 'demo', href: answers.demoUrl, outcome: 'page_responded', checkedAt: submittedAt.toISOString() }],
      },
    })
    const suggestedRevisions = await grantSuggestedRevisions(reviewer)
    expect(suggestedRevisions).toEqual([{ id, submittedAt }])
    expect(await grantSuggestedRevisions(owner)).toEqual([])
    expect(await getCurrentGrantAssessment(id, submittedAt)).toMatchObject({
      advice: { state: 'suggested' }, findings: [{ source: 'demo', outcome: 'page_responded' }],
    })
    const scope = { reviewerId: reviewer, suggestedRevisions }
    expect((await queries.listReviewGrants({ ...scope, q: 'sample', batch: 'unassigned' })).total).toBe(1)
    expect((await queries.listReviewGrants({ ...scope, suggestedRevisions: [] })).total).toBe(0)
    expect(await queries.getNextReviewGrant({ ...scope, suggestedRevisions: [], id: 'previous', submittedAt, reviewBatch: null })).toBeNull()
    expect((await queries.listReviewGrants({ ...scope, reviewerId: reader })).total).toBe(0)
    expect((await getGrantAiCalibration(reviewer)).suggestedElsewhere).toEqual([{ id, project: 'Grant sample' }])

    await store.writeGrantShortlist({ ...sample, expectedShortlistedAt: null, shortlisted: true }, reviewer)
    expect(await getGrantAiCalibration(reviewer)).toMatchObject({ total: 1, surfaced: 1, unassessed: 0, suggestedElsewhere: [] })
    for (const user of [owner, reader]) {
      expect(await getGrantAiCalibration(user)).toMatchObject({ total: 0, suggestedElsewhere: [] })
    }
    const batch = await createBatch('Suggestions', '2027-01-01', '2027-03-31')
    await prisma.grantApplication.update({ where: { id }, data: { reviewBatchId: batch.id } })
    await store.writeGrantDecision({ ...sample, outcome: 'APPROVED', note: 'Approved for release.' }, reviewer)
    expect(await grantSuggestedRevisions(reviewer)).toEqual([])
    expect((await queries.listReviewGrants(scope)).total).toBe(0)
    expect(await getCurrentGrantAssessment(id, submittedAt)).toBeNull()
    expect(await getGrantAiCalibration(reviewer)).toMatchObject({ total: 0, suggestedElsewhere: [] })
    const held = await prisma.grantDecision.findFirstOrThrow({ where: { applicationId: id, state: 'HELD' } })
    await store.writeGrantDecisionTakeBack({ id, decisionId: held.id }, reviewer)
    expect(await grantSuggestedRevisions(reviewer)).toEqual(suggestedRevisions)

    await store.writeGrantDecision({ ...sample, outcome: 'CHANGES_REQUESTED', note: 'Clarify the proposed release.' }, reviewer)
    expect(await getGrantAiCalibration(reviewer)).toMatchObject({ total: 0, surfaced: 0 })
    await submitWithFunding({ ...draft, id }, owner)
    expect(await getGrantAiCalibration(reviewer)).toMatchObject({ total: 1, surfaced: 0, unassessed: 1, misses: [] })
    expect(await grantSuggestedRevisions(reviewer)).toEqual([])
    expect(await getCurrentGrantAssessment(id, submittedAt)).toBeNull()
    expect((await queries.listReviewGrants({ reviewerId: reviewer, suggestedRevisions })).total).toBe(0)
  })

  it('keeps drafts private and prevents unauthorized reads, edits and submission', async () => {
    expect(await queries.getGrantProjects(owner)).toEqual([expect.objectContaining({ id: projectId, demoLinks: [answers.demoUrl], socials: [{ tag: 'x', url: 'https://x.com/project' }] })])
    expect(await queries.getGrantProjects(reader)).toEqual([])
    await expect(store.writeGrantDraft(draft, reader)).rejects.toThrow('Only project owners and writers')
    const { id } = await store.writeGrantDraft({ ...draft, answers: { ...answers, demoUrl: '' }, milestones: [] }, owner)
    expect(await queries.getApplicantGrant(reader, id)).toBeNull()
    expect(await queries.getReviewGrant(id)).toBeNull()
    expect((await queries.listReviewGrants({ reviewerId: reviewer })).rows.some((row) => row.id === id)).toBe(false)
    await expect(store.writeGrantDraft({ ...draft, id }, reader)).rejects.toThrow('Application not found')
    await expect(submitWithFunding({ ...draft, id }, reader)).rejects.toThrow('Application not found')
    await expect(submitWithFunding({ ...draft, id, milestones: [] }, owner)).rejects.toThrow('Complete the required')
    expect((await prisma.grantApplication.findUniqueOrThrow({ where: { id } })).status).toBe('DRAFT')
  })

  it('persists draft amounts, then freezes a funded amount and excludes completed evidence from delivery review', async () => {
    const [planned, completed] = draft.milestones
    await store.writeGrantProjectMilestone({
      ...terms[1], projectId, id: completed, status: 'done', update: { url: 'https://example.test/workshop', note: null },
    }, owner)
    const input = { ...draft, funding: [{ milestoneId: planned, amount: '1000.' }] }
    const { id } = await store.writeGrantDraft(input, owner)
    expect(await queries.getApplicantGrant(owner, id)).toMatchObject({
      draftFunding: [{ milestoneId: planned, amount: '1000.' }],
      milestones: [{ fundingRequested: null, requestedAmountCents: null }, { fundingRequested: null, requestedAmountCents: null }],
    })
    await expect(store.writeGrantSubmission({ ...input, id, funding: [{ milestoneId: completed, amount: '' }] }, owner)).rejects.toThrow('already complete')
    await store.writeGrantSubmission({ ...input, id }, owner)
    const review = await queries.getReviewGrant(id)
    expect(review).toMatchObject({ answers: { demoInstructions: answers.demoInstructions, expectedOutcome: answers.expectedOutcome },
      milestones: [{ fundingRequested: true, requestedAmountCents: 200050 }, { fundingRequested: false, requestedAmountCents: null }],
    })
    const submitted = await prisma.grantApplication.findUniqueOrThrow({ where: { id } })
    expect(submitted.answers).not.toHaveProperty('draftFunding')
    expect(await prisma.auditLog.findFirst({ where: { entityId: id, action: 'grants.submit' } })).toMatchObject({
      after: { amountCents: 200050, funding: [{ projectMilestoneId: planned, amountCents: 200050 }] },
    })
    const before = await queries.getGrantReviewCounts()
    const submittedAt = review!.submittedAt!.toISOString()
    await store.writeGrantShortlist({ id, submittedAt, expectedShortlistedAt: null, shortlisted: true }, reviewer)
    await decideAndRelease({ id, submittedAt, outcome: 'APPROVED', note: 'Approved' }, reviewer)
    expect((await queries.getGrantReviewCounts()).evidence).toBe(before.evidence)
    await store.writeGrantProjectMilestone({
      ...terms[1], projectId, id: completed, status: 'done', update: { url: 'https://example.test/workshop-follow-up', note: null },
    }, owner)
    expect(await prisma.projectMilestoneEvidence.count({ where: { milestoneId: completed } })).toBe(2)
    expect(await prisma.projectActivity.count({ where: { targetId: id, program: 'grants', event: 'milestone_submitted' } })).toBe(0)
    await store.writeGrantProjectMilestone({
      ...terms[0], projectId, id: planned, status: 'done', update: { url: 'https://example.test/new-release', note: null },
    }, owner)
    expect(await prisma.projectActivity.count({ where: { targetId: id, program: 'grants', event: 'milestone_submitted' } })).toBe(1)
    const evidence = review!.milestones[1].evidence[0]
    await expect(store.writeGrantDeliveryReview({ id, milestoneId: review!.milestones[1].id, evidenceId: evidence.id, outcome: 'VERIFIED', note: 'Skip' }, reviewer)).rejects.toThrow('Milestone not found')

    const { grantImpactAnchor } = await import('@/app/(site)/grants/_lib/impact-queries')
    expect(await grantImpactAnchor(prisma, id)).toBeNull()
    const funded = await prisma.projectMilestoneEvidence.findFirstOrThrow({ where: { milestoneId: planned } })
    await store.writeGrantDeliveryReview({ id, milestoneId: review!.milestones[0].id, evidenceId: funded.id, outcome: 'VERIFIED', note: 'Delivered' }, reviewer)
    const verification = await prisma.grantDelivery.findFirstOrThrow({ where: { milestoneId: review!.milestones[0].id } })
    expect(await grantImpactAnchor(prisma, id)).toEqual(verification.createdAt)
  })

  it('audits the exact split across multiple funded milestones', async () => {
    const [first, second] = draft.milestones
    const funding = [{ milestoneId: first, amount: '1000.20' }, { milestoneId: second, amount: '1000.30' }]
    const { id } = await store.writeGrantSubmission({ ...draft, funding }, owner)
    expect((await grantMilestones(id)).map((milestone) => milestone.requestedAmountCents)).toEqual([100020, 100030])
    expect(await prisma.auditLog.findFirst({ where: { entityId: id, action: 'grants.submit' } })).toMatchObject({
      after: { amountCents: 200050, funding: [
        { projectMilestoneId: first, amountCents: 100020 }, { projectMilestoneId: second, amountCents: 100030 },
      ] },
    })
  })

  it('searches and advances the staff queue and reads attribution without the audit trail', async () => {
    const older = await submitted(await extraProject())
    const current = await submitted()
    await decideAndRelease({ ...current, outcome: 'REJECTED', note: 'Not a fit this time.' }, reviewer)

    const establishedReview = await queries.getReviewGrant(current.id)
    const decisionId = establishedReview!.decisions[0]!.id
    await prisma.auditLog.deleteMany({ where: { entityId: current.id, action: 'grants.decide' } })
    const review = await queries.getReviewGrant(current.id)
    expect(review?.decisionReviewers[decisionId]).toBe(reviewer)
    expect(await queries.getApplicantGrant(owner, current.id)).not.toHaveProperty('decisionReviewers')
    const projectMatches = await queries.listReviewGrants({ reviewerId: reviewer, q: 'gRaNt SaMpLe', status: 'REJECTED' })
    expect(projectMatches.rows.map(({ id }) => id)).toContain(current.id)
    const applicantMatches = await queries.listReviewGrants({ reviewerId: reviewer, q: owner, status: 'SUBMITTED' })
    expect(applicantMatches).toMatchObject({ rows: [expect.objectContaining({ id: older.id })], total: 1 })
    expect(await queries.listReviewGrants({ reviewerId: reviewer, q: owner, status: 'SUBMITTED', page: 2 })).toEqual({ rows: [], total: 1 })
    expect(await queries.listReviewGrants({ reviewerId: reviewer, q: `${owner}%` })).toEqual({ rows: [], total: 0 })
    const context = { id: current.id, submittedAt: new Date(current.submittedAt), reviewBatch: review!.reviewBatch, status: 'SUBMITTED', q: owner } as const
    expect(await queries.getNextReviewGrant({ ...context, reviewerId: reviewer })).toEqual({ id: older.id })
    expect(await queries.getNextReviewGrant({ ...context, reviewerId: owner })).toBeNull()
    expect(await queries.getNextReviewGrant({ ...context, reviewerId: reviewer, status: 'REJECTED' })).toBeNull()
    await decideAndRelease({ ...older, outcome: 'REJECTED', note: 'Close this queue fixture.' }, reviewer)
  })

  it('keeps the first UTC review batch through clarification and withdrawal resubmissions', async () => {
    const q1 = await createBatch('Q1', '2027-01-01', '2027-03-31')
    const q2 = await createBatch('Q2', '2027-04-01', '2027-06-30')
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2027-03-31T23:59:59.999Z'))
    try {
      const first = await submitted()
      await store.writeGrantDecision({ ...first, outcome: 'CHANGES_REQUESTED', note: 'Clarify the scope.' }, reviewer)
      clock.mockReturnValue(Date.parse('2027-04-01T00:00:00.000Z'))
      const second = await submitted(await extraProject())
      await submitWithFunding({ ...draft, id: first.id }, owner)
      await store.writeGrantWithdrawal(first.id, owner)
      await submitWithFunding({ ...draft, id: first.id }, owner)

      expect(await prisma.grantApplication.findUnique({ where: { id: second.id } })).toMatchObject({ reviewBatchId: q2.id })
      expect((await queries.listReviewGrants({ reviewerId: reviewer })).rows.map(({ id }) => id)).toEqual([second.id, first.id])
      const filters = { reviewerId: reviewer, batch: q1.id, q: owner, status: 'SUBMITTED' } as const
      expect(await queries.listReviewGrants(filters)).toMatchObject({
        rows: [{ id: first.id, batch: { value: q1.id }, submittedAt: new Date('2027-04-01T00:00:00.001Z') }],
        total: 1,
      })
      expect(await queries.listReviewGrants({ ...filters, page: 2 })).toEqual({ rows: [], total: 1 })
      expect(await queries.getNextReviewGrant({
        ...filters, id: first.id, reviewBatch: { id: q1.id, startsAt: new Date('2027-01-01T00:00:00Z') }, submittedAt: new Date('2027-04-01T00:00:00.001Z'),
      })).toBeNull()
      expect(await queries.getApplicantGrant(owner, first.id)).not.toHaveProperty('batch')
      expect((await queries.listApplicantGrants(owner))[0]).not.toHaveProperty('reviewBatchId')
    } finally {
      clock.mockRestore()
    }
  })

  it('ends a named round early and moves a case without changing its applicant timeline', async () => {
    const first = await createBatch('Winter round', '2027-01-10', '2027-02-20')
    const second = await createBatch('Spring round', '2027-03-01', '2027-04-15')
    await expect(createBatch('Overlap', '2027-02-20', '2027-03-01')).rejects.toThrow('overlap')
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2027-02-20T23:59:59.999Z'))
    try {
      const existing = await submitted()
      const current = await prisma.grantReviewBatch.findUniqueOrThrow({ where: { id: first.id } })
      const edit = {
        existing: { id: first.id, updatedAt: current.updatedAt.toISOString() },
        name: current.name, firstDay: '2027-01-10', lastDay: '2027-02-10',
      }
      await store.writeGrantReviewBatch(edit, reviewer)
      await expect(store.writeGrantReviewBatch(edit, reviewer)).rejects.toThrow('Reload the page')
      const batchAudits = await prisma.auditLog.findMany({
        where: { entityId: first.id, entityType: 'GrantReviewBatch' },
        select: { action: true, after: true },
      })
      expect(batchAudits).toEqual(expect.arrayContaining([
        { action: 'grants.create_batch', after: { firstDay: '2027-01-10', lastDay: '2027-02-20' } },
        { action: 'grants.edit_batch', after: { firstDay: '2027-01-10', lastDay: '2027-02-10' } },
      ]))
      clock.mockReturnValue(Date.parse('2027-02-21T00:00:00.000Z'))
      const gap = await submitted(await extraProject())
      clock.mockReturnValue(Date.parse('2027-01-01T00:00:00.000Z'))
      const outside = await submitted(await extraProject())
      const scope = { reviewerId: reviewer, q: owner }
      expect(await queries.listReviewGrants({ ...scope, batch: first.id })).toMatchObject({ total: 1, rows: [{ id: existing.id }] })
      expect(await queries.listReviewGrants({ ...scope, batch: 'unassigned' })).toMatchObject({ total: 2, rows: [{ id: gap.id }, { id: outside.id }] })
      const before = await queries.getApplicantGrant(owner, existing.id)
      await expect(store.writeGrantBatchMove({ id: existing.id, expectedBatchId: first.id, batchId: second.id }, reader)).rejects.toThrow()
      await store.writeGrantBatchMove({ id: existing.id, expectedBatchId: first.id, batchId: second.id }, reviewer)
      expect(await queries.getApplicantGrant(owner, existing.id)).toEqual(before)
      await expect(store.writeGrantBatchMove({ id: existing.id, expectedBatchId: first.id, batchId: null }, reviewer)).rejects.toThrow('Reload the page')
      await store.writeGrantDecision({ ...existing, outcome: 'CHANGES_REQUESTED', note: 'Clarify the scope.' }, reviewer)
      clock.mockReturnValue(Date.parse('2027-01-20T12:00:00Z'))
      await submitWithFunding({ ...draft, id: existing.id }, owner)
      expect(await queries.listReviewGrants({ ...scope, batch: second.id })).toMatchObject({ total: 1, rows: [{ id: existing.id }] })
    } finally {
      clock.mockRestore()
    }
  })

  it('advances in queue order across original batches and Unassigned', async () => {
    await createBatch('First', '2027-01-01', '2027-03-31')
    await createBatch('Second', '2027-04-01', '2027-06-30')
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2027-01-01T12:00:00Z'))
    try {
      const earlierBatch = await submitted()
      await store.writeGrantDecision({ ...earlierBatch, outcome: 'CHANGES_REQUESTED', note: 'Clarify the scope.' }, reviewer)
      clock.mockReturnValue(Date.parse('2027-04-10T12:00:00Z'))
      const sameBatchNext = await submitted(await extraProject())
      clock.mockReturnValue(Date.parse('2027-04-19T12:00:00Z'))
      const unassigned = await submitted(await extraProject())
      await prisma.grantApplication.update({ where: { id: unassigned.id }, data: { reviewBatchId: null } })
      clock.mockReturnValue(Date.parse('2027-04-20T12:00:00Z'))
      const sameBatchFirst = await submitted(await extraProject())
      clock.mockReturnValue(Date.parse('2027-05-01T12:00:00Z'))
      await submitWithFunding({ ...draft, id: earlierBatch.id }, owner)

      const scope = { reviewerId: reviewer, q: owner }
      const next = async (id: string) => {
        const { reviewBatch, submittedAt } = await prisma.grantApplication.findUniqueOrThrow({ where: { id }, include: { reviewBatch: true } })
        return queries.getNextReviewGrant({ ...scope, id, reviewBatch, submittedAt: submittedAt! })
      }
      expect((await queries.listReviewGrants(scope)).rows.map(({ id }) => id)).toEqual([
        sameBatchFirst.id, sameBatchNext.id, earlierBatch.id, unassigned.id,
      ])
      expect(await next(sameBatchFirst.id)).toEqual({ id: sameBatchNext.id })
      expect(await next(sameBatchNext.id)).toEqual({ id: earlierBatch.id })
      expect(await next(earlierBatch.id)).toEqual({ id: unassigned.id })
      expect(await next(unassigned.id)).toEqual({ id: sameBatchFirst.id })
    } finally {
      clock.mockRestore()
    }
  })

  it('pages from assigned into Unassigned without skipping or repeating rows', async () => {
    const batch = await createBatch('Winter', '2027-01-01', '2027-03-31')
    const pageSize = queries.GRANT_REVIEW_PAGE_SIZE
    const assigned = Array.from({ length: pageSize - 1 }, (_, index) => prefix + '-assigned-' + String(index).padStart(2, '0'))
    const unassigned = Array.from({ length: pageSize + 3 }, (_, index) => prefix + '-unassigned-' + String(index).padStart(2, '0'))
    await prisma.grantApplication.createMany({ data: [
      ...assigned.map((id) => ({ id, reviewBatchId: batch.id, submittedAt: new Date('2027-03-01T12:00:00Z') })),
      ...unassigned.map((id) => ({ id, reviewBatchId: null, submittedAt: new Date('2027-04-01T12:00:00Z') })),
    ].map((row) => ({ ...row, applicantId: owner, projectId, status: 'SUBMITTED', answers })) })

    const scope = { reviewerId: reviewer, q: owner, status: 'SUBMITTED' as const }
    const expected = [...assigned.reverse(), ...unassigned.reverse()]
    for (const page of [1, 2, 3, 4]) {
      const { rows, total } = await queries.listReviewGrants({ ...scope, page })
      expect(total).toBe(expected.length)
      expect(rows.map(({ id }) => id)).toEqual(expected.slice((page - 1) * pageSize, page * pageSize))
    }
    const filtered = await queries.listReviewGrants({ ...scope, batch: 'unassigned', page: 2 })
    expect(filtered.total).toBe(unassigned.length)
    expect(filtered.rows.map(({ id }) => id)).toEqual(unassigned.slice(pageSize))
  })

  it('preserves the applicant list and records each shortlist change once in shared Audit', async () => {
    const { hasOpenGrant, isMilestoneHeld } = await import('@/lib/project-milestones')
    const sample = await submitted()
    await submitted(await extraProject())
    const before = await queries.listApplicantGrants(owner)
    const counts = await queries.getGrantReviewCounts()
    const mark = { ...sample, expectedShortlistedAt: null, shortlisted: true }
    await expect(store.writeGrantShortlist(mark, owner)).rejects.toThrow('your own application')
    await expect(store.writeGrantShortlist(mark, reader)).rejects.toThrow('project you belong to')
    await Promise.all([store.writeGrantShortlist(mark, reviewer), store.writeGrantShortlist(mark, reviewer)])

    const staffCase = await queries.getReviewGrant(sample.id)
    expect(staffCase).toMatchObject({ status: 'SUBMITTED', shortlistedAt: expect.any(Date), decisions: [] })
    expect(await queries.getApplicantGrant(owner, sample.id)).not.toHaveProperty('shortlistedAt')
    expect(await queries.listApplicantGrants(owner)).toEqual(before)
    expect(await queries.getGrantReviewCounts()).toEqual(counts)
    expect(await hasOpenGrant(prisma, projectId)).toBe(true)
    expect(await isMilestoneHeld(prisma, draft.milestones[0]!)).toBe(true)
    expect((await queries.listReviewGrants({ reviewerId: reviewer, status: 'SUBMITTED' })).rows.find(({ id }) => id === sample.id)).not.toHaveProperty('shortlistedAt')
    expect(await prisma.projectActivity.findMany({ where: { targetId: sample.id }, select: { event: true } })).toEqual([{ event: 'submitted' }])

    const remove = { ...mark, shortlisted: false }
    await expect(store.writeGrantShortlist(remove, reviewer)).rejects.toThrow('changed since')
    const currentRemove = { ...remove, expectedShortlistedAt: staffCase!.shortlistedAt!.toISOString() }
    await store.writeGrantShortlist(currentRemove, reviewer)
    await store.writeGrantShortlist(currentRemove, reviewer)
    expect(await queries.getReviewGrant(sample.id)).toMatchObject({ shortlistedAt: null })
    expect(await queries.listApplicantGrants(owner)).toEqual(before)
    const audits = await prisma.auditLog.findMany({
      where: { action: 'grants.shortlist', entityType: 'GrantApplication', entityId: sample.id },
      select: { actorId: true, before: true, after: true },
    })
    expect(audits).toHaveLength(2)
    expect(audits).toEqual(expect.arrayContaining([
      { actorId: reviewer, before: null, after: { shortlisted: true } },
      { actorId: reviewer, before: null, after: { shortlisted: false } },
    ]))
  })

  it('serializes competing shortlist and decision writes and allows rejection without shortlist', async () => {
    const { hasOpenGrant, isMilestoneHeld } = await import('@/lib/project-milestones')
    const sample = await submitted()
    const mark = { ...sample, expectedShortlistedAt: null, shortlisted: true }
    const decision = { ...sample, outcome: 'REJECTED' as const, note: 'Outside the program scope.' }
    const [, result] = await Promise.allSettled([store.writeGrantShortlist(mark, reviewer), decideAndRelease(decision, reviewer)])
    expect(result.status).toBe('fulfilled')
    expect(await queries.getReviewGrant(sample.id)).toMatchObject({ status: 'REJECTED', shortlistedAt: null, decisions: [{ outcome: 'REJECTED' }] })
    expect(await hasOpenGrant(prisma, projectId)).toBe(false)
    expect(await isMilestoneHeld(prisma, draft.milestones[0]!)).toBe(false)
    await expect(store.writeGrantShortlist(mark, reviewer)).rejects.toThrow('changed since')
  })

  it('clears the shortlist when the applicant withdraws', async () => {
    const sample = await submitted()
    const mark = { ...sample, expectedShortlistedAt: null, shortlisted: true }
    await store.writeGrantShortlist(mark, reviewer)
    await store.writeGrantWithdrawal(sample.id, owner)
    expect(await queries.getReviewGrant(sample.id)).toMatchObject({ status: 'WITHDRAWN', shortlistedAt: null })
    await expect(store.writeGrantShortlist(mark, reviewer)).rejects.toThrow('changed since')
  })

  it('requires a fresh shortlist after withdrawal and resubmission', async () => {
    const sample = await submitted()
    await store.writeGrantShortlist({ ...sample, expectedShortlistedAt: null, shortlisted: true }, reviewer)
    await store.writeGrantWithdrawal(sample.id, owner)
    await submitWithFunding({ ...draft, id: sample.id }, owner)
    const current = await prisma.grantApplication.findUniqueOrThrow({ where: { id: sample.id } })
    expect(await queries.getReviewGrant(sample.id)).toMatchObject({ status: 'SUBMITTED', shortlistedAt: null })
    expect((await queries.listReviewGrants({ stage: 'shortlist', reviewerId: reviewer })).rows.map(({ id }) => id)).not.toContain(sample.id)
    await expect(store.writeGrantDecision({
      id: sample.id, submittedAt: current.submittedAt!.toISOString(), outcome: 'APPROVED', note: 'Approve after resubmission.',
    }, reviewer)).rejects.toThrow('Shortlist')
  })

  it('requires a shortlist for approval and keeps it through a clarification and reply', async () => {
    const sample = await submitted()
    const approval = { ...sample, outcome: 'APPROVED' as const, note: 'Approved for the proposed work.' }
    await expect(store.writeGrantDecision(approval, reviewer)).rejects.toThrow('Shortlist')
    await store.writeGrantShortlist({ ...sample, expectedShortlistedAt: null, shortlisted: true }, reviewer)
    await store.writeGrantDecision({ ...sample, outcome: 'CHANGES_REQUESTED', note: 'Please clarify the rollout.' }, reviewer)
    const matchingIds = async (stage: 'applications' | 'shortlist' | 'winners', reviewerId = reviewer) =>
      (await queries.listReviewGrants({ reviewerId, stage })).rows.map((row) => row.id)
    expect(await matchingIds('shortlist')).toContain(sample.id)
    expect(await matchingIds('shortlist', reader)).not.toContain(sample.id)
    expect(await matchingIds('winners')).not.toContain(sample.id)
    await expect(store.writeGrantDecision(approval, reviewer)).rejects.toThrow('changed since')
    const [first, second] = draft.milestones
    await expect(store.writeGrantSubmission({ ...draft, id: sample.id, funding: [] }, owner)).rejects.toThrow('Choose at least one milestone to fund')
    await store.writeGrantSubmission({
      ...draft, id: sample.id,
      funding: [{ milestoneId: first, amount: '800.25' }, { milestoneId: second, amount: '1200.25' }],
    }, owner)
    expect((await grantMilestones(sample.id)).map(({ requestedAmountCents }) => requestedAmountCents)).toEqual([80025, 120025])
    const current = await queries.getReviewGrant(sample.id)
    expect(current).toMatchObject({ status: 'SUBMITTED', shortlistedAt: expect.any(Date) })
    await decideAndRelease({ ...approval, submittedAt: current!.submittedAt!.toISOString() }, reviewer)
    expect(await matchingIds('shortlist')).not.toContain(sample.id)
    expect(await matchingIds('winners')).toContain(sample.id)
    expect(await matchingIds('applications')).toContain(sample.id)
  })

  it('seals and audits once, keeps revised drafts private, and rejects stale or self-review', async () => {
    const sample = await submitted()
    const { id } = sample
    await expect(submitWithFunding(draft, reader)).rejects.toThrow('Only project owners and writers')
    expect(await prisma.projectVersion.findUniqueOrThrow({ where: { id: versionId } })).toMatchObject({ note: 'Submitted for a Mini Grant', sealedAt: expect.any(Date) })
    await expect(store.writeGrantDecision({ ...sample, outcome: 'APPROVED', note: 'Own case' }, owner)).rejects.toThrow('your own application')
    const mark = { ...sample, expectedShortlistedAt: null, shortlisted: true }
    await store.writeGrantShortlist(mark, reviewer)
    await store.writeGrantDecision({ ...sample, outcome: 'CHANGES_REQUESTED', note: 'Please clarify deployment.' }, reviewer)
    expect(await queries.getReviewGrant(id)).toMatchObject({ shortlistedAt: expect.any(Date) })
    await store.writeGrantDraft({ ...draft, id, answers: { ...answers, fit: 'A revised answer' } }, owner)
    expect((await queries.getReviewGrant(id))?.answers.fit).toBe('')
    expect((await queries.getApplicantGrant(owner, id))?.answers.fit).toBe('A revised answer')
    await submitWithFunding({ ...draft, id, answers: { ...answers, fit: 'A revised answer' } }, owner)
    await expect(store.writeGrantDecision({ ...sample, outcome: 'APPROVED', note: 'Old submission' }, reviewer)).rejects.toThrow('changed since')
    const fresh = await queries.getReviewGrant(id)
    expect(fresh?.shortlistedAt).toBeInstanceOf(Date)
    await expect(store.writeGrantShortlist(mark, reviewer)).rejects.toThrow('changed since')
    expect(fresh?.answers.fit).toBe('A revised answer')
    expect(fresh?.projectVersionId).toBe(versionId)
    expect(await prisma.auditLog.count({ where: { action: 'grants.seal_project_version', entityId: versionId } })).toBe(1)
    await expect(prisma.projectVersion.delete({ where: { id: versionId } })).rejects.toMatchObject({ code: 'P2003' })
    await expect(prisma.project.delete({ where: { id: projectId } })).rejects.toMatchObject({ code: 'P2003' })
  })

  it('uses the project\'s milestones and freezes the submitted terms', async () => {
    const { id } = await submitted()
    const live = await prisma.projectMilestone.findMany({ where: { projectId }, orderBy: { targetDate: 'asc' } })
    expect(live.map(({ title, targetDate, status }) => [title, targetDate, status])).toEqual([['Prototype', '2027-01-15', 'planned'], ['Docs', '2027-02-15', 'planned']])
    expect((await grantMilestones(id)).map((m) => [m.projectMilestoneId, m.title])).toEqual(live.map((m) => [m.id, m.title]))
    await store.writeGrantProjectMilestone({ projectId, id: live[0]!.id, ...terms[0]!, title: 'Prototype v2' }, owner)
    expect((await queries.getReviewGrant(id))?.milestones[0]).toMatchObject({ title: 'Prototype', changed: true, live: { title: 'Prototype v2' } })
    // Only the project's own milestones, and only by its owners and writers.
    const other = await extraProject()
    const [foreign] = await milestonesOf(other)
    await expect(store.writeGrantDraft({ ...draft, milestones: [foreign!] }, owner)).rejects.toThrow('Milestone not found')
    await expect(store.writeGrantProjectMilestone({ projectId, id: foreign!, ...terms[0]! }, owner)).rejects.toThrow('Milestone not found')
    await expect(store.writeGrantProjectMilestone({ projectId, ...terms[0]! }, reader)).rejects.toThrow('Only project owners and writers')
    // A milestone without a deliverable can be picked in a draft but blocks submission.
    const bare = await prisma.projectMilestone.create({ data: { projectId: other, title: 'Bare', targetDate: '2027-03-01' } })
    const { id: partial } = await store.writeGrantDraft({ ...draft, projectId: other, milestones: [bare.id] }, owner)
    await expect(submitWithFunding({ ...draft, projectId: other, id: partial, milestones: [bare.id] }, owner)).rejects.toThrow('needs a deliverable')
    // Done from the grant pages follows the project page's rule: it needs a delivery link.
    await expect(store.writeGrantProjectMilestone({ projectId, id: live[0]!.id, ...terms[0]!, status: 'done' }, owner)).rejects.toThrow('Add the delivery link')
    await store.writeGrantProjectMilestone({ projectId, id: live[0]!.id, ...terms[0]!, status: 'done', update: { url: 'https://example.com/release', note: null } }, owner)
    expect(await prisma.projectMilestoneEvidence.count({ where: { milestoneId: live[0]!.id } })).toBe(1)
    // A save over a change made elsewhere (e.g. on the project page) is refused, so it can't undo it.
    const loaded = await prisma.projectMilestone.findUniqueOrThrow({ where: { id: live[1]!.id } })
    await prisma.projectMilestone.update({ where: { id: loaded.id }, data: { title: 'Docs v2' } })
    await expect(store.writeGrantProjectMilestone({ projectId, id: loaded.id, ...terms[1]!, loadedAt: loaded.updatedAt.toISOString() }, owner)).rejects.toThrow('changed elsewhere')
    // A milestone dropped on the project after it was picked blocks submission.
    await prisma.projectMilestone.update({ where: { id: bare.id }, data: { status: 'dropped', deliverable: 'Ship it' } })
    await expect(submitWithFunding({ ...draft, projectId: other, id: partial, milestones: [bare.id] }, owner)).rejects.toThrow('was dropped')
  })

  it('approves shortlisted applications, verifies project evidence per milestone and audits only structured outcomes', async () => {
    const sample = await submitted()
    const { id } = sample
    const m = (await grantMilestones(id)).map(({ id }) => id)
    const review = (milestoneId: string, evidenceId: string, outcome: 'VERIFIED' | 'RETURNED') =>
      store.writeGrantDeliveryReview({ id, milestoneId, evidenceId, outcome, note: 'Private milestone note' }, reviewer)
    const early = await addEvidence(m[0]!)
    await expect(review(m[0]!, early.id, 'VERIFIED')).rejects.toThrow('changed since')
    await store.writeGrantShortlist({ ...sample, expectedShortlistedAt: null, shortlisted: true }, reviewer)
    await decideAndRelease({ ...sample, outcome: 'APPROVED', note: 'Private decision note' }, reviewer)
    const returned = await addEvidence(m[1]!)
    await review(m[0]!, early.id, 'VERIFIED')
    await review(m[1]!, returned.id, 'RETURNED')
    await expect(review(m[1]!, returned.id, 'VERIFIED')).rejects.toThrow('changed since')
    await addEvidence(m[1]!)
    // Only the latest evidence can be reviewed.
    await expect(review(m[1]!, returned.id, 'VERIFIED')).rejects.toThrow('changed since')
    const result = await queries.getApplicantGrant(owner, id)
    expect(result?.status).toBe('APPROVED')
    expect(result?.milestones.map(({ state, evidence, deliveries }) => [state, evidence.length, deliveries.length])).toEqual([['VERIFIED', 1, 1], ['SUBMITTED', 2, 1]])
    // Set back to in progress, the latest link isn't waiting for review any more.
    const { projectMilestoneId } = await prisma.grantMilestone.findUniqueOrThrow({ where: { id: m[1]! } })
    await prisma.projectMilestone.update({ where: { id: projectMilestoneId! }, data: { status: 'in_progress' } })
    expect((await queries.getApplicantGrant(owner, id))?.milestones[1]?.state).toBe('RETURNED')
    await prisma.projectMilestone.update({ where: { id: projectMilestoneId! }, data: { status: 'done' } })
    const logs = await prisma.auditLog.findMany({ where: { entityId: id } })
    expect(logs.map((log) => log.action).toSorted()).toEqual(['grants.decide', 'grants.release', 'grants.review_delivery', 'grants.review_delivery', 'grants.save_draft', 'grants.shortlist', 'grants.submit'])
    expect(logs.find((log) => log.action === 'grants.decide')?.after).toMatchObject({ outcome: 'APPROVED', amountCents: 200050, decisionId: expect.any(String) })
    expect(JSON.stringify(logs)).not.toMatch(/Private|private_handle|private-evidence/)
  })

  it('keeps reviewer attribution on the records and out of the applicant view', async () => {
    const sample = await submitted()
    const { id } = sample
    const reviewerToDelete = prefix + '-temporary-reviewer'
    await prisma.user.create({ data: { id: reviewerToDelete, name: 'Temporary Grants reviewer', email: reviewerToDelete + '@example.test' } })
    try {
      await store.writeGrantShortlist({ ...sample, expectedShortlistedAt: null, shortlisted: true }, reviewerToDelete)
      await decideAndRelease({ ...sample, outcome: 'APPROVED', note: 'Approved', internalNote: 'Staff-only decision remark' }, reviewerToDelete)
      const [milestone] = await grantMilestones(id)
      const evidence = await addEvidence(milestone!.id)
      await store.writeGrantDeliveryReview({ id, milestoneId: milestone!.id, evidenceId: evidence.id, outcome: 'VERIFIED', note: 'Verified', internalNote: 'Staff-only evidence remark' }, reviewerToDelete)
      const review = await prisma.grantDelivery.findFirstOrThrow({ where: { milestoneId: milestone!.id } })

      expect(await prisma.grantDecision.findFirstOrThrow({ where: { applicationId: id } })).toMatchObject({ reviewerId: reviewerToDelete })
      expect(review).toMatchObject({ reviewerId: reviewerToDelete, evidenceId: evidence.id })
      expect(JSON.stringify(await queries.getApplicantGrant(owner, id))).not.toContain(reviewerToDelete)
      expect(JSON.stringify(await queries.getApplicantGrant(owner, id))).not.toContain('Temporary Grants reviewer')
      const staffView = await queries.getReviewGrant(id)
      expect(Object.values(staffView!.decisionNotes)).toEqual(['Staff-only decision remark'])
      expect(staffView!.deliveryNotes).toEqual({ [review.id]: 'Staff-only evidence remark' })
      expect(JSON.stringify(await queries.getApplicantGrant(owner, id))).not.toMatch(/Staff-only/)

      await prisma.user.delete({ where: { id: reviewerToDelete } })
      expect(await prisma.grantDecision.findFirstOrThrow({ where: { applicationId: id } })).toMatchObject({ reviewerId: null, outcome: 'APPROVED' })
      expect(await prisma.grantDelivery.findUniqueOrThrow({ where: { id: review.id } })).toMatchObject({ reviewerId: null, status: 'VERIFIED' })
      // Reviewed evidence can't disappear from under the review.
      await expect(prisma.projectMilestoneEvidence.delete({ where: { id: evidence.id } })).rejects.toMatchObject({ code: 'P2003' })
    } finally {
      await prisma.auditLog.deleteMany({ where: { entityId: id } })
      await prisma.user.deleteMany({ where: { id: reviewerToDelete } })
    }
  })

  it('recuses project members from both decisions and evidence reviews', async () => {
    const sample = await submitted()
    const decision = { ...sample, outcome: 'APPROVED', note: 'Approved' } as const
    await expect(store.writeGrantDecision(decision, reader)).rejects.toThrow('cannot review')
    await store.writeGrantShortlist({ ...sample, expectedShortlistedAt: null, shortlisted: true }, reviewer)
    await decideAndRelease(decision, reviewer)
    const [milestone] = await grantMilestones(sample.id)
    const evidence = await addEvidence(milestone!.id)
    const evidenceReview = { id: sample.id, milestoneId: milestone!.id, evidenceId: evidence.id, outcome: 'VERIFIED', note: 'Verified' } as const
    await expect(store.writeGrantDeliveryReview(evidenceReview, reader)).rejects.toThrow('cannot review')
    await store.writeGrantDeliveryReview(evidenceReview, reviewer)
  })

  it('keeps withdrawn edits private and only resubmits for the applicant on the same project', async () => {
    const sample = await submitted()
    const { id } = sample
    const revised = { ...draft, id, answers: { ...answers, fit: 'Private withdrawn revision' } }
    const newerVersion = `${versionId}-revision`
    await store.writeGrantWithdrawal(id, owner)
    expect(await prisma.projectActivity.findFirst({ where: { targetId: id, program: 'grants', event: 'withdrawn' } })).toMatchObject({ versionId, actorId: owner })
    await expect(store.writeGrantDecision({ ...sample, outcome: 'REJECTED', note: 'Too late' }, reviewer)).rejects.toThrow('changed since')
    await expect(store.writeGrantDraft(revised, reviewer)).rejects.toThrow('Application not found')
    await expect(submitWithFunding(revised, reviewer)).rejects.toThrow('Application not found')
    await expect(submitWithFunding({ ...revised, projectId: 'other-project' }, owner)).rejects.toThrow('cannot change projects')
    await prisma.projectVersion.create({ data: { id: newerVersion, projectId, number: 2, name: 'New project draft', shortDescription: 'Sample', fullDescription: 'New description' } })
    await prisma.project.update({ where: { id: projectId }, data: { currentVersionId: newerVersion } })
    try {
      await store.writeGrantDraft(revised, owner)
      expect(await queries.getReviewGrant(id)).toMatchObject({
        status: 'WITHDRAWN', answers: { fit: '' }, milestones: [],
        submittedProject: { id: versionId, name: 'Grant sample', number: 1 },
      })
      expect(await queries.getApplicantGrant(reviewer, id)).toBeNull()
      expect(await queries.getApplicantGrant(owner, id)).toMatchObject({ status: 'WITHDRAWN', projectVersionId: versionId, answers: { fit: revised.answers.fit } })
      const { getSubmittedGrantProject } = await import('@/app/(site)/grants/_lib/applicant-queries')
      expect(await getSubmittedGrantProject(projectId, versionId)).toMatchObject({ name: 'Grant sample', number: 1 })
      expect(await getSubmittedGrantProject(projectId, newerVersion)).toBeNull()
      await submitWithFunding(revised, owner)
      await expect(store.writeGrantDecision({ ...sample, outcome: 'APPROVED', note: 'Stale review' }, reviewer)).rejects.toThrow('changed since')
      const fresh = await queries.getReviewGrant(id)
      expect(fresh).toMatchObject({
        status: 'SUBMITTED', projectVersionId: newerVersion, answers: { fit: revised.answers.fit },
        submittedProject: { id: newerVersion, name: 'New project draft', number: 2 },
      })
      expect(await getSubmittedGrantProject(projectId, newerVersion)).toMatchObject({ name: 'New project draft', number: 2 })
      expect(await prisma.projectActivity.findMany({ where: { targetId: id, program: 'grants' } })).toEqual(expect.arrayContaining([
        expect.objectContaining({ event: 'replaced', versionId }),
        expect.objectContaining({ event: 'submitted', versionId: newerVersion }),
      ]))
      expect(await prisma.auditLog.findMany({ where: { action: 'grants.submit', entityId: id } })).toEqual(expect.arrayContaining([
        expect.objectContaining({ actorId: owner, after: expect.objectContaining({ projectVersionId: newerVersion, status: 'SUBMITTED' }) }),
      ]))
      await decideAndRelease({ id, submittedAt: fresh!.submittedAt!.toISOString(), outcome: 'REJECTED', note: 'Not a fit' }, reviewer)
      await expect(submitWithFunding(revised, owner)).rejects.toThrow('cannot be edited')
    } finally {
      await prisma.project.update({ where: { id: projectId }, data: { currentVersionId: versionId } })
    }
  })

  it('counts only applications and milestone evidence waiting on staff', async () => {
    const initial = await queries.getGrantReviewCounts()
    await store.writeGrantDraft({ ...draft, projectId: await extraProject(), milestones: [] }, owner)
    await submitted(await extraProject())
    const approved = await submitted()
    await store.writeGrantShortlist({ ...approved, expectedShortlistedAt: null, shortlisted: true }, reviewer)
    await decideAndRelease({ ...approved, outcome: 'APPROVED', note: 'Approved' }, reviewer)
    const [milestone] = await grantMilestones(approved.id)
    await addEvidence(milestone!.id)

    expect(await queries.getGrantReviewCounts()).toEqual({
      applications: initial.applications + 1,
      evidence: initial.evidence + 1,
      checkIns: initial.checkIns,
    })
  })

  it('allows one open application per project, checked on submission', async () => {
    const first = await submitted()
    expect(await queries.getGrantProjects(owner)).not.toContainEqual(expect.objectContaining({ id: projectId }))
    // A private draft never blocks the project, but submitting a second open application does.
    const second = await store.writeGrantDraft(draft, owner)
    await expect(submitWithFunding({ ...draft, id: second.id }, owner)).rejects.toThrow('already has a Mini Grant application')
    await store.writeGrantWithdrawal(first.id, owner)
    expect(await queries.getGrantProjects(owner)).toContainEqual(expect.objectContaining({ id: projectId }))
    await submitWithFunding({ ...draft, id: second.id }, owner)
    // The withdrawn one can't come back while the other is open.
    await expect(submitWithFunding({ ...draft, id: first.id }, owner)).rejects.toThrow('already has a Mini Grant application')
    expect(await queries.getReviewGrant(second.id)).toMatchObject({
      earlier: [expect.objectContaining({ id: first.id, status: 'WITHDRAWN' })],
      team: [{ id: owner, name: owner, role: 'owner' }, { id: reader, name: reader, role: 'reader' }],
    })
  })

  it('sends a newer project version to an application in review', async () => {
    const batch = await createBatch('Version', '2027-04-01', '2027-06-30')
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2027-06-30T23:59:59.999Z'))
    const sample = await submitted().finally(() => clock.mockRestore())
    const { id } = sample
    const mark = { ...sample, expectedShortlistedAt: null, shortlisted: true }
    await store.writeGrantShortlist(mark, reviewer)
    await expect(store.writeGrantVersionUpdate(id, owner)).rejects.toThrow('has not changed')
    const newer = `${versionId}-update`
    const { _max } = await prisma.projectVersion.aggregate({ where: { projectId }, _max: { number: true } })
    await prisma.projectVersion.create({ data: { id: newer, projectId, number: (_max.number ?? 1) + 1, name: 'Updated project', shortDescription: 'Sample', fullDescription: 'Updated' } })
    await prisma.project.update({ where: { id: projectId }, data: { currentVersionId: newer } })
    const updateClock = vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2027-07-01T00:00:00.000Z'))
    try {
      await expect(store.writeGrantVersionUpdate(id, reader)).rejects.toThrow('Application not found')
      await store.writeGrantVersionUpdate(id, owner)
      const latest = await prisma.grantApplication.findUniqueOrThrow({ where: { id } })
      expect(latest).toMatchObject({
        status: 'SUBMITTED', projectVersionId: newer, reviewBatchId: batch.id,
        submittedAt: new Date('2027-07-01T00:00:00.000Z'), shortlistedAt: expect.any(Date),
      })
      expect(await prisma.grantAiReview.findMany({ where: { applicationId: id }, orderBy: { submittedAt: 'asc' } })).toEqual([
        expect.objectContaining({ submittedAt: new Date(sample.submittedAt), status: 'queued' }),
        expect.objectContaining({ submittedAt: latest.submittedAt, status: 'queued' }),
      ])
      expect(await prisma.projectVersion.findUniqueOrThrow({ where: { id: newer } })).toMatchObject({ note: 'Submitted for a Mini Grant', sealedAt: expect.any(Date) })
      expect(await prisma.projectActivity.findMany({ where: { targetId: id, program: 'grants' } })).toEqual(expect.arrayContaining([
        expect.objectContaining({ event: 'replaced', versionId }),
        expect.objectContaining({ event: 'submitted', versionId: newer }),
      ]))
      // A review form still showing the older submission is refused.
      await expect(store.writeGrantDecision({ ...sample, outcome: 'APPROVED', note: 'Stale' }, reviewer)).rejects.toThrow('changed since')
      await expect(store.writeGrantShortlist(mark, reviewer)).rejects.toThrow('changed since')
      expect(await queries.getReviewGrant(id)).toMatchObject({ submittedProject: { id: newer, name: 'Updated project' } })
      expect(await queries.getApplicantGrant(owner, id)).toMatchObject({ submittedVersionNumber: (_max.number ?? 1) + 1, currentVersion: { id: newer } })
    } finally {
      updateClock.mockRestore()
      await prisma.project.update({ where: { id: projectId }, data: { currentVersionId: versionId } })
    }
  })

  it('holds a batch decision without a trace for the applicant and the team', async () => {
    const { batch, sample, approval } = await shortlistedInBatch()
    const { id } = sample
    const { listProjectActivityForTeam } = await import('@/app/(app)/projects/_lib/queries')
    const applicantView = async () => JSON.stringify([
      await queries.getApplicantGrant(owner, id), await queries.listApplicantGrants(owner), await queries.getGrantProjects(owner),
      await listProjectActivityForTeam({ id: projectId, slug: projectId, members: [], toolingListing: null }, reader),
    ])
    const before = await applicantView()
    const row = await prisma.grantApplication.findUniqueOrThrow({ where: { id } })
    const waiting = (await queries.getGrantReviewCounts()).applications
    prepareGrantResultEmails.mockClear()

    expect(await store.writeGrantDecision(approval, reviewer)).toEqual({ id })
    expect(prepareGrantResultEmails).not.toHaveBeenCalled()
    expect(await applicantView()).toBe(before)
    expect(await prisma.grantApplication.findUniqueOrThrow({ where: { id } })).toEqual(row)
    expect(await prisma.auditLog.findFirst({ where: { entityId: id, action: 'grants.decide' } })).toMatchObject({ actorId: reviewer, after: { outcome: 'APPROVED', held: true } })

    // Staff who can act see it; a recused reviewer, or a read without a viewer, sees a case in review.
    const scope = { reviewerId: reviewer, q: owner }
    const staffView = await queries.getReviewGrant(id, reviewer)
    expect(staffView).toMatchObject({ status: 'SUBMITTED', decisions: [{ outcome: 'APPROVED', state: 'HELD' }] })
    expect(Object.values(staffView!.decisionNotes)).toEqual(['Secret staff note'])
    expect((await queries.listReviewGrants(scope)).rows).toMatchObject([{ id, status: 'SUBMITTED', held: 'APPROVED', shortlisted: false }])
    for (const recused of [reader, owner, undefined]) {
      const view = await queries.getReviewGrant(id, recused)
      expect(view).toMatchObject({ status: 'SUBMITTED', decisions: [], decisionReviewers: {} })
      expect(JSON.stringify(view)).not.toContain('Secret')
      if (recused) expect((await queries.listReviewGrants({ ...scope, reviewerId: recused })).rows).toMatchObject([{ id, status: 'SUBMITTED', held: undefined }])
    }
    expect((await queries.getGrantReviewCounts()).applications).toBe(waiting - 1)
    expect(await queries.getGrantReviewStageCounts(reviewer, owner)).toEqual({ applications: 1, shortlist: 0, winners: 0 })
    const other = await submitted(await extraProject())
    expect(await queries.getNextReviewGrant({ ...scope, id: other.id, submittedAt: new Date(other.submittedAt), reviewBatch: null })).toBeNull()

    // Once released, the applicant sees it dated by the release.
    const releasedAt = new Date('2027-04-02T10:00:00Z')
    await prisma.grantDecision.updateMany({ where: { applicationId: id }, data: { state: 'RELEASED', releasedAt } })
    expect((await queries.getApplicantGrant(owner, id))!.decisions).toMatchObject([{ outcome: 'APPROVED', createdAt: releasedAt, releasedAt: null }])
    expect((await queries.getReviewGrant(id, reviewer))!.decisions[0]!.releasedAt).toEqual(releasedAt)
    expect(batch.id).toBe(row.reviewBatchId)
  })

  it('shows a held decision on an earlier application only to staff who can act on it', async () => {
    const { sample, approval } = await shortlistedInBatch()
    await store.writeGrantDecision(approval, reviewer)
    const other = await prisma.grantApplication.create({ data: { applicantId: owner, projectId, status: 'WITHDRAWN', answers } })
    expect((await queries.getReviewGrant(other.id, reviewer))!.earlier).toMatchObject([{ id: sample.id, held: 'APPROVED', latestDecision: { note: 'Secret approval note' } }])
    expect((await queries.getReviewGrant(other.id, reader))!.earlier).toMatchObject([{ id: sample.id, held: undefined, latestDecision: null }])
    const { decisions } = (await queries.getReviewGrant(sample.id, reviewer))!
    await store.writeGrantDecisionTakeBack({ id: sample.id, decisionId: decisions[0]!.id }, reviewer)
    expect((await queries.getReviewGrant(other.id, reviewer))!.earlier).toMatchObject([{ held: undefined, latestDecision: null }])
  })

  it('sends a clarification right away, and nothing else without a batch', async () => {
    const { sample } = await shortlistedInBatch()
    prepareGrantResultEmails.mockClear()
    await store.writeGrantDecision({ ...sample, outcome: 'CHANGES_REQUESTED', note: 'Clarify' }, reviewer)
    expect(await queries.getApplicantGrant(owner, sample.id)).toMatchObject({ status: 'CHANGES_REQUESTED', decisions: [{ outcome: 'CHANGES_REQUESTED' }] })

    const unassigned = await submitted(await extraProject())
    await store.writeGrantShortlist({ ...unassigned, expectedShortlistedAt: null, shortlisted: true }, reviewer)
    for (const outcome of ['APPROVED', 'REJECTED'] as const) {
      await expect(store.writeGrantDecision({ ...unassigned, outcome, note: 'Result' }, reviewer)).rejects.toThrow('review batch first')
    }
    expect(await states(unassigned.id)).toEqual([])
    expect(await queries.getApplicantGrant(owner, unassigned.id)).toMatchObject({ status: 'SUBMITTED', decisions: [] })
    expect(prepareGrantResultEmails).not.toHaveBeenCalled()
  })

  it('keeps one held decision until an independent reviewer takes it back', async () => {
    const { sample, approval } = await shortlistedInBatch()
    const { id } = sample
    const rejection = { ...approval, outcome: 'REJECTED' as const }
    const results = await Promise.allSettled([store.writeGrantDecision(approval, reviewer), store.writeGrantDecision(rejection, reviewer)])
    expect(results.map(({ status }) => status).toSorted()).toEqual(['fulfilled', 'rejected'])
    await expect(store.writeGrantDecision({ ...approval, outcome: 'CHANGES_REQUESTED' }, reviewer)).rejects.toThrow('already has a decision')
    const row = await prisma.grantApplication.findUniqueOrThrow({ where: { id } })
    await expect(store.writeGrantShortlist({ ...sample, expectedShortlistedAt: row.shortlistedAt!.toISOString(), shortlisted: false }, reviewer)).rejects.toThrow('already has a decision')

    const held = await prisma.grantDecision.findFirstOrThrow({ where: { applicationId: id } })
    const takeBack = { id, decisionId: held.id }
    await expect(store.writeGrantDecisionTakeBack(takeBack, owner)).rejects.toThrow('your own application')
    await expect(store.writeGrantDecisionTakeBack(takeBack, reader)).rejects.toThrow('project you belong to')
    await expect(store.writeGrantDecisionTakeBack({ id, decisionId: 'other' }, reviewer)).rejects.toThrow('changed since')
    await store.writeGrantDecisionTakeBack(takeBack, reviewer)
    await expect(store.writeGrantDecisionTakeBack(takeBack, reviewer)).rejects.toThrow('changed since')
    expect(await prisma.grantApplication.findUniqueOrThrow({ where: { id } })).toEqual(row)
    expect(await prisma.projectActivity.findMany({ where: { targetId: id }, select: { event: true } })).toEqual([{ event: 'submitted' }])
    expect(await prisma.auditLog.findMany({ where: { entityId: id, action: 'grants.take_back_decision' } })).toMatchObject([{ actorId: reviewer, after: { decisionId: held.id, outcome: held.outcome } }])
    expect((await queries.getApplicantGrant(owner, id))!.decisions).toEqual([])
    expect((await queries.getReviewGrant(id, reader))!.decisions).toEqual([])
    expect((await queries.listReviewGrants({ reviewerId: reviewer, q: owner, stage: 'shortlist' })).rows).toMatchObject([{ id, held: undefined, shortlisted: true }])

    await store.writeGrantDecision(rejection, reviewer)
    expect(await states(id)).toEqual(['DISCARDED', 'HELD'])
    expect((await queries.getReviewGrant(id, reviewer))!.decisions.map(({ state }) => state)).toEqual(['HELD', 'DISCARDED'])
  })

  it('discards a held decision when the applicant sends a newer version or withdraws', async () => {
    const { sample, approval } = await shortlistedInBatch()
    const { id } = sample
    await store.writeGrantDecision(approval, reviewer)
    await newerVersion('held')
    try {
      await store.writeGrantVersionUpdate(id, owner)
      expect(await states(id)).toEqual(['DISCARDED'])
      const { submittedAt } = await prisma.grantApplication.findUniqueOrThrow({ where: { id } })
      await store.writeGrantDecision({ ...approval, submittedAt: submittedAt!.toISOString() }, reviewer)
      await store.writeGrantWithdrawal(id, owner)
      expect(await states(id)).toEqual(['DISCARDED', 'DISCARDED'])
      expect(await queries.getApplicantGrant(owner, id)).toMatchObject({ status: 'WITHDRAWN', decisions: [] })
      expect(await prisma.auditLog.count({ where: { entityId: id, actorId: owner, action: 'grants.discard_decision' } })).toBe(2)
      expect((await prisma.projectActivity.findMany({ where: { targetId: id }, select: { event: true } })).map(({ event }) => event).toSorted()).toEqual(['replaced', 'submitted', 'submitted', 'withdrawn'])
    } finally {
      await prisma.project.update({ where: { id: projectId }, data: { currentVersionId: versionId } })
    }
  })

  it('keeps a held decision on a move to another batch and refuses Unassigned', async () => {
    const { batch, sample, approval } = await shortlistedInBatch()
    const { id } = sample
    const next = await createBatch('Later', '2027-04-01', '2027-06-30')
    await store.writeGrantDecision(approval, reviewer)
    await expect(store.writeGrantBatchMove({ id, batchId: null, expectedBatchId: batch.id }, reviewer)).rejects.toThrow('Take back the decision first')
    await store.writeGrantBatchMove({ id, batchId: next.id, expectedBatchId: batch.id }, reviewer)
    expect(await states(id)).toEqual(['HELD'])
    await store.writeGrantDecisionTakeBack({ id, decisionId: (await prisma.grantDecision.findFirstOrThrow({ where: { applicationId: id } })).id }, reviewer)
    await store.writeGrantBatchMove({ id, batchId: null, expectedBatchId: next.id }, reviewer)
    expect(await prisma.grantApplication.findUniqueOrThrow({ where: { id } })).toMatchObject({ reviewBatchId: null })
  })
})
