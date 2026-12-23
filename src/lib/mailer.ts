import { createHash } from 'node:crypto'
import nodemailer, { type Transporter } from 'nodemailer'
import { z } from 'zod'
import { EmailConfirmationError } from '@/lib/action-error'
import { prisma } from '@/lib/db'
import { logoAttachment } from '@/lib/email-template'
import type { EmailMode } from '@/lib/email-modes'
import { emailDef, emailMode, type EmailData, type EmailKind } from '@/lib/emails'
import { logger } from '@/lib/logger'
import { hashIdentifier } from '@/lib/security-events'

// SMTP mail. In development without SMTP_HOST the mail is printed to the
// console (so OTP sign-in works locally); in production a missing SMTP config
// is an error - never silently drop a sign-in code. The texts are in `EMAILS`
// (src/lib/emails.ts); the logo they reference as cid:logo is attached here.
//
// Super admins switch each email at /admin/emails. The mode is checked here, right before sending, so no caller
// can get around it. If it can't be read, nothing is sent.
//
// Every mail leaves one log line (`mail.sent` / `mail.failed` / `mail.skipped`), so "did it go out?" has an answer: `kind`
// (a short fixed label, never user data) and the hashed address. Never the address, subject or text -
// a sign-in code is in the subject. "sent" means the SMTP server accepted it, not that it was delivered.
// Failures are logged here; callers only decide whether they may fail (`.catch(() => {})`).

let transporter: Transporter | undefined

/** Read fresh every time (emails are rare), so switching one off counts right away. Locked ones don't need the table. */
async function currentMode(kind: EmailKind): Promise<EmailMode> {
  if (emailDef(kind).locked) return 'active'
  return emailMode(kind, (await prisma.emailSetting.findUnique({ where: { kind }, select: { mode: true } }))?.mode)
}

/** Schema for the token `useActionToast` passes back once the person confirmed. */
export const emailsConfirmed = z.string().max(64).optional()

/**
 * Call before an action writes anything: whether it will send this email to `recipients`. In `confirm` mode it throws
 * until `confirmed` is the token for exactly these recipients, so a list that changed meanwhile is asked again.
 */
export async function willEmail(kind: EmailKind, recipients: string[], confirmed: string | undefined): Promise<boolean> {
  return (await willEmails({ [kind]: recipients }, confirmed)).kinds.has(kind)
}

/**
 * `willEmail` for an action that sends several kinds. If one of them needs confirmation, it asks once for everything that
 * will go out, active kinds included, with one token. Never call `willEmail` twice instead: each call only knows its own
 * token, so the person would be asked forever.
 * Returns the kinds to send, and whether the person saw and confirmed exactly these emails: pass that on to `sendMail`.
 */
export async function willEmails(emails: Partial<Record<EmailKind, string[]>>, token: string | undefined): Promise<{ kinds: Set<EmailKind>; confirmed: boolean }> {
  const sending: { kind: EmailKind; to: string[] }[] = []
  let mustAsk = false
  for (const [kind, recipients] of Object.entries(emails) as [EmailKind, string[]][]) {
    if (!recipients.length) continue
    const mode = await currentMode(kind)
    if (mode === 'off') continue
    if (mode === 'confirm') mustAsk = true
    sending.push({ kind, to: recipients.toSorted() }) // one entry per email: someone on two advanced teams gets two
  }
  const expected = createHash('sha256').update(JSON.stringify(sending)).digest('hex')
  const confirmed = token === expected
  if (mustAsk && !confirmed) {
    const [first, ...more] = sending.map(({ kind, to }) => ({ label: emailDef(kind).label, recipients: to }))
    throw new EmailConfirmationError({ ...first!, ...(more.length && { more }), token: expected })
  }
  return { kinds: new Set(sending.map(({ kind }) => kind)), confirmed }
}

/** `confirmed: true` only after `willEmail` or `willEmails`; without it an email in `confirm` mode is not sent. */
export async function sendMail<K extends EmailKind>(kind: K, to: string, data: EmailData<K>, { confirmed = false }: { confirmed?: boolean } = {}): Promise<void> {
  const trace = { kind, toHash: hashIdentifier(to) }
  try {
    const mode = await currentMode(kind)
    if (mode === 'off' || (mode === 'confirm' && !confirmed)) {
      logger.info({ event: 'mail.skipped', ...trace, mode }, 'mail')
      return
    }
    await deliver({ to, ...emailDef(kind).render(data) }, trace)
  } catch (err) {
    logger.error({ err, event: 'mail.failed', ...trace }, 'mail')
    throw err
  }
}

async function deliver(mail: { to: string; subject: string; text: string; html: string }, trace: { kind: string; toHash: string | undefined }): Promise<void> {
  if (!process.env.SMTP_HOST && process.env.NODE_ENV !== 'production') {
    // Deliberate dev-only exception: codes are printed in the `pnpm dev` console and must never go through the log pipeline.
    console.info(`[mailer] (dev, not sent) to=${mail.to} subject="${mail.subject}"\n${mail.text}`)
    return
  }
  if (!process.env.SMTP_HOST) throw new Error('SMTP is not configured (SMTP_HOST missing)')
  // Pooled: bulk sends (registration approvals, stage advances) share a few connections instead of one each.
  transporter ??= nodemailer.createTransport({
    pool: true,
    maxConnections: 5,
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } : undefined,
  })
  const info = await transporter.sendMail({
    from: process.env.MAIL_FROM || 'team1 Ecosystem Hub <hub@team1.network>',
    ...mail,
    attachments: [logoAttachment()],
  })
  logger.info({ event: 'mail.sent', ...trace, messageId: info.messageId }, 'mail')
}
