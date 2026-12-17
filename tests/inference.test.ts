import { once } from 'node:events'
import { createServer } from 'node:http'
import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { configuredZdrRoute, createChatCompletionsProvider, inferenceConfig, inferenceConfigurationStatus } from '@/lib/inference'
import { assessGrantProject, grantReviewAdvice, shouldSuggestGrant } from '@/app/(site)/grants/_lib/ai-assessment'
import { grantInferenceEvidence } from '@/app/(site)/grants/_lib/ai-evidence'

const env = { AI_API_BASE_URL: 'https://xavainf.com/v1/', AI_API_KEY: 'fixture-key', AI_MODEL: 'provider/model' }
const route = { baseUrl: env.AI_API_BASE_URL, model: env.AI_MODEL, mode: 'provider-enforced', expiresAt: '2099-01-01T00:00:00Z' }
const request = {
  schemaName: 'example',
  schema: z.strictObject({ result: z.string() }),
  messages: [{ role: 'user' as const, content: 'Fixture only' }],
}

function reply(value: unknown, finishReason = 'stop') {
  return Response.json({
    model: 'resolved/model',
    choices: [{ finish_reason: finishReason, message: { content: JSON.stringify(value) } }],
    usage: { prompt_tokens: 20, completion_tokens: 10 },
  })
}

function provider(fetcher: typeof fetch) {
  const config = inferenceConfig({ ...env, AI_ZDR_ROUTE: JSON.stringify(route) })
  if (!config) throw new Error('Expected fixture config')
  return createChatCompletionsProvider(config, fetcher)
}

