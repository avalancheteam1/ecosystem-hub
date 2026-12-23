# Emails

Every email the hub sends is an entry in `EMAILS` (`src/lib/emails.ts`): text, trigger, recipients, preview data. Super admins see them at `/admin/emails` and set each one to a mode (`EmailSetting`, no row = the entry's default). A change is audited (`email.set`).

| Mode | Effect |
|---|---|
| Active | Sent. |
| Confirmation | The person whose action triggers it sees the recipients first. Without their OK the action does nothing. |
| Off | The action works, no email goes out. |

- `sendMail(kind, to, data)` (`src/lib/mailer.ts`) is the only way to send, and checks the mode itself. If it can't read the mode, it sends nothing.
- `locked` emails (sign-in codes, "email changed") are always sent: off would lock people out or hide an account takeover.

## Adding an email
1. Add the entry to `EMAILS`. Leave out `default`, so it starts **off** until a super admin switches it on. Kinds are persisted: only ever add.
2. In the action, take `emailsConfirmed` in the schema and call `const emailed = await willEmail(kind, recipients, emailsConfirmed)` after the checks and **before the first write**. Pass one recipient per email.
3. Send only `if (emailed)`, to exactly those recipients: `sendMail(kind, to, data, { confirmed: true })`, in `after()` with `.catch(() => {})`.
4. In the UI, pass the token through: `run((emailsConfirmed) => myAction({ ..., emailsConfirmed }), ...)`. `useActionToast` shows the dialog. Return `emailed` if the toast mentions the email.

### Several kinds from one action
`willEmail` knows one kind and one token, so calling it twice would ask forever. Call `willEmails` once instead, also before the first write:

```ts
const sending = await willEmails({ 'grant-approved': approvedEmails, 'grant-rejected': rejectedEmails }, emailsConfirmed)
// after the writes, per email:
if (sending.has(kind)) after(() => sendMail(kind, to, data, { confirmed: sending.get(kind) === 'confirm' }).catch(() => {}))
```

- One dialog lists the recipients per email, only for kinds in Confirmation mode. Cancelling stops the whole action, so Active kinds are not sent either.
- The token covers exactly those kinds and recipients: if a mode or a list changes before the OK, the person is asked again.
- `sending` holds the kinds that go out. Off kinds and empty lists are not in it.

Example: `prepareGrantResultEmails` (`src/app/(site)/grants/_lib/result-emails.ts`).

A background job has nobody to ask: in Confirmation mode its emails are not sent.
