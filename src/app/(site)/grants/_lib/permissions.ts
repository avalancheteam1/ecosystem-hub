import type { PermissionDef } from '@/lib/permissions'

export const grantPermissions = {
  'grants.review': {
    group: 'grants',
    label: 'Review Mini Grants applications and milestones',
    sensitive: 'Sees private applications and records award decisions',
  },
  'grants.manage': { group: 'grants', label: 'Manage Mini Grants review batches' },
} satisfies Record<string, PermissionDef>