describe('inference provider', () => {
  it('blocks sensitive requests before fetch when approval is absent or expired', async () => {
    const fetcher = vi.fn<typeof fetch>()
    for (const settings of [env, { ...env, AI_ZDR_ROUTE: JSON.stringify({ ...route, expiresAt: '2000-01-01T00:00:00Z' }) }]) {
      await expect(createChatCompletionsProvider(inferenceConfig(settings)!, fetcher).generateStructured({
        ...request, retention: 'zero',
      })).rejects.toMatchObject({ code: 'zdr_required', retryable: false })
    }
    expect(fetcher).not.toHaveBeenCalled()
    const settings = { ...env, AI_ZDR_ROUTE: JSON.stringify(route) }
    expect(configuredZdrRoute({ ...settings, AI_MODEL: 'new/model' })).toBe(null)
    expect(configuredZdrRoute({ ...settings, AI_API_BASE_URL: 'https://xavainf.com/other' })).toBe(null)
    expect(configuredZdrRoute({ ...settings, AI_ZDR_ROUTE: '{invalid' })).toBe(null)
    expect(configuredZdrRoute({ ...settings, AI_API_KEY: 'rotated' })?.fingerprint)
      .not.toBe(configuredZdrRoute(settings)?.fingerprint)
  })

  it('enforces explicit OpenRouter ZDR on the request and does not retry an open route', async () => {
    const baseUrl = 'https://openrouter.ai/api/v1'
    const settings = { ...env, AI_API_BASE_URL: baseUrl, AI_ZDR_ROUTE: JSON.stringify({ ...route, baseUrl, mode: 'openrouter' }) }
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 503 }))
    await expect(createChatCompletionsProvider(inferenceConfig(settings)!, fetcher).generateStructured({
      ...request, retention: 'zero',
    })).rejects.toMatchObject({ code: 'provider_unavailable' })
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body)).provider).toEqual({
      zdr: true, data_collection: 'deny', require_parameters: true, allow_fallbacks: false,
    })
    expect(configuredZdrRoute({ ...settings, AI_ZDR_ROUTE: JSON.stringify({ ...route, baseUrl }) })).toBe(null)
  })

  it('distinguishes absent and invalid config and never exposes keys or endpoint paths', () => {
    expect(inferenceConfigurationStatus({})).toEqual({ state: 'unconfigured' })
    expect(inferenceConfigurationStatus({ ...env, AI_API_BASE_URL: 'https://secret@example.test' })).toEqual({ state: 'invalid' })
    expect(inferenceConfigurationStatus({ ...env, AI_API_BASE_URL: 'https://router.example/private-path/v1' })).toEqual({
      state: 'configured', origin: 'https://router.example', model: 'provider/model', keySet: true,
    })
    expect(inferenceConfigurationStatus({ AI_API_BASE_URL: 'http://127.0.0.1:8000/v1', AI_MODEL: 'local' })).toEqual({
      state: 'configured', origin: 'http://127.0.0.1:8000', model: 'local', keySet: false,
    })
  })

  it('uses the configured endpoint, model, key and schema for XAVA or a router', async () => {
    for (const base of ['https://xavainf.com/v1', 'https://router.example/api/v1', 'https://api.openai.com/v1']) {
      const config = inferenceConfig({ ...env, AI_API_BASE_URL: base })!
      const fetcher = vi.fn<typeof fetch>().mockResolvedValue(reply({ result: 'ok' }))
      await expect(createChatCompletionsProvider(config, fetcher).generateStructured(request)).resolves.toEqual({
        data: { result: 'ok' }, model: 'resolved/model', usage: { inputTokens: 20, outputTokens: 10 },
      })
      const [url, init] = fetcher.mock.calls[0]!
      expect(String(url)).toBe(`${base}/chat/completions`)
      expect(init).toMatchObject({ method: 'POST', redirect: 'error', headers: { Authorization: 'Bearer fixture-key' } })
      expect(JSON.parse(String(init?.body))).toMatchObject({
        model: 'provider/model', messages: request.messages,
        response_format: { type: 'json_schema', json_schema: { name: 'example', strict: true } },
      })
    }
  })

  it('leaves inference disabled if unconfigured and supports keyless local endpoints', async () => {
    expect(inferenceConfig({ AI_API_BASE_URL: '', AI_MODEL: '', AI_API_KEY: '' })).toBeNull()
    expect(() => inferenceConfig({ ...env, AI_API_KEY: '' })).toThrow('AI_API_KEY')
    expect(() => inferenceConfig({ ...env, AI_API_BASE_URL: 'http://example.test/v1' })).toThrow('AI_API_BASE_URL')
    expect(() => inferenceConfig({ ...env, AI_API_BASE_URL: 'https://example.test/v1?secret=yes' })).toThrow('AI_API_BASE_URL')
    const config = inferenceConfig({ AI_API_BASE_URL: 'http://127.0.0.1:8000/v1', AI_MODEL: 'local' })!
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(reply({ result: 'ok' }))
    await createChatCompletionsProvider(config, fetcher).generateStructured(request)
    expect(new Headers(fetcher.mock.calls[0]?.[1]?.headers).has('Authorization')).toBe(false)
  })

  it('rejects invalid schema output, truncation and refusals', async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(reply({ result: 3 }))
      .mockResolvedValueOnce(reply({ result: 'ok' }, 'length'))
      .mockResolvedValueOnce(Response.json({ choices: [{ finish_reason: 'stop', message: { content: '{"result":"ok"}', refusal: 'refused' } }] }))
    const client = provider(fetcher)
    for (let attempt = 0; attempt < 3; attempt++) {
      await expect(client.generateStructured(request)).rejects.toMatchObject({ code: 'invalid_output', retryable: false })
    }
  })

  it('classifies retryable errors without exposing response bodies', async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('private response', { status: 429 }))
      .mockResolvedValueOnce(new Response('private response', { status: 401 }))
      .mockRejectedValueOnce(new Error('private request details'))
    const client = provider(fetcher)
    await expect(client.generateStructured(request)).rejects.toMatchObject({ code: 'provider_unavailable', retryable: true })
    await expect(client.generateStructured(request)).rejects.toMatchObject({ code: 'request_rejected', retryable: false })
    await expect(client.generateStructured(request)).rejects.toMatchObject({ message: 'Inference provider is unavailable', retryable: true })
  })

  it('can send a fixture assessment over HTTP to a keyless local provider', async () => {
    const handler = vi.fn()
    const server = createServer((incoming, outgoing) => {
      incoming.setEncoding('utf8')
      let payload = ''
      incoming.on('data', (chunk: string) => { payload += chunk })
      incoming.on('end', () => {
        handler(incoming.method, incoming.url, incoming.headers.authorization, JSON.parse(payload))
        outgoing.setHeader('content-type', 'application/json')
        outgoing.end(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: '{"result":"ok"}' } }] }))
      })
    })
    server.listen(0, '127.0.0.1')
    try {
      await once(server, 'listening')
      const address = server.address()
      if (!address || typeof address === 'string') throw new Error('Expected an isolated fixture port')
      const config = inferenceConfig({ AI_API_BASE_URL: `http://127.0.0.1:${address.port}/v1`, AI_MODEL: 'local' })!
      await expect(createChatCompletionsProvider(config).generateStructured(request)).resolves.toEqual({ data: { result: 'ok' }, model: 'local' })
      expect(handler).toHaveBeenCalledWith('POST', '/v1/chat/completions', undefined, expect.objectContaining({ model: 'local' }))
    } finally {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
    }
  })
})

