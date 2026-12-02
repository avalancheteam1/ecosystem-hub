'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { beginEarnPayoutWallet, verifyEarnPayoutWallet } from '../_lib/payout-actions'

const avalancheChainId = `0x${(43114).toString(16)}`
const networkError = 'Switch your wallet to Avalanche C-Chain (chain ID 43114), then try again.'

type WalletProvider = {
  request(args: { method: string; params?: string[] }): Promise<unknown>
}

type Props = {
  bountyId: string
  submissionId: string
  payoutWalletRequestedAt: Date | null
  payoutWalletAddress: string | null
  payoutWalletVerifiedAt: Date | null
  rewardedAt: Date | null
}

export function PayoutWallet({ bountyId, submissionId, payoutWalletRequestedAt, payoutWalletAddress, payoutWalletVerifiedAt, rewardedAt }: Props) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [verifiedAddress, setVerifiedAddress] = useState<string | null>(null)
  if (!payoutWalletRequestedAt) return null

  const address = payoutWalletVerifiedAt ? payoutWalletAddress : verifiedAddress

  function verify() {
    start(async () => {
      const provider = (window as Window & { ethereum?: WalletProvider }).ethereum
      if (!provider?.request) {
        toast.error('Open this receipt in a browser with an Avalanche C-Chain wallet.')
        return
      }

      try {
        if (await provider.request({ method: 'eth_chainId' }) !== avalancheChainId) {
          toast.error(networkError)
          return
        }
        const accounts = await provider.request({ method: 'eth_requestAccounts' })
        const account: unknown = Array.isArray(accounts) ? accounts[0] : undefined
        if (typeof account !== 'string' || !/^0x[0-9a-f]{40}$/i.test(account)) {
          toast.error('Select an account in your wallet, then try again.')
          return
        }

        const challenge = await beginEarnPayoutWallet({ bountyId, submissionId, address: account })
        if (!challenge.ok) {
          toast.error(challenge.error)
          return
        }

        if (await provider.request({ method: 'eth_chainId' }) !== avalancheChainId) {
          toast.error(networkError)
          return
        }
        const bytes = new TextEncoder().encode(challenge.data.message)
        const message = `0x${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')}`
        const signature = await provider.request({ method: 'personal_sign', params: [message, account] })
        if (typeof signature !== 'string') {
          toast.error('Your wallet did not return a signature. Try again.')
          return
        }

        const result = await verifyEarnPayoutWallet({ bountyId, submissionId, signature })
        if (!result.ok) {
          toast.error(result.error)
          return
        }
        setVerifiedAddress(result.data.address)
        toast.success('Payout wallet verified.')
        router.refresh()
      } catch (error) {
        toast.error(error && typeof error === 'object' && 'code' in error && error.code === 4001
          ? 'You cancelled the wallet request. You can try again when ready.'
          : 'Could not verify your payout wallet. Check your connection and try again.')
      }
    })
  }

  return (
    <div className="mt-4 space-y-3 border-t border-line pt-4">
      <h3 className="text-fg-heading">Payout wallet</h3>
      {payoutWalletVerifiedAt || address ? (
        <>
          <p className="text-sm text-fg-muted">Verified for Avalanche C-Chain. This address cannot be changed here.</p>
          {address && <p className="wrap-anywhere font-mono text-sm">{address}</p>}
        </>
      ) : rewardedAt ? (
        <p className="text-sm text-fg-muted">Wallet verification is closed because the reward has already been recorded.</p>
      ) : (
        <>
          <p className="text-sm text-fg-muted">Select the account where you want to receive your reward and switch your wallet to Avalanche C-Chain. Sign a message to prove you control this address. This does not send a transaction or cost gas. Once verified, the address cannot be changed here.</p>
          <Button type="button" className="min-h-11" disabled={pending} onClick={verify}>
            {pending ? 'Verifying wallet…' : 'Connect and verify wallet'}
          </Button>
        </>
      )}
    </div>
  )
}
