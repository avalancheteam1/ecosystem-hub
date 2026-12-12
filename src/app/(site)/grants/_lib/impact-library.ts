type ImpactTemplate = {
  title: string
  question: string
  definition: string
  window: string
  evidence: string
} & ({ kind?: 'NUMBER'; unit: string } | { kind: 'STATUS'; statuses: string[] })

export const IMPACT_LIBRARY: { category: string; measures: ImpactTemplate[] }[] = [
  { category: 'Developer tooling', measures: [
    { title: 'Returning project teams', question: 'How many independent projects used the tool more than once?', unit: 'projects', window: '30 days', definition: 'Count independent projects with at least two qualifying builds, deployments, or other agreed uses. Count each organization once.', evidence: 'Dated CI runs, deployment records, or adopter confirmations.' },
    { title: 'Time to first successful deployment', question: 'How long did a first successful deployment take?', unit: 'minutes', window: '30 days', definition: 'Median elapsed time to first success using comparable workflows. Include sample size and completion rate.', evidence: 'Timed runs or onboarding telemetry.' },
  ] },
  { category: 'Payments', measures: [
    { title: 'Returning merchants', question: 'How many merchants received payments on more than one day?', unit: 'merchants', window: '30 days', definition: 'Count live merchants with settled customer payments on two distinct days. Exclude tests, self-payments, and reversals.', evidence: 'Aggregated settlement records.' },
    { title: 'Successful payment rate', question: 'What share of payment attempts settled?', unit: '%', window: '30 days', definition: 'Settled eligible attempts divided by eligible attempts. Deduplicate retries for the same payment.', evidence: 'Payment event summaries with attempt counts.' },
  ] },
  { category: 'On-chain applications', measures: [
    { title: 'Returning active wallets', question: 'How many wallets came back to use the app?', unit: 'wallets', window: '30 days', definition: 'Count wallets completing the agreed core action on two distinct days on the specified network and contracts. Disclose operator, bot, and incentive concentration.', evidence: 'Reproducible query and transaction receipts.' },
    { title: 'Core action completion rate', question: 'What share of started journeys completed the core action?', unit: '%', window: '30 days', definition: 'Eligible journeys that completed the agreed action divided by eligible starts. Use the same observation period for each journey.', evidence: 'App events matched to transaction receipts.' },
  ] },
  { category: 'DeFi', measures: [
    { title: 'Returning liquidity providers', question: 'How many wallets provided liquidity across multiple weeks?', unit: 'wallets', window: '30 days', definition: 'Count eligible wallets with liquidity in specified pools at two or more weekly snapshots. Show concentration and incentives.', evidence: 'Dated pool position snapshots and contract scope.' },
    { title: 'Median daily liquidity', question: 'What was the median daily liquidity?', unit: 'USD', window: '30 days', definition: 'Median daily USD value of eligible positions across 30 snapshots. Deduplicate and disclose material price changes.', evidence: 'Reproducible position query and pricing source.' },
  ] },
  { category: 'Infrastructure and data', measures: [
    { title: 'Active external integrations', question: 'How many external teams used the service in real workflows?', unit: 'teams', window: '30 days', definition: 'Count independent teams with qualifying use in two distinct weeks. Exclude probes and internal traffic.', evidence: 'Aggregated usage logs or adopter attestations.' },
    { title: 'Availability', question: 'What share of scheduled checks succeeded?', unit: '%', window: '30 days', definition: 'Successful eligible checks divided by scheduled checks under the agreed monitoring method. Disclose gaps and exclusions.', evidence: 'Monitoring export with endpoint scope and check cadence.' },
  ] },
  { category: 'Education and workshops', measures: [
    { title: 'Learners who shipped', question: 'How many learners shipped a working project?', unit: 'learners', window: 'Agreed cohort through its deadline', definition: 'Count unique eligible learners whose working projects meet the agreed rubric.', evidence: 'Aggregated cohort summary and reviewed repos or deployments.' },
    { title: 'Completion rate', question: 'What share of learners met the agreed rubric?', unit: '%', window: 'Agreed cohort through its deadline', definition: 'Eligible learners meeting the rubric divided by eligible learners who started. Include dropouts in the denominator.', evidence: 'Aggregated cohort records and assessment summary.' },
  ] },
  { category: 'Community and events', measures: [
    { title: 'Returning contributors', question: 'How many people contributed on more than one day?', unit: 'contributors', window: '30 days', definition: 'Count people making an agreed contribution on two distinct days. Deduplicate across channels.', evidence: 'Contribution records or anonymized organizer logs.' },
    { title: 'Attendees who take a next step', question: 'What share of attendees took the agreed next step?', unit: '%', window: 'Within 30 days of the event', definition: 'Eligible attendees completing the agreed action divided by eligible attendees who checked in. Include attendees without a recorded follow-up.', evidence: 'Aggregated attendance and follow-up records.' },
  ] },
  { category: 'Research and public goods', measures: [
    { title: 'Independent teams reusing the work', question: 'How many independent teams used the funded work?', unit: 'teams', window: '30 days', definition: 'Count independent teams with documented reuse in a decision, integration, or workflow.', evidence: 'Downstream references, pull requests, or adopter confirmations.' },
    { title: 'Independent validation of findings', question: 'What share of selected findings were independently reproduced?', unit: '%', window: 'Agreed validation window', definition: 'Independently reproduced findings divided by the findings selected before validation. Include unsuccessful reproductions.', evidence: 'Reproduction reports, artifact versions, and discrepancies.' },
  ] },
  { category: 'Early pilots', measures: [
    { title: 'Pilot workflow proven', question: 'Did the partner complete the agreed workflow?', kind: 'STATUS', statuses: ['Pending', 'Partially completed', 'Completed'], window: 'Agreed pilot window', definition: 'Record whether the named partner completed the real workflow against the agreed criteria. Describe unmet criteria.', evidence: 'Dated run records and partner confirmation.' },
    { title: 'Pilot workflow improvement', question: 'What changed on the agreed pilot measure?', unit: 'agreed unit', window: 'Agreed baseline and pilot windows', definition: 'Measure the change in one preselected outcome between comparable baseline and pilot runs. Include sample sizes.', evidence: 'Paired run logs and partner confirmation.' },
  ] },
]
