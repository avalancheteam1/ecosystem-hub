'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { action } from '@/lib/action'
import { prisma } from '@/lib/db'
import { requireFlag } from '@/lib/flag-store'
import { emailsConfirmed } from '@/lib/mailer'
import { confirmedGrantResults, writeGrantRelease } from './release'
import { prepareGrantResultEmails } from './result-emails'

const id = z.string().min(1).max(64)
const releaseSchema = z.object({ batchId: id, decisionIds: z.array(id).min(1).max(1000), emailsConfirmed })

export const releaseGrantBatch = action({ schema: releaseSchema, permission: 'grants.manage' }, async ({ emailsConfirmed, ...input }, user) => {
  await requireFlag('grants')
  const results = await confirmedGrantResults(prisma, input, user.id)
  const { emailed, send } = await prepareGrantResultEmails(
    results.map(({ to, project, outcome, applicationId }) => ({ to, project, outcome, applicationId })), emailsConfirmed,
  )
  // Checks the same ids again under lock: it releases exactly the results the emails were prepared for, or throws.
  await writeGrantRelease(input, user.id)
  send()
  revalidatePath('/grants/applications')
  revalidatePath('/grants/applications/[id]', 'page')
  revalidatePath('/admin/grants')
  revalidatePath('/admin/grants/batches')
  revalidatePath('/admin/grants/applications/[id]', 'page')
  revalidatePath('/projects/[slug]', 'page')
  return { released: results.length, emailed }
})
