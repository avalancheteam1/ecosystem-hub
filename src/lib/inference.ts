import { URL } from 'node:url'
import { createHash } from 'node:crypto'
import { z } from 'zod'

const loopback = new Set(['localhost', '127.0.0.1', '[::1]'])
const baseUrlSchema = z.url().transform((value) => new URL(value)).refine((url) => (
  (url.protocol === 'https:' || (url.protocol === 'http:' && loopback.has(url.hostname))) &&
  !url.username && !url.password && !url.search && !url.hash
), 'must use HTTPS or local HTTP, without credentials, query, or fragment')

const zdrRouteSchema = z.strictObject({
  baseUrl: baseUrlSchema,
  model: z.string().min(1),
  mode: z.enum(['openrouter', 'provider-enforced']),
  expiresAt: z.iso.datetime(),
})

const envSchema = z.object({
  AI_API_BASE_URL: baseUrlSchema,
  AI_MODEL: z.string().min(1),
  AI_API_KEY: z.string().min(1).optional(),
  AI_ZDR_ROUTE: zdrRouteSchema.optional(),
}).superRefine(({ AI_API_BASE_URL, AI_API_KEY, AI_MODEL, AI_ZDR_ROUTE }, ctx) => {
  if (!AI_API_KEY && !loopback.has(AI_API_BASE_URL.hostname)) {
    ctx.addIssue({ code: 'custom', path: ['AI_API_KEY'], message: 'required for remote inference' })
  }
  if (AI_ZDR_ROUTE) {
    const normalize = (url: URL) => url.href.replace(/\/+$/, '')
    const isOpenRouter = AI_API_BASE_URL.hostname === 'openrouter.ai' || AI_API_BASE_URL.hostname === 'eu.openrouter.ai'
    if (normalize(AI_ZDR_ROUTE.baseUrl) !== normalize(AI_API_BASE_URL) || AI_ZDR_ROUTE.model !== AI_MODEL ||
      isOpenRouter !== (AI_ZDR_ROUTE.mode === 'openrouter')) {
      ctx.addIssue({ code: 'custom', path: ['AI_ZDR_ROUTE'], message: 'must match the configured endpoint, model, and retention mode' })
    }
  }
})

interface InferenceConfig {
  endpoint: URL
  model: string
  apiKey?: string
  zdr?: { mode: 'openrouter' | 'provider-enforced'; expiresAt: string }
}

function readInferenceEnv(env: Record<string, string | undefined>) {
  const rawRoute = env.AI_ZDR_ROUTE?.trim()
  let route: unknown
  try {
    route = rawRoute ? JSON.parse(rawRoute) : undefined
  } catch {
    route = rawRoute
  }
  const values = {
    AI_API_BASE_URL: env.AI_API_BASE_URL?.trim() || undefined,
    AI_MODEL: env.AI_MODEL?.trim() || undefined,
    AI_API_KEY: env.AI_API_KEY?.trim() || undefined,
    AI_ZDR_ROUTE: route,
  }
  return Object.values(values).some((value) => value !== undefined) ? envSchema.safeParse(values) : null
}

