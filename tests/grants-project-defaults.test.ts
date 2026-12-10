import { expect, it } from 'vitest'
import { grantProjectDefaults } from '@/app/(site)/grants/_lib/project-defaults'

it('prefills the first valid project demo and X profile without using links to posts or lookalike domains', () => {
  expect(grantProjectDefaults(['ftp://example.com/demo', 'https://example.com/demo', 'https://example.com/other'], [
    null,
    { tag: 'x', url: 'https://x.com.evil.example/fake' },
    { tag: 'x', url: 'https://x.com/project/status/123' },
    { tag: 'other', url: 'https://twitter.com/project' },
    { tag: 'x', url: 'https://x.com/other' },
    { tag: 'telegram', url: 'https://t.me.evil.example/fake' },
    { tag: 'other', url: 'https://t.me/project' },
    { tag: 'telegram', url: 'https://t.me/other' },
  ])).toEqual({ demoUrl: 'https://example.com/demo', xContact: 'https://twitter.com/project', telegram: 'https://t.me/project' })
})

it('leaves unavailable project defaults blank', () => {
  expect(grantProjectDefaults([], null)).toEqual({ demoUrl: '', xContact: '', telegram: '' })
})
