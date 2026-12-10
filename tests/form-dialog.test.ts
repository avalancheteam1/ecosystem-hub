// @vitest-environment jsdom
import assert from 'node:assert/strict'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { test, vi } from 'vitest'
import { FormDialog } from '@/components/form-dialog'

test('submitting a FormDialog inside another form does not submit the outer form', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  try {
    let outer = 0
    let inner = 0
    const dialog = createElement(FormDialog, { title: 'Add milestone', submitLabel: 'Save', trigger: createElement('button', { type: 'button', id: 'open' }, 'Open'), onSubmit: () => { inner++; return true } } as unknown as Parameters<typeof FormDialog>[0], null)
    await act(() => root.render(createElement('form', { onSubmit: (e: { preventDefault: () => void }) => { e.preventDefault(); outer++ } }, dialog)))
    await act(() => host.querySelector<HTMLButtonElement>('#open')!.click())
    const form = document.querySelector<HTMLFormElement>('form[id="form-Add milestone"]')!
    await act(async () => { form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) })
    assert.equal(inner, 1)
    assert.equal(outer, 0)
  } finally {
    await act(() => root.unmount())
    host.remove()
    vi.unstubAllGlobals()
  }
})
