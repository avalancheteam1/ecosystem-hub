const hasCredentials = (url: URL) => Boolean(url.username || url.password)

export function grantUrlHasCredentials(value: string) {
  const url = URL.parse(value)
  return url !== null && hasCredentials(url)
}

export function grantExternalHref(value: string) {
  if (!/^https?:\/\//i.test(value)) return null
  const url = URL.parse(value)
  return url && !hasCredentials(url) ? url.href : null
}
