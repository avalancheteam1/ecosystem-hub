'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { useActionToast } from '@/hooks/use-action-toast'
import { testInferenceConnection } from '../_lib/actions'

export function TestConnection({ available }: { available: boolean }) {
  const { pending, run } = useActionToast()
  const [passed, setPassed] = useState(false)

  function test() {
    setPassed(false)
    void run(() => testInferenceConnection({}), 'The model returned valid structured output.', () => setPassed(true))
  }

  return (
    <div className="space-y-3 border-t border-line pt-4">
      <h3 className="text-sm font-medium">Web service</h3>
      <Button type="button" variant="outline" className="min-h-11" disabled={!available || pending} onClick={test}>
        {pending ? 'Testing web service…' : 'Test web service'}
      </Button>
      <p role="status" className="text-sm text-fg-muted">
        {passed ? 'Structured output passed.' : 'Tests this server with synthetic data.'}
      </p>
    </div>
  )
}
