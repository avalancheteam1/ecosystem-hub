export function canReleaseGrantBatch({ intakeClosed, ready, previewRevision, blockedRevision }: {
  intakeClosed: boolean
  ready: number
  previewRevision: string
  blockedRevision: string | null
}) {
  return intakeClosed && ready > 0 && previewRevision !== blockedRevision
}

export function canRetryGrantEmail(caseId: string, busy: string | null, unconfirmedRetries: readonly string[]) {
  return busy === null && !unconfirmedRetries.includes(caseId)
}
