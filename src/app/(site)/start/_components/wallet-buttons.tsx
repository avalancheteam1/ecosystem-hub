'use client'

import { Wallet } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import type { Network } from '../_lib/content'
import { walletChainParams } from '../_lib/rules'

// EIP-1193 wallet in the page (Core, MetaMask, Rabby, ...). Only the one method we call.
type Eip1193 = { request: (args: { method: string; params?: unknown }) => Promise<unknown> }
const wallet = () => (window as unknown as { ethereum?: Eip1193 }).ethereum

/** Switch to the network, adding it first if the wallet doesn't know it (EIP-3326 error 4902). */
async function ensureChain(eth: Eip1193, n: Network) {
  const params = walletChainParams(n)
  try {
    await eth.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: params.chainId }] })
  } catch (err) {
    if ((err as { code?: number }).code !== 4902) throw err
    await eth.request({ method: 'wallet_addEthereumChain', params: [params] })
  }
}

async function run(label: string, fn: (eth: Eip1193) => Promise<unknown>) {
  const eth = wallet()
  if (!eth) return toast.error('No browser wallet found. Install Core or MetaMask, or add the network by hand with the details below.')
  try {
    await fn(eth)
    toast.success(label)
  } catch (err) {
    // 4001 = the user closed the wallet prompt: nothing to report
    if ((err as { code?: number }).code !== 4001) toast.error('The wallet refused the request. Add the details by hand.')
  }
}

export function AddNetworkButton({ network, variant = 'outline', className }: { network: Network; variant?: 'default' | 'outline'; className?: string }) {
  return (
    <Button type="button" variant={variant} className={className} onClick={() => run(`${network.name} added to your wallet`, (eth) => ensureChain(eth, network))}>
      <Wallet aria-hidden /> Add {network.label} to wallet
    </Button>
  )
}

export function AddUsdcButton({ network, address }: { network: Network; address: string }) {
  return (
    <Button type="button" variant="outline" size="sm" className="h-11 sm:h-8" onClick={() => run(`USDC (${network.label}) added to your wallet`, async (eth) => {
      await ensureChain(eth, network)
      await eth.request({ method: 'wallet_watchAsset', params: { type: 'ERC20', options: { address, symbol: 'USDC', decimals: 6 } } })
    })}>
      <Wallet aria-hidden /> Add to wallet
    </Button>
  )
}
