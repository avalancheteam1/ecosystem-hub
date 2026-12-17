// @vitest-environment jsdom
import assert from 'node:assert/strict'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { test, vi } from 'vitest'
import { MarkdownField } from '@/components/markdown-field'

const parser = vi.hoisted(() => ({ fail: true }))
vi.mock('@/components/markdown', () => {
  if (parser.fail) throw new Error('Failed to load chunk')
  return { Markdown: ({ children }: { children: string }) => createElement('div', { className: 'markdown' }, children) }
})

// A failed download of the preview parser used to be thrown: StaleDeployReload then reloaded the page and wiped the form.
test('a failed preview load stays in the field and can be retried', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  const rejections: unknown[] = []
  const onRejection = (e: PromiseRejectionEvent) => { rejections.push(e.reason) }
  window.addEventListener('unhandledrejection', onRejection)
  try {
    await act(() => root.render(createElement(MarkdownField, { id: 'full', label: 'Description', value: '**hi**', onChange: () => {} })))
    const [writeTab, previewTab] = host.querySelectorAll<HTMLElement>('[role="tab"]')
    await act(async () => { previewTab!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) })
    const alert = host.querySelector('[role="alert"]')
    assert.match(alert?.textContent ?? '', /didn't load/)
    assert.equal(host.querySelector('.markdown'), null)

    parser.fail = false
    await act(async () => { alert!.querySelector('button')!.click() })
    assert.equal(host.querySelector('[role="alert"]'), null)
    assert.equal(host.querySelector('.markdown')?.textContent, '**hi**')
    await act(() => { writeTab!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) })
    assert.equal(host.querySelector('textarea')?.value, '**hi**')
    assert.deepEqual(rejections, [])
  } finally {
    window.removeEventListener('unhandledrejection', onRejection)
    await act(() => root.unmount())
    host.remove()
    vi.unstubAllGlobals()
  }
})

// It has to behave like a textarea in a form: in FormData by `name`, uncontrolled with `defaultValue`, and `required`
// still enforced while Preview is open (the textarea used to be unmounted there).
test('works like a textarea in a form, also while Preview is open', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  parser.fail = false
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  try {
    const field = (defaultValue: string) => createElement('form', null, createElement(MarkdownField, { id: 'fit', name: 'fit', label: 'Fit', required: true, defaultValue }))
    await act(() => root.render(field('Builders **love** it')))
    const form = host.querySelector('form')!
    assert.equal(new FormData(form).get('fit'), 'Builders **love** it')
    const showPreview = () => host.querySelectorAll<HTMLElement>('[role="tab"]')[1]!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    await act(async () => { showPreview() })
    assert.equal(host.querySelector('.markdown')?.textContent, 'Builders **love** it')
    assert.equal(new FormData(form).get('fit'), 'Builders **love** it')

    await act(() => root.unmount())
    const again = createRoot(host)
    await act(() => again.render(field('')))
    await act(async () => { showPreview() })
    const form2 = host.querySelector('form')!
    const writePanel = host.querySelector('textarea')!.closest<HTMLElement>('[role="tabpanel"]')!
    assert.equal(writePanel.hidden, true)
    let valid = true
    await act(async () => { valid = form2.checkValidity() })
    assert.equal(valid, false)
    // The invalid field brings Write back so the browser can point at it.
    assert.equal(writePanel.hidden, false)
    await act(() => again.unmount())
  } finally {
    host.remove()
    vi.unstubAllGlobals()
  }
})
