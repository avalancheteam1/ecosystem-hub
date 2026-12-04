'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { action, ActionError } from '@/lib/action'
import { recordAudit } from '@/lib/audit'
import { prisma } from '@/lib/db'
import { earnIntakeStatus } from './intake-rules'
import { bountyRevisionSchema } from './schemas'
import { lockBounty } from './write-lock'

export const setBountyIntake = action({
  permission: 'earn.publish',
  schema: bountyRevisionSchema.extend({ pause: z.boolean() }),
}, async ({ id, revision, pause }, user) => {
  await prisma.$transaction(async (tx) => {
    await lockBounty(tx, id)
    const bounty = await tx.earnBounty.findUnique({
      where: { id, publishedAt: { not: null }, cancelledAt: null },
      select: { deadline: true, pausedAt: true, resultsAnnouncedAt: true, revision: true },
    })
    if (!bounty) throw new ActionError('This bounty is unavailable.')
    if (bounty.revision !== revision) throw new ActionError('This bounty changed. Reload and try again.')
    const now = new Date()
    const status = earnIntakeStatus(bounty, now)
    if (status === 'closed' || status === 'announced') throw new ActionError('Intake can only change before the deadline and announcement.')
    if (pause === (status === 'paused')) return
    const pausedAt = pause ? now : null
    await tx.earnBounty.update({ where: { id }, data: { pausedAt, revision: { increment: 1 } } })
    await recordAudit({
      actorId: user.id, action: pause ? 'earn.intake.pause' : 'earn.intake.resume', entityType: 'EarnBounty', entityId: id,
      before: { pausedAt: bounty.pausedAt?.toISOString() ?? null, revision },
      after: { pausedAt: pausedAt?.toISOString() ?? null, revision: revision + 1 },
    }, tx)
  })
  revalidatePath('/earn')
  revalidatePath(`/earn/${id}`)
  revalidatePath(`/admin/earn/${id}`)
  return { id }
})
