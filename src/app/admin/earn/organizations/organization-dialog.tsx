'use client'

import { useId, useState } from 'react'
import { Pencil, Plus } from 'lucide-react'
import { Field } from '@/components/field'
import { FormDialog } from '@/components/form-dialog'
import { ImageUploadField } from '@/components/image-upload-field'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { useActionToast } from '@/hooks/use-action-toast'
import { EARN_ORG_TYPES } from '@/lib/campus'
import { createEarnOrganization, updateEarnOrganization } from '@/app/(site)/earn/_lib/organization-actions'
import { DEFAULT_EARN_ORGANIZATION_ID, EARN_ORGANIZATION_LABELS, type EarnOrganizationType } from '@/app/(site)/earn/_lib/organizations'

export function OrganizationDialog({ organization }: { organization?: { id: string; name: string; type: EarnOrganizationType; hidden: boolean; logoUrl: string | null } }) {
  const id = useId()
  const isDefault = organization?.id === DEFAULT_EARN_ORGANIZATION_ID
  const { pending, run } = useActionToast()
  const [name, setName] = useState('')
  const [type, setType] = useState<EarnOrganizationType>('partner')
  const [hidden, setHidden] = useState(false)
  const [logoUrl, setLogoUrl] = useState<string | null>(null)

  return (
    <FormDialog
      trigger={organization
        ? <Button variant="outline" aria-label={`Edit ${organization.name}`}><Pencil aria-hidden /> Edit</Button>
        : <Button><Plus aria-hidden /> Add organization</Button>}
      formId={id}
      title={isDefault ? 'Edit team1 logo' : organization ? 'Edit organization' : 'Add organization'}
      description={isDefault ? 'Only the logo can be changed for the default issuer.' : organization ? 'The name is shown on public bounties attributed to this organization.' : 'Add an issuer for the Earn publishing workspace. You can upload its logo after adding it.'}
      submitLabel={organization ? 'Save changes' : 'Add organization'}
      pending={pending}
      onOpenChange={(open) => {
        if (!open) return
        setName(organization?.name ?? '')
        setType(organization?.type ?? 'partner')
        setHidden(organization?.hidden ?? false)
        setLogoUrl(organization?.logoUrl ?? null)
      }}
      onSubmit={() => organization
        ? run(() => updateEarnOrganization(isDefault
          ? { id: organization.id, logoUrl }
          : { id: organization.id, name, type, hidden, ...(logoUrl === organization.logoUrl ? {} : { logoUrl }) }), 'Organization updated')
        : run(() => createEarnOrganization({ name, type }), 'Organization added')}
    >
      {!isDefault && <>
        <p className="text-sm text-fg-muted">Fields marked * are required.</p>
        <Field id={`${id}-name`} label="Name" required>
          <Input id={`${id}-name`} value={name} onChange={(event) => setName(event.target.value)} minLength={2} maxLength={160} required className="h-11" />
        </Field>
        <Field id={`${id}-type`} label="Type" required>
          <NativeSelect id={`${id}-type`} value={type} required onChange={(event) => setType(event.target.value as EarnOrganizationType)}>
            {EARN_ORG_TYPES.map((value) => <option key={value} value={value}>{EARN_ORGANIZATION_LABELS[value]}</option>)}
          </NativeSelect>
        </Field>
        {organization && <label className="flex min-h-11 items-center gap-3">
          <Checkbox checked={hidden} onCheckedChange={(checked) => setHidden(checked === true)} /> Hide from the picker (existing attribution stays)
        </label>}
      </>}
      {organization && <ImageUploadField kind="earn-organization-logo" ownerId={organization.id} value={logoUrl} onChange={setLogoUrl} label="Organization logo (optional)" />}
    </FormDialog>
  )
}
