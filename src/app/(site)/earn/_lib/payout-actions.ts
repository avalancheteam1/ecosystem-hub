'use server'

import { randomUUID } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import type { Prisma } from '@prisma/client'
import { getAddress, type Hex } from 'viem'
import { z } from 'zod'
import { action, ActionError, ForbiddenError } from '@/lib/action'
import { recordAudit } from '@/lib/audit'
import { prisma } from '@/lib/db'
import { requireFlag } from '@/lib/flag-store'
import { rateLimit } from '@/lib/rate-limit'
import { payoutChallengeLifetime, payoutChallengeMessage, matchesPayoutSignature } from './payout-proof'
import { bountyIdSchema } from './schemas'
import { lockBounty } from './write-lock'

const awardRef = z.strictObject({ bountyId: bountyIdSchema, submissionId: bountyIdSchema })
const announcedBounty = { publishedAt: { not: null }, resultsAnnouncedAt: { not: null }, cancelledAt: null } satisfies Prisma.EarnBountyWhereInput

function refreshWallet(bountyId: string, submissionId: string) {
  revalidatePath(`/earn/${bountyId}/receipts/${submissionId}`)
  revalidatePath(`/admin/earn/${bountyId}`)
}

function checkRate(userId: string) {
  if (!rateLimit(`earn:payout-wallet:${userId}`, { limit: 20, windowMs: 60_000 }).ok) throw new ActionError('Too many wallet verification attempts. Try again in a minute.')
}

async function payableAward(tx: Prisma.TransactionClient, bountyId: string, submissionId: string, userId: string) {
  await lockBounty(tx, bountyId)
  const award = await tx.earnAward.findFirst({
    where: { bountyId, submissionId, bounty: announcedBounty },
    select: {
      id: true, submission: { select: { contributorId: true } }, rewardedAt: true,
      payoutWalletRequestedAt: true, payoutWalletVerifiedAt: true, payoutWalletChallengeAt: true,
      payoutWalletNonce: true, payoutWalletChallengeAddress: true,
    },
  })
  if (!award || award.submission?.contributorId !== userId) throw new ForbiddenError('This award is unavailable.')
  if (!award.payoutWalletRequestedAt || award.rewardedAt || award.payoutWalletVerifiedAt) throw new ActionError('This award is not awaiting wallet verification.')
  return award
}

function challengeMessage(awardId: string, address: string, nonce: string, issuedAt: Date) {
  const origin = new URL(process.env.NEXT_PUBLIC_SITE_URL || 'https://hub.team1.network').origin
  return payoutChallengeMessage({ origin, awardId, address, nonce, issuedAt })
}

export const requestEarnPayoutWallet = action({
  permission: 'earn.publish',
  schema: z.strictObject({ bountyId: bountyIdSchema, id: bountyIdSchema }),
}, async ({ bountyId, id }, user) => {
  const submissionId = await prisma.$transaction(async (tx) => {
    await lockBounty(tx, bountyId)
    const award = await tx.earnAward.findFirst({
      where: { id, bountyId, bounty: announcedBounty },
      select: { submissionId: true, rewardedAt: true, payoutWalletRequestedAt: true },
    })
    if (!award?.submissionId) throw new ActionError('This award is unavailable for wallet verification.')
    if (award.rewardedAt || award.payoutWalletRequestedAt) throw new ActionError('Wallet verification was already requested or this reward has been recorded.')
    await tx.earnAward.update({ where: { id }, data: { payoutWalletRequestedAt: new Date() } })
    await recordAudit({ actorId: user.id, action: 'earn.payout.wallet.request', entityType: 'EarnAward', entityId: id, after: { requested: true } }, tx)
    return award.submissionId
  })
  refreshWallet(bountyId, submissionId)
  return { id }
})

export const beginEarnPayoutWallet = action({
  permission: 'user',
  schema: awardRef.extend({ address: z.string().regex(/^0x[0-9a-f]{40}$/i, 'Use an Avalanche C-Chain wallet address.').transform((value) => getAddress(value.toLowerCase())) }),
}, async ({ bountyId, submissionId, address }, user) => {
  await requireFlag('earn')
  checkRate(user.id)
  return prisma.$transaction(async (tx) => {
    const award = await payableAward(tx, bountyId, submissionId, user.id)
    const nonce = randomUUID()
    const issuedAt = new Date()
    await tx.earnAward.update({ where: { id: award.id }, data: {
      payoutWalletNonce: nonce, payoutWalletChallengeAt: issuedAt, payoutWalletChallengeAddress: address,
    } })
    return { message: challengeMessage(award.id, address, nonce, issuedAt) }
  })
})

export const verifyEarnPayoutWallet = action({
  permission: 'user',
  schema: awardRef.extend({ signature: z.string().regex(/^0x[0-9a-f]{130}$/i, 'The wallet returned an invalid signature.').transform((value) => value as Hex) }),
}, async ({ bountyId, submissionId, signature }, user) => {
  await requireFlag('earn')
  checkRate(user.id)
  const address = await prisma.$transaction(async (tx) => {
    const award = await payableAward(tx, bountyId, submissionId, user.id)
    const { payoutWalletChallengeAddress: address, payoutWalletNonce: nonce, payoutWalletChallengeAt: issuedAt } = award
    if (!address || !nonce || !issuedAt || issuedAt.getTime() + payoutChallengeLifetime <= Date.now()) {
      throw new ActionError('The wallet verification request expired. Connect your wallet and try again.')
    }
    if (!await matchesPayoutSignature(address, challengeMessage(award.id, address, nonce, issuedAt), signature)) {
      throw new ActionError('The signature does not match the selected wallet. Try again.')
    }
    await tx.earnAward.update({ where: { id: award.id }, data: {
      payoutWalletAddress: address, payoutWalletVerifiedAt: new Date(),
      payoutWalletNonce: null, payoutWalletChallengeAt: null, payoutWalletChallengeAddress: null,
    } })
    await recordAudit({ actorId: user.id, action: 'earn.payout.wallet.verify', entityType: 'EarnAward', entityId: award.id, after: { verified: true, chainId: 43114 } }, tx)
    return address
  })
  refreshWallet(bountyId, submissionId)
  return { address }
})
