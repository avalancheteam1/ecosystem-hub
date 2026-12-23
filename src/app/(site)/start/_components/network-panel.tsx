'use client'

import { useCallback, useEffect, useState } from 'react'
import { ArrowUpRight, ChevronDown, RefreshCw } from 'lucide-react'
import { CopyButton } from '@/components/copy-button'
import { Button } from '@/components/ui/button'
import { SegmentedControl } from '@/components/segmented-control'
import { cn } from '@/lib/utils'
import type { Network, Rpc } from '../_lib/content'
import { latencyTone, walletChainParams } from '../_lib/rules'
import { AvalancheLogo } from './avalanche-logo'
import { Copyable } from './copyable'
import { AddNetworkButton } from './wallet-buttons'

/** undefined = not checked yet (third-party RPCs wait for "Check status"). */
type Probe = { block: number; ms: number } | 'down' | 'checking' | undefined

/** Only Avalanche's own RPCs are checked on load; third-party hosts get the visitor's IP only when they press "Check status". */
const isOfficial = (r: Rpc) => /\.avax(-test)?\.network$/.test(new URL(r.http).hostname)

/** eth_blockNumber from the browser: block height + round trip. The hosts are allowed in connect-src (src/proxy.ts). */
async function probe(url: string): Promise<Exclude<Probe, 'checking' | undefined>> {
  const t = performance.now()
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_blockNumber', params: [] }), signal: AbortSignal.timeout(6000) })
    const { result } = (await res.json()) as { result?: string }
    return result ? { block: Number(result), ms: Math.round(performance.now() - t) } : 'down'
  } catch {
    return 'down'
  }
}

const TONE = { fast: 'bg-success', slow: 'bg-warning', down: 'bg-destructive' } as const
const num = new Intl.NumberFormat('en-US')
/** Official + PublicNode up front; the rest and the WebSockets fold away. */
const SHOWN = 2
const ext = { target: '_blank', rel: 'noopener noreferrer' } as const

function RpcRow({ rpc: r, probe: p }: { rpc: Rpc; probe: Probe }) {
  const done = p !== undefined && p !== 'checking'
  const tone = done ? latencyTone(p === 'down' ? null : p.ms) : null
  const dot = tone ? TONE[tone] : p === 'checking' ? 'animate-pulse bg-fg-faint' : 'bg-fg-faint/40'
  return (
    <li className="grid grid-cols-[1fr_auto] items-center gap-x-4 px-5 py-2.5 sm:grid-cols-[1fr_7rem_5rem_auto]">
      <div className="col-span-2 min-w-0 sm:col-span-1">
        <p className="text-xs text-fg-muted">{r.provider}</p>
        <Copyable value={r.http} label={`${r.provider} RPC`} />
      </div>
      <span className="font-mono text-xs text-fg-body tabular-nums sm:text-sm">{p === undefined ? 'not checked' : p === 'checking' ? 'checking…' : p === 'down' ? 'not reachable' : num.format(p.block)}</span>
      <span className="flex items-center justify-end gap-2 font-mono text-xs text-fg-body tabular-nums sm:text-sm">
        {done && p !== 'down' && `${p.ms} ms`}
        <span aria-hidden className={cn('size-2 rounded-full sm:hidden', dot)} />
      </span>
      <span aria-hidden className={cn('hidden size-2 rounded-full sm:block', dot)} />
    </li>
  )
}

/** One announcement per check for screen readers, instead of one per row. */
function summary(rpcs: Rpc[], probes: Record<string, Probe>) {
  if (rpcs.some((r) => probes[r.http] === 'checking')) return ''
  const checked = rpcs.filter((r) => probes[r.http] !== undefined)
  if (!checked.length) return ''
  const up = checked.filter((r) => probes[r.http] !== 'down').length
  return `${up} of ${checked.length} checked RPC endpoints reachable.`
}

