import { z } from 'zod'
import type { SubmittedGrantSource } from '../ai-evidence'
import type { GrantSourceFinding } from '../ai-source-findings'
import { grantExternalHref } from '../links'
import { verifyProjectClaims } from './project-claims'
import { checkPublicPage } from './public-page-check'

const projectLinks = z.object({
  websiteUrl: z.string().max(2048).nullish(),
  socials: z.array(z.object({ url: z.string().max(2048) })).nullish(),
})
const demoLink = z.object({ demoUrl: z.string().max(2048).optional() })
const xId = z.object({ data: z.object({ id: z.string().regex(/^\d+$/) }) })
type SourceTarget = Pick<GrantSourceFinding, 'source' | 'href'>

function publicLink(value: string | null | undefined) {
  const href = value && grantExternalHref(value)
  if (!href) return null
  const url = new URL(href)
  url.search = ''
  url.hash = ''
  return url.href.length <= 2048 ? url : null
}

function xTarget(value: string): SourceTarget | null {
  const url = publicLink(value)
  if (!url || url.port || !['x.com', 'www.x.com', 'twitter.com', 'www.twitter.com'].includes(url.hostname)) return null
  const parts = /^\/([a-z0-9_]{1,15})(?:\/status\/(\d{1,20}))?\/?$/i.exec(url.pathname)
  if (!parts) return null
  const [, handle, post] = parts
  return post
    ? { source: 'x_post', href: `https://x.com/${handle}/status/${post}` }
    : { source: 'x_account', href: `https://x.com/${handle}` }
}

export function grantVerificationTargets(submission: SubmittedGrantSource): SourceTarget[] {
  if (submission.status !== 'SUBMITTED' || !submission.submittedAt || !submission.projectVersion?.sealedAt) return []
  const project = projectLinks.safeParse(submission.projectVersion).data
  const demo = publicLink(demoLink.safeParse(submission.answers).data?.demoUrl)
  const website = publicLink(project?.websiteUrl)
  const x = project?.socials?.map(({ url }) => xTarget(url)).find(target => target !== null)
  return [
    ...(website && website.href !== demo?.href ? [{ source: 'website' as const, href: website.href }] : []),
    ...(demo ? [{ source: 'demo' as const, href: demo.href }] : []),
    ...(x ? [x] : []),
  ]
}

async function checkX(target: SourceTarget, token: string | undefined, fetchX: typeof fetch): Promise<GrantSourceFinding['outcome']> {
  if (!token) return 'credential_required'
  const [, handle, , post] = new URL(target.href).pathname.split('/')
  const path = post ? `tweets/${post}` : `users/by/username/${handle}`
  try {
    const response = await fetchX(`https://api.x.com/2/${path}`, {
      headers: { authorization: `Bearer ${token}`, accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(4_000),
    })
    if (!response.ok) return response.status === 404 ? 'missing' : 'unavailable'
    const parsed = xId.safeParse(await response.json())
    if (!parsed.success || (post && parsed.data.data.id !== post)) return 'unavailable'
    return post ? 'post_found' : 'account_found'
  } catch {
    return 'unavailable'
  }
}

export async function verifyGrantSources(
  submission: SubmittedGrantSource,
  {
    xToken = process.env.GRANTS_X_BEARER_TOKEN?.trim(),
    pageCheck = checkPublicPage,
    fetchX = fetch,
    fetchService = fetch,
  } = {},
): Promise<GrantSourceFinding[]> {
  const [links, claims] = await Promise.all([Promise.all(grantVerificationTargets(submission).map(async target => {
    const outcome = target.source === 'x_account' || target.source === 'x_post'
      ? await checkX(target, xToken, fetchX)
      : await pageCheck(new URL(target.href))
    return { ...target, outcome, checkedAt: new Date().toISOString() }
  })), verifyProjectClaims(submission, fetchService)])
  return [...links, ...claims]
}
