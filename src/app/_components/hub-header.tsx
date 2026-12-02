import { ClipboardList } from 'lucide-react'
import { SiteHeader } from '@/components/layout/site-header'
import type { AccountLink } from '@/components/layout/user-menu'
import { isFlagOn } from '@/lib/flag-store'
import type { CurrentUser } from '@/lib/session'
import { hasEarnSubmissions } from '../(site)/earn/_lib/workflow-queries'

async function loadAccountLinks(user: CurrentUser): Promise<AccountLink[]> {
  if (!(await isFlagOn('earn')) || !(await hasEarnSubmissions(user.id))) return []
  return [{ href: '/earn/submissions', label: 'My submissions', icon: <ClipboardList aria-hidden /> }]
}

export function HubHeader() {
  return <SiteHeader loadAccountLinks={loadAccountLinks} />
}
