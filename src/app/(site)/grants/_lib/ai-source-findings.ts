import { z } from 'zod'
import { grantExternalHref } from './links'

const outcomes = [
  'page_responded', 'account_found', 'post_found', 'missing', 'unavailable', 'credential_required', 'unsupported_url',
  'repository_read', 'contract_present', 'contract_unlinked', 'contract_absent', 'activity_sample', 'probe_passed', 'probe_mismatch',
] as const

export const grantSourceFindingsSchema = z.array(z.strictObject({
  source: z.enum(['website', 'demo', 'x_account', 'x_post', 'github', 'c-chain', 'fuji', 'activity', 'contract_probe']),
  href: z.string().max(2048).refine((value) => grantExternalHref(value) === value),
  outcome: z.enum(outcomes),
  checkedAt: z.iso.datetime(),
  block: z.string().regex(/^0x[0-9a-f]{1,14}$/).optional(),
  blob: z.string().regex(/^[0-9a-f]{40}$/).optional(),
  release: z.boolean().optional(),
  sample: z.strictObject({
    transactions: z.number().int().min(0).max(25),
    distinctCallers: z.number().int().min(0).max(25),
  }).optional(),
})).max(12)

export const grantClaimFindingsSchema = z.strictObject({
  version: z.literal(2),
  findings: grantSourceFindingsSchema,
})

export function readGrantSourceFindings(input: unknown) {
  return grantClaimFindingsSchema.safeParse(input).data?.findings ?? grantSourceFindingsSchema.safeParse(input).data ?? []
}

export type GrantSourceFinding = z.infer<typeof grantSourceFindingsSchema>[number]

export const grantSourceLabels = {
  website: 'Project website',
  demo: 'Submitted demo',
  x_account: 'Project X account',
  x_post: 'Project X post',
  github: 'Submitted GitHub repository',
  'c-chain': 'Avalanche C-Chain contract',
  fuji: 'Fuji testnet contract',
  activity: 'C-Chain transaction sample',
  contract_probe: 'Project-defined contract read',
} satisfies Record<GrantSourceFinding['source'], string>

export const grantSourceOutcomeLabels = {
  page_responded: 'Page responded',
  account_found: 'Public account found',
  post_found: 'Public post found',
  missing: 'Source not found',
  unavailable: 'Couldn’t check',
  credential_required: 'Connector needs credentials',
  unsupported_url: 'Couldn’t check this link',
  repository_read: 'Published repository checked',
  contract_present: 'Code found at project-documented address',
  contract_unlinked: 'Code found; project connection unconfirmed',
  contract_absent: 'No contract code at checked block',
  activity_sample: 'Recent transactions sampled',
  probe_passed: 'Read matched the published expectation',
  probe_mismatch: 'Read differed from the published expectation',
} satisfies Record<GrantSourceFinding['outcome'], string>

export function grantExternalInferenceEvidence(findings: readonly GrantSourceFinding[]) {
  return findings.map(({ source, outcome, sample, release }) => {
    const label = grantSourceLabels[source]
    const observed = grantSourceOutcomeLabels[outcome]
    const criterion = source === 'c-chain' || source === 'fuji' ? 'avalancheFit'
      : source === 'activity' ? 'impact' : 'progress'
    const detail = sample
      ? ` Of ${sample.transactions} indexed transactions sampled for one contract, ${sample.distinctCallers} distinct ${sample.distinctCallers === 1 ? 'sender made' : 'senders made'} successful direct calls. Product-wide or off-chain usage was not measured.`
      : release ? ' GitHub lists a published release.' : ''
    return { criterion, text: `${label} check: ${observed}.${detail}` } as const
  })
}
