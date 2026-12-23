import type { PermissionDef } from '@/lib/permissions'

export const projectPermissions = {
  'projects.view': {
    group: 'projects',
    label: 'View the registered projects list',
    sensitive: 'Sees unpublished project names',
  },
  'projects.manage': {
    group: 'projects',
    label: 'Manage projects (reserved for future use)',
  },
} satisfies Record<string, PermissionDef>
