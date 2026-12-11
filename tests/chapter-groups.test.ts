import { test, vi } from 'vitest'
import assert from 'node:assert/strict'

vi.mock('@/lib/db', () => ({ prisma: {} }))
const { listPortalChapters } = await import('@/lib/chapter-groups')

test('listPortalChapters: sends the key when set (pre/planned chapters), anonymous without; non-2xx throws', async () => {
  const key = process.env.MEMBER_PORTAL_API_KEY
  const realFetch = globalThis.fetch
  const auths: (string | null)[] = []
  let status = 200
  globalThis.fetch = async (_input, init) => {
    auths.push(new Headers(init?.headers).get('authorization'))
    return status === 200 ? Response.json({ data: [{ slug: 'turkiye', name: 'Türkiye' }] }) : new Response(null, { status })
  }
  try {
    process.env.MEMBER_PORTAL_API_KEY = 'k'
    assert.deepEqual(await listPortalChapters(), [{ slug: 'turkiye', name: 'Türkiye' }])
    delete process.env.MEMBER_PORTAL_API_KEY
    await listPortalChapters()
    assert.deepEqual(auths, ['Bearer k', null])
    status = 403
    await assert.rejects(listPortalChapters(), /403/)
  } finally {
    globalThis.fetch = realFetch
    if (key === undefined) delete process.env.MEMBER_PORTAL_API_KEY
    else process.env.MEMBER_PORTAL_API_KEY = key
  }
})
