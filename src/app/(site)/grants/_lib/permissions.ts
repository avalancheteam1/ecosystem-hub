import type { PermissionDef } from '@/lib/permissions'

export const grantPermissions = {
  'grants.review': {
    group: 'grants',
    label: 'Review Mini Grants applications and milestones',
    sensitive: 'Sees private applications and records award decisions',
  },
  'grants.manage': {
    group: 'grants',
    label: 'Manage Mini Grants review batches and release their results',
    sensitive: 'Makes award decisions visible to applicants and can see their email addresses when confirming result emails',
  },
} satisfies Record<string, PermissionDef>
