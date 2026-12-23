// @vitest-environment jsdom
import assert from 'node:assert/strict'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { test, vi } from 'vitest'
import { EmailConfirmDialog } from '@/components/email-confirm-dialog'
import { useActionToast } from '@/hooks/use-action-toast'

const toastError = vi.hoisted(() => vi.fn())
vi.mock('sonner', () => ({ toast: { error: toastError, success: vi.fn() } }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }), unstable_isUnrecognizedActionError: () => false }))

// A dropped connection rejects the server action call. Thrown inside the transition it reached the error
// boundary, which replaced the page and wiped the form.
test('a rejected action call becomes a toast and resolves false', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  try {
    let run!: ReturnType<typeof useActionToast>['run']
    await act(() => root.render(createElement(() => { run = useActionToast().run; return null })))
    let ok: boolean | undefined
    await act(async () => { ok = await run(() => Promise.reject(new TypeError('Failed to fetch')), 'Saved') })
    assert.equal(ok, false)
    assert.equal(toastError.mock.calls.length, 1)
    assert.match(String(toastError.mock.calls[0]![0]), /reach the server/)
  } finally {
    await act(() => root.unmount())
    host.remove()
    vi.unstubAllGlobals()
  }
})

test('an action that sends emails runs again only after the recipients were confirmed', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  try {
    let run!: ReturnType<typeof useActionToast>['run']
    const Probe = () => { run = useActionToast().run; return null }
    await act(() => root.render(createElement('div', null, createElement(Probe), createElement(EmailConfirmDialog))))
    const fn = vi.fn(async (token?: string) => token === 't'
      ? { ok: true as const, data: null }
      : { ok: false as const, error: 'Confirm the emails first', confirmEmails: { label: 'Team advanced', recipients: ['a@x.io', 'b@x.io'], token: 't' } })
    const click = (name: string) => act(async () => { [...document.querySelectorAll('button')].find((b) => b.textContent === name)!.click() })

    let result!: Promise<boolean>
    await act(async () => { result = run(fn, 'Done') })
    assert.match(document.body.textContent!, /Send 2 emails\?.*a@x\.io.*b@x\.io/)
    await click('Cancel')
    assert.equal(await result, false)
    assert.deepEqual(fn.mock.calls, [[]])

    await act(async () => { result = run(fn, 'Done') })
    await click('Send 2 emails')
    assert.equal(await result, true)
    assert.deepEqual(fn.mock.calls, [[], [], ['t']])
  } finally {
    await act(() => root.unmount())
    host.remove()
    vi.unstubAllGlobals()
  }
})
