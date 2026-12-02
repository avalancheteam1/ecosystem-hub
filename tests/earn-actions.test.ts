import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  user: null as unknown,
  transaction: vi.fn(),
  updateMany: vi.fn(),
  auditLogCreate: vi.fn(),
  findUnique: vi.fn(),
  findSubmission: vi.fn(),
  createBounty: vi.fn(),
  createStages: vi.fn(),
  deleteStages: vi.fn(),
  updateStage: vi.fn(),
  updateStages: vi.fn(),
  findOrganization: vi.fn(),
  createOrganization: vi.fn(),
  updateOrganization: vi.fn(),
  revalidatePath: vi.fn(),
}))

vi.mock('server-only', () => ({}))
vi.mock('@/lib/session', () => ({ getCurrentUser: async () => state.user }))
vi.mock('@/lib/security-events', () => ({ securityEvent: vi.fn() }))
vi.mock('@/lib/monitoring', () => ({ captureError: vi.fn() }))
vi.mock('next/headers', () => ({ headers: async () => new Headers() }))
vi.mock('next/cache', () => ({ revalidatePath: state.revalidatePath }))
vi.mock('@/lib/db', () => ({ prisma: { $transaction: state.transaction } }))

import { createBountyDraft, saveBountyDraft, setBountyPublication } from '@/app/(site)/earn/_lib/actions'
import { createEarnOrganization, updateEarnOrganization } from '@/app/(site)/earn/_lib/organization-actions'
import { DEFAULT_EARN_ORGANIZATION_ID } from '@/app/(site)/earn/_lib/organizations'
import { IMAGE_KINDS } from '@/lib/image-kinds'

const publisher = { id: 'test-user', isSuperAdmin: false, permissions: new Set(['earn.publish']) }
const id = '83a2f90c-8226-400c-8df0-19fe4827db49'
const draft = {
  title: 'Public listing', description: 'Description', deliverables: 'Deliverables', participation: 'Instructions',
  participationUrl: 'https://example.test/submit', category: 'Development' as const, reward: 'Mentorship', deadline: '2027-01-03T18:00:00.000Z',
  hubModule: null, githubIssueUrl: null,
}
const publish = { id, revision: 1, publish: true }
const terms = 'Synthetic existing additional terms'
const tx = {
  $queryRaw: vi.fn(async () => []),
  earnBounty: { findUnique: state.findUnique, createMany: state.createBounty, updateMany: state.updateMany },
  earnStage: { createMany: state.createStages, deleteMany: state.deleteStages, update: state.updateStage, updateMany: state.updateStages },
  earnSubmission: { findFirst: state.findSubmission },
  organization: { findUnique: state.findOrganization, findFirst: state.findOrganization, create: state.createOrganization, update: state.updateOrganization },
  auditLog: { create: state.auditLogCreate },
}

