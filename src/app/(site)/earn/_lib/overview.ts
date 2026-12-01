import 'server-only'
import type { OverviewSource } from '@/app/admin/_lib/overview'
import { can } from '@/lib/permissions'
import { countBountyDrafts } from './queries'
import { countOpenReviews } from './workflow-queries'

export const earnOverview: OverviewSource[] = [
  {
    group: 'Earn',
    show: (user) => can(user, 'earn.publish'),
    load: async () => ({ stats: [{ label: 'Bounty drafts', value: await countBountyDrafts(), href: '/admin/earn?status=draft' }] }),
  },
  {
    group: 'Earn',
    show: (user) => can(user, 'earn.review'),
    load: async () => ({ todos: [{ label: 'Submissions waiting for review', count: await countOpenReviews(), href: '/admin/earn/review' }] }),
  },
]