const unclear = { rating: 'unclear' as const, evidenceIds: [], explanation: 'Missing evidence.' }
const credible = { rating: 'credible' as const, evidenceIds: [1], explanation: 'The application reports Avalanche testnet use.' }
const strong = { ...credible, rating: 'strong' as const }
const assessment = { avalancheFit: credible, impact: unclear, progress: unclear, delivery: unclear }
const verifiedContract = {
  source: 'fuji', href: 'https://testnet.snowtrace.io/address/0x0000000000000000000000000000000000001234',
  outcome: 'contract_present', checkedAt: '2026-12-17T00:00:00.000Z',
} as const
const privateValue = 'PII-fixture-person@example.test'
const submission = {
  status: 'SUBMITTED',
  submittedAt: new Date('2026-12-01T10:00:00Z'),
  id: privateValue,
  applicantId: privateValue,
  answers: {
    demoUrl: `https://example.test/${privateValue}`,
    fundingUse: privateValue,
    fit: privateValue,
    xContact: privateValue,
    telegram: privateValue,
    requestedAmount: '4297.31',
  },
  projectVersion: {
    sealedAt: new Date('2026-12-01T10:00:00Z'),
    id: privateValue,
    name: privateValue,
    fullDescription: privateValue,
    maturity: 'prototype',
    deployedAddresses: [
      { network: 'fuji', address: privateValue, tag: privateValue },
      { network: 'fuji', address: privateValue },
      { network: privateValue, address: privateValue },
    ],
  },
  milestones: [{ title: privateValue, deliverable: privateValue, targetDate: '2027-01-03' }],
}

