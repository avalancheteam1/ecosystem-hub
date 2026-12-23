'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/field'
import { FormDialog } from '@/components/form-dialog'
import { useActionToast } from '@/hooks/use-action-toast'
import { createProjectOrganization } from '../_lib/actions'

export function CreateOrganizationButton({ projectId, projectName }: { projectId: string; projectName: string }) {
  const [name, setName] = useState('')
  const { pending, run } = useActionToast()
  const router = useRouter()
  return (
    <FormDialog
      trigger={<Button className="min-h-11 w-full">Create organization</Button>}
      title="Create organization"
      description={`Linked project · ${projectName}`}
      submitLabel="Create organization"
      pending={pending}
      onSubmit={() => run(async () => {
        const result = await createProjectOrganization({ projectId, name })
        if (result.ok) router.push(`/projects/organizations/${result.data.id}`)
        return result
      }, 'Organization created')}
    >
      <Field id="organization-name" label="Organization name" required>
        <Input id="organization-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={100} required />
      </Field>
    </FormDialog>
  )
}