describe('native Earn publishing boundaries', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    state.user = null
    state.transaction.mockImplementation(async (write) => write(tx))
  })

  it('rejects anonymous and ungranted callers before all three action handlers', async () => {
    expect(await createBountyDraft({ id, draft })).toEqual({ ok: false, error: 'Not signed in' })
    state.user = { ...publisher, permissions: new Set(['users.view']) }
    expect(await createBountyDraft({ id, draft })).toEqual({ ok: false, error: 'Forbidden' })
    expect(await saveBountyDraft({ id, revision: 1, draft })).toEqual({ ok: false, error: 'Forbidden' })
    expect(await setBountyPublication(publish)).toEqual({ ok: false, error: 'Forbidden' })
    expect(state.transaction).not.toHaveBeenCalled()
  })

  it('creates and updates Earn organizations with normalized names and transactional audit diffs', async () => {
    state.user = publisher
    const id = 'test-organization'
    state.createOrganization.mockResolvedValue({ id })
    const org = { name: 'Synthetic Chapter', type: 'chapter' as const }
    expect(await createEarnOrganization({ ...org, name: ` ${org.name} ` })).toEqual({ ok: true, data: { id } })
    expect(state.createOrganization).toHaveBeenCalledExactlyOnceWith({
      data: { ...org, normalizedName: 'synthetic chapter', createdById: publisher.id }, select: { id: true },
    })
    expect(state.auditLogCreate).toHaveBeenNthCalledWith(1, { data: expect.objectContaining({
      entityId: id, action: 'earn.organization.create', after: { ...org, hidden: false },
    }) })

    state.findOrganization.mockResolvedValue({ ...org, hidden: false })
    expect(await updateEarnOrganization({ ...org, id, hidden: true })).toEqual({ ok: true, data: { id } })
    expect(state.updateOrganization).toHaveBeenCalledWith(expect.objectContaining({
      where: { id, type: { in: ['team1', 'chapter', 'partner'] } },
      data: { ...org, hidden: true, normalizedName: 'synthetic chapter' },
    }))
    expect(state.auditLogCreate).toHaveBeenNthCalledWith(2, { data: expect.objectContaining({
      actorId: publisher.id, entityId: id, action: 'earn.organization.update', before: { hidden: false }, after: { hidden: true },
    }) })
  })

  it('blocks unprivileged organization management and protects Campus and default organization rows', async () => {
    const org = { id: 'test-campus-organization', name: 'Synthetic Name', type: 'chapter' as const, hidden: false }
    state.user = { ...publisher, permissions: new Set(['earn.review']) }
    expect(await createEarnOrganization({ name: org.name, type: org.type })).toEqual({ ok: false, error: 'Forbidden' })
    expect(await updateEarnOrganization(org)).toEqual({ ok: false, error: 'Forbidden' })
    expect(await updateEarnOrganization({ id: DEFAULT_EARN_ORGANIZATION_ID, logoUrl: null })).toEqual({ ok: false, error: 'Forbidden' })
    expect(state.transaction).not.toHaveBeenCalled()

    state.user = publisher
    expect(await updateEarnOrganization({ ...org, id: DEFAULT_EARN_ORGANIZATION_ID, hidden: true, logoUrl: null })).toMatchObject({ ok: false })
    expect(state.transaction).not.toHaveBeenCalled()
    state.findOrganization.mockResolvedValue(null)
    expect(await updateEarnOrganization(org)).toEqual({ ok: false, error: 'Earn organization not found.' })
    expect(state.findOrganization).toHaveBeenCalledWith(expect.objectContaining({ where: { id: org.id, type: { in: ['team1', 'chapter', 'partner'] } } }))
    expect(state.updateOrganization).not.toHaveBeenCalled()
    expect(state.auditLogCreate).not.toHaveBeenCalled()
  })

  it('updates and removes the default issuer logo without changing its name, type, or visibility', async () => {
    state.user = publisher
    const id = DEFAULT_EARN_ORGANIZATION_ID
    const before = { name: 'team1', type: 'team1', hidden: false, logoUrl: null }
    const category = IMAGE_KINDS['earn-organization-logo'].category
    vi.stubEnv('STORAGE_PROVIDER', 'local')
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://uploads.example.test')
    const upload = (owner: string, folder: string = category) => `https://uploads.example.test/uploads/${folder}/${owner}/169afc2b-3647-4743-a4a2-a62fedaf6309.png`
    try {
      state.findOrganization.mockResolvedValue(before)
      const logoUrl = upload(id)
      for (const invalid of [upload('other-org'), upload(id, IMAGE_KINDS['earn-logo'].category), logoUrl.replace('uploads.example.test', 'external.example.test')]) {
        expect(await updateEarnOrganization({ id, logoUrl: invalid })).toEqual({ ok: false, error: 'Choose a logo uploaded for this organization.' })
      }
      expect(state.updateOrganization).not.toHaveBeenCalled()
      expect(state.auditLogCreate).not.toHaveBeenCalled()

      expect(await updateEarnOrganization({ id, logoUrl })).toEqual({ ok: true, data: { id } })
      expect(state.updateOrganization).toHaveBeenNthCalledWith(1, expect.objectContaining({ data: { logoUrl } }))
      expect(state.auditLogCreate).toHaveBeenNthCalledWith(1, { data: expect.objectContaining({
        actorId: publisher.id, entityId: id, action: 'earn.organization.update', before: { logoUrl: null }, after: { logoUrl },
      }) })

      state.findOrganization.mockResolvedValue({ ...before, logoUrl })
      expect(await updateEarnOrganization({ id, logoUrl })).toEqual({ ok: true, data: { id } })
      expect(state.updateOrganization).toHaveBeenCalledTimes(1)
      expect(state.auditLogCreate).toHaveBeenCalledTimes(1)

      expect(await updateEarnOrganization({ id, logoUrl: null })).toEqual({ ok: true, data: { id } })
      expect(state.updateOrganization).toHaveBeenNthCalledWith(2, expect.objectContaining({ data: { logoUrl: null } }))
      expect(state.auditLogCreate).toHaveBeenNthCalledWith(2, { data: expect.objectContaining({
        entityId: id, action: 'earn.organization.update', before: { logoUrl }, after: { logoUrl: null },
      }) })
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('requires the expected revision and audits a successful publication in the write transaction', async () => {
    state.user = publisher
    state.findUnique.mockResolvedValue({ ...draft, organizationId: DEFAULT_EARN_ORGANIZATION_ID, publishedAt: null, deadline: new Date(Date.now() + 60_000), terms, stages: [] })
    state.updateMany.mockResolvedValueOnce({ count: 0 }).mockResolvedValueOnce({ count: 1 })
    expect(await setBountyPublication(publish)).toMatchObject({ ok: false })
    expect(state.auditLogCreate).not.toHaveBeenCalled()
    expect(state.revalidatePath).not.toHaveBeenCalled()
    expect(await setBountyPublication(publish)).toEqual({ ok: true, data: { id } })
    expect(state.updateMany).toHaveBeenLastCalledWith({
      where: { id, revision: 1, deadline: { gt: expect.any(Date) } },
      data: { publishedAt: expect.any(Date), revision: { increment: 1 } },
    })
    expect(state.auditLogCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({ actorId: publisher.id, action: 'earn.listing.publish', entityId: id,
        before: { publishedAt: null, revision: 1 }, after: { publishedAt: expect.any(String), revision: 2 } }),
    })
  })

  it('#33 keeps a bounty with submission activity published and allows unpublishing without activity', async () => {
    state.user = publisher
    state.findUnique.mockResolvedValue({ publishedAt: new Date(0), deadline: new Date(Date.now() + 60_000), resultsAnnouncedAt: null })
    state.findSubmission.mockResolvedValueOnce({ id: '17f149fa-6932-4c27-85f5-096379ba4db6' }).mockResolvedValueOnce(null)
    state.updateMany.mockResolvedValue({ count: 1 })
    const unpublish = { ...publish, publish: false }

    expect(await setBountyPublication(unpublish)).toEqual({ ok: false, error: 'This bounty has recorded activity and must stay published.' })
    expect(state.findSubmission).toHaveBeenCalledExactlyOnceWith({ where: { stage: { bountyId: id } }, select: { id: true } })
    expect(state.updateMany).not.toHaveBeenCalled()
    expect(state.auditLogCreate).not.toHaveBeenCalled()
    expect(state.revalidatePath).not.toHaveBeenCalled()

    expect(await setBountyPublication(unpublish)).toEqual({ ok: true, data: { id } })
    expect(state.updateMany).toHaveBeenCalledExactlyOnceWith({
      where: { id, revision: unpublish.revision },
      data: { publishedAt: null, revision: { increment: 1 } },
    })
    expect(state.auditLogCreate).toHaveBeenCalledExactlyOnceWith({
      data: expect.objectContaining({ actorId: publisher.id, action: 'earn.listing.unpublish', entityId: id }),
    })
  })

  describe('released brief and stage contracts', () => {
    const stageId = '4f1a1aff-0e83-47df-b238-58c04948beac'
    const finalId = '90d57794-d470-4a59-9536-20bcb3a269e7'
    const stages = [
      { id: stageId, title: 'Idea', deliverables: 'Synthetic idea', requiresPrevApproval: false, requiresPullRequest: false, submissionPolicy: 'multiple' as const, approvalLimit: null },
      { id: finalId, title: 'Final', deliverables: 'Synthetic final', requiresPrevApproval: true, requiresPullRequest: false, submissionPolicy: 'multiple' as const, approvalLimit: 2 },
    ]
    const listing = {
      ...draft, id, stages: stages.map((stage, index) => ({ ...stage, bountyId: id, position: index + 1 })),
      publishedAt: new Date(0), deadline: new Date(Date.now() + 60_000),
      revision: 1, cancelledAt: null, resultsAnnouncedAt: null, terms, termsVersion: 1, logoUrl: null, organizationId: DEFAULT_EARN_ORGANIZATION_ID,
    }
    const change = { ...draft, deadline: listing.deadline.toISOString(), description: 'Updated synthetic brief', terms: 'Synthetic terms' }
    const editedStages = stages.map((stage) => ({ ...stage, title: `Revised ${stage.title}` }))
    const positionalStages = editedStages.map(({ id: _id, ...stage }) => stage)
    const activity = { id: '17f149fa-6932-4c27-85f5-096379ba4db6' }

    function expectNoWrite() {
      expect(state.updateMany).not.toHaveBeenCalled()
      expect(state.updateStage).not.toHaveBeenCalled()
      expect(state.updateStages).not.toHaveBeenCalled()
      expect(state.deleteStages).not.toHaveBeenCalled()
      expect(state.createStages).not.toHaveBeenCalled()
      expect(state.auditLogCreate).not.toHaveBeenCalled()
      expect(state.revalidatePath).not.toHaveBeenCalled()
    }

    beforeEach(() => {
      tx.$queryRaw.mockClear()
      state.user = publisher
      state.createBounty.mockResolvedValue({ count: 1 })
      state.updateMany.mockResolvedValue({ count: 1 })
      state.updateStages.mockResolvedValue({ count: 1 })
      state.findSubmission.mockResolvedValue(activity)
    })

    it('US-08 saves a valid brief edit on a live bounty without replacing stage records', async () => {
      state.findUnique.mockImplementation(async ({ where }) => where.publishedAt === null ? null : listing)

      expect(await saveBountyDraft({ id, revision: 1, draft: change })).toEqual({ ok: true, data: { id } })
      expect(state.updateMany).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ description: change.description, revision: { increment: 1 } }),
      }))
      expect(state.deleteStages).not.toHaveBeenCalled()
      expect(state.createStages).not.toHaveBeenCalled()
      expect(state.auditLogCreate).toHaveBeenCalledOnce()
    })

    it('audits the issuer, reward, UTC deadline, issue, stage titles and limits, and terms version of a live edit', async () => {
      const beforeStages = listing.stages.map((stage, index) => ({ ...stage, requiresPullRequest: index === 1 }))
      const oldIssue = 'https://github.com/example/hub/issues/1'
      const newIssue = 'https://github.com/example/hub/issues/2'
      state.findUnique.mockResolvedValue({ ...listing, hubModule: 'Hub', githubIssueUrl: oldIssue, stages: beforeStages })
      state.findOrganization.mockResolvedValue({ type: 'partner', hidden: false })
      state.findSubmission.mockResolvedValue(null)
      const changed = { ...change, title: 'Updated title', organizationId: 'test-partner', deadline: '2027-01-05T00:00:00.000Z',
        reward: 'Synthetic new reward', hubModule: 'Hub', githubIssueUrl: newIssue,
        stages: [editedStages[0], { ...editedStages[1], requiresPullRequest: true, approvalLimit: 3 }],
      }
      expect(await saveBountyDraft({ id, revision: 1, draft: changed })).toEqual({ ok: true, data: { id } })
      expect(state.auditLogCreate).toHaveBeenCalledExactlyOnceWith({ data: expect.objectContaining({
        before: { title: listing.title, deadline: listing.deadline.toISOString(), organizationId: DEFAULT_EARN_ORGANIZATION_ID, termsVersion: 1, revision: 1,
          reward: listing.reward, githubIssueUrl: oldIssue, stages: [{ title: 'Idea', approvalLimit: null }, { title: 'Final', approvalLimit: 2 }] },
        after: { title: changed.title, deadline: changed.deadline, organizationId: changed.organizationId, termsVersion: 2, revision: 2,
          reward: changed.reward, githubIssueUrl: newIssue, stages: [{ title: 'Revised Idea', approvalLimit: null }, { title: 'Revised Final', approvalLimit: 3 }] },
      }) })
    })

    it('audits a new draft and stage titles and limits without copying its terms', async () => {
      expect(await createBountyDraft({ id, draft: { ...change, stages: positionalStages } })).toEqual({ ok: true, data: { id } })
      const data = state.auditLogCreate.mock.calls[0]![0].data
      expect(data.after).toMatchObject({
        publishedAt: null, organizationId: DEFAULT_EARN_ORGANIZATION_ID, githubIssueUrl: null,
        reward: change.reward, deadline: change.deadline, termsVersion: 1,
        stages: [{ title: 'Revised Idea', approvalLimit: null }, { title: 'Revised Final', approvalLimit: 2 }],
      })
      expect(data.after).not.toHaveProperty('terms')
    })

    it('US-08 accepts live in-place edits using saved stage IDs', async () => {
      state.findUnique.mockImplementation(async ({ where }) => where.publishedAt === null ? null : listing)
      const live = { ...change, stages: editedStages }
      const result = await saveBountyDraft({ id, revision: 1, draft: live })
      expect(tx.$queryRaw, JSON.stringify(result)).toHaveBeenCalledOnce()
      expect(result).toEqual({ ok: true, data: { id } })
      for (const stage of editedStages) {
        expect(state.updateStage).toHaveBeenCalledWith({
          where: { id: stage.id, bountyId: id }, data: expect.objectContaining({ title: stage.title }),
        })
      }
      expect(state.deleteStages).not.toHaveBeenCalled()
      expect(state.createStages).not.toHaveBeenCalled()
      expect(state.auditLogCreate).toHaveBeenCalledOnce()
    })

    it.each([
      { label: 'reorder', stages: [...editedStages].reverse() },
      { label: 'remove', stages: editedStages.slice(1) },
      { label: 'wrong ID', stages: [{ ...editedStages[0], id: '169afc2b-3647-4743-a4a2-a62fedaf6309' }, editedStages[1]] },
      { label: 'absent saved ID', stages: [positionalStages[0], editedStages[1]] },
    ])('US-08 rejects a structural save with activity ($label) under lock', async ({ stages }) => {
      state.findUnique.mockImplementation(async ({ where }) => where.publishedAt === null ? null : listing)
      const changeTopology = { ...change, stages }
      const result = await saveBountyDraft({ id, revision: 1, draft: changeTopology })
      expect(tx.$queryRaw, JSON.stringify(result)).toHaveBeenCalledOnce()
      expect(result).toMatchObject({ ok: false, error: expect.stringMatching(/stage|order/i) })
      expect(state.findSubmission).toHaveBeenCalled()
      expectNoWrite()
    })

    it('US-08 rejects a malformed saved stage identity before mutation', async () => {
      state.findUnique.mockResolvedValue(listing)
      const malformed = { ...change, stages: [{ ...editedStages[0], id: 'not-a-uuid' }, editedStages[1]] }

      expect(await saveBountyDraft({ id, revision: 1, draft: malformed })).toMatchObject({
        ok: false, error: expect.stringMatching(/uuid|invalid/i),
      })
      expect(state.transaction).not.toHaveBeenCalled()
      expectNoWrite()
    })

    describe('published stage changes before activity', () => {
      const newFinal = { ...positionalStages[1], title: 'Intentional replacement final stage' }
      const edited = { ...change, stages: [editedStages[0], newFinal] }
      const save = { id, revision: 1, draft: edited }

      beforeEach(() => {
        state.findUnique.mockImplementation(async ({ where }) => where.publishedAt === null ? null : listing)
        state.findSubmission.mockResolvedValue(null)
      })

      it.each([
        { label: 'omitted acknowledgement', removed: undefined, includeStages: true, requiresLock: true },
        { label: 'empty acknowledgement', removed: [], includeStages: true, requiresLock: true },
        { label: 'mismatched retained ID', removed: [stageId], includeStages: true, requiresLock: true },
        { label: 'duplicate removal ID', removed: [finalId, finalId], includeStages: true, requiresLock: false },
        { label: 'unowned removal ID', removed: ['169afc2b-3647-4743-a4a2-a62fedaf6309'], includeStages: true, requiresLock: true },
        { label: 'removal without a stage list', removed: [finalId], includeStages: false, requiresLock: false },
      ])('US-08 denies implicit stage replacement ($label) without writes', async ({ removed, includeStages, requiresLock }) => {
        const input = removed === undefined ? save : { ...save, draft: includeStages ? edited : change, removedStageIds: removed }
        const result = await saveBountyDraft(input)

        expect.soft(result).toMatchObject({ ok: false, error: expect.stringMatching(/stage|remov/i) })
        expectNoWrite()
        expect(result).not.toMatchObject({ error: expect.stringMatching(/unrecognized key/i) })
        if (requiresLock) expect(tx.$queryRaw, JSON.stringify(result)).toHaveBeenCalledOnce()
      })

      it('US-08 applies a matching removal acknowledgement and retains the existing stage ID', async () => {
        const input = { ...save, removedStageIds: [finalId] }
        const result = await saveBountyDraft(input)
        expect(tx.$queryRaw, JSON.stringify(result)).toHaveBeenCalledOnce()
        expect(result).toEqual({ ok: true, data: { id } })
        expect(state.updateStage).toHaveBeenCalledWith({
          where: { id: stageId, bountyId: id }, data: expect.objectContaining({ title: editedStages[0].title, position: 1 }),
        })
        expect(state.deleteStages).toHaveBeenCalledExactlyOnceWith({ where: { bountyId: id, id: { in: [finalId] } } })
        expect(state.createStages).toHaveBeenCalledExactlyOnceWith({
          data: [expect.objectContaining({ bountyId: id, title: newFinal.title, position: 2 })],
        })
        expect(state.createStages.mock.calls[0][0].data[0].id).toBeUndefined()
        expect(state.auditLogCreate).toHaveBeenCalledOnce()
      })
    })

    it('updates stage IDs explicitly on drafts and rejects an implicit positional replacement', async () => {
      state.findUnique.mockResolvedValue({ ...listing, publishedAt: null })
      state.findSubmission.mockResolvedValue(null)

      expect(await saveBountyDraft({ id, revision: 1, draft: { ...change, stages: positionalStages } })).toMatchObject({ ok: false, error: expect.stringMatching(/stage removals/i) })
      expectNoWrite()

      expect(await saveBountyDraft({ id, revision: 1, draft: { ...change, stages: editedStages } })).toEqual({ ok: true, data: { id } })
      for (const [index, stage] of editedStages.entries()) {
        expect(state.updateStage).toHaveBeenCalledWith({
          where: { id: stage.id, bountyId: id },
          data: expect.objectContaining({ title: stage.title, position: index + 1 }),
        })
      }
      expect(state.deleteStages).not.toHaveBeenCalled()
      expect(state.createStages).not.toHaveBeenCalled()
      expect(state.auditLogCreate).toHaveBeenCalledOnce()
    })

    it.each([
      { label: 'announced', announced: new Date(0), revision: 1 },
      { label: 'stale', announced: null, revision: 2 },
    ])('US-08 rejects a disallowed save ($label) without mutation', async ({ announced, revision }) => {
      state.findUnique.mockImplementation(async ({ where }) =>
        where.publishedAt === null || (where.revision !== undefined && where.revision !== revision)
          ? null : { ...listing, resultsAnnouncedAt: announced, revision },
      )
      expect(await saveBountyDraft({ id, revision: 1, draft: change })).toMatchObject({ ok: false })
      expectNoWrite()
    })

    it('US-09 denies publishing a staged native listing without effective terms', async () => {
      state.findUnique.mockResolvedValue({ ...listing, publishedAt: null, terms: null })

      const result = await setBountyPublication(publish)
      expect(tx.$queryRaw).toHaveBeenCalledOnce()
      expect.soft(result).toMatchObject({ ok: false, error: expect.stringMatching(/terms/i) })
      expectNoWrite()
    })

    it.each([
      { kind: 'native standard', native: true, feature: false },
      { kind: 'external standard', native: false, feature: false },
      { kind: 'native feature', native: true, feature: true },
      { kind: 'external feature', native: false, feature: true },
    ])('allows publication without media for $kind', async ({ native, feature }) => {
      state.findUnique.mockResolvedValue({
        ...listing, publishedAt: null, terms: native ? terms : null, participationUrl: native ? null : draft.participationUrl,
        hubModule: feature ? 'Education' : null, githubIssueUrl: feature ? 'https://github.com/example/hub/issues/1' : null,
        stages: native ? listing.stages.map((stage, index) => ({ ...stage, requiresPullRequest: feature && index === 1 })) : [],
        coverUrl: null, logoUrl: null,
      })
      expect(await setBountyPublication(publish)).toEqual({ ok: true, data: { id } })
      expect(state.updateMany).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ publishedAt: expect.any(Date), revision: { increment: 1 } }),
      }))
      expect(state.auditLogCreate).toHaveBeenCalledOnce()
    })

    it.each([
      { field: 'title', error: /title/i, missing: { title: '  ' } },
      { field: 'description', error: /describe/i, missing: { description: '' } },
      { field: 'deliverables', error: /deliverables/i, missing: { deliverables: '' } },
      { field: 'participation instructions', error: /participate/i, missing: { participation: '' } },
      { field: 'reward', error: /reward/i, missing: { reward: '' } },
      { field: 'external link', error: /external submissions/i, missing: { participationUrl: null } },
      { field: 'feature issue', error: /issue/i, missing: { hubModule: 'Education', githubIssueUrl: null } },
      { field: 'feature module', error: /module/i, missing: { hubModule: '', githubIssueUrl: 'https://github.com/example/hub/issues/1' } },
    ])('rejects missing $field on publish and live save before any write', async ({ missing, error }) => {
      state.findUnique.mockResolvedValueOnce({ ...listing, stages: [], publishedAt: null, ...missing })
        .mockResolvedValueOnce({ ...listing, stages: [] })
      expect(await setBountyPublication(publish)).toMatchObject({ ok: false, error })
      expect(await saveBountyDraft({ id, revision: 1, draft: { ...change, ...missing } })).toMatchObject({ ok: false, error })
      expectNoWrite()
    })

    it.each([
      { field: 'stage title', missing: { title: '' }, error: /stage/i },
      { field: 'stage deliverables', missing: { deliverables: '' }, error: /stage/i },
      { field: 'final award limit', missing: { approvalLimit: null }, error: /maximum awards/i },
    ])('rejects a missing $field even when live saves omit stages', async ({ missing, error }) => {
      const incomplete = { ...listing, stages: [{ ...listing.stages[1], position: 1, ...missing }] }
      state.findUnique.mockResolvedValueOnce({ ...incomplete, publishedAt: null }).mockResolvedValueOnce(incomplete)
      expect(await setBountyPublication(publish)).toMatchObject({ ok: false, error })
      expect(await saveBountyDraft({ id, revision: 1, draft: change })).toMatchObject({ ok: false, error })
      expectNoWrite()
    })

    it('requires a pull request stage on native features even when live saves omit stages', async () => {
      const feature = { hubModule: 'Education', githubIssueUrl: 'https://github.com/example/hub/issues/1' }
      state.findUnique.mockResolvedValueOnce({ ...listing, ...feature, publishedAt: null }).mockResolvedValueOnce(listing)
      expect(await setBountyPublication(publish)).toMatchObject({ ok: false, error: expect.stringMatching(/pull request/i) })
      expect(await saveBountyDraft({ id, revision: 1, draft: { ...change, ...feature } })).toMatchObject({ ok: false, error: expect.stringMatching(/pull request/i) })
      expectNoWrite()
    })

    it('stores an incomplete feature draft without fabricating a date or losing the mode, but will not publish it', async () => {
      const incomplete = {
        ...draft, title: '  ', description: '', deliverables: '', participation: '', participationUrl: null,
        reward: '', deadline: null, hubModule: '', terms: null,
        stages: [{ ...positionalStages[1], title: '', deliverables: '', approvalLimit: null }],
      }
      expect(await createBountyDraft({ id, draft: incomplete })).toEqual({ ok: true, data: { id } })
      expect(state.createBounty).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ title: '', deadline: new Date(0), hubModule: '', githubIssueUrl: null }),
      }))
      expect(state.createStages).toHaveBeenCalledWith({ data: [expect.objectContaining({ title: '', approvalLimit: null })] })
      state.findUnique.mockResolvedValue({ ...listing, publishedAt: null, deadline: new Date(0), title: '', hubModule: '' })
      expect(await setBountyPublication(publish)).toMatchObject({ ok: false, error: expect.stringMatching(/deadline/i) })
      expect(state.updateMany).not.toHaveBeenCalled()
    })

    it('saves incomplete edits only on drafts and rejects invalid nonblank dates', async () => {
      state.findUnique.mockResolvedValueOnce({ ...listing, publishedAt: null }).mockResolvedValueOnce(listing)
      expect(await saveBountyDraft({ id, revision: 1, draft: { ...change, deadline: null } })).toEqual({ ok: true, data: { id } })
      expect(state.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ deadline: new Date(0) }) }))
      expect(await saveBountyDraft({ id, revision: 1, draft: { ...change, deadline: null } })).toMatchObject({ ok: false, error: expect.stringMatching(/deadline/i) })
      for (const deadline of ['', 'not a date']) {
        expect(await createBountyDraft({ id, draft: { ...draft, deadline } })).toMatchObject({ ok: false })
      }
      expect(state.createBounty).not.toHaveBeenCalled()
      expect(state.updateMany).toHaveBeenCalledOnce()
    })

    it('US-09 allows an unpublished native draft with optional additional terms', async () => {
      const native = { ...change, terms: null, stages: positionalStages }
      expect(await createBountyDraft({ id, draft: native })).toEqual({ ok: true, data: { id } })
      expect(state.createBounty).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ id, terms: null }),
      }))
      expect(state.createStages).toHaveBeenCalledOnce()
      expect(state.auditLogCreate).toHaveBeenCalledOnce()
    })

    it('US-09 denies clearing the only effective terms on a live native listing', async () => {
      state.findUnique.mockImplementation(async ({ where }) => where.publishedAt === null ? null : listing)
      const result = await saveBountyDraft({ id, revision: 1, draft: { ...change, terms: null } })

      expect(tx.$queryRaw).toHaveBeenCalledOnce()
      expect.soft(result).toMatchObject({ ok: false, error: expect.stringMatching(/terms/i) })
      expectNoWrite()
    })

    it('US-09 allows a live native brief save that preserves its effective terms', async () => {
      state.findUnique.mockImplementation(async ({ where }) => where.publishedAt === null ? null : listing)

      expect(await saveBountyDraft({ id, revision: 1, draft: { ...change, terms } })).toEqual({ ok: true, data: { id } })
      expect(state.updateMany).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ terms, revision: { increment: 1 } }),
      }))
      expect(state.updateMany.mock.calls[0][0].data.termsVersion).toBeUndefined()
      expect(state.createStages).not.toHaveBeenCalled()
      expect(state.deleteStages).not.toHaveBeenCalled()
      expect(state.auditLogCreate).toHaveBeenCalledOnce()
    })

    it.each([
      { prior: null, next: 'Synthetic terms', normalized: 'Synthetic terms', bump: true },
      { prior: 'Old synthetic terms', next: 'New synthetic terms', normalized: 'New synthetic terms', bump: true },
      { prior: 'Old synthetic terms', next: null, normalized: null, bump: true },
      { prior: 'Synthetic terms', next: '  Synthetic terms  ', normalized: 'Synthetic terms', bump: false },
    ])('US-09 compares normalized terms before choosing a version bump ($prior to $next)', async ({ prior, next, normalized, bump }) => {
      state.findUnique.mockResolvedValue({ ...listing, terms: prior, publishedAt: null, stages: [] })
      state.findSubmission.mockResolvedValue(null)
      expect(await saveBountyDraft({ id, revision: 1, draft: { ...draft, terms: next } })).toEqual({ ok: true, data: { id } })
      expect(state.updateMany).toHaveBeenCalledOnce()
      const { data } = state.updateMany.mock.calls[0][0]
      expect(data.terms).toBe(normalized)
      if (bump) expect(data.termsVersion).toEqual({ increment: 1 })
      else expect(data.termsVersion).toBeUndefined()
    })

    it('US-10 accepts explicit eligible shared organization attribution', async () => {
      const org = { id: 'synthetic-earn-partner', name: 'Synthetic Partner', type: 'partner', hidden: false }
      state.findOrganization.mockResolvedValue(org)
      const attributed = { ...draft, organizationId: org.id }
      const result = await createBountyDraft({ id, draft: attributed })
      expect(result).toEqual({ ok: true, data: { id } })
      expect(state.createBounty).toHaveBeenCalledWith({
        data: expect.objectContaining({ id, organizationId: org.id }), skipDuplicates: true,
      })
    })

    it.each([
      { label: 'missing row', org: null },
      { label: 'Campus-only type', org: { id: 'synthetic-issuer', name: 'Synthetic University', type: 'university', hidden: false } },
    ])('US-10 rejects an invalid issuer ($label) before creating a listing', async ({ org }) => {
      state.findOrganization.mockResolvedValue(org)
      const attributed = { ...draft, organizationId: 'synthetic-issuer' }
      const result = await createBountyDraft({ id, draft: attributed })

      expect(result).toMatchObject({ ok: false, error: expect.stringMatching(/organization|issuer/i) })
      expect(state.findOrganization).toHaveBeenCalled()
      expect(state.createBounty).not.toHaveBeenCalled()
      expect(state.auditLogCreate).not.toHaveBeenCalled()
    })

    it.each([
      { label: 'optional null', owner: id, category: 'earn', empty: true, valid: true },
      { label: 'owned upload', owner: id, category: 'earn', empty: false, valid: true },
      { label: 'foreign upload', owner: '17f149fa-6932-4c27-85f5-096379ba4db6', category: 'earn', empty: false, valid: false },
      { label: 'wrong category', owner: id, category: 'sponsor', empty: false, valid: false },
    ])('US-11 saves only an optional own Earn logo ($label)', async ({ owner, category, empty, valid }) => {
      const earnCategory = Object.entries(IMAGE_KINDS).find(([key]) => key === 'earn-logo')?.[1].category ?? 'earn-logos'
      const folder = category === 'earn' ? earnCategory : IMAGE_KINDS['sponsor-logo'].category
      vi.stubEnv('STORAGE_PROVIDER', 'local')
      vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://uploads.example.test')
      const logoUrl = empty ? null : `https://uploads.example.test/uploads/${folder}/${owner}/169afc2b-3647-4743-a4a2-a62fedaf6309.png`
      try {
        const branded = { ...draft, logoUrl }
        const result = await createBountyDraft({ id, draft: branded })
        if (valid) {
          expect(result).toEqual({ ok: true, data: { id } })
          expect(state.createBounty).toHaveBeenCalledWith({ data: expect.objectContaining({ id, logoUrl }), skipDuplicates: true })
        } else {
          expect(result).toMatchObject({ ok: false, error: expect.stringMatching(/logo|upload/i) })
          expect(result).not.toMatchObject({ error: expect.stringMatching(/unrecognized key/i) })
          expect(state.createBounty).not.toHaveBeenCalled()
          expect(state.auditLogCreate).not.toHaveBeenCalled()
        }
      } finally {
        vi.unstubAllEnvs()
      }
    })

    it('saves and audits a bounty cover, rejecting uploads belonging to another bounty', async () => {
      vi.stubEnv('STORAGE_PROVIDER', 'local')
      vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://uploads.example.test')
      const upload = (owner: string) => `https://uploads.example.test/uploads/earn-covers/${owner}/169afc2b-3647-4743-a4a2-a62fedaf6309.png`
      const coverUrl = upload(id)
      try {
        const other = upload('17f149fa-6932-4c27-85f5-096379ba4db6')
        expect(await createBountyDraft({ id, draft: { ...draft, coverUrl: other } })).toEqual({ ok: false, error: 'Upload the cover for this bounty.' })
        expect(state.createBounty).not.toHaveBeenCalled()
        expect(await createBountyDraft({ id, draft: { ...draft, coverUrl } })).toEqual({ ok: true, data: { id } })
        expect(state.createBounty).toHaveBeenCalledWith({ data: expect.objectContaining({ id, coverUrl }), skipDuplicates: true })
        expect(state.auditLogCreate).toHaveBeenLastCalledWith({ data: expect.objectContaining({ after: expect.objectContaining({ coverUrl }) }) })

        state.findUnique.mockResolvedValue({ ...listing, coverUrl, stages: [] })
        expect(await saveBountyDraft({ id, revision: 1, draft: { ...draft, coverUrl: null } })).toEqual({ ok: true, data: { id } })
        expect(state.updateMany).toHaveBeenLastCalledWith(expect.objectContaining({ data: expect.objectContaining({ coverUrl: null }) }))
        expect(state.auditLogCreate).toHaveBeenLastCalledWith({ data: expect.objectContaining({
          before: expect.objectContaining({ coverUrl }), after: expect.objectContaining({ coverUrl: null }),
        }) })
      } finally {
        vi.unstubAllEnvs()
      }
    })
  })
})
