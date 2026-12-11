import type { Metadata } from 'next'
import Link from 'next/link'
import { BackLink } from '@/components/back-link'
import { EmptyState } from '@/components/empty-state'
import { PageHeader } from '@/components/layout/page-header'
import { Button } from '@/components/ui/button'
import { requireUser } from '@/lib/guards'
import { textParam } from '@/lib/params'
import { GrantApplicationForm } from '../../_components/application-form'
import { grantProjectDefaults } from '../../_lib/project-defaults'
import { grantSubmissionRequirements } from '../../_lib/rules'
import { getGrantProjects } from '../../_lib/queries'

export const metadata: Metadata = { title: 'Apply for a Mini Grant', robots: { index: false } }

const createProjectHref = '/projects/new?' + new URLSearchParams({ next: '/grants/mini-grants/apply' })

export default async function ApplyPage({ searchParams }: { searchParams: Promise<{ project?: string | string[] }> }) {
  const user = await requireUser()
  const [projectRows, query] = await Promise.all([getGrantProjects(user.id), searchParams])
  const projects = projectRows.map(({ id, slug, name, demoLinks, socials, milestones }) => ({ id, slug, name, milestones, defaults: grantProjectDefaults(demoLinks, socials) }))
  const selectedProject = projects.find(({ id }) => id === textParam(query.project))?.id

  return (
    <div>
      <BackLink href="/grants/applications">Back to applications</BackLink>
      <PageHeader as="h2" title="Apply for a Mini Grant" description="Choose a Hub project, explain what you want to fund, and tell us what you will deliver. You can save a draft and finish later." />
      {projects.length > 0 && (
        <div className="mb-5 border-l-2 border-line pl-3">
          <h3 className="text-sm">Before you apply</h3>
          <p className="mt-1 text-sm text-fg-muted">{grantSubmissionRequirements}</p>
        </div>
      )}
      {projects.length ? <GrantApplicationForm projects={projects} selectedProject={selectedProject} createProjectHref={createProjectHref} /> : (
        <EmptyState title="No projects to choose from" action={<Button asChild><Link href={createProjectHref}>New project</Link></Button>}>
          Choose a saved Hub project you own or can edit. Projects with an open Mini Grant application are not listed. Create a project to get started.
        </EmptyState>
      )}
    </div>
  )
}
