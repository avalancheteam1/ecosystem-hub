'use client'

import { Button } from '@/components/ui/button'
import { useActionToast } from '@/hooks/use-action-toast'
import { requestHackathonAssessment } from '../../_lib/hackathons/ai-actions'

export function RequestAssessment({ retry, ...request }: { hackathonId: string; entryId: string; fingerprint: string; retry: boolean; retryScreen: boolean }) {
  const { pending, run } = useActionToast()
  return (
    <Button type="button" className="min-h-11" variant="outline" disabled={pending}
      onClick={() => run(() => requestHackathonAssessment(request), request.retryScreen ? 'Quick screen queued.' : 'Deeper assessment queued.')}>
      {pending ? 'Requesting…' : request.retryScreen ? 'Retry quick screen' : retry ? 'Retry deeper assessment' : 'Request deeper assessment'}
    </Button>
  )
}
