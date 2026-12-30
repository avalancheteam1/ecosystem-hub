import { z } from 'zod'
import { createChatCompletionsProvider, inferenceConfig, inferenceZdrFingerprint, InferenceError } from './inference'

export const workerInferenceCheckId = 'worker'
export const workerInferenceCheckTimeoutMs = 180_000

const schema = z.strictObject({ result: z.literal('hub-connection-test') })

export const inferenceCheckMessages = {
  passed: 'Structured output passed.',
  zdr_required: 'An approved, current zero data retention route is required.',
  unconfigured: 'Set the inference deployment variables before testing.',
  invalid_config: 'Fix the inference deployment settings before testing.',
  invalid_output: 'The model did not return the expected structured response. Check whether it supports JSON schema output.',
  provider_unavailable: 'The inference endpoint is temporarily unavailable. Try again shortly.',
  request_rejected: 'The endpoint rejected the test. Check the deployment URL, model, and API key.',
  unexpected_error: 'The connection test failed.',
} as const

export async function checkInferenceConnection(env: Record<string, string | undefined>, retention?: 'zero') {
  let config
  try {
    config = inferenceConfig(env)
  } catch {
    return 'invalid_config'
  }
  if (!config) return 'unconfigured'
  if (retention === 'zero' && !inferenceZdrFingerprint(config)) return 'zdr_required'

  try {
    await createChatCompletionsProvider(config).generateStructured({
      schemaName: 'hub_connection_test',
      retention,
      schema,
      messages: [
        { role: 'system', content: 'Return a JSON object with the result field set to hub-connection-test.' },
        { role: 'user', content: 'Run the synthetic Hub connection test.' },
      ],
    })
    return 'passed'
  } catch (error) {
    return error instanceof InferenceError ? error.code : 'unexpected_error'
  }
}

export function workerInferenceCheckState(check: { status: string; requestedAt: Date; zdrFingerprint?: string | null } | null, now: Date) {
  if (!check) return { state: 'idle', message: 'A separate test runs in the background worker.' } as const
  if (check.status === 'queued' || check.status === 'running') {
    return now.valueOf() - check.requestedAt.valueOf() >= workerInferenceCheckTimeoutMs
      ? { state: 'failed', message: 'The worker did not report back. Check its service and try again.' } as const
      : { state: 'pending', message: 'Waiting for the worker result.' } as const
  }
  if (check.status === 'passed') {
    return check.zdrFingerprint
      ? { state: 'passed', message: 'Structured output passed on the approved zero data retention route.' } as const
      : { state: 'failed', message: 'Test the worker on an approved zero data retention route.' } as const
  }
  return {
    state: 'failed',
    message: inferenceCheckMessages[check.status as keyof typeof inferenceCheckMessages] ?? inferenceCheckMessages.unexpected_error,
  } as const
}
