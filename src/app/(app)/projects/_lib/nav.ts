import { Folder } from 'lucide-react'
import type { AdminNavItem } from '@/app/admin/_lib/nav'
import { can } from '@/lib/permissions'

export const projectsAdminNav: AdminNavItem[] = [
  { href: '/admin/projects', label: 'Projects', icon: Folder, show: (user) => can(user, 'projects.view') },
]
