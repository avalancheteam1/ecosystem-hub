'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { action, ActionError } from '@/lib/action'
import { recordAudit } from '@/lib/audit'
import { prisma } from '@/lib/db'
import { EMAIL_MODE_LABELS, EMAIL_MODES } from '@/lib/email-modes'
import { emailDef, emailMode, isEmailKind } from '@/lib/emails'
import { sendSystemAlert } from '@/lib/system-alert'

export const setEmailMode = action({ schema: z.object({ kind: z.string().max(100), mode: z.enum(EMAIL_MODES) }), permission: 'superAdmin' }, async ({ kind, mode }, user) => {
  if (!isEmailKind(kind)) throw new ActionError('Unknown email')
  if (emailDef(kind).locked) throw new ActionError('This email is always sent')
  const before = emailMode(kind, (await prisma.emailSetting.findUnique({ where: { kind } }))?.mode)
  await prisma.emailSetting.upsert({ where: { kind }, create: { kind, mode, updatedById: user.id }, update: { mode, updatedById: user.id } })
  await recordAudit({ actorId: user.id, action: 'email.set', entityType: 'EmailSetting', entityId: kind, before: { mode: before }, after: { mode } })
  // No name in the alert (no PII); who it was is in the audit log.
  void sendSystemAlert({ title: `Email ${kind}: ${mode}`, message: `"${emailDef(kind).label}" was set to ${EMAIL_MODE_LABELS[mode]} by a super admin. See /admin/audit`, priority: 2 })
  revalidatePath('/admin/emails')
  return null
})
