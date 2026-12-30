import 'server-only'
import crypto from 'node:crypto'

export const INVITE_DAYS = 14
// Invites can email any address from our domain. Both invite flows share the hourly allowance.
export const MAX_OPEN_INVITES = 20
export const INVITES_PER_HOUR = 20
export const hashInviteToken = (token: string) => crypto.createHash('sha256').update(token).digest('hex')
export const openInvite = (now = new Date()) => ({ acceptedAt: null, revokedAt: null, expiresAt: { gt: now } })
