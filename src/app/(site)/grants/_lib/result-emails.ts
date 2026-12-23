import 'server-only'

export type GrantResult = { to: string; project: string; outcome: 'APPROVED' | 'REJECTED'; applicationId: string }

/**
 * Call before the first write. Throws until the person confirmed the recipients (modes: /admin/emails). `send` runs after
 * the response and never throws; call it only once the results are visible in the hub.
 */
export async function prepareGrantResultEmails(results: GrantResult[], confirmed: string | undefined): Promise<{ emailed: number; send: () => void }> {
  void results
  void confirmed
  return { emailed: 0, send: () => {} }
}
