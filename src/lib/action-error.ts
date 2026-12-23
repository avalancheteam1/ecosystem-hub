/** Throw inside an action handler to show `message` to the caller. Anything else is masked. Pure - safe to import anywhere. */
export class ActionError extends Error {}

/** An ActionError that is also an authorization failure: shown to the caller and recorded as a security event. */
export class ForbiddenError extends ActionError {}

/** What someone must OK before an email goes out. `token` stands for exactly these recipients. */
export type EmailConfirmation = { label: string; recipients: string[]; token: string }

/** The action would send an email that needs confirmation: nothing was done, `useActionToast` asks and calls again. */
export class EmailConfirmationError extends ActionError {
  constructor(readonly confirmation: EmailConfirmation) {
    super('Confirm the emails first')
  }
}
