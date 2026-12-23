// The pure helpers the browser needs (wallet buttons, RPC status), apart from content.ts so its Markdown and
// snippets stay out of the client bundle. Types only from content.ts: they are erased at build time.
import type { Network } from './content'

/** EIP-3085 params for wallet_addEthereumChain. Pure. */
export function walletChainParams(n: Network) {
  return {
    chainId: `0x${n.chainId.toString(16)}`,
    chainName: n.name,
    nativeCurrency: { name: 'Avalanche', symbol: 'AVAX', decimals: 18 },
    rpcUrls: [n.rpcs[0].http],
    blockExplorerUrls: [n.explorers[0].href],
  }
}

/** Status dot for a probed RPC: null = no answer. Pure. */
export function latencyTone(ms: number | null): 'fast' | 'slow' | 'down' {
  if (ms === null) return 'down'
  return ms < 800 ? 'fast' : 'slow'
}
