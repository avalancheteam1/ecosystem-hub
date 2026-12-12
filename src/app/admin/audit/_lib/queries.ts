import 'server-only'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db'
import { restrictedAuditSources } from './sources'

type AuditRow = {
  id: string
  actorName: string | null
  action: string
  entityType: string
  entityId: string | null
  before: Prisma.JsonValue
  after: Prisma.JsonValue
  createdAt: Date
}

export async function listAuditEntries(viewerId: string, { type, q, page, pageSize, ordinaryTypes }: {
  type?: string
  q?: string
  page: number
  pageSize: number
  ordinaryTypes: readonly string[]
}) {
  const pattern = q ? `%${q.replaceAll('\0', '')}%` : undefined
  const matching = Prisma.sql`
    FROM visible AS entry
    LEFT JOIN "users" AS actor ON actor.id = entry."actorId"
    WHERE (${type ?? null}::text IS NULL OR entry."entityType" = ${type ?? null})
      AND (${pattern ?? null}::text IS NULL OR
        entry.action ILIKE ${pattern ?? null} OR entry."entityType" ILIKE ${pattern ?? null} OR
        entry."entityId" ILIKE ${pattern ?? null} OR actor.name ILIKE ${pattern ?? null} OR actor.email ILIKE ${pattern ?? null})
  `
  const sources = restrictedAuditSources.map(({ entityType, entriesFor }) => ({ entityType, entries: entriesFor(viewerId) }))
  const ordinaryEntries = Prisma.sql`
    SELECT id, "actorId", action, "entityType", "entityId", "before", "after", "createdAt"
    FROM "audit_logs"
  `
  const visible = Prisma.sql`
    WITH visible AS (${Prisma.join([ordinaryEntries, ...sources.map(({ entries }) => entries)], ' UNION ALL ')})
  `
  // Private-only chips, rows and matching totals share the same visibility snapshot.
  const [rows, counts, ...privateTypes] = await prisma.$transaction([
    prisma.$queryRaw<AuditRow[]>`
      ${visible}
      SELECT entry.id, actor.name AS "actorName", entry.action, entry."entityType",
        entry."entityId", entry."before", entry."after", entry."createdAt"
      ${matching}
      ORDER BY entry."createdAt" DESC, entry.id DESC
      OFFSET ${(page - 1) * pageSize} LIMIT ${pageSize + 1}
    `,
    prisma.$queryRaw<{ total: bigint }[]>`${visible} SELECT count(*) AS total ${matching}`,
    ...sources.filter(({ entityType }) => !ordinaryTypes.includes(entityType)).map(({ entityType, entries }) =>
      prisma.$queryRaw<{ entityType: string }[]>`
        SELECT ${entityType}::text AS "entityType" WHERE EXISTS (${entries})
      `,
    ),
  ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead })

  const types = [...new Set([...ordinaryTypes, ...privateTypes.flat().map(({ entityType }) => entityType)])].sort()
  return { rows, types, total: Number(counts[0]!.total) }
}
