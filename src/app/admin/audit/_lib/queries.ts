import 'server-only'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db'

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

export async function listAuditEntries(viewerId: string, { type, q, page, pageSize }: {
  type?: string
  q?: string
  page: number
  pageSize: number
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
  // Apply Grants recusal before the private rows can contribute to results or counts.
  const visible = Prisma.sql`
    WITH visible AS (
      SELECT entry.id, entry."actorId", entry.action, entry."entityType",
        entry."entityId", entry."before", entry."after", entry."createdAt"
      FROM "audit_logs" AS entry

      UNION ALL

      SELECT 'grant-shortlist:' || entry.id, entry."actorId", 'grants.shortlist', 'GrantApplication',
        entry."applicationId", NULL, jsonb_build_object('shortlisted', entry.shortlisted), entry."createdAt"
      FROM "grant_shortlist_audits" AS entry
      JOIN "grant_applications" AS application ON application.id = entry."applicationId"
      WHERE application."applicantId" <> ${viewerId}
        AND NOT EXISTS (
          SELECT 1 FROM "project_members" AS member
          WHERE member."projectId" = application."projectId" AND member."userId" = ${viewerId}
        )
    )
  `
  // Keep the search, count, and filter chips on the same membership snapshot.
  const [rows, types, counts] = await prisma.$transaction([
    prisma.$queryRaw<AuditRow[]>`
      ${visible}
      SELECT entry.id, actor.name AS "actorName", entry.action, entry."entityType",
        entry."entityId", entry."before", entry."after", entry."createdAt"
      ${matching}
      ORDER BY entry."createdAt" DESC, entry.id DESC
      OFFSET ${(page - 1) * pageSize} LIMIT ${pageSize + 1}
    `,
    prisma.$queryRaw<{ entityType: string }[]>`
      ${visible}
      SELECT DISTINCT "entityType" FROM visible ORDER BY "entityType"
    `,
    prisma.$queryRaw<{ total: bigint }[]>`${visible} SELECT count(*) AS total ${matching}`,
  ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead })

  return { rows, types, total: Number(counts[0]!.total) }
}