describe('Mini Grants rubric', () => {
  it.each([
    ['We do not build smart contracts.', undefined],
    ['We do not yet use transaction signing.', undefined],
    ['No support for validator monitoring or transaction signing.', undefined],
    ['Smart contracts are not used in this project.', undefined],
    ['We don’t build smart contracts, but we use cross-chain messaging.', 'cross-chain messaging'],
    ['We do not build smart contracts. We do deploy smart contracts now.', 'smart contracts'],
    ['Smart contracts for developers who do not run their own nodes.', 'smart contracts'],
  ])('projects only affirmative integration mentions in %s', (fit, expected) => {
    const evidence = grantInferenceEvidence({ ...submission, answers: { ...submission.answers, fit } })
    expect(evidence.find(item => item.kind === 'integration')?.text)
      .toBe(expected ? `The fit answer mentions ${expected}.` : undefined)
  })

  it('sends numbered facts and only checks supported by those facts', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(reply(assessment))
    const result = await assessGrantProject(provider(fetcher), submission)
    expect(result).toMatchObject({ rubricVersion: 'mini-grants-v5', data: assessment })
    const body = String(fetcher.mock.calls[0]?.[1]?.body)
    expect(JSON.parse(JSON.parse(body).messages[1].content)).toEqual({
      evidence: [
        { id: 1, criterion: 'avalancheFit', text: 'The project reports a deployment on Fuji testnet.' },
        { id: 2, criterion: 'progress', text: 'The applicant selected Prototype as the project stage.' },
        { id: 3, criterion: 'progress', text: 'The applicant supplied a demo link. It has not been inspected.' },
        { id: 4, criterion: 'delivery', text: 'The request is in the over $2,500 to $5,000 funding band.' },
      ],
      checks: [],
    })
    expect(body).not.toContain(privateValue)
    expect(body).not.toContain('2027-01-03')
    expect(body).not.toContain('4297.31')
  })

  it('can make an evidence-backed suggestion without leaking raw fields or identifiable links', async () => {
    const candidate = {
      ...submission,
      answers: {
        ...submission.answers,
        fit: `Smart contracts and transaction simulation for wallet users with failed transactions. ${privateValue}`,
        fundingUse: `Build an API and a test suite. ${privateValue}`,
      },
      milestones: [{ title: privateValue, deliverable: `Ship automated tests. ${privateValue}`, targetDate: '2027-01-03' }],
    }
    const supported = {
      avalancheFit: { ...strong, evidenceIds: [9, 3] },
      impact: { ...credible, evidenceIds: [4, 5] },
      progress: { ...credible, evidenceIds: [2, 10] },
      delivery: { ...credible, evidenceIds: [7, 8] },
    }
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(reply(supported))
    const result = await assessGrantProject(provider(fetcher), candidate, [verifiedContract])
    expect(shouldSuggestGrant(result!.data)).toBe(true)
    const advice = (findings: Parameters<typeof grantReviewAdvice>[2]) => grantReviewAdvice(result!.data, result!.rubricVersion, findings).state
    expect(advice([verifiedContract])).toBe('suggested')
    expect(advice([])).toBe('manual')
    const mainnet = { ...verifiedContract, source: 'c-chain' } as const
    expect(advice([verifiedContract, { ...mainnet, outcome: 'unavailable' }])).toBe('manual')
    expect(advice([verifiedContract, { ...mainnet, outcome: 'contract_absent' }])).toBe('clarification')
    const body = String(fetcher.mock.calls[0]?.[1]?.body)
    expect(JSON.parse(JSON.parse(body).messages[1].content).checks).toEqual([
      { criterion: 'avalancheFit', rating: 'strong', evidenceIds: [9, 3] },
      { criterion: 'impact', rating: 'credible', evidenceIds: [4, 5] },
      { criterion: 'progress', rating: 'credible', evidenceIds: [2, 10] },
      { criterion: 'delivery', rating: 'credible', evidenceIds: [7, 8] },
    ])
    for (const raw of [privateValue, '2027-01-03', '4297.31', 'https://example.test', candidate.answers.fit, verifiedContract.href]) {
      expect(body).not.toContain(raw)
    }
    expect(body).toContain('transaction reliability')
    expect(body).toContain('It names a test or a reviewable artifact.')
  })

  it('skips drafts, unsealed projects and inputs without meaningful allowed facts', async () => {
    const fetcher = vi.fn<typeof fetch>()
    const client = provider(fetcher)
    const version = submission.projectVersion
    for (const candidate of [
      { ...submission, status: 'CHANGES_REQUESTED' },
      { ...submission, submittedAt: null },
      { ...submission, projectVersion: { ...version, sealedAt: null } },
      { ...submission, projectVersion: { ...version, maturity: privateValue, deployedAddresses: [{ network: privateValue, address: privateValue }] } },
    ]) {
      await expect(assessGrantProject(client, candidate)).resolves.toBeNull()
    }
    expect(fetcher).not.toHaveBeenCalled()
  })

  it('works with an adapter using its own protocol and validates the result in Grants', async () => {
    const generateStructured = vi.fn()
      .mockResolvedValueOnce({ data: assessment, model: 'local-fixture' })
      .mockResolvedValueOnce({ data: { fabricated: true }, model: 'local-fixture' })
    const client = { generateStructured }
    await expect(assessGrantProject(client, submission)).resolves.toMatchObject({ data: assessment, model: 'local-fixture' })
    expect(generateStructured).toHaveBeenCalledWith(expect.objectContaining({ retention: 'zero' }))
    await expect(assessGrantProject(client, submission)).rejects.toMatchObject({ code: 'invalid_output' })
  })

  it('rejects invented or unrelated references and unsupported positive ratings', async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(reply({ ...assessment, avalancheFit: { ...credible, evidenceIds: [99] } }))
      .mockResolvedValueOnce(reply({ ...assessment, avalancheFit: { ...credible, evidenceIds: [] } }))
      .mockResolvedValueOnce(reply({ ...assessment, impact: credible }))
      .mockResolvedValueOnce(reply({ ...assessment, avalancheFit: strong }))
    for (let attempt = 0; attempt < 4; attempt++) {
      await expect(assessGrantProject(provider(fetcher), submission)).rejects.toMatchObject({ code: 'invalid_output' })
    }
  })

  it('keeps delivery gaps visible without preventing a well-supported suggestion', () => {
    const supported = { avalancheFit: strong, impact: strong, progress: strong, delivery: unclear }
    expect(shouldSuggestGrant(supported)).toBe(true)
    expect(shouldSuggestGrant({ ...supported, progress: unclear })).toBe(false)
    expect(shouldSuggestGrant(assessment)).toBe(false)
  })
})

describe('worker connection state', () => {
  it('distinguishes a pending probe, a timed-out worker, and a finished probe', async () => {
    const { workerInferenceCheckState, workerInferenceCheckTimeoutMs } = await import('@/lib/inference-check')
    const requestedAt = new Date(0)
    expect(workerInferenceCheckState(null, requestedAt).state).toBe('idle')
    expect(workerInferenceCheckState({ requestedAt, status: 'running' }, requestedAt).state).toBe('pending')
    const later = new Date(workerInferenceCheckTimeoutMs)
    expect(workerInferenceCheckState({ requestedAt, status: 'running' }, later).state).toBe('failed')
    expect(workerInferenceCheckState({ requestedAt, status: 'passed' }, later).state).toBe('failed')
    expect(workerInferenceCheckState({ requestedAt, status: 'passed', zdrFingerprint: 'fixture' }, later).state).toBe('passed')
    expect(workerInferenceCheckState({ requestedAt, status: 'invalid_config' }, later).state).toBe('failed')
  })
})
