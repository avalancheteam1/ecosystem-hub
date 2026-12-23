/** Throw inside an action handler to show `message` to the caller. Anything else is masked. Pure - safe to import anywhere. */
export class ActionError extends Error {}

/** An ActionError that is also an authorization failure: shown to the caller and recorded as a security event. */
export class ForbiddenError extends ActionError {}

export type EmailRecipients = { label: string; recipients: string[] }

/** What someone must OK before emails go out: one email, and in `more` any others of the same action. `token` stands for exactly these emails and recipients. */
export type EmailConfirmation = EmailRecipients & { more?: EmailRecipients[]; token: string }

/** The action would send an email that needs confirmation: nothing was done, `useActionToast` asks and calls again. */
export class EmailConfirmationError extends ActionError {
  constructor(readonly confirmation: EmailConfirmation) {
    super('Confirm the emails first')
  }
}
