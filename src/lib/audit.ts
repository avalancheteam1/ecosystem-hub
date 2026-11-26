import { logger } from '@/lib/logger'
import type { Prisma } from '@prisma/client'
import { headers } from 'next/headers'
import { prisma } from '@/lib/db'
import { getRequestIp } from '@/lib/request-ip'

// Audit trail. Call recordAudit for EVERY state-changing admin action.
// When both before/after are plain objects only the changed keys are stored.
// Never pass secrets (API keys, hashes, tokens) in before/after.

type AuditArgs = {
  actorId: string | null
  /** dotted verb, e.g. "role.create", "user.permissions.set", "job.run" */
  action: string
  entityType: string
  entityId?: string | null
  before?: unknown
  after?: unknown
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v) && !(v instanceof Date)
}

export function diffObjects(before: Record<string, unknown>, after: Record<string, unknown>) {
  const b: Record<string, unknown> = {}
  const a: Record<string, unknown> = {}
  for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (JSON.stringify(before[k]) !== JSON.stringify(after[k])) {
      b[k] = before[k] ?? null
      a[k] = after[k] ?? null
    }
  }
  return { before: b, after: a }
}

async function requestIp(): Promise<string | null> {
  try {
    return getRequestIp(await headers())
  } catch {
    return null // outside a request (worker, scripts)
  }
}

const json = (v: unknown) => (v === undefined ? undefined : (v as Prisma.InputJsonValue))

function auditRow(args: AuditArgs, ip: string | null) {
  let { before, after } = args
  if (isPlainObject(before) && isPlainObject(after)) ({ before, after } = diffObjects(before, after))
  return { actorId: args.actorId, action: args.action, entityType: args.entityType, entityId: args.entityId ?? null, before: json(before), after: json(after), ip }
}

/**
 * Without `tx`, audit write failures are logged without throwing.
 * With `tx`, an audit write failure propagates so the enclosing transaction rolls back.
 */
export async function recordAudit(args: AuditArgs, tx?: Prisma.TransactionClient): Promise<void> {
  if (tx) {
    await tx.auditLog.create({ data: auditRow(args, await requestIp()) })
    return
  }
  try {
    await prisma.auditLog.create({ data: auditRow(args, await requestIp()) })
  } catch (err) {
    logger.error({ err }, '[audit] failed to write entry')
  }
}

/** Several audit entries in one insert (bulk actions). Never throws, like recordAudit. */
export async function recordAudits(entries: AuditArgs[]): Promise<void> {
  if (!entries.length) return
  try {
    const ip = await requestIp()
    await prisma.auditLog.createMany({ data: entries.map((e) => auditRow(e, ip)) })
  } catch (err) {
    logger.error({ err }, '[audit] failed to write entries')
  }
}
