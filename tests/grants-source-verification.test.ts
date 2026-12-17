import { describe, expect, it, vi } from 'vitest'
import { grantInferenceEvidence, type SubmittedGrantSource } from '@/app/(site)/grants/_lib/ai-evidence'
import { publicPageAddress, publicPageHost } from '@/app/(site)/grants/_lib/jobs/public-page-check'
import { grantVerificationTargets, verifyGrantSources } from '@/app/(site)/grants/_lib/jobs/source-verification'

const now = new Date('2026-12-17T10:42:00.000Z')
const submission = {
  status: 'SUBMITTED',
  submittedAt: now,
  answers: { demoUrl: 'https://project.example/demo?token=sensitive#section', xContact: '@privateAccount' },
  projectVersion: {
    sealedAt: now, maturity: 'prototype', deployedAddresses: [],
    websiteUrl: 'https://project.example/',
    socials: [{ url: 'https://twitter.com/project/status/12345?share=sensitive' }],
  },
  milestones: [],
} satisfies SubmittedGrantSource

describe('Grants external verification', () => {
  it('uses only sealed project targets and strips query strings', () => {
    expect(grantVerificationTargets(submission)).toEqual([
      { source: 'website', href: 'https://project.example/' },
      { source: 'demo', href: 'https://project.example/demo' },
      { source: 'x_post', href: 'https://x.com/project/status/12345' },
    ])
    expect(grantVerificationTargets({ ...submission, status: 'DRAFT' })).toEqual([])
    expect(grantVerificationTargets({ ...submission, projectVersion: { ...submission.projectVersion, sealedAt: null } })).toEqual([])
    expect(grantVerificationTargets({ ...submission, projectVersion: { ...submission.projectVersion, socials: [{ url: 'https://x.com.evil.example/project' }] } })).not.toEqual(expect.arrayContaining([expect.objectContaining({ source: 'x_account' })]))
    expect(grantVerificationTargets({ ...submission, projectVersion: { ...submission.projectVersion, socials: [] } })).toHaveLength(2)
  })

  it('rejects private and mixed DNS results and non-public HTTPS targets', () => {
    for (const address of ['127.0.0.1', '10.0.0.1', '169.254.169.254', '100.64.0.1', '192.168.3.4', '::ffff:127.0.0.1']) {
      expect(publicPageAddress(['8.8.8.8', address])).toBeNull()
    }
    expect(publicPageAddress(['8.8.8.8'])).toBe('8.8.8.8')
    for (const href of ['http://public.org/', 'https://user:pass@public.org/', 'https://public.org:3000/', 'https://127.0.0.1/', 'https://service.internal/']) {
      expect(publicPageHost(new URL(href))).toBe(false)
    }
  })

  it('uses a bounded X lookup and projects only closed-vocabulary facts', async () => {
    const fetchX = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ data: { id: '12345', text: 'private raw external text' } }))
    const pageCheck = vi.fn(async () => 'page_responded' as const)
    const findings = await verifyGrantSources(submission, { xToken: 'fixture-secret', fetchX, pageCheck })
    expect(fetchX).toHaveBeenCalledExactlyOnceWith('https://api.x.com/2/tweets/12345', expect.objectContaining({
      redirect: 'error', headers: { authorization: 'Bearer fixture-secret', accept: 'application/json' },
    }))
    expect(pageCheck).toHaveBeenCalledTimes(2)
    expect(findings.map(({ outcome }) => outcome)).toEqual(['page_responded', 'page_responded', 'post_found'])
    const outbound = JSON.stringify(grantInferenceEvidence(submission, findings))
    expect(outbound).toContain('Project X post check: Public post found.')
    expect(outbound).not.toMatch(/project\.example|12345|sensitive|private|fixture-secret|https:/)
  })

  it('distinguishes an unavailable check from a confirmed missing public demo', async () => {
    const input = { ...submission, answers: { ...submission.answers, demoUrl: 'https://project.example/demo' } }
    const fetchX = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 429 }))
    const pageCheck = vi.fn().mockResolvedValueOnce('page_responded').mockResolvedValueOnce('missing')
    const findings = await verifyGrantSources(input, { xToken: 'fixture', fetchX, pageCheck })
    expect(findings.map(({ outcome }) => outcome)).toEqual(['page_responded', 'missing', 'unavailable'])
    expect(grantInferenceEvidence(input, findings).some(item => item.kind === 'demo')).toBe(false)
    expect(grantInferenceEvidence(input, findings.map(finding => ({ ...finding, outcome: 'unavailable' }))).some(item => item.kind === 'demo')).toBe(true)
    const withoutKey = await verifyGrantSources(input, { xToken: '', fetchX, pageCheck: async () => 'unavailable' })
    expect(withoutKey.at(-1)?.outcome).toBe('credential_required')
    expect(fetchX).toHaveBeenCalledTimes(1)
  })
})

