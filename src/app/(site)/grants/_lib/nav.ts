import { CalendarRange, HandCoins, UsersRound } from 'lucide-react'
import type { AdminNavItem } from '@/app/admin/_lib/nav'
import { can } from '@/lib/permissions'

export const grantsAdminNav: AdminNavItem[] = [
  { href: '/admin/grants', label: 'Mini Grants', icon: HandCoins, show: (user) => can(user, 'grants.review') },
  { href: '/admin/grants/batches', label: 'Grant batches', icon: CalendarRange, show: (user) => can(user, 'grants.manage') },
  { href: '/admin/grants/access', label: 'Grants access', icon: UsersRound, show: (user) => user.isSuperAdmin },
]
