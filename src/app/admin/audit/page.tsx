import type { Metadata } from 'next'
import { unstable_cache } from 'next/cache'
import { DataTable } from '@/components/data-table'
import { FilterChip } from '@/components/filter-chip'
import { PageHeader } from '@/components/layout/page-header'
import { SearchForm } from '@/components/layout/search-form'
import { Pager } from '@/components/layout/pager'
import { prisma } from '@/lib/db'
import { requireSuperAdmin } from '@/lib/guards'
import { pageParam, textParam } from '@/lib/params'
import { listAuditEntries } from './_lib/queries'

export const metadata: Metadata = { title: 'Audit log' }

const PAGE_SIZE = 100

// Only ordinary types are shared across viewers and safe to cache.
const ordinaryAuditTypes = unstable_cache(
  async () => (await prisma.auditLog.groupBy({ by: ['entityType'] })).map(({ entityType }) => entityType),
  ['ordinary-audit-entity-types'],
  { revalidate: 300 },
)

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ q?: string | string[]; type?: string | string[]; page?: string | string[] }> }) {
  const { id } = await requireSuperAdmin()
  const sp = await searchParams
  const type = textParam(sp.type)
  const q = textParam(sp.q)
  const page = pageParam(sp.page)
  const ordinaryTypes = await ordinaryAuditTypes()
  const { rows, types, total } = await listAuditEntries(id, { type, q, page, pageSize: PAGE_SIZE, ordinaryTypes })
  const entries = rows.slice(0, PAGE_SIZE)
  return (
    <>
      <PageHeader title="Audit log" description="Every state-changing admin action." />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchForm q={q} placeholder="Search action, ID or person" keep={type ? { type } : undefined} className="mb-0 flex-1 basis-56" />
        <nav aria-label="Filter by type" className="flex flex-wrap gap-2">
          <FilterChip href={q ? `/admin/audit?${new URLSearchParams({ q })}` : '/admin/audit'} active={!type}>All</FilterChip>
          {types.map((entityType) => <FilterChip key={entityType} href={`/admin/audit?${new URLSearchParams({ ...(q ? { q } : {}), type: entityType })}`} active={type === entityType}>{entityType}</FilterChip>)}
        </nav>
      </div>
      {/* Newest first; not sortable - the log is paginated by time. */}
      <DataTable
        id="admin-audit"
        total={total}
        empty={entries.length === 0 && page > 1 ? 'Nothing on this page.' : q || type ? 'No entries found.' : 'Nothing logged yet.'}
        columns={[
          { key: 'when', label: 'When (UTC)', hideable: false, className: 'whitespace-nowrap' },
          { key: 'who', label: 'Who' },
          { key: 'action', label: 'Action' },
          { key: 'change', label: 'Change' },
        ]}
        rows={entries.map((e) => ({
          id: e.id,
          className: 'align-top',
          cells: {
            when: e.createdAt.toISOString().slice(0, 16).replace('T', ' '),
            who: e.actorName ?? <span className="text-fg-faint">system or deleted user</span>,
            action: (
              <>
                <code>{e.action}</code>
                <div className="text-xs text-fg-faint">{e.entityType}{e.entityId ? ` · ${e.entityId}` : ''}</div>
              </>
            ),
            change: (e.before != null || e.after != null) && (
              <details>
                <summary className="cursor-pointer text-sm text-fg-muted">Show</summary>
                <pre className="mt-2 max-w-md overflow-x-auto text-xs">{JSON.stringify({ before: e.before, after: e.after }, null, 2)}</pre>
              </details>
            ),
          },
        }))}
      />
      <Pager page={page} hasMore={rows.length > PAGE_SIZE} params={{ q, type }} total={total} pageSize={PAGE_SIZE} empty={entries.length === 0} />
    </>
  )
}
