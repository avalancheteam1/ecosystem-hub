import 'server-only'
import { after } from 'next/server'
import { sendMail, willEmails } from '@/lib/mailer'

export type GrantResult = { to: string; project: string; outcome: 'APPROVED' | 'REJECTED'; applicationId: string }

const siteUrl = () => process.env.NEXT_PUBLIC_SITE_URL || 'https://hub.team1.network'
const kindOf = (result: GrantResult) => result.outcome === 'APPROVED' ? 'grant-approved' : 'grant-rejected'

/**
 * Call before the first write. Throws until the person confirmed the recipients (modes: /admin/emails). `send` runs after
 * the response and never throws; call it only once the results are visible in the hub.
 */
export async function prepareGrantResultEmails(results: GrantResult[], token: string | undefined): Promise<{ emailed: number; send: () => void }> {
  const to = (outcome: GrantResult['outcome']) => results.filter((r) => r.outcome === outcome).map((r) => r.to)
  const { kinds, confirmed } = await willEmails({ 'grant-approved': to('APPROVED'), 'grant-rejected': to('REJECTED') }, token)
  const mails = results.filter((r) => kinds.has(kindOf(r)))
  return {
    emailed: mails.length,
    send: () => {
      if (!mails.length) return
      after(() => Promise.allSettled(mails.map((r) =>
        sendMail(kindOf(r), r.to, { project: r.project, url: `${siteUrl()}/grants/applications/${r.applicationId}` }, { confirmed }), // failures are logged by sendMail
      )))
    },
  }
}
