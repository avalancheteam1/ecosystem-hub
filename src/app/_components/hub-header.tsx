import { ClipboardList, FileText } from 'lucide-react'
import { SiteHeader } from '@/components/layout/site-header'
import type { AccountLink } from '@/components/layout/user-menu'
import { isFlagOn } from '@/lib/flag-store'
import type { CurrentUser } from '@/lib/session'
import { hasEarnSubmissions } from '../(site)/earn/_lib/workflow-queries'

async function loadAccountLinks(user: CurrentUser): Promise<AccountLink[]> {
  const [grantsOn, earnOn] = await Promise.all([isFlagOn('grants'), isFlagOn('earn')])
  const links: AccountLink[] = []
  if (grantsOn) links.push({ href: '/grants/applications', label: 'Your Mini Grant applications', icon: <FileText aria-hidden /> })
  if (earnOn && await hasEarnSubmissions(user.id)) {
    links.push({ href: '/earn/submissions', label: 'My submissions', icon: <ClipboardList aria-hidden />, className: 'min-h-11' })
  }
  return links
}

export function HubHeader() {
  return <SiteHeader loadAccountLinks={loadAccountLinks} />
}
