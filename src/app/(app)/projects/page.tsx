import type { Metadata } from 'next'
import Link from 'next/link'
import { Plus } from 'lucide-react'
import { PageHeader } from '@/components/layout/page-header'
import { SectionCard } from '@/components/section-card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { requireUser } from '@/lib/guards'
import { byActivity } from './_lib/rules'
import { PendingInvites } from './_components/pending-invites'
import { ProjectGrid } from './_components/project-card'
import { listMyInvites, listMyProjects } from './_lib/queries'
import { listMyOrganizationInvites, listMyOrganizations } from './organizations/_lib/queries'

export const metadata: Metadata = { title: 'Your projects', robots: { index: false } }

export default async function ProjectsPage() {
  const user = await requireUser()
  const [all, invites, organizations, organizationInvites] = await Promise.all([listMyProjects(user.id), listMyInvites(user.id), listMyOrganizations(user.id), listMyOrganizationInvites(user.id)])
  const projects = all.filter((p) => p.currentVersion).sort((a, b) => byActivity(a.currentVersion!, b.currentVersion!))
  const now = new Date()
  return (
    <>
      <PageHeader title="Your projects" description="Build once, keep improving, submit any version to hackathons and grants.">
        <Button asChild size="sm" className="h-10"><Link href="/projects/new"><Plus aria-hidden /> New project</Link></Button>
      </PageHeader>
      <div className="mb-8 empty:hidden"><PendingInvites invites={invites} organizationInvites={organizationInvites} /></div>
      {organizations.length > 0 && (
        <SectionCard title="Organizations" className="mb-8">
          <ul className="divide-y divide-line">
            {organizations.map(({ organization, role }) => (
              <li key={organization.id}>
                <Link href={`/projects/organizations/${organization.id}`} className="flex min-h-11 items-center justify-between gap-3 text-fg-heading hover:underline">
                  <span className="min-w-0 break-words">{organization.name}</span>
                  <Badge variant="secondary">{role === 'admin' ? 'Admin' : 'Member'}</Badge>
                </Link>
              </li>
            ))}
          </ul>
        </SectionCard>
      )}
      <ProjectGrid projects={projects} now={now} />
    </>
  )
}
