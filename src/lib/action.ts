import { logger } from '@/lib/logger'
import type { z } from 'zod'
import { headers } from 'next/headers'
import { ActionError, EmailConfirmationError, ForbiddenError, type EmailConfirmation } from '@/lib/action-error'
import { captureError } from '@/lib/monitoring'
import { getRequestIp } from '@/lib/request-ip'
import { securityEvent } from '@/lib/security-events'
import { scrubText } from '@/lib/sentry-scrub'
import { can, type Permission } from '@/lib/permissions'
import { getCurrentUser, type CurrentUser } from '@/lib/session'

// Server-action wrapper. Server actions are public POST endpoints - anyone can
// call them directly - so EVERY action re-checks auth here; a page-level guard
// is never enough.
//
//   export const createRole = action({ schema, permission: 'superAdmin' }, async (input, user) => { … })
//
// `permission`: a registry key, 'superAdmin', or 'user' (any signed-in user).

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: string; confirmEmails?: EmailConfirmation }

export { ActionError, ForbiddenError }

/** Zod's built-in messages ("Too big: …") don't say which field - prefix the field name. Custom messages pass through. */
export function issueMessage(issue: z.core.$ZodIssue | undefined): string {
  if (!issue) return 'Invalid input'
  const key = issue.path.findLast((p) => typeof p === 'string')
  if (!key || !/^(Too big|Too small|Invalid)/.test(issue.message)) return issue.message
  const field = key.replace(/([A-Z])/g, ' $1').toLowerCase()
  return `${field[0]!.toUpperCase()}${field.slice(1)}: ${issue.message[0]!.toLowerCase()}${issue.message.slice(1)}`
}

export function action<S extends z.ZodType, T>(
  opts: { schema: S; permission: Permission | 'superAdmin' | 'user' },
  handler: (input: z.infer<S>, user: CurrentUser) => Promise<T>,
): (input: z.input<S>) => Promise<ActionResult<T>> {
  return async (input) => {
    const started = Date.now()
    const user = await getCurrentUser()
    const h = await headers()
    const ip = getRequestIp(h)
    // One line per call: who, which action (Next's action id - its name isn't known here), how it ended, how long it took.
    const done = (outcome: 'unauthenticated' | 'forbidden' | 'invalid' | 'rejected' | 'error' | 'ok', detail?: Record<string, unknown>) =>
      logger.info({ event: 'action.call', actionId: h.get('next-action')?.slice(0, 12), userId: user?.id, outcome, ms: Date.now() - started, ...detail }, 'action')
    if (!user) {
      securityEvent('action.unauthenticated', { ip })
      done('unauthenticated')
      return { ok: false, error: 'Not signed in' }
    }
    if (opts.permission === 'superAdmin' ? !user.isSuperAdmin : opts.permission !== 'user' && !can(user, opts.permission)) {
      if (!user.superAdminNeedsSecondFactor) securityEvent('action.forbidden', { userId: user.id, ip, detail: { permission: opts.permission } })
      done('forbidden', { permission: opts.permission })
      return { ok: false, error: user.superAdminNeedsSecondFactor ? 'Set up a passkey or authenticator app first (Profile → Sign-in & security) to use super admin powers.' : 'Forbidden' }
    }
    const parsed = opts.schema.safeParse(input)
    if (!parsed.success) {
      const issue = parsed.error.issues[0]
      // Field path + zod code only, never the submitted value.
      securityEvent('action.invalid_input', { userId: user.id, ip, detail: { field: issue?.path.join('.').slice(0, 100), issue: issue?.code } })
      done('invalid', { field: issue?.path.join('.').slice(0, 100), issue: issue?.code })
      return { ok: false, error: issueMessage(issue) }
    }
    try {
      const data = await handler(parsed.data, user)
      done('ok')
      return { ok: true, data }
    } catch (err) {
      if (err instanceof ForbiddenError) securityEvent('action.forbidden', { userId: user.id, ip, detail: { reason: err.message } })
      if (err instanceof ActionError) {
        // What the user was told (ours, not their input), so the log shows where people get stuck.
        done(err instanceof ForbiddenError ? 'forbidden' : 'rejected', { reason: scrubText(err.message).slice(0, 200) })
        return { ok: false, error: err.message, ...(err instanceof EmailConfirmationError && { confirmEmails: err.confirmation }) }
      }
      // A short GlitchTip event id, so a user's report can be matched to the event and to this log line.
      const ref = captureError(err, { userId: user.id })?.slice(0, 8)
      logger.error({ err, ref }, '[action]')
      done('error', { ref })
      return { ok: false, error: ref ? `Something went wrong (ref: ${ref})` : 'Something went wrong' }
    }
  }
}
