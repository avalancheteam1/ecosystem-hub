import type { Metadata } from 'next'
import { GrantsAccessSelection } from '@/app/(site)/grants/_components/grants-access-selection'
import { listGrantsAccess } from '@/app/(site)/grants/_lib/access-queries'
import { setGrantsAccess } from '@/app/(site)/grants/_lib/access-actions'
import { GRANT_VOTING_SEATS } from '@/app/(site)/grants/_lib/access-roster'
import { BackLink } from '@/components/back-link'
import { PageHeader } from '@/components/layout/page-header'
import { SearchForm } from '@/components/layout/search-form'
import { requireSuperAdmin } from '@/lib/guards'
import { textParam } from '@/lib/params'

export const metadata: Metadata = { title: 'Grants access' }

export default async function GrantsAccessPage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  await requireSuperAdmin()
  const q = textParam((await searchParams).q)
  const { people, matchCount } = await listGrantsAccess(q)

  return (
    <>
      <BackLink href="/admin/grants">Mini Grants</BackLink>
      <PageHeader title="Grants access" description="Manage reviewer access and committee seats for Mini Grants." className="mb-4 pb-4" />
      <SearchForm q={q} placeholder="Search Hub users by name or email" className="mb-1 max-w-md" />
      <p className="mb-4 text-sm text-fg-muted">
        {matchCount > 0 ? `${matchCount}${matchCount === 30 ? '+' : ''} matching ${matchCount === 1 ? 'user' : 'users'}. Select a person in either tab.`
          : q && q.length >= 2 ? 'No matching users.' : 'Enter at least two characters to find a person to add.'}
      </p>
      <GrantsAccessSelection people={people} votingSeats={GRANT_VOTING_SEATS} changeAccess={setGrantsAccess} />
    </>
  )
}
