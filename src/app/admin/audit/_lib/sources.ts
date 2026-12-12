import 'server-only'
import { grantShortlistAuditSource } from '@/app/(site)/grants/_lib/shortlist-audit'

// Areas register providers that apply their own visibility rules.
export const restrictedAuditSources = [grantShortlistAuditSource]
