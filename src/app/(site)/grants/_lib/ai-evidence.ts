import { z } from 'zod'
import { PROJECT_MATURITY } from '@/lib/project-maturity'
import { PROJECT_NETWORKS } from '@/lib/project-networks'
import { grantExternalInferenceEvidence, type GrantSourceFinding } from './ai-source-findings'
import { grantExternalHref } from './links'

export interface SubmittedGrantSource {
  status: string
  submittedAt: Date | null
  answers: unknown
  projectVersion: {
    sealedAt: Date | null
    maturity: string | null
    deployedAddresses: unknown
    websiteUrl?: string | null
    socials?: unknown
    githubRepos?: unknown
  } | null
  milestones: readonly unknown[]
}

const maturityKey = z.enum(Object.keys(PROJECT_MATURITY) as (keyof typeof PROJECT_MATURITY)[])
const networkKey = z.enum(['c-chain', 'fuji', 'l1'])
const deploymentRow = z.object({ network: networkKey, address: z.string().trim().min(1) })
const answersSchema = z.object({
  demoUrl: z.string().max(2048).optional(),
  fit: z.string().max(2000).optional(),
  fundingUse: z.string().max(2000).optional(),
  requestedAmount: z.string().regex(/^\d{1,5}(\.\d{1,2})?$/).optional(),
})
const milestoneSchema = z.object({ deliverable: z.string().max(2000), targetDate: z.iso.date().nullish() })

type Criterion = 'avalancheFit' | 'impact' | 'progress' | 'delivery'
interface Evidence {
  criterion: Criterion
  text: string
  kind?: 'deployment' | 'integration' | 'audience' | 'problem' | 'stage' | 'demo' | 'funding' | 'artifact' | 'verified_contract' | 'verified_progress'
}

// Only these Hub-owned labels may leave the Hub. Never include a matched substring or raw input.
const integrationSignals = [
  ['smart contracts', /\bsmart contracts?\b/i],
  ['cross-chain messaging', /\b(?:cross-chain messaging|interchain messaging|avalanche warp messaging)\b/i],
  ['validator operations', /\b(?:validator operations|validator monitoring|validator nodes?)\b/i],
  ['transaction tooling', /\b(?:transaction simulation|transaction indexing|transaction signing)\b/i],
] as const
const audienceSignals = [
  ['developers', /\b(?:developers|builders)\b/i],
  ['validators', /\b(?:validators|node operators)\b/i],
  ['wallet users', /\bwallet users\b/i],
  ['game studios', /\b(?:game studios|game developers)\b/i],
] as const
const problemSignals = [
  ['developer onboarding', /\b(?:developer onboarding|developer setup|setup friction)\b/i],
  ['transaction reliability', /\b(?:failed transactions|transaction failures|transaction reliability)\b/i],
  ['operational visibility', /\b(?:node monitoring|validator monitoring|operational visibility)\b/i],
  ['cross-chain interoperability', /\b(?:interoperability|cross-chain transfers|cross-chain messaging)\b/i],
] as const
const deliverableSignals = [
  ['software implementation', /\b(?:smart contracts?|sdk|api|integration|prototype|source code)\b/i],
  ['testing', /\b(?:test suite|integration tests?|automated tests?|load test|security review|audit)\b/i],
  ['documentation', /\b(?:documentation|setup guide|tutorial|reference example)\b/i],
  ['deployment or pilot', /\b(?:mainnet deployment|fuji deployment|pilot|public release)\b/i],
] as const

function labels(value: string | undefined, signals: readonly (readonly [string, RegExp])[]) {
  return signals.filter(([, pattern]) => pattern.test(value ?? '')).map(([label]) => label).join(', ')
}

