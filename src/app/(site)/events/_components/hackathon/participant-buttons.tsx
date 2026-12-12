'use client'

import { EyeOff } from 'lucide-react'
import { leaveHackathon } from '@/app/(site)/events/_lib/hackathons/participant-actions'
import { unshareHackathonDraft, withdrawSubmission } from '@/app/(site)/events/_lib/hackathons/submission-actions'
import { ConfirmButton } from '@/components/confirm-button'
import { useActionToast } from '@/hooks/use-action-toast'

export function WithdrawSubmissionButton({ submissionId, name }: { submissionId: string; name: string }) {
  const { pending, run } = useActionToast()
  return (
    <ConfirmButton disabled={pending} message={`Withdraw "${name}" from this hackathon? This is final - the project can't be submitted here again.`} onConfirm={() => run(() => withdrawSubmission({ submissionId }), 'Submission withdrawn')}>
      Withdraw submission
    </ConfirmButton>
  )
}

export function LeaveHackathonButton({ hackathonId }: { hackathonId: string }) {
  const { pending, run } = useActionToast()
  return (
    <ConfirmButton disabled={pending} message="Leave this hackathon? You can register again while registration is open." onConfirm={() => run(() => leaveHackathon({ hackathonId }), 'You left the hackathon')}>
      Leave hackathon
    </ConfirmButton>
  )
}

/** `outlined` = the small bordered button of the submit page's summary; default is the text button used next to "Withdraw". */
export function StopSharingDraftButton({ hackathonId, projectId, name, disabled, outlined }: { hackathonId: string; projectId: string; name: string; disabled?: boolean; outlined?: boolean }) {
  const { pending, run } = useActionToast()
  return (
    <ConfirmButton disabled={disabled || pending} {...(outlined ? { variant: 'outline' as const } : { size: 'default' as const })}
      message={`Stop sharing "${name}"? Organisers will no longer see the draft or later edits. This does not withdraw any submission.`}
      onConfirm={() => void run(() => unshareHackathonDraft({ hackathonId, projectId }), 'Draft no longer shared.')}>
      {outlined && <EyeOff aria-hidden />} Stop sharing
    </ConfirmButton>
  )
}
