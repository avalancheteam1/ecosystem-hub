import type { PermissionDef } from '@/lib/permissions'

export const projectPermissions = {
  'projects.view': {
    group: 'projects',
    label: 'View the registered projects list',
    sensitive: 'Sees unpublished project names',
  },
} satisfies Record<string, PermissionDef>
