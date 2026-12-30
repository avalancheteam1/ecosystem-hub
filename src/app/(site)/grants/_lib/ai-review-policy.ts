import { Prisma } from '@prisma/client'

export const grantAiSettingsId = 'mini-grants'
export const grantAiDailyLimit = 50
export const grantAiRetryLimit = 2

export function grantAiUsageDay(now: Date) {
  return new Date(now.toISOString().slice(0, 10))
}

// A held result leaves the application SUBMITTED until the batch is released.
export const grantAiReviewable = {
  status: 'SUBMITTED', decisions: { none: { state: 'HELD' } },
} satisfies Prisma.GrantApplicationWhereInput

export const grantAiReviewableSql = Prisma.sql`
  g.status = 'SUBMITTED' AND NOT EXISTS (
    SELECT 1 FROM grant_decisions d WHERE d."applicationId" = g.id AND d.state = 'HELD'
  )
`
