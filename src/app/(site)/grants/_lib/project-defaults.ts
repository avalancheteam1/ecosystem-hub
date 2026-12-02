import { completeGrantSchema, type GrantAnswers } from './schemas'

export type GrantProjectDefaults = Pick<GrantAnswers, 'demoUrl' | 'xContact'>

export function grantProjectDefaults(demoLinks: string[], socials: unknown): GrantProjectDefaults {
  const { demoUrl, xContact } = completeGrantSchema.shape.answers.shape
  const socialUrls = Array.isArray(socials)
    ? socials.flatMap((link: unknown) => link && typeof link === 'object' && 'url' in link && typeof link.url === 'string' ? [link.url] : [])
    : []
  return {
    demoUrl: demoLinks.find((link) => demoUrl.safeParse(link).success) ?? '',
    xContact: socialUrls.find((link) => /^https?:\/\//i.test(link) && xContact.safeParse(link).success) ?? '',
  }
}