/** Fuji / Mainnet switch: network card (add to wallet, latest block), RPCs with live status, explorers. */
export function NetworkPanel({ networks }: { networks: Network[] }) {
  const [id, setId] = useState(networks[0].id)
  const n = networks.find((x) => x.id === id) ?? networks[0]
  const testnet = n.id === 'fuji'

  // Avalanche's own RPC of both networks is probed on load, so switching shows a block number at once.
  const [probes, setProbes] = useState<Record<string, Probe>>({})
  const [busy, setBusy] = useState(false)
  const check = useCallback(async (rpcs: Rpc[]) => {
    setBusy(true)
    setProbes((prev) => ({ ...prev, ...Object.fromEntries(rpcs.map((r) => [r.http, 'checking' as const])) }))
    await Promise.all(rpcs.map(async (r) => {
      const p = await probe(r.http)
      setProbes((prev) => ({ ...prev, [r.http]: p }))
    }))
    setBusy(false)
  }, [])
  // eslint-disable-next-line react-hooks/set-state-in-effect -- probing external endpoints once on mount is the point
  useEffect(() => { void check(networks.flatMap((x) => x.rpcs).filter(isOfficial)) }, [check, networks])

  const blocks = n.rpcs.map((r) => probes[r.http]).flatMap((p) => (p && typeof p === 'object' ? [p.block] : []))
  const latest = blocks.length ? num.format(Math.max(...blocks)) : n.rpcs.some((r) => probes[r.http] === 'checking') ? '…' : 'n/a'
  const more = [...n.rpcs.slice(SHOWN).map((r) => r.provider), 'WebSockets']

  return (
    <div>
      <SegmentedControl label="Network" value={id} onChange={setId} options={networks.map((x) => ({ value: x.id, label: x.name }))} className="w-fit max-w-full" />

      <article className="relative mt-4 overflow-hidden rounded-xl border border-line bg-surface-2 px-5 py-8 text-center sm:px-8 sm:py-10">
        <div aria-hidden className="pointer-events-none absolute -bottom-40 left-1/2 h-72 w-[40rem] -translate-x-1/2 rounded-full bg-brand/10 blur-[100px]" />
        <div className="relative">
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
            <AvalancheLogo className="h-6 w-auto text-fg-heading sm:h-7" />
            <h3 className="text-2xl sm:text-3xl">{n.name}</h3>
            <span className={cn('meta rounded-full border px-2.5 py-0.5', testnet ? 'border-brand/50 text-brand' : 'border-line')}>{testnet ? 'Testnet' : 'Mainnet'}</span>
          </div>
          <p className="mt-2 text-sm text-fg-muted">{testnet ? 'Build and test here. Test AVAX is free.' : 'Ship here. Gas costs real AVAX.'}</p>

          <dl className="mx-auto mt-6 grid max-w-2xl grid-cols-2 border-y border-line sm:grid-cols-3">
            <div className="col-span-2 border-b border-line px-3 py-4 sm:col-span-1 sm:border-r sm:border-b-0">
              <dt className="meta">Chain ID</dt>
              <dd className="mt-1 flex items-center justify-center gap-1 font-mono text-lg text-fg-heading tabular-nums">
                {n.chainId} <span className="text-sm text-fg-muted">({walletChainParams(n).chainId})</span>
                <CopyButton value={String(n.chainId)} label={`Copy ${n.name} chain ID`} className="size-11 shrink-0 lg:size-8" />
              </dd>
            </div>
            <div className="border-r border-line px-3 py-4">
              <dt className="meta">Currency</dt>
              <dd className="mt-1 text-lg text-fg-heading">AVAX</dd>
            </div>
            <div className="px-3 py-4">
              <dt className="meta">Latest block</dt>
              <dd className="mt-1 font-mono text-lg text-fg-heading tabular-nums">{latest}</dd>
            </div>
          </dl>

          <div className="mt-6 flex justify-center">
            <AddNetworkButton network={n} variant="default" className="w-full sm:w-auto" />
          </div>
        </div>
      </article>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <div className="overflow-hidden rounded-xl border border-line bg-surface-2 lg:col-span-2">
          <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
            <h4 className="text-base">RPC endpoints</h4>
            <Button type="button" variant="outline" size="sm" className="h-11 lg:h-8" onClick={() => check(n.rpcs)} disabled={busy}>
              <RefreshCw className={cn(busy && 'animate-spin')} aria-hidden /> Check status
            </Button>
          </div>
          <div aria-hidden className="meta hidden grid-cols-[1fr_7rem_5rem_auto] gap-x-4 border-b border-line px-5 py-2 sm:grid">
            <span>RPC address</span><span>Block</span><span className="text-right">Latency</span><span className="w-2" />
          </div>
          <ul className="divide-y divide-line">
            {n.rpcs.slice(0, SHOWN).map((r) => <RpcRow key={r.http} rpc={r} probe={probes[r.http]} />)}
          </ul>
          <details className="group border-t border-line">
            <summary className="flex min-h-11 list-none items-center gap-1.5 px-5 text-sm text-fg-muted hover:text-fg-heading [&::-webkit-details-marker]:hidden">
              <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden /> More endpoints: {more.join(', ')}
            </summary>
            <ul className="divide-y divide-line border-t border-line">
              {n.rpcs.slice(SHOWN).map((r) => <RpcRow key={r.http} rpc={r} probe={probes[r.http]} />)}
              {n.rpcs.filter((r) => r.ws).map((r) => (
                <li key={r.ws} className="px-5 py-2.5">
                  <p className="text-xs text-fg-muted">{r.provider} WebSocket</p>
                  <Copyable value={r.ws!} label={`${r.provider} WebSocket`} />
                </li>
              ))}
            </ul>
          </details>
          <p className="sr-only" aria-live="polite">{busy ? '' : summary(n.rpcs, probes)}</p>
        </div>

        <div className="overflow-hidden rounded-xl border border-line bg-surface-2">
          <h4 className="border-b border-line px-5 py-3 text-base">Explorers</h4>
          <ul className="divide-y divide-line">
            {n.explorers.map((e) => (
              <li key={e.href}>
                <a href={e.href} {...ext} className="flex min-h-14 items-center justify-between gap-3 px-5 text-sm text-fg-body hover:text-fg-heading">
                  {e.label}
                  <span className="inline-flex items-center gap-1 text-fg-muted">{new URL(e.href).host} <ArrowUpRight className="size-3.5" aria-hidden /></span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  )
}
