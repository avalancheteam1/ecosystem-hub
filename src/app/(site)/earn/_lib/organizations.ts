import type { EARN_ORG_TYPES } from '@/lib/campus'

export const DEFAULT_EARN_ORGANIZATION_ID = 'team1-central'
export type EarnOrganizationType = (typeof EARN_ORG_TYPES)[number]

export const EARN_ORGANIZATION_LABELS = {
  team1: 'team1',
  chapter: 'Chapter',
  partner: 'Partner',
} satisfies Record<EarnOrganizationType, string>
