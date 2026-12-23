import { EMAIL_MODES, type EmailMode } from '@/lib/email-modes'
import { brandedShell, button, CELL, esc, PARA, SMALL } from '@/lib/email-template'

// Every email the hub sends. PURE (no DB): the stored modes come from `mailer.ts`, the only file that sends.
// Super admins see the list with a preview at /admin/emails and switch each one:
//   active  = sent
//   confirm = the person whose action triggers it sees the recipients first; without their OK nothing happens
//   off     = the action works, no email goes out
// Kinds are persisted (EmailSetting.kind) and logged - only ever ADD. How to add one: docs/emails.md.

type Content = { subject: string; text: string; html: string }
type EmailDef<D> = {
  group: string
  label: string
  /** What someone does to cause it. */
  trigger: string
  recipients: string
  /** Mode while no row exists. Leave it out for a new email: it starts off. */
  default?: EmailMode
  /** Always sent, no switch: turning it off would lock people out or hide an account takeover. */
  locked?: true
  render: (data: D) => Content
  /** Made-up data for the preview. */
  sample: D
}
const define = <D>(def: EmailDef<D>) => def

const cell = (rows: string) => `<tr><td class="m-px" style="${CELL}">${rows}</td></tr>`
const p = (html: string) => `<p style="${PARA}">${html}</p>`

const code = (def: { label: string; trigger: string; what: string; why?: string }) => define<{ otp: string }>({
  group: 'Account', label: def.label, trigger: def.trigger, recipients: 'The address that was entered', locked: true,
  sample: { otp: '123456' },
  render: ({ otp }) => ({
    subject: `${otp} is your team1 Ecosystem Hub ${def.what}`,
    text: `Your team1 Ecosystem Hub ${def.what} is ${otp}.\n\n${def.why ?? ''}It expires in 5 minutes. If you didn't request it, ignore this email and don't share the code.`,
    html: brandedShell({
      preheader: `Your team1 Ecosystem Hub ${def.what} is ${otp}`,
      body: cell(`${p(`${def.why ?? ''}Your team1 Ecosystem Hub ${def.what}:`)}
        <p style="margin:24px 0;text-align:center;font-size:32px;font-weight:600;letter-spacing:0.3em;color:#18181b;font-family:monospace">${esc(otp)}</p>
        ${p('It expires in 5 minutes. If you didn&rsquo;t request it, you can safely ignore this email - and don&rsquo;t share the code.')}`),
    }),
  }),
})

type RoleInvite = { inviter: string; event: string; to: string; url: string }
const roleInvite = (def: { label: string; trigger: string; recipients: string; what: string; cta: string }) => define<RoleInvite>({
  group: 'Hackathons', label: def.label, trigger: def.trigger, recipients: def.recipients, default: 'active',
  sample: { inviter: 'Alex Example', event: 'Example Hackathon', to: 'sam@example.com', url: 'https://hub.team1.network' },
  render: ({ inviter, event, to, url }) => ({
    subject: `${inviter} invited you to ${def.what} ${event}`,
    text: `${inviter} invited you to ${def.what} "${event}" on the team1 Ecosystem Hub.\n\nSign in with ${to} to get started:\n${url}`,
    html: brandedShell({
      preheader: `You're invited to ${def.what} ${event}`,
      body: cell(`${p(`${esc(inviter)} invited you to ${def.what} <strong>${esc(event)}</strong> on the team1 Ecosystem Hub.`)}
        ${p(`Sign in with <strong>${esc(to)}</strong> to get started.`)}
        ${button(url, def.cta)}`),
    }),
  }),
})

