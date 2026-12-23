'use client'

import { useRouter } from 'next/navigation'
import { FormDialog } from '@/components/form-dialog'
import { Button } from '@/components/ui/button'
import { useActionToast } from '@/hooks/use-action-toast'
import { removeOrganizationMember } from '../_lib/actions'

export function RemoveOrganizationMember({ organizationId, userId, name, leaving, losesReaderAccess }: { organizationId: string; userId: string; name: string; leaving: boolean; losesReaderAccess: boolean }) {
  const router = useRouter()
  const { pending, run } = useActionToast()
  const label = leaving ? 'Leave organization' : 'Remove from organization'
  const subject = leaving ? 'You' : name
  return (
    <FormDialog
      trigger={<Button type="button" variant="outline" className="min-h-11" aria-label={leaving ? label : `Remove ${name} from organization`}>{label}</Button>}
      title={leaving ? 'Leave this organization?' : `Remove ${name} from the organization?`}
      titleClassName="leading-snug"
      description={losesReaderAccess ? `${subject} will lose organization membership and Reader access it granted to the project.` : `${subject} will lose organization membership. Project access is managed from Team.`}
      submitLabel={label}
      destructive
      showCancel
      pending={pending}
      onSubmit={() => run(() => removeOrganizationMember({ organizationId, userId }), leaving ? 'You left the organization' : 'Member removed', leaving ? () => router.push('/projects') : undefined)}
    >
      {null}
    </FormDialog>
  )
}
