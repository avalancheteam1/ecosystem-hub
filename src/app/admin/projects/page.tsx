import type { Metadata } from 'next'
import { listRegisteredProjects } from '@/app/(app)/projects/_lib/queries'
import { DataTable } from '@/components/data-table'
import { PageHeader } from '@/components/layout/page-header'
import { Pager } from '@/components/layout/pager'
import { SearchForm } from '@/components/layout/search-form'
import { requirePermission } from '@/lib/guards'
import { pageParam, sortParams, textParam } from '@/lib/params'

export const metadata: Metadata = { title: 'Projects' }

const PAGE_SIZE = 50

export default async function AdminProjectsPage({ searchParams }: {
  searchParams: Promise<{ q?: string | string[]; page?: string | string[]; sort?: string | string[]; dir?: string | string[] }>
}) {
  await requirePermission('projects.view')
  const params = await searchParams
  const q = textParam(params.q)
  const page = pageParam(params.page)
  const sort = sortParams(params, ['createdAt'], { key: 'createdAt', dir: 'desc' })
  const { projects, total } = await listRegisteredProjects({
    q, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE, dir: sort.dir,
  })

  return (
    <>
      <PageHeader title="Projects" description="Active projects registered in the Ecosystem Hub." />
      <SearchForm q={q} placeholder="Search project names" keep={{ sort: sort.key, dir: sort.dir }} />
      <DataTable
        id="admin-projects"
        total={total}
        noun={['project', 'projects']}
        sort={sort}
        empty={total > 0 ? 'Nothing on this page.' : q ? 'No projects match your search.' : 'No projects registered yet.'}
        columns={[
          { key: 'name', label: 'Project', hideable: false },
          { key: 'createdAt', label: 'Registered (UTC)', sortable: true, firstDir: 'desc', className: 'whitespace-nowrap' },
        ]}
        rows={projects.map((project) => ({
          id: project.id,
          cells: {
            name: <span className="wrap-anywhere text-fg-heading">{project.currentVersion?.name ?? 'Untitled project'}</span>,
            createdAt: project.createdAt.toISOString().slice(0, 10),
          },
        }))}
      />
      <Pager
        page={page}
        hasMore={page * PAGE_SIZE < total}
        params={{ q, sort: sort.key, dir: sort.dir }}
        total={total}
        pageSize={PAGE_SIZE}
        empty={projects.length === 0}
      />
    </>
  )
}