type GrantResult = { project: string; url: string }
const grantResult = (def: { label: string; trigger: string; subject: (project: string) => string; before: string; after: string }) => define<GrantResult>({
  group: 'Grants', label: def.label, trigger: def.trigger, recipients: 'The applicant',
  sample: { project: 'Example Project', url: 'https://hub.team1.network/grants/applications/example' },
  render: ({ project, url }) => ({
    subject: def.subject(project),
    text: `${def.before} "${project}" ${def.after}\n\nThe details are in your application:\n${url}`,
    html: brandedShell({
      preheader: def.subject(project),
      body: cell(`${p(`${def.before} <strong>${esc(project)}</strong> ${def.after}`)}
        ${p('The details are in your application.')}
        ${button(url, 'Open your application')}`),
    }),
  }),
})

export const EMAILS = {
  'code:sign-in': code({ label: 'Sign-in code', trigger: 'Someone signs in with their email', what: 'sign-in code' }),
  // Neutral on purpose: anyone can request one for a registered address (captcha + cooldown apply).
  'code:email-verification': code({ label: 'Confirmation code', trigger: 'Someone confirms their current email', what: 'confirmation code' }),
  'code:change-email': code({ label: 'New email code', trigger: 'Someone changes the email of their account', what: 'code for your new email', why: 'Confirm this address as the new email of your account. ' }),
  'email-changed': define<{ newEmail: string }>({
    group: 'Account', label: 'Email changed', trigger: 'The email of an account was changed', recipients: 'The old address', locked: true,
    sample: { newEmail: 'new@example.com' },
    render: ({ newEmail }) => ({
      subject: 'Your team1 Ecosystem Hub email was changed',
      text: `The email of your team1 Ecosystem Hub account was changed to ${newEmail}.\n\nIf this wasn't you, reply to this email right away.`,
      html: brandedShell({
        preheader: 'The email of your team1 Ecosystem Hub account was changed',
        body: cell(`${p(`The email of your team1 Ecosystem Hub account was changed to <strong>${esc(newEmail)}</strong>.`)}
          ${p('If this wasn&rsquo;t you, reply to this email right away.')}`),
      }),
    }),
  }),
  'project-invite': define<{ inviter: string; project: string; to: string; url: string; days: number }>({
    group: 'Projects', label: 'Project invite', trigger: 'A project owner invites a teammate', recipients: 'The invited person', default: 'active',
    sample: { inviter: 'Alex Example', project: 'Example Project', to: 'sam@example.com', url: 'https://hub.team1.network/projects/invite/example', days: 14 },
    render: ({ inviter, project, to, url, days }) => ({
      subject: `${inviter} invited you to ${project} on the team1 Ecosystem Hub`,
      text: `${inviter} invited you to join the team of "${project}" on the team1 Ecosystem Hub.\n\nAccept the invite (sign in with ${to}):\n${url}\n\nThe link expires in ${days} days.`,
      html: brandedShell({
        preheader: `${inviter} invited you to ${project}`,
        body: cell(`${p('Hey,')}
          ${p(`${esc(inviter)} invited you to join the team of <strong>${esc(project)}</strong> on the team1 Ecosystem Hub.`)}
          ${p(`Sign in with ${esc(to)} to accept. The link expires in ${days} days.`)}
          ${button(url, 'Accept invite')}
          <p style="${SMALL}">Or copy this link:<br/>${esc(url)}</p>`),
      }),
    }),
  }),
  'organization-invite': define<{ inviter: string; organization: string; project: string; to: string; url: string; days: number }>({
    group: 'Projects', label: 'Organization invite', trigger: 'An organization admin invites a teammate', recipients: 'The invited person',
    sample: { inviter: 'Alex Example', organization: 'Example Studio', project: 'Example Project', to: 'sam@example.com', url: 'https://hub.team1.network/projects/organizations/invite/example', days: 14 },
    render: ({ inviter, organization, project, to, url, days }) => ({
      subject: 'You’re invited to join a team1 organization',
      text: `${inviter} invited you to join ${organization} on the team1 Ecosystem Hub. Joining also gives you access to ${project}.

Sign in with ${to} to accept:
${url}

The link expires in ${days} days.`,
      html: brandedShell({
        preheader: `You’re invited to join ${organization}`,
        body: cell(`${p(`${esc(inviter)} invited you to join <strong>${esc(organization)}</strong>. Joining also gives you access to ${esc(project)}.`)}
          ${p(`Sign in with ${esc(to)} to accept. This link expires in ${days} days.`)}
          ${button(url, 'Accept invite')}`),
      }),
    }),
  }),
  'organiser-invite': roleInvite({ label: 'Organiser invite', trigger: 'An organiser adds another organiser', recipients: 'The added organiser', what: 'help organise', cta: 'Open the hackathon' }),
  'judge-invite': roleInvite({ label: 'Judge invite', trigger: 'An organiser adds a judge', recipients: 'The added judge', what: 'judge', cta: 'Open judging' }),
  'registration-approved': define<{ event: string; url: string }>({
    group: 'Hackathons', label: 'Registration approved', trigger: 'An organiser approves registrations', recipients: 'Every approved person, up to 100 at once', default: 'confirm',
    sample: { event: 'Example Hackathon', url: 'https://hub.team1.network/events' },
    render: ({ event, url }) => ({
      subject: `You're in - ${event}`,
      text: `Your registration for "${event}" was approved.\n\n${url}`,
      html: brandedShell({
        preheader: `Your registration for ${event} was approved`,
        body: cell(`${p(`Your registration for <strong>${esc(event)}</strong> was approved. Teams form around projects - create one or get invited to one, then submit.`)}${button(url, 'Go to the hackathon')}`),
      }),
    }),
  }),
  'stage-advanced': define<{ project: string; stage: string; event: string; url: string }>({
    group: 'Hackathons', label: 'Team advanced', trigger: 'An organiser advances teams to the next stage', recipients: 'Teammates on the submitted roster of each advanced project', default: 'confirm',
    sample: { project: 'Example Project', stage: 'Finals', event: 'Example Hackathon', url: 'https://hub.team1.network/events' },
    render: ({ project, stage, event, url }) => ({
      subject: `${project} advanced to ${stage}`,
      text: `Congrats - your team advanced to "${stage}" in ${event}.\n\n${url}`,
      html: brandedShell({
        preheader: `You advanced to ${stage}`,
        body: cell(`${p(`Congrats - <strong>${esc(project)}</strong> advanced to <strong>${esc(stage)}</strong> in ${esc(event)}.`)}${button(url, 'See what’s next')}`),
      }),
    }),
  }),
  'grant-approved': grantResult({
    label: 'Grant approved', trigger: 'Staff release a batch with approved applications',
    subject: (project) => `Your Mini Grant application for ${project} was approved`,
    before: 'Congrats - your Mini Grant application for', after: 'was approved.',
  }),
  'grant-rejected': grantResult({
    label: 'Grant not approved', trigger: 'Staff release a batch with applications that were not approved',
    subject: (project) => `Your Mini Grant application for ${project}`,
    before: 'Thank you for applying for a Mini Grant with', after: 'and for the work you put into it. We reviewed your application and it was not approved this time.',
  }),
}

export type EmailKind = keyof typeof EMAILS
export type EmailData<K extends EmailKind> = (typeof EMAILS)[K]['sample']

export const isEmailKind = (kind: string): kind is EmailKind => Object.hasOwn(EMAILS, kind)

/** The registry entry without its data type, for code that handles any kind. */
export const emailDef = (kind: EmailKind) => EMAILS[kind] as EmailDef<unknown>

/** The mode that counts: locked emails are always active, a stored value wins over the default, no default = off. */
export function emailMode(kind: EmailKind, stored: string | undefined): EmailMode {
  const def = emailDef(kind)
  if (def.locked) return 'active'
  if (stored === undefined) return def.default ?? 'off'
  return EMAIL_MODES.find((m) => m === stored) ?? 'off'
}
