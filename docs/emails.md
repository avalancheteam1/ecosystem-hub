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
const { kinds, confirmed } = await willEmails({ 'grant-approved': approvedEmails, 'grant-rejected': rejectedEmails }, emailsConfirmed)
// after the writes, per email:
if (kinds.has(kind)) after(() => sendMail(kind, to, data, { confirmed }).catch(() => {}))
```

- If at least one kind is in Confirmation mode, one dialog lists every email that will go out with its recipients, Active kinds included. Cancelling stops the whole action, so nothing is sent. If only Active kinds go out, nobody is asked.
- The token covers exactly the listed kinds and recipients: if that list changes before the OK, the person is asked again.
- `confirmed` is true only if the person saw and confirmed exactly these emails. `kinds` holds the kinds that go out. Off kinds and empty lists are neither listed nor sent.

Example: `prepareGrantResultEmails` (`src/app/(site)/grants/_lib/result-emails.ts`).

A background job has nobody to ask: in Confirmation mode its emails are not sent.
