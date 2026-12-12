'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { action, ActionError } from '@/lib/action'
import { recordAudit } from '@/lib/audit'
import { prisma } from '@/lib/db'
import { committeeSeatError } from './access-roster'

const userId = z.string().min(1).max(128)
const permission = 'grants.review'
const seatName = z.enum(['Member', 'Chair', 'Alternate'])
const roles = { Member: 'MEMBER', Chair: 'CHAIR', Alternate: 'ALTERNATE' } as const

export const setGrantsAccess = action({
  permission: 'superAdmin',
  schema: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('reviewer'), userId, grant: z.boolean() }),
    z.object({ kind: z.literal('committee'), userId, seat: seatName.nullable(), expectedSeat: seatName.optional() }),
  ]),
}, async (input, actor) => {
  const { userId } = input
  if (!(await prisma.user.findUnique({ where: { id: userId }, select: { id: true } }))) throw new ActionError('User not found')

  if (input.kind === 'reviewer') {
    // Mutate only this permission. Concurrent edits to unrelated grants remain intact.
    const changed = input.grant
      ? await prisma.userPermission.createMany({ data: { userId, permission, grantedById: actor.id }, skipDuplicates: true })
      : await prisma.userPermission.deleteMany({ where: { userId, permission } })
    if (changed.count) await recordAudit({ actorId: actor.id, action: input.grant ? 'grants.reviewer.grant' : 'grants.reviewer.revoke', entityType: 'User', entityId: userId, before: { directReviewer: !input.grant }, after: { directReviewer: input.grant } })
    revalidatePath(`/admin/access/users/${userId}`)
  } else {
    const role = input.seat ? roles[input.seat] : null
    const result = await prisma.$transaction(async (tx) => {
      // Check capacity and write under the same lock, including concurrent assignments.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('grants.committee.roster'))`
      const current = await tx.grantCommitteeSeat.findUnique({ where: { userId } })
      if ((current?.role ?? null) === role) return null
      if (!role) {
        if (!input.expectedSeat || current?.role !== roles[input.expectedSeat]) throw new ActionError('This committee seat changed. Refresh the roster and try again.')
        await tx.grantCommitteeSeat.delete({ where: { userId } })
        return { before: current?.role ?? null, after: null }
      }
      if (current) throw new ActionError('This user already has a committee seat. Refresh the roster and try again.')
      const seats = await tx.grantCommitteeSeat.findMany({ select: { role: true } })
      const error = committeeSeatError(seats.map((seat) => seat.role), role)
      if (error) throw new ActionError(error)
      await tx.grantCommitteeSeat.create({ data: { userId, role } })
      return { before: null, after: role }
    })
    if (result) await recordAudit({ actorId: actor.id, action: role ? 'grants.committee.appoint' : 'grants.committee.remove', entityType: 'User', entityId: userId, before: { role: result.before }, after: { role: result.after } })
  }

  revalidatePath('/admin/grants/access')
  return null
})
