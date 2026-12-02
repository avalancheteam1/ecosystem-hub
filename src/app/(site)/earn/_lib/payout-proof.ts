import 'server-only'
import { getAddress, recoverMessageAddress, type Hex } from 'viem'

export const payoutChallengeLifetime = 5 * 60 * 1000

export function payoutChallengeMessage({ origin, awardId, address, nonce, issuedAt }: {
  origin: string; awardId: string; address: string; nonce: string; issuedAt: Date
}) {
  return [
    'team1 Ecosystem Hub: Verify your Earn payout wallet',
    '',
    'This signature proves that you control this address. It does not sign you in, authorize a payment, or send a transaction.',
    '',
    `Site: ${origin}`,
    `Award: ${awardId}`,
    'Network: Avalanche C-Chain (43114)',
    `Wallet: ${address}`,
    `Nonce: ${nonce}`,
    `Expires: ${new Date(issuedAt.getTime() + payoutChallengeLifetime).toISOString()}`,
  ].join('\n')
}

export async function matchesPayoutSignature(address: string, message: string, signature: Hex) {
  try {
    return await recoverMessageAddress({ message, signature }) === getAddress(address)
  } catch {
    return false
  }
}
