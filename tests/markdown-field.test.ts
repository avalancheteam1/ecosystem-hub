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
