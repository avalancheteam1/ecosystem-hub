export const grantAiSettingsId = 'mini-grants'
export const grantAiDailyLimit = 50
export const grantAiRetryLimit = 2

export function grantAiUsageDay(now: Date) {
  return new Date(now.toISOString().slice(0, 10))
}
