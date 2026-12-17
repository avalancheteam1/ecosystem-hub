import { z } from 'zod'
import type { SubmittedGrantSource } from '../ai-evidence'
import type { GrantSourceFinding } from '../ai-source-findings'
import { grantExternalHref } from '../links'

const networks = {
  'c-chain': { rpc: 'https://api.avax.network/ext/bc/C/rpc', explorer: 'snowtrace.io' },
  fuji: { rpc: 'https://api.avax-test.network/ext/bc/C/rpc', explorer: 'testnet.snowtrace.io' },
} as const
const address = z.string().regex(/^0x[0-9a-f]{40}$/i).transform(value => value.toLowerCase())
const block = z.string().regex(/^0x[0-9a-f]{1,14}$/)
const deployment = z.object({ address, network: z.enum(['c-chain', 'fuji']) })
const readme = z.object({
  sha: z.string().regex(/^[0-9a-f]{40}$/),
  content: z.string().max(300_000),
  encoding: z.literal('base64'),
})
const probeSpec = deployment.extend({
  calldata: z.string().regex(/^0x[0-9a-f]{8}$/i),
  expectedWord: z.string().regex(/^0x[0-9a-f]{64}$/i),
}).strict()
type Probe = z.infer<typeof probeSpec>
const release = z.object({ published_at: z.iso.datetime(), draft: z.literal(false) })
const sampleResponse = z.object({
  transactions: z.array(z.object({
    from: z.object({ address }), to: z.object({ address }).nullish(), txStatus: z.string(),
  })).max(25),
})
type Deployment = z.infer<typeof deployment>

// Fixed service hosts, no redirects and a bounded response even when Content-Length is absent.
async function checkedJson(fetchService: typeof fetch, url: string, init?: RequestInit): Promise<unknown> {
  try {
    const response = await fetchService(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(4_000) })
    if (!response.ok || !response.body) {
      await response.body?.cancel()
      return null
    }
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let bytes = 0
    let body = ''
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        bytes += value.byteLength
        if (bytes > 512_000) {
          await reader.cancel()
          return null
        }
        body += decoder.decode(value, { stream: true })
      }
      return JSON.parse(body + decoder.decode())
    } finally {
      reader.releaseLock()
    }
  } catch {
    return null
  }
}

function githubRepository(value: string) {
  const href = grantExternalHref(value)
  if (!href) return null
  const url = new URL(href)
  if (url.hostname !== 'github.com' || url.port) return null
  const path = /^\/([a-z0-9-]{1,39})\/([a-z0-9_.-]{1,100})\/?$/i.exec(url.pathname)
  if (!path) return null
  const name = path[2].replace(/\.git$/i, '')
  if (!name || name === '.' || name === '..') return null
  return `${path[1]}/${name}`
}

async function githubCheck(repo: string, fetchService: typeof fetch, checkedAt: string) {
  const base = `https://api.github.com/repos/${repo}`
  const [document, latest, probeFile] = await Promise.all([
    checkedJson(fetchService, `${base}/readme`), checkedJson(fetchService, `${base}/releases/latest`),
    checkedJson(fetchService, `${base}/contents/.well-known/team1-grant-check.json`),
  ])
  const parsed = readme.safeParse(document).data
  const hasRelease = release.safeParse(latest).success
  const finding: GrantSourceFinding = {
    source: 'github', href: `https://github.com/${repo}`, checkedAt,
    outcome: parsed || hasRelease ? 'repository_read' : 'unavailable',
    ...(parsed && { blob: parsed.sha }), ...(hasRelease && { release: true }),
  }
  const file = readme.safeParse(probeFile).data
  let probe
  if (file && file.content.length <= 2048) {
    try {
      const spec = JSON.parse(Buffer.from(file.content, 'base64').toString('utf8'))
      const parsedProbe = probeSpec.safeParse(spec)
      if (parsedProbe.success) probe = { spec: parsedProbe.data, blob: file.sha }
    } catch {
      // Invalid optional project artifacts provide no evidence.
    }
  }
  return { finding, probe, content: parsed ? Buffer.from(parsed.content, 'base64').toString('utf8').toLowerCase() : '' }
}

async function rpc(fetchService: typeof fetch, network: Deployment['network'], method: string, params: unknown[]) {
  const document = await checkedJson(fetchService, networks[network].rpc, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  })
  return z.object({ jsonrpc: z.literal('2.0'), id: z.literal(1), result: z.string() }).safeParse(document).data?.result
}

