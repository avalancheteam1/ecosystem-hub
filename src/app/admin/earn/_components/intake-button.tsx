'use client'

import { ConfirmButton } from '@/components/confirm-button'
import { useActionToast } from '@/hooks/use-action-toast'
import { setBountyIntake } from '@/app/(site)/earn/_lib/intake-actions'

export function IntakeButton({ id, revision, paused }: { id: string; revision: number; paused: boolean }) {
  const { pending, run } = useActionToast()
  return (
    <ConfirmButton destructive={false} size="default" disabled={pending}
      message={paused ? 'Resume accepting new submissions?' : 'Pause new submissions? The brief stays public, and eligible revisions can still be submitted.'}
      onConfirm={() => run(() => setBountyIntake({ id, revision, pause: !paused }), paused ? 'Intake resumed' : 'Intake paused')}>
      {paused ? 'Resume intake' : 'Pause intake'}
    </ConfirmButton>
  )
}