describe('Project claim checks', () => {
  const address = '0x0000000000000000000000000000000000001234'
  const other = '0x0000000000000000000000000000000000005678'
  const explorer = `https://snowtrace.io/address/${address}`
  const expectedWord = `0x${'0'.repeat(64)}`
  const input = {
    ...submission,
    projectVersion: {
      ...submission.projectVersion, websiteUrl: null, socials: [],
      githubRepos: ['https://github.com/project/sdk', 'https://github.com.example.com/project/sdk'],
      deployedAddresses: [{ network: 'c-chain', address }],
    },
  }
  const document = (text: string) => Response.json({
    sha: 'a'.repeat(40), encoding: 'base64', content: Buffer.from(text).toString('base64'),
  })
  const rpcResponse = (result: string) => Response.json({ jsonrpc: '2.0', id: 1, result })

  it('pins contract evidence and the read-only probe to the same block and counts only direct successful callers', async () => {
    const { verifyProjectClaims } = await import('@/app/(site)/grants/_lib/jobs/project-claims')
    const fetchService = vi.fn<typeof fetch>(async (url, init) => {
      expect(init?.redirect).toBe('error')
      const href = String(url)
      if (href.endsWith('/readme')) return document(`[Contract](${explorer})`)
      if (href.endsWith('/releases/latest')) return Response.json({ published_at: now.toISOString(), draft: false })
      if (href.endsWith('/team1-grant-check.json')) {
        return document(JSON.stringify({ network: 'c-chain', address, calldata: '0x12345678', expectedWord }))
      }
      if (href.includes('/transactions:listNative?')) {
        expect(href).toContain('endBlock=17')
        const tx = (from: string, to: string, txStatus: string) => ({ from: { address: from }, to: { address: to }, txStatus })
        return Response.json({ transactions: [tx(other, address, '1'), tx(other, address, '1'), tx(address, other, '1'), tx(address, address, '0')] })
      }
      expect(href).toBe('https://api.avax.network/ext/bc/C/rpc')
      const { method, params } = JSON.parse(String(init?.body))
      if (method === 'eth_blockNumber') return rpcResponse('0x10')
      if (method === 'eth_getCode') {
        expect(params).toEqual([address, '0x10'])
        return rpcResponse('0x6000')
      }
      expect(method).toBe('eth_call')
      expect(params).toEqual([{ to: address, data: '0x12345678', gas: '0x186a0' }, '0x10'])
      return rpcResponse(expectedWord)
    })
    expect(await verifyProjectClaims(input, fetchService)).toMatchObject([
      { source: 'github', release: true },
      { outcome: 'contract_present', block: '0x10' },
      { outcome: 'activity_sample', sample: { transactions: 4, distinctCallers: 1 } },
      { outcome: 'probe_passed', block: '0x10' },
    ])
    expect(fetchService).toHaveBeenCalledTimes(7)
  })

  it('distinguishes unlinked code, absent code, and failed RPC reads', async () => {
    const { verifyProjectClaims } = await import('@/app/(site)/grants/_lib/jobs/project-claims')
    for (const [result, outcome] of [['0x6000', 'contract_unlinked'], ['0x', 'contract_absent'], [null, 'unavailable']] as const) {
      const fetchService = vi.fn<typeof fetch>(async (url, init) => {
        if (String(url).endsWith('/readme')) return document(`[Different network](https://testnet.snowtrace.io/address/${address})`)
        if (!init?.body) return new Response(null, { status: 404 })
        const { method } = JSON.parse(String(init.body))
        if (method === 'eth_blockNumber') return rpcResponse('0x10')
        return result ? rpcResponse(result) : Response.json({ jsonrpc: '2.0', id: 1, error: 'unavailable' })
      })
      expect(await verifyProjectClaims(input, fetchService)).toMatchObject([
        { source: 'github' }, { source: 'c-chain', outcome },
      ])
    }
  })
})
