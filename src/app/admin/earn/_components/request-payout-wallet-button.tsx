'use client'

import { ConfirmButton } from '@/components/confirm-button'
import { useActionToast } from '@/hooks/use-action-toast'
import { requestEarnPayoutWallet } from '@/app/(site)/earn/_lib/payout-actions'

export function RequestPayoutWalletButton({ bountyId, id }: { bountyId: string; id: string }) {
  const { pending, run } = useActionToast()
  return (
    <ConfirmButton destructive={false} size="default" disabled={pending}
      message="Request Avalanche C-Chain wallet verification for this award? You can record the external reward once the contributor verifies their address."
      onConfirm={() => run(() => requestEarnPayoutWallet({ bountyId, id }), 'Wallet verification requested')}>
      Request wallet verification
    </ConfirmButton>
  )
}
