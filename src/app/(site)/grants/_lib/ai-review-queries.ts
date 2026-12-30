import 'server-only'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db'
import { grantAiRubricVersion, readableGrantAiRubricVersions, grantAssessmentSchema, grantReviewAdvice } from './ai-assessment'
import { grantInferenceEvidence } from './ai-evidence'
import { grantAiReviewable, grantAiReviewableSql } from './ai-review-policy'
import { readGrantSourceFindings } from './ai-source-findings'

export async function grantSuggestedRevisions(reviewerId: string, applicationIds?: string[]) {
  if (applicationIds?.length === 0) return []
  const rows = await prisma.$queryRaw<{ id: string; submittedAt: Date; assessment: unknown; rubricVersion: string; sourceFindings: unknown }[]>`
    SELECT g.id, r."submittedAt", r.assessment, r."rubricVersion", r."sourceFindings"
    FROM grant_applications g
    JOIN grant_ai_reviews r ON r."applicationId" = g.id AND r."submittedAt" = g."submittedAt"
    WHERE ${grantAiReviewableSql} AND r.status = 'ready' AND r."rubricVersion" IN (${Prisma.join(readableGrantAiRubricVersions)})
      AND g."applicantId" <> ${reviewerId}
      AND NOT EXISTS (
        SELECT 1 FROM project_members m WHERE m."projectId" = g."projectId" AND m."userId" = ${reviewerId}
      )
      ${applicationIds ? Prisma.sql`AND g.id IN (${Prisma.join(applicationIds)})` : Prisma.empty}
  `
  return rows.flatMap(({ id, submittedAt, assessment, rubricVersion, sourceFindings }) => {
    const parsed = grantAssessmentSchema.safeParse(assessment)
    return parsed.success && grantReviewAdvice(parsed.data, rubricVersion, readGrantSourceFindings(sourceFindings)).state === 'suggested' ? [{ id, submittedAt }] : []
  })
}

/** Caller has verified grants.review and that the reviewer can act on this application. */
export async function getCurrentGrantAssessment(applicationId: string, submittedAt: Date) {
  const row = await prisma.grantAiReview.findUnique({
    where: {
      applicationId_submittedAt: { applicationId, submittedAt }, status: 'ready', rubricVersion: { in: readableGrantAiRubricVersions },
      application: { submittedAt, ...grantAiReviewable },
    },
    select: {
      assessment: true, rubricVersion: true, sourceFindings: true,
      application: { select: {
        status: true, submittedAt: true, answers: true,
        projectVersion: { select: { sealedAt: true, maturity: true, deployedAddresses: true } },
        milestones: { orderBy: { position: 'asc' }, select: { deliverable: true, targetDate: true } },
      } },
    },
  })
  const parsed = grantAssessmentSchema.safeParse(row?.assessment)
  if (!row || !parsed.success) return null
  const assessment = parsed.data
  const findings = readGrantSourceFindings(row.sourceFindings)
  return { assessment, findings, evidence: grantInferenceEvidence(row.application, findings, row.rubricVersion === grantAiRubricVersion), advice: grantReviewAdvice(assessment, row.rubricVersion, findings), claimReview: row.rubricVersion === grantAiRubricVersion }
}
