// @vitest-environment jsdom
import assert from 'node:assert/strict'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, test, vi } from 'vitest'

vi.mock('server-only', () => ({}))
const smtp = vi.hoisted(() => ({ sendMail: vi.fn(async (mail: { to: string; subject: string; text: string }) => ({ messageId: `<${mail.to}>` })) }))
vi.mock('nodemailer', () => ({ default: { createTransport: () => smtp } }))
const modes = vi.hoisted((): Record<string, string | undefined> => ({}))
vi.mock('@/lib/db', () => ({
  prisma: { emailSetting: { findUnique: async ({ where }: { where: { kind: string } }) => (modes[where.kind] ? { mode: modes[where.kind] } : null) } },
}))
const pending = vi.hoisted((): (() => Promise<unknown>)[] => [])
vi.mock('next/server', () => ({ after: (task: () => Promise<unknown>) => void pending.push(task) }))
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }), unstable_isUnrecognizedActionError: () => false }))

import { prepareGrantResultEmails, type GrantResult } from '@/app/(site)/grants/_lib/result-emails'
import { EmailConfirmDialog } from '@/components/email-confirm-dialog'
import { useActionToast } from '@/hooks/use-action-toast'
import { EmailConfirmationError, type EmailConfirmation } from '@/lib/action-error'
import { logger } from '@/lib/logger'

const results: GrantResult[] = [
  { to: 'yes1@x.io', project: 'One', outcome: 'APPROVED', applicationId: 'a1' },
  { to: 'no@x.io', project: 'Two', outcome: 'REJECTED', applicationId: 'a2' },
  { to: 'yes2@x.io', project: 'Three', outcome: 'APPROVED', applicationId: 'a3' },
]
const yes = { label: 'Grant approved', recipients: ['yes1@x.io', 'yes2@x.io'] }
const no = { label: 'Grant not approved', recipients: ['no@x.io'] }

const setModes = (approved?: string, rejected?: string) => Object.assign(modes, { 'grant-approved': approved, 'grant-rejected': rejected })
/** The confirmation it asks for; fails if it doesn't ask. */
const asks = async (token?: string, list = results): Promise<EmailConfirmation> => {
  const err = await prepareGrantResultEmails(list, token).then(() => null, (e: unknown) => e)
  assert.ok(err instanceof EmailConfirmationError)
  return err.confirmation
}
const shown = ({ label, recipients, more }: EmailConfirmation) => [{ label, recipients }, ...(more ?? [])]
const flush = async () => { for (const task of pending.splice(0)) await task() }
const sentTo = () => smtp.sendMail.mock.calls.map(([mail]) => mail.to).toSorted()

