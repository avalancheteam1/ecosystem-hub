import { test } from 'vitest'
import assert from 'node:assert/strict'
import { emailDef, emailMode, EMAILS, type EmailKind } from '@/lib/emails'

const kinds = Object.keys(EMAILS) as EmailKind[]

test('bulk emails ask first, codes can’t be switched off', () => {
  const modes = Object.fromEntries(kinds.map((kind) => [kind, emailMode(kind, undefined)]))
  assert.deepEqual(modes, {
    'code:sign-in': 'active', 'code:email-verification': 'active', 'code:change-email': 'active', 'email-changed': 'active',
    'project-invite': 'active', 'organization-invite': 'off', 'organiser-invite': 'active', 'judge-invite': 'active',
    'registration-approved': 'confirm', 'stage-advanced': 'confirm',
    'grant-approved': 'off', 'grant-rejected': 'off',
  })
  assert.equal(emailMode('code:sign-in', 'off'), 'active')
  assert.equal(emailMode('project-invite', 'off'), 'off')
  assert.equal(emailMode('project-invite', 'nonsense'), 'off')
})

test('every email renders its preview, with user text escaped', () => {
  for (const kind of kinds) {
    const def = emailDef(kind)
    const { subject, text, html } = def.render(def.sample)
    assert.ok(subject && text && html.includes('cid:logo'), kind)
    assert.ok(!/undefined|\[object/.test(subject + text + html), kind)
  }
  const { html } = EMAILS['stage-advanced'].render({ project: '<script>x</script>', stage: 'S', event: 'E', url: 'https://x.io' })
  assert.ok(!html.includes('<script>'))
  for (const kind of ['grant-approved', 'grant-rejected'] as const) {
    const url = 'https://x.io/grants/applications/1'
    const mail = EMAILS[kind].render({ project: '<script>x</script>', url })
    assert.ok(!mail.html.includes('<script>') && mail.html.includes('&lt;script&gt;'), kind)
    assert.ok(mail.html.includes(url) && mail.text.includes(url), kind)
  }
})
