/** `endsAt` is the exclusive UTC cutoff. */
export const grantIntakeClosed = (endsAt: Date, now: Date) => endsAt <= now

/** The confirmed decisions are exactly the held ones, in any order. */
export function sameGrantDecisions(confirmed: string[], held: string[]) {
  const ids = new Set(confirmed)
  return ids.size === held.length && held.every((id) => ids.has(id))
}

const count = (n: number, noun: string) => `${n} ${n === 1 ? noun : `${noun}s`}`
export const grantResultCount = (n: number) => count(n, 'result')

export function grantReleaseMessage({ released, emailed }: { released: number; emailed: number }) {
  return `Released ${grantResultCount(released)} - ${emailed ? `sending ${count(emailed, 'email')}` : 'no emails sent'}`
}