beforeEach(() => {
  vi.stubEnv('SMTP_HOST', 'smtp.test')
  vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://hub.test')
  vi.spyOn(logger, 'info').mockImplementation(() => {})
  vi.spyOn(logger, 'error').mockImplementation(() => {})
  setModes()
  pending.length = 0
  smtp.sendMail.mockClear()
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const MODES = [undefined, 'off', 'confirm', 'active']
test.each(MODES.flatMap((a) => MODES.map((r) => [a, r] as const)))('approved %s, rejected %s: asks for and sends exactly the right emails', async (approved, rejected) => {
  setModes(approved, rejected)
  const on = (mode?: string) => mode === 'active' || mode === 'confirm'
  // One kind in confirmation is enough to list everything that goes out, active kinds included.
  const toAsk = approved === 'confirm' || rejected === 'confirm' ? [...(on(approved) ? [yes] : []), ...(on(rejected) ? [no] : [])] : []
  let token: string | undefined
  if (toAsk.length) {
    const confirmation = await asks()
    assert.deepEqual(shown(confirmation), toAsk)
    assert.equal(pending.length, 0) // cancelled here: nothing goes out, not even an active kind
    token = confirmation.token
  }
  const { emailed, send } = await prepareGrantResultEmails(results, token)
  const expected = [...(on(rejected) ? no.recipients : []), ...(on(approved) ? yes.recipients : [])]
  assert.equal(emailed, expected.length)
  await flush()
  assert.equal(smtp.sendMail.mock.calls.length, 0) // only `send` sends
  send()
  await flush()
  assert.deepEqual(sentTo(), expected)
})

test('each applicant gets their own outcome, project and link', async () => {
  setModes('active', 'active')
  ;(await prepareGrantResultEmails(results, undefined)).send()
  await flush()
  for (const { to, project, outcome, applicationId } of results) {
    const mail = smtp.sendMail.mock.calls.map(([m]) => m).find((m) => m.to === to)!
    assert.ok(mail.subject.includes(project) && mail.text.includes(`https://hub.test/grants/applications/${applicationId}`))
    assert.equal(/was approved/.test(mail.text), outcome === 'APPROVED')
    assert.equal(/not approved/.test(mail.text), outcome === 'REJECTED')
  }
})

test('a list or outcome that changed between asking and confirming, or a kind switched off or on, asks again', async () => {
  setModes('confirm', 'confirm')
  const { token } = await asks()
  await asks('wrong')
  await asks(token, results.slice(1))
  await asks(token, [...results, { ...results[1]!, to: 'new@x.io' }])
  await asks(token, results.map((r) => ({ ...r, outcome: r.outcome === 'APPROVED' ? 'REJECTED' : 'APPROVED' })))
  setModes('confirm', 'off')
  assert.deepEqual(shown(await asks(token)), [yes])
  setModes('off', 'confirm')
  const onlyRejected = await asks(token)
  assert.deepEqual(shown(onlyRejected), [no])
  setModes('active', 'confirm')
  assert.deepEqual(shown(await asks(onlyRejected.token)), [yes, no])
})

test('an active kind that was in the confirmed dialog is still sent when it switches to confirmation, but not when off', async () => {
  setModes('active', 'confirm')
  const { token } = await asks()
  setModes('confirm', 'confirm') // same emails as shown: no second question
  await prepareGrantResultEmails(results, token)
  setModes('active', 'confirm')
  const { send } = await prepareGrantResultEmails(results, token)
  setModes('confirm', 'off')
  send()
  await flush()
  assert.deepEqual(sentTo(), yes.recipients)
})

test('nobody was asked and a mode changes right before sending: off and unconfirmed emails stay in', async () => {
  setModes('active', 'active')
  const { send } = await prepareGrantResultEmails(results, undefined)
  setModes('confirm', 'off')
  send()
  await flush()
  assert.deepEqual(sentTo(), [])
})

test('one failed email neither throws nor stops the others', async () => {
  setModes('active', 'active')
  smtp.sendMail.mockRejectedValueOnce(new Error('550'))
  const { send } = await prepareGrantResultEmails(results, undefined)
  send()
  await flush()
  assert.equal(smtp.sendMail.mock.calls.length, 3)
})

test('no results: nothing to ask or send', async () => {
  setModes('confirm', 'confirm')
  const { emailed, send } = await prepareGrantResultEmails([], undefined)
  send()
  assert.deepEqual([emailed, pending.length], [0, 0])
})

test('both kinds in confirmation: one dialog shows who gets which email, and one OK is enough', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  setModes('confirm', 'confirm')
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  try {
    let run!: ReturnType<typeof useActionToast>['run']
    const Probe = () => { run = useActionToast().run; return null }
    await act(() => root.render(createElement('div', null, createElement(Probe), createElement(EmailConfirmDialog))))
    const release = vi.fn(async (token?: string) => {
      try {
        const { emailed, send } = await prepareGrantResultEmails(results, token)
        send()
        return { ok: true as const, data: { emailed } }
      } catch (err) {
        return { ok: false as const, error: 'x', confirmEmails: (err as EmailConfirmationError).confirmation }
      }
    })
    const click = (name: string) => act(async () => { [...document.querySelectorAll('button')].find((b) => b.textContent === name)!.click() })
    let result!: Promise<boolean>
    await act(async () => { result = run(release, 'Done') })
    assert.match(document.body.textContent!, /Send 3 emails\?/)
    const list = (label: string) => [...document.querySelectorAll(`[aria-label="Recipients of ${label}"] li`)].map((li) => li.textContent)
    assert.deepEqual([list(yes.label), list(no.label)], [yes.recipients, no.recipients])
    await click('Cancel')
    assert.equal(await result, false)
    assert.deepEqual([release.mock.calls.length, pending.length], [1, 0])

    await act(async () => { result = run(release, 'Done') })
    await click('Send 3 emails')
    assert.equal(await result, true)
    assert.equal(release.mock.calls.length, 3)
    await flush()
    assert.deepEqual(sentTo(), ['no@x.io', 'yes1@x.io', 'yes2@x.io'])
  } finally {
    await act(() => root.unmount())
    host.remove()
  }
})
