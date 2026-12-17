import { Resolver } from 'node:dns/promises'
import { request } from 'node:https'
import { BlockList, isIP } from 'node:net'

const nonPublicV4 = new BlockList()
for (const [address, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 3],
] as const) nonPublicV4.addSubnet(address, prefix)

export function publicPageHost(url: URL) {
  return url.protocol === 'https:' && !url.port && !url.username && !url.password &&
    url.hostname.includes('.') && !isIP(url.hostname) &&
    !/\.(?:localhost|local|internal|test|invalid|example|home\.arpa)\.?$/i.test(url.hostname)
}

export function publicPageAddress(addresses: string[]) {
  if (!addresses.length || addresses.some(address => isIP(address) !== 4 || nonPublicV4.check(address))) return null
  return addresses[0]
}

export async function checkPublicPage(url: URL) {
  if (!publicPageHost(url)) return 'unsupported_url'
  const resolver = new Resolver({ timeout: 1_500, tries: 1 })
  const timer = setTimeout(() => resolver.cancel(), 2_000)
  let addresses: string[]
  try {
    addresses = await resolver.resolve4(url.hostname)
  } catch {
    return 'unavailable'
  } finally {
    clearTimeout(timer)
  }
  const address = publicPageAddress(addresses)
  if (!address) return 'unsupported_url'

  // Pin the vetted address while preserving the original host and TLS certificate checks.
  return new Promise<'page_responded' | 'missing' | 'unavailable'>(resolve => {
    const req = request(url, {
      method: 'GET', agent: false, family: 4,
      lookup: (_host, _options, callback) => callback(null, address, 4),
      signal: AbortSignal.timeout(4_000),
      headers: { accept: 'text/html,application/xhtml+xml' },
    }, res => {
      const code = res.statusCode ?? 0
      const isPage = /^(?:text\/html|application\/xhtml\+xml)(?:;|$)/i.test(res.headers['content-type'] ?? '')
      // The response body is never read, executed or forwarded. Redirects require a fresh reviewable target.
      res.destroy()
      resolve(code >= 200 && code < 300 && isPage ? 'page_responded' : code === 404 || code === 410 ? 'missing' : 'unavailable')
    })
    req.on('error', () => resolve('unavailable'))
    req.end()
  })
}