function formatEnvIssues(error: z.ZodError) {
  return error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`)
}

export function inferenceEnvProblems(env: Record<string, string | undefined>): string[] {
  const result = readInferenceEnv(env)
  return result && !result.success ? formatEnvIssues(result.error) : []
}

/** Safe for the admin UI. Endpoint paths and credentials stay on the server. */
export function inferenceConfigurationStatus(env: Record<string, string | undefined>) {
  const result = readInferenceEnv(env)
  if (!result) return { state: 'unconfigured' } as const
  if (!result.success) return { state: 'invalid' } as const
  return {
    state: 'configured',
    origin: result.data.AI_API_BASE_URL.origin,
    model: result.data.AI_MODEL,
    keySet: Boolean(result.data.AI_API_KEY),
  } as const
}

/** Read only server/worker configuration. An entirely empty configuration disables inference. */
export function inferenceConfig(env: Record<string, string | undefined>): InferenceConfig | null {
  const result = readInferenceEnv(env)
  if (!result) return null
  if (!result.success) {
    throw new Error(formatEnvIssues(result.error).join(', '))
  }
  const { AI_API_BASE_URL: endpoint, AI_API_KEY: apiKey, AI_MODEL: model, AI_ZDR_ROUTE: route } = result.data
  endpoint.pathname = `${endpoint.pathname.replace(/\/+$/, '')}/chat/completions`
  return { endpoint, model, apiKey, zdr: route && { mode: route.mode, expiresAt: route.expiresAt } }
}

/** Match the successful worker test to the exact route, approval window and deployment key. */
export function inferenceZdrFingerprint(config: InferenceConfig | null, now = new Date()) {
  if (!config?.zdr || Date.parse(config.zdr.expiresAt) <= now.valueOf()) return null
  return createHash('sha256').update(JSON.stringify([
    config.endpoint.href, config.model, config.zdr.mode, config.zdr.expiresAt, config.apiKey,
  ])).digest('hex')
}

export function configuredZdrRoute(env: Record<string, string | undefined>) {
  try {
    const config = inferenceConfig(env)
    if (!config) return null
    const fingerprint = inferenceZdrFingerprint(config)
    return fingerprint ? { config, fingerprint } : null
  } catch {
    return null
  }
}

interface StructuredRequest<S extends z.ZodType> {
  retention?: 'zero'
  schemaName: string
  schema: S
  messages: readonly { role: 'system' | 'user'; content: string }[]
}

interface StructuredResult<T> {
  data: T
  model: string
  usage?: { inputTokens: number; outputTokens: number }
}

/** Feature code supplies messages and a schema. Each adapter owns its protocol and credentials. */
export interface InferenceProvider {
  generateStructured<S extends z.ZodType>(request: StructuredRequest<S>): Promise<StructuredResult<z.output<S>>>
}

const errorMessages = {
  zdr_required: 'No approved zero data retention route is available',
  invalid_output: 'Inference provider returned an invalid result',
  provider_unavailable: 'Inference provider is unavailable',
  request_rejected: 'Inference provider rejected the request',
} as const

export class InferenceError extends Error {
  readonly retryable: boolean

  constructor(readonly code: keyof typeof errorMessages) {
    super(errorMessages[code])
    this.name = 'InferenceError'
    this.retryable = code === 'provider_unavailable'
  }
}

const completionSchema = z.object({
  model: z.string().min(1).optional(),
  choices: z.tuple([z.object({
    finish_reason: z.literal('stop'),
    message: z.object({ content: z.string(), refusal: z.nullish(z.literal('')) }),
  })]),
  usage: z.nullish(z.object({ prompt_tokens: z.number().int().nonnegative(), completion_tokens: z.number().int().nonnegative() })),
})

export function createChatCompletionsProvider(config: InferenceConfig, fetcher: typeof fetch = fetch): InferenceProvider {
  return {
    async generateStructured({ messages, schema, schemaName, retention }) {
      if (retention === 'zero' && !inferenceZdrFingerprint(config)) throw new InferenceError('zdr_required')
      const headers = { 'Content-Type': 'application/json', ...(config.apiKey && { Authorization: `Bearer ${config.apiKey}` }) }
      const signal = AbortSignal.timeout(30_000)
      const body = JSON.stringify({
        model: config.model,
        messages,
        ...(retention === 'zero' && config.zdr?.mode === 'openrouter' && {
          provider: { zdr: true, data_collection: 'deny', require_parameters: true, allow_fallbacks: false },
        }),
        response_format: {
          type: 'json_schema',
          json_schema: { name: schemaName, strict: true, schema: z.toJSONSchema(schema, { target: 'draft-7' }) },
        },
      })
      let response: Response
      try {
        response = await fetcher(config.endpoint, { method: 'POST', headers, body, signal, redirect: 'error', cache: 'no-store' })
      } catch {
        throw new InferenceError('provider_unavailable')
      }
      if (!response.ok) {
        await response.body?.cancel().catch(() => undefined)
        const transient = response.status === 408 || response.status === 429 || response.status >= 500
        throw new InferenceError(transient ? 'provider_unavailable' : 'request_rejected')
      }
      let value: unknown
      try {
        value = await response.json()
      } catch {
        throw new InferenceError(signal.aborted ? 'provider_unavailable' : 'invalid_output')
      }
      const completion = completionSchema.safeParse(value)
      if (!completion.success) throw new InferenceError('invalid_output')
      const { choices, model, usage } = completion.data
      let output: unknown
      try {
        output = JSON.parse(choices[0].message.content)
      } catch {
        throw new InferenceError('invalid_output')
      }
      const result = schema.safeParse(output)
      if (!result.success) throw new InferenceError('invalid_output')
      return {
        data: result.data,
        model: model ?? config.model,
        ...(usage && { usage: { inputTokens: usage.prompt_tokens, outputTokens: usage.completion_tokens } }),
      }
    },
  }
}
