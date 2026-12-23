// Client-safe part of the email registry (src/lib/emails.ts uses node:path through the template).
export const EMAIL_MODES = ['active', 'confirm', 'off'] as const
export type EmailMode = (typeof EMAIL_MODES)[number]
export const EMAIL_MODE_LABELS: Record<EmailMode, string> = { active: 'Active', confirm: 'Confirmation', off: 'Off' }
