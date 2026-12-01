import type { Metadata } from 'next'
import { BackLink } from '@/components/back-link'
import { DataTable } from '@/components/data-table'
import { PageHeader } from '@/components/layout/page-header'
import { StatusPill } from '@/components/status-pill'
import { requirePermission } from '@/lib/guards'
import { listEarnOrganizations } from '@/app/(site)/earn/_lib/organization-queries'
import { DEFAULT_EARN_ORGANIZATION_ID, EARN_ORGANIZATION_LABELS, type EarnOrganizationType } from '@/app/(site)/earn/_lib/organizations'
import { OrganizationDialog } from './organization-dialog'

export const metadata: Metadata = { title: 'Earn organizations' }

export default async function EarnOrganizationsPage() {
  await requirePermission('earn.publish')
  const organizations = await listEarnOrganizations()
  return (
    <>
      <BackLink href="/admin/earn">Earn publishing</BackLink>
      <PageHeader title="Earn organizations" description="Manage the organizations that can be credited on bounties.">
        <OrganizationDialog />
      </PageHeader>
      <DataTable
        id="admin-earn-organizations"
        noun={['organization', 'organizations']}
        empty="No Earn organizations yet."
        columns={[
          { key: 'name', label: 'Name', hideable: false },
          { key: 'type', label: 'Type' },
          { key: 'visibility', label: 'Picker visibility' },
          { key: 'actions', label: 'Actions' },
        ]}
        rows={organizations.map((organization) => {
          const isDefault = organization.id === DEFAULT_EARN_ORGANIZATION_ID
          const type = organization.type as EarnOrganizationType
          return {
            id: organization.id,
            cells: {
              name: organization.name,
              type: EARN_ORGANIZATION_LABELS[type],
              visibility: <StatusPill tone={organization.hidden ? 'neutral' : 'success'}>{organization.hidden ? 'Hidden' : isDefault ? 'Default' : 'Available'}</StatusPill>,
              actions: isDefault ? null : <OrganizationDialog organization={{ ...organization, type }} />,
            },
          }
        })}
      />
    </>
  )
}
