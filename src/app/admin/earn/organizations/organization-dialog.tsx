'use client'

import { useId, useState } from 'react'
import { Pencil, Plus } from 'lucide-react'
import { Field } from '@/components/field'
import { FormDialog } from '@/components/form-dialog'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { useActionToast } from '@/hooks/use-action-toast'
import { EARN_ORG_TYPES } from '@/lib/campus'
import { createEarnOrganization, updateEarnOrganization } from '@/app/(site)/earn/_lib/organization-actions'
import { EARN_ORGANIZATION_LABELS, type EarnOrganizationType } from '@/app/(site)/earn/_lib/organizations'

export function OrganizationDialog({ organization }: { organization?: { id: string; name: string; type: EarnOrganizationType; hidden: boolean } }) {
  const id = useId()
  const { pending, run } = useActionToast()
  const [name, setName] = useState('')
  const [type, setType] = useState<EarnOrganizationType>('partner')
  const [hidden, setHidden] = useState(false)

  return (
    <FormDialog
      trigger={organization
        ? <Button variant="outline" aria-label={`Edit ${organization.name}`}><Pencil aria-hidden /> Edit</Button>
        : <Button><Plus aria-hidden /> Add organization</Button>}
      formId={id}
      title={organization ? 'Edit organization' : 'Add organization'}
      description={organization ? 'The name is shown on public bounties attributed to this organization.' : 'Add an issuer for the Earn publishing workspace.'}
      submitLabel={organization ? 'Save changes' : 'Add organization'}
      pending={pending}
      onOpenChange={(open) => {
        if (!open) return
        setName(organization?.name ?? '')
        setType(organization?.type ?? 'partner')
        setHidden(organization?.hidden ?? false)
      }}
      onSubmit={() => organization
        ? run(() => updateEarnOrganization({ id: organization.id, name, type, hidden }), 'Organization updated')
        : run(() => createEarnOrganization({ name, type }), 'Organization added')}
    >
      <Field id={`${id}-name`} label="Name" required>
        <Input id={`${id}-name`} value={name} onChange={(event) => setName(event.target.value)} minLength={2} maxLength={160} required className="h-11" />
      </Field>
      <Field id={`${id}-type`} label="Type" required>
        <NativeSelect id={`${id}-type`} value={type} onChange={(event) => setType(event.target.value as EarnOrganizationType)}>
          {EARN_ORG_TYPES.map((value) => <option key={value} value={value}>{EARN_ORGANIZATION_LABELS[value]}</option>)}
        </NativeSelect>
      </Field>
      {organization && <label className="flex min-h-11 items-center gap-3">
        <Checkbox checked={hidden} onCheckedChange={(checked) => setHidden(checked === true)} /> Hide from the picker (existing attribution stays)
      </label>}
    </FormDialog>
  )
}
