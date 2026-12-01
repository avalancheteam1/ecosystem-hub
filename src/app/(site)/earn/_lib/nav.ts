import { Building2, ClipboardCheck, Trophy } from 'lucide-react'
import type { AdminNavItem } from '@/app/admin/_lib/nav'
import { can } from '@/lib/permissions'

export const earnAdminNav: AdminNavItem[] = [
  { href: '/admin/earn/review', label: 'Earn reviews', icon: ClipboardCheck, show: (user) => can(user, 'earn.review') },
  { href: '/admin/earn', label: 'Earn', icon: Trophy, show: (user) => can(user, 'earn.publish') },
  { href: '/admin/earn/organizations', label: 'Earn organizations', icon: Building2, show: (user) => can(user, 'earn.publish') },
]
