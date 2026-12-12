import 'server-only'
import { Prisma } from '@prisma/client'

const entityType = 'GrantApplication'

export const grantShortlistAuditSource = {
  entityType,
  entriesFor(viewerId: string) {
    return Prisma.sql`
      SELECT 'grant-shortlist:' || entry.id AS id, entry."actorId",
        'grants.shortlist' AS action, ${entityType}::text AS "entityType", entry."applicationId" AS "entityId",
        NULL::jsonb AS "before", jsonb_build_object('shortlisted', entry.shortlisted) AS "after", entry."createdAt"
      FROM "grant_shortlist_audits" AS entry
      JOIN "grant_applications" AS application ON application.id = entry."applicationId"
      WHERE application."applicantId" <> ${viewerId}
        AND NOT EXISTS (
          SELECT 1 FROM "project_members" AS member
          WHERE member."projectId" = application."projectId" AND member."userId" = ${viewerId}
        )
    `
  },
}
