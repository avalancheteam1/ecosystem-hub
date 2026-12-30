'use client'

import { Button } from '@/components/ui/button'
import { useActionToast } from '@/hooks/use-action-toast'
import { setGrantAiReviewEnabled } from '../_lib/actions'

export function ReviewToggle({ enabled, canResume }: { enabled: boolean; canResume: boolean }) {
  const { pending, run } = useActionToast()
  return (
    <Button type="button" variant="outline" className="min-h-11" disabled={pending || (!enabled && !canResume)}
      onClick={() => void run(() => setGrantAiReviewEnabled({ enabled: !enabled }), enabled ? 'Automatic review paused.' : 'Automatic review resumed.')}>
      {enabled ? 'Pause AI review' : 'Resume AI review'}
    </Button>
  )
}
