'use server'

import { z } from 'zod'
import { action, ActionError } from '@/lib/action'
import { recordAudit } from '@/lib/audit'
import { requireFlag } from '@/lib/flag-store'
import { assertManage } from './manage'
import { requestAssessment } from './ai-review'

export const requestHackathonAssessment = action({
  permission: 'user',
  schema: z.strictObject({ retryScreen: z.boolean().optional(), hackathonId: z.string().min(1), entryId: z.string().min(1), fingerprint: z.string().regex(/^[a-f0-9]{64}$/) }),
}, async ({ hackathonId, entryId, fingerprint, retryScreen = false }, user) => {
  await requireFlag('hackathonAi')
  await assertManage(hackathonId, user)
  const outcome = await requestAssessment(hackathonId, entryId, fingerprint, retryScreen)
  if (outcome === 'unavailable') throw new ActionError('Assessment unavailable. Refresh to check the current submission.')
  if (outcome === 'exhausted') throw new ActionError('The assessment limit for this stage has been reached.')
  if (outcome === 'duplicate') throw new ActionError('A deeper assessment was already requested.')
  await recordAudit({ actorId: user.id, action: 'hackathon.assessment.request', entityType: 'StageEntry', entityId: entryId, after: { fingerprint, retryScreen } })
  return null
})