function integrationLabels(fit: string) {
  const clauses = fit.split(/[.!?;\n]+|\b(?:but|however|instead)\b|(?:,|\band\b)\s+(?=we\b)/i)
  const negationBefore = /\b(?:no|never|without|cannot|not(?!\s+(?:only|just)\b)|\w+n['’]t)\b/i
  const negationAfter = /^\s+(?:isn['’]t|aren['’]t|wasn['’]t|weren['’]t|(?:is|are|was|were)\s+not)\s+(?:currently\s+)?(?:used|supported|implemented|planned|enabled|included|in scope|part of)\b/i
  return integrationSignals.filter(([, pattern]) => clauses.some(clause => {
    // Check each occurrence within its clause so an explicit denial cannot supply integration evidence.
    const matches = clause.matchAll(new RegExp(pattern.source, 'gi'))
    return Array.from(matches).some(match =>
      !negationBefore.test(clause.slice(0, match.index)) &&
      !negationAfter.test(clause.slice(match.index + match[0].length)),
    )
  })).map(([label]) => label).join(', ')
}

/** Project only closed-vocabulary facts from the exact submitted revision. */
export function grantInferenceEvidence(submission: SubmittedGrantSource, findings: readonly GrantSourceFinding[] = [], useClaimEvidence = true): Evidence[] {
  const { projectVersion } = submission
  if (submission.status !== 'SUBMITTED' || !submission.submittedAt || !projectVersion?.sealedAt) return []
  const evidence: Evidence[] = []
  const networks = new Set<z.infer<typeof networkKey>>()
  if (Array.isArray(projectVersion.deployedAddresses)) {
    for (const row of projectVersion.deployedAddresses) {
      const deployment = deploymentRow.safeParse(row)
      if (deployment.success) networks.add(deployment.data.network)
    }
  }
  for (const network of networkKey.options) {
    if (networks.has(network)) evidence.push({
      criterion: 'avalancheFit', kind: 'deployment', text: `The project reports a deployment on ${PROJECT_NETWORKS[network].label}.`,
    })
  }

  const maturity = maturityKey.safeParse(projectVersion.maturity)
  if (maturity.success) evidence.push({
    criterion: 'progress', kind: 'stage', text: `The applicant selected ${PROJECT_MATURITY[maturity.data].label} as the project stage.`,
  })

  const answers = answersSchema.safeParse(submission.answers).data
  const integrations = integrationLabels(answers?.fit ?? '')
  if (integrations) evidence.push({ criterion: 'avalancheFit', kind: 'integration', text: `The fit answer mentions ${integrations}.` })
  const audience = labels(answers?.fit, useClaimEvidence ? [...audienceSignals, ['institutions', /\b(?:institutions|exchanges)\b/i]] : audienceSignals)
  if (audience) evidence.push({ criterion: 'impact', kind: 'audience', text: `The fit answer mentions ${audience} as a possible audience.` })
  const problems = labels(answers?.fit, useClaimEvidence ? [...problemSignals, ['identity and compliance', /\b(?:compliance|attestations?|identity verification)\b/i]] : problemSignals)
  if (problems) evidence.push({ criterion: 'impact', kind: 'problem', text: `The fit answer mentions ${problems} as a possible problem area.` })
  if (evidence.length === 0) return evidence

  if (answers?.demoUrl && grantExternalHref(answers.demoUrl)) {
    const demo = findings.find((finding) => finding.source === 'demo')
    evidence.push({
      criterion: 'progress',
      kind: demo?.outcome === 'missing' && !URL.parse(answers.demoUrl)?.search ? undefined : 'demo',
      text: demo ? 'The applicant supplied a demo link.' : 'The applicant supplied a demo link. It has not been inspected.',
    })
  }
  const amount = Number(answers?.requestedAmount)
  if (amount >= 1 && amount <= 10_000) {
    const band = amount <= 2_500 ? '$1 to $2,500' : amount <= 5_000 ? 'over $2,500 to $5,000' : 'over $5,000 to $10,000'
    const fundedWork = labels(answers?.fundingUse, deliverableSignals)
    evidence.push({
      criterion: 'delivery', kind: fundedWork ? 'funding' : undefined,
      text: `The request is in the ${band} funding band.${fundedWork ? ` The funding answer mentions ${fundedWork}.` : ''}`,
    })
  }
  submission.milestones.slice(0, 3).forEach((value, index) => {
    const milestone = milestoneSchema.safeParse(value).data
    if (!milestone) return
    const work = labels(milestone.deliverable, deliverableSignals)
    if (!work) return
    const acceptance = /\b(?:test suite|automated tests?|integration tests?|load test|setup guide|public release)\b/i.test(milestone.deliverable)
    const timing = milestone.targetDate ? ' It has a target date.' : ''
    evidence.push({
      criterion: 'delivery', kind: acceptance ? 'artifact' : undefined,
      text: `Milestone ${index + 1} mentions ${work}.${acceptance ? ' It names a test or a reviewable artifact.' : ''}${timing}`,
    })
  })
  const external = grantExternalInferenceEvidence(findings)
  if (!useClaimEvidence) return evidence.concat(external)
  return evidence.concat(external.flatMap<Evidence>((item, index) => {
    const { source, outcome, release } = findings[index]
    if (outcome === 'contract_present') return [
      { ...item, kind: 'verified_contract' },
      { criterion: 'progress', kind: 'verified_progress', text: 'Contract code exists at the address documented by the linked repository. Product functionality remains unverified.' },
    ]
    if ((source === 'github' && release) || outcome === 'probe_passed') return [{ ...item, kind: 'verified_progress' }]
    return [item]
  }))
}
