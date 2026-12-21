import { beforeEach, expect, it, vi } from 'vitest'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'

const mocks = vi.hoisted(() => ({
  user: { id: 'winner', isSuperAdmin: false, permissions: new Set<string>() },
  tx: vi.fn(), lock: vi.fn(), find: vi.fn(), update: vi.fn(), audit: vi.fn(), securityEvent: vi.fn(), requireFlag: vi.fn(),
}))
vi.mock('server-only', () => ({}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/headers', () => ({ headers: async () => new Headers() }))
vi.mock('@/lib/session', () => ({ getCurrentUser: async () => mocks.user }))
vi.mock('@/lib/security-events', () => ({ securityEvent: mocks.securityEvent }))
vi.mock('@/lib/db', () => ({ prisma: { $transaction: mocks.tx } }))
vi.mock('@/lib/audit', () => ({ recordAudit: mocks.audit }))
vi.mock('@/lib/flag-store', () => ({ requireFlag: mocks.requireFlag }))

import { beginEarnPayoutWallet, requestEarnPayoutWallet, verifyEarnPayoutWallet } from '@/app/(site)/earn/_lib/payout-actions'

const bountyId = 'c0c5d333-343f-43dd-83ed-9b905bcca1f2'
const submissionId = 'adc0e57f-a4ed-4286-bd36-1b616343fc14'
const id = 'a0ee2f72-ef40-4b6c-9a14-67bd1921f7e3'
const wallet = privateKeyToAccount(generatePrivateKey())
const otherWallet = privateKeyToAccount(generatePrivateKey())
const ref = { bountyId, submissionId }

function awardFixture(requested = true) {
  return {
    id, submissionId, submission: { contributorId: 'winner' }, rewardedAt: null,
    payoutWalletRequestedAt: requested ? new Date() : null,
    payoutWalletVerifiedAt: null, payoutWalletAddress: null, payoutWalletNonce: null,
    payoutWalletChallengeAt: null as Date | null, payoutWalletChallengeAddress: null,
  }
}
let award: ReturnType<typeof awardFixture>

beforeEach(() => {
  vi.resetAllMocks()
  mocks.user = { id: 'winner', isSuperAdmin: false, permissions: new Set() }
  award = awardFixture()
  mocks.find.mockImplementation(async () => award)
  mocks.update.mockImplementation(async ({ data }) => Object.assign(award, data))
  mocks.tx.mockImplementation(async (fn) => fn({ $queryRaw: mocks.lock, earnAward: { findFirst: mocks.find, update: mocks.update } }))
})

it('allows just Earn publishers to request verification after announcement', async () => {
  award = awardFixture(false)
  expect(await requestEarnPayoutWallet({ bountyId, id })).toEqual({ ok: false, error: 'Forbidden' })
  expect(mocks.tx).not.toHaveBeenCalled()
  mocks.user.permissions.add('earn.publish')
  expect(await requestEarnPayoutWallet({ bountyId, id })).toEqual({ ok: true, data: { id } })
  expect(mocks.find.mock.calls[0][0].where.bounty).toEqual({ publishedAt: { not: null }, resultsAnnouncedAt: { not: null }, cancelledAt: null })
  expect(mocks.lock).toHaveBeenCalledBefore(mocks.find)
  expect(await requestEarnPayoutWallet({ bountyId, id })).toMatchObject({ ok: false })
  expect(mocks.update).toHaveBeenCalledOnce()
})

it('logs cross-owner denial and does not issue a challenge before request', async () => {
  mocks.user.id = 'other-user'
  expect(await beginEarnPayoutWallet({ ...ref, address: wallet.address })).toEqual({ ok: false, error: 'This award is unavailable.' })
  expect(mocks.securityEvent).toHaveBeenCalledWith('action.forbidden', expect.objectContaining({ userId: 'other-user' }))
  mocks.user.id = 'winner'
  award = awardFixture(false)
  expect(await beginEarnPayoutWallet({ ...ref, address: wallet.address })).toMatchObject({ ok: false })
  expect(mocks.update).not.toHaveBeenCalled()
})

it('verifies a real personal signature, drops proof material, rejects replay and does not log the address', async () => {
  const challenge = await beginEarnPayoutWallet({ ...ref, address: wallet.address })
  if (!challenge.ok) throw new Error(challenge.error)
  const { message } = challenge.data
  expect(message).toContain(id)
  expect(message).toContain('Avalanche C-Chain (43114)')
  const signature = await wallet.signMessage({ message })
  expect(await verifyEarnPayoutWallet({ ...ref, signature })).toEqual({ ok: true, data: { address: wallet.address } })
  expect(award).toMatchObject({
    payoutWalletAddress: wallet.address, payoutWalletVerifiedAt: expect.any(Date), payoutWalletNonce: null,
    payoutWalletChallengeAt: null, payoutWalletChallengeAddress: null,
  })
  expect(await verifyEarnPayoutWallet({ ...ref, signature })).toMatchObject({ ok: false })
  expect(await beginEarnPayoutWallet({ ...ref, address: otherWallet.address })).toMatchObject({ ok: false })
  expect(mocks.audit.mock.calls[0][0].after).toEqual({ verified: true, chainId: 43114 })
})

it('rejects a wrong signer, an earlier challenge and expired proof', async () => {
  const first = await beginEarnPayoutWallet({ ...ref, address: wallet.address })
  const current = await beginEarnPayoutWallet({ ...ref, address: wallet.address })
  if (!first.ok || !current.ok) throw new Error('No challenge')
  const old = await wallet.signMessage({ message: first.data.message })
  const wrong = await otherWallet.signMessage({ message: current.data.message })
  expect(await verifyEarnPayoutWallet({ ...ref, signature: old })).toMatchObject({ ok: false, error: expect.stringContaining('does not match') })
  expect(await verifyEarnPayoutWallet({ ...ref, signature: wrong })).toMatchObject({ ok: false, error: expect.stringContaining('does not match') })
  award.payoutWalletChallengeAt = new Date(Date.now() - 301_000)
  const signature = await wallet.signMessage({ message: current.data.message })
  expect(await verifyEarnPayoutWallet({ ...ref, signature })).toMatchObject({ ok: false, error: expect.stringContaining('expired') })
  expect(mocks.audit).not.toHaveBeenCalled()
})
