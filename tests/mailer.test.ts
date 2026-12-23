import { afterEach, test, vi } from 'vitest'
import assert from 'node:assert/strict'

vi.mock('server-only', () => ({}))
const smtp = vi.hoisted(() => ({ sendMail: vi.fn(async (): Promise<{ messageId: string }> => ({ messageId: '<1@hub>' })) }))
vi.mock('nodemailer', () => ({ default: { createTransport: () => smtp } }))

const db = vi.hoisted(() => ({ emailSetting: { findUnique: vi.fn(async (): Promise<{ mode: string } | null> => null) } }))
vi.mock('@/lib/db', () => ({ prisma: db }))

import { EmailConfirmationError } from '@/lib/action-error'
import { logger } from '@/lib/logger'
import { sendMail, willEmail, willEmails } from '@/lib/mailer'

const mail = ['code:sign-in', 'a@x.io', { otp: '123456' }] as const
const advanced = { project: 'P', stage: 'S', event: 'E', url: 'https://x.io' }

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  smtp.sendMail.mockClear()
})

test('without SMTP in development the mail is logged instead of sent', async () => {
  vi.stubEnv('SMTP_HOST', '')
  vi.stubEnv('NODE_ENV', 'development')
  const log = vi.spyOn(console, 'info').mockImplementation(() => {})
  await sendMail(...mail)
  assert.ok(log.mock.calls.some((c) => String(c[0]).includes('123456')))
})

test('without SMTP in production sending fails loudly', async () => {
  vi.stubEnv('SMTP_HOST', '')
  vi.stubEnv('NODE_ENV', 'production')
  const error = vi.spyOn(logger, 'error').mockImplementation(() => {})
  await assert.rejects(sendMail(...mail), /SMTP/)
  assert.equal((error.mock.calls[0]![0] as unknown as { event: string }).event, 'mail.failed')
})

test('a sent or failed mail leaves one log line: kind and hashed address, never the address, subject or code', async () => {
  vi.stubEnv('SMTP_HOST', 'smtp.test')
  vi.stubEnv('NODE_ENV', 'production')
  vi.stubEnv('LOG_HASH_SECRET', 'k')
  const info = vi.spyOn(logger, 'info').mockImplementation(() => {})
  const error = vi.spyOn(logger, 'error').mockImplementation(() => {})
  await sendMail(...mail)
  const sent = info.mock.calls[0]![0] as unknown as Record<string, unknown>
  assert.deepEqual({ event: sent.event, kind: sent.kind, messageId: sent.messageId }, { event: 'mail.sent', kind: 'code:sign-in', messageId: '<1@hub>' })
  assert.match(String(sent.toHash), /^[0-9a-f]{64}$/)
  assert.ok(!JSON.stringify(sent).includes('a@x.io') && !JSON.stringify(sent).includes('123456'))
  assert.equal((smtp.sendMail.mock.calls[0] as unknown as [{ kind?: string }])[0].kind, undefined)

  smtp.sendMail.mockRejectedValueOnce(new Error('550 rejected'))
  await assert.rejects(sendMail(...mail), /550/)
  const failed = error.mock.calls[0]![0] as unknown as Record<string, unknown>
  assert.deepEqual({ event: failed.event, kind: failed.kind, toHash: failed.toHash }, { event: 'mail.failed', kind: 'code:sign-in', toHash: sent.toHash })
})

function live(mode: string | null) {
  vi.stubEnv('SMTP_HOST', 'smtp.test')
  vi.spyOn(logger, 'info').mockImplementation(() => {})
  vi.spyOn(logger, 'error').mockImplementation(() => {})
  db.emailSetting.findUnique.mockReset().mockResolvedValue(mode ? { mode } : null)
}

test('off sends nothing, and confirmation sends nothing unless the caller says it was confirmed', async () => {
  live('off')
  await sendMail('stage-advanced', 'a@x.io', advanced, { confirmed: true })
  live('confirm')
  await sendMail('stage-advanced', 'a@x.io', advanced)
  assert.equal(smtp.sendMail.mock.calls.length, 0)
  await sendMail('stage-advanced', 'a@x.io', advanced, { confirmed: true })
  assert.equal(smtp.sendMail.mock.calls.length, 1)
})

test('a mode that can’t be read sends nothing, but sign-in codes never depend on it', async () => {
  live(null)
  db.emailSetting.findUnique.mockRejectedValue(new Error('db down'))
  await assert.rejects(sendMail('project-invite', 'a@x.io', { inviter: 'A', project: 'P', to: 'a@x.io', url: 'https://x.io', days: 14 }), /db down/)
  assert.equal(smtp.sendMail.mock.calls.length, 0)
  await sendMail(...mail)
  assert.equal(smtp.sendMail.mock.calls.length, 1)
})

test('willEmail asks for exactly these recipients, one entry per email', async () => {
  live('confirm')
  const ask = (to: string[], token?: string) => willEmail('stage-advanced', to, token).catch((err) => err as EmailConfirmationError)
  const first = await ask(['b@x.io', 'a@x.io', 'b@x.io'])
  assert.ok(first instanceof EmailConfirmationError)
  assert.deepEqual(first.confirmation.recipients, ['a@x.io', 'b@x.io', 'b@x.io'])
  assert.equal(await ask(['a@x.io', 'b@x.io', 'b@x.io'], first.confirmation.token), true)
  assert.ok(await ask(['a@x.io', 'b@x.io', 'b@x.io', 'c@x.io'], first.confirmation.token) instanceof EmailConfirmationError)
  assert.equal(await ask([]), false)
  live('off')
  assert.equal(await ask(['a@x.io']), false)
  live('active')
  assert.equal(await ask(['a@x.io']), true)
})

test('willEmails asks once for all kinds, and its token fits only these kinds and lists', async () => {
  live('confirm')
  const ask = (emails: Parameters<typeof willEmails>[0], token?: string) => willEmails(emails, token).catch((err) => err as EmailConfirmationError)
  const emails = { 'registration-approved': ['b@x.io', 'a@x.io'], 'stage-advanced': ['c@x.io'], 'judge-invite': [] }
  const asked = await ask(emails)
  assert.ok(asked instanceof EmailConfirmationError)
  const { token, ...shown } = asked.confirmation
  assert.deepEqual(shown, { label: 'Registration approved', recipients: ['a@x.io', 'b@x.io'], more: [{ label: 'Team advanced', recipients: ['c@x.io'] }] })
  assert.deepEqual(await ask(emails, token), { kinds: new Set(['registration-approved', 'stage-advanced']), confirmed: true })
  assert.ok(await ask({ ...emails, 'stage-advanced': ['a@x.io'], 'registration-approved': ['b@x.io', 'c@x.io'] }, token) instanceof EmailConfirmationError)
  assert.ok(await ask({ 'registration-approved': emails['registration-approved'] }, token) instanceof EmailConfirmationError)
  const single = await willEmail('stage-advanced', ['c@x.io'], undefined).catch((err) => err as EmailConfirmationError)
  assert.ok(single instanceof EmailConfirmationError && !('more' in single.confirmation))
})
