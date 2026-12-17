'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { StatusPill } from '@/components/status-pill'
import { useActionToast } from '@/hooks/use-action-toast'
import type { workerInferenceCheckState } from '@/lib/inference-check'
import { requestWorkerInferenceCheck } from '../_lib/actions'

export function WorkerCheck({ state, message, finishedAt }: ReturnType<typeof workerInferenceCheckState> & { finishedAt?: string }) {
  const { pending, run } = useActionToast()
  const router = useRouter()
  const waiting = state === 'pending'

  useEffect(() => {
    if (!waiting) return
    const refresh = setInterval(() => router.refresh(), 5_000)
    return () => clearInterval(refresh)
  }, [router, waiting])

  return (
    <div className="space-y-3 border-t border-line pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-medium">Review worker</h3>
        <StatusPill tone={state === 'passed' ? 'success' : state === 'failed' ? 'warning' : 'neutral'}>
          {{ idle: 'Awaiting test', pending: 'Testing', passed: 'Passed', failed: 'Needs attention' }[state]}
        </StatusPill>
      </div>
      <p role="status" className="text-sm text-fg-muted">{message}{finishedAt && <> Last checked {finishedAt}.</>}</p>
      <Button type="button" variant="outline" className="min-h-11" disabled={pending || waiting}
        onClick={() => void run(() => requestWorkerInferenceCheck({}), 'Worker test requested.')}>
        Test worker
      </Button>
    </div>
  )
}
