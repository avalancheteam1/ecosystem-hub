export type DefaultBountyTerms = { version: string; markdown: string; submitNotice: string }

export function approvedDefaultBountyTerms(): DefaultBountyTerms | null {
  // Populate only with team1-approved copy. Do not treat the review draft as accepted terms.
  return null
}

export function hasBountyTerms(additional: string | null | undefined): boolean {
  return !!additional?.trim() || approvedDefaultBountyTerms() !== null
}