async function contractCheck(
  target: Deployment, documents: readonly string[], height: string | undefined, fetchService: typeof fetch, checkedAt: string,
): Promise<GrantSourceFinding> {
  const host = networks[target.network].explorer
  const href = `https://${host}/address/${target.address}`
  // An exact network-specific explorer link establishes that the linked repo documents this address.
  const link = new RegExp(`https://${host.replaceAll('.', '\\.')}\\/address\\/${target.address}(?![a-z0-9/-])`)
  const linked = documents.some(body => link.test(body))
  const code = height && await rpc(fetchService, target.network, 'eth_getCode', [target.address, height])
  const outcome = code === '0x' ? 'contract_absent'
    : code && /^0x(?:[0-9a-f]{2})+$/i.test(code) ? (linked ? 'contract_present' : 'contract_unlinked')
      : 'unavailable'
  return { source: target.network, outcome, href, checkedAt, ...(height && { block: height }) }
}

async function contractProbe(
  spec: Probe, blob: string, contract: GrantSourceFinding, fetchService: typeof fetch, checkedAt: string,
): Promise<GrantSourceFinding> {
  const height = block.parse(contract.block)
  const result = await rpc(fetchService, spec.network, 'eth_call', [
    { to: spec.address, data: spec.calldata, gas: '0x186a0' }, height,
  ])
  const outcome = result === undefined ? 'unavailable'
    : result.toLowerCase() === spec.expectedWord.toLowerCase() ? 'probe_passed' : 'probe_mismatch'
  return { source: 'contract_probe', href: contract.href, outcome, checkedAt, block: height, blob }
}

async function activityCheck(contract: GrantSourceFinding, fetchService: typeof fetch, checkedAt: string): Promise<GrantSourceFinding> {
  const target = new URL(contract.href).pathname.split('/').at(-1)
  const height = block.parse(contract.block)
  const data = await checkedJson(fetchService,
    `https://data-api.avax.network/v1/chains/43114/addresses/${target}/transactions:listNative?pageSize=25&endBlock=${Number(height) + 1}`)
  const transactions = sampleResponse.safeParse(data).data?.transactions
  if (!transactions) return { source: 'activity', href: contract.href, outcome: 'unavailable', checkedAt }
  const callers = new Set(transactions.flatMap(tx =>
    tx.txStatus === '1' && tx.to?.address === target ? [tx.from.address] : []))
  return {
    source: 'activity', href: contract.href, outcome: 'activity_sample', checkedAt, block: height,
    sample: { transactions: transactions.length, distinctCallers: callers.size },
  }
}

export async function verifyProjectClaims(submission: SubmittedGrantSource, fetchService: typeof fetch): Promise<GrantSourceFinding[]> {
  const project = submission.projectVersion
  if (submission.status !== 'SUBMITTED' || !submission.submittedAt || !project?.sealedAt) return []
  const checkedAt = new Date().toISOString()
  const urls = z.array(z.string().max(2048)).max(10).safeParse(project.githubRepos).data ?? []
  const repos = [...new Set(urls.flatMap(url => githubRepository(url) ?? []).map(repo => repo.toLowerCase()))].slice(0, 2)
  const rows = z.array(z.unknown()).max(20).safeParse(project.deployedAddresses).data ?? []
  const targets = [...new Map(rows.flatMap(row => {
    const target = deployment.safeParse(row).data
    return target ? [[`${target.network}:${target.address}`, target] as const] : []
  })).values()]
  const boundedTargets = (['c-chain', 'fuji'] as const).flatMap(network =>
    targets.filter(target => target.network === network).slice(0, 2))
  const [repositories, heights] = await Promise.all([
    Promise.all(repos.map(repo => githubCheck(repo, fetchService, checkedAt))),
    Promise.all((['c-chain', 'fuji'] as const).map(async network => {
      const result = boundedTargets.some(target => target.network === network)
        ? await rpc(fetchService, network, 'eth_blockNumber', []) : undefined
      return [network, block.safeParse(result).data] as const
    })),
  ])
  const height = Object.fromEntries(heights)
  const contracts = await Promise.all(boundedTargets.map(target =>
    contractCheck(target, repositories.map(repo => repo.content), height[target.network], fetchService, checkedAt)))
  const mainnet = contracts.find(contract => contract.source === 'c-chain' && contract.outcome === 'contract_present')
  const probes = repositories.flatMap(repo => {
    if (!repo.probe) return []
    const { spec, blob } = repo.probe
    const href = `https://${networks[spec.network].explorer}/address/${spec.address}`
    const contract = contracts.find(row => row.href === href && row.outcome === 'contract_present')
    if (!contract || !repo.content.includes(href)) return []
    return [{ spec, blob, contract }]
  }).slice(0, 1)
  const [activity, probeFindings] = await Promise.all([
    mainnet ? activityCheck(mainnet, fetchService, checkedAt) : null,
    Promise.all(probes.map(({ spec, blob, contract }) => contractProbe(spec, blob, contract, fetchService, checkedAt))),
  ])
  return [...repositories.map(repo => repo.finding), ...contracts, ...(activity ? [activity] : []), ...probeFindings]
}
