import 'server-only'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db'
import { readableGrantAiRubricVersions, grantAssessmentSchema, grantReviewAdvice } from './ai-assessment'
import { grantAiReviewableSql } from './ai-review-policy'
import { readGrantSourceFindings } from './ai-source-findings'

export async function getGrantAiCalibration(reviewerId: string) {
  const rows = await prisma.$queryRaw<{ id: string; project: string; shortlisted: boolean; assessment: unknown; rubricVersion: string | null; sourceFindings: unknown }[]>`
    SELECT g.id, v.name AS project, g."shortlistedAt" IS NOT NULL AS shortlisted, r.assessment, r."rubricVersion", r."sourceFindings"
    FROM grant_applications g
    JOIN project_versions v ON v.id = g."projectVersionId"
    LEFT JOIN grant_ai_reviews r ON r."applicationId" = g.id AND r."submittedAt" = g."submittedAt"
      AND r.status = 'ready' AND r."rubricVersion" IN (${Prisma.join(readableGrantAiRubricVersions)})
    WHERE (g."shortlistedAt" IS NOT NULL OR r.status = 'ready') AND ${grantAiReviewableSql} AND g."applicantId" <> ${reviewerId}
      AND NOT EXISTS (
        SELECT 1 FROM project_members m WHERE m."projectId" = g."projectId" AND m."userId" = ${reviewerId}
      )
    ORDER BY g."shortlistedAt" DESC NULLS LAST, g."submittedAt" DESC, g.id
  `
  let surfaced = 0
  let unassessed = 0
  let total = 0
  const misses: { id: string; project: string; gaps: string[] }[] = []
  const suggestedElsewhere: { id: string; project: string }[] = []
  for (const { id, project, shortlisted, assessment, rubricVersion, sourceFindings } of rows) {
    const parsed = grantAssessmentSchema.safeParse(assessment)
    if (!shortlisted) {
      if (suggestedElsewhere.length < 10 && parsed.success && grantReviewAdvice(parsed.data, rubricVersion, readGrantSourceFindings(sourceFindings)).gaps.length === 0) {
        suggestedElsewhere.push({ id, project })
      }
      continue
    }
    total++
    if (!parsed.success) {
      unassessed++
      continue
    }
    const { gaps } = grantReviewAdvice(parsed.data, rubricVersion, readGrantSourceFindings(sourceFindings))
    if (gaps.length > 0) misses.push({ id, project, gaps })
    else surfaced++
  }
  return { total, surfaced, unassessed, misses, suggestedElsewhere }
}
