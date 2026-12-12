// @vitest-environment jsdom
import assert from 'node:assert/strict'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { test, vi } from 'vitest'
import { DataTable } from '@/components/data-table'

vi.mock('next/navigation', () => ({
  usePathname: () => '/admin/grants',
  useSearchParams: () => new URLSearchParams(),
}))

test('table selection excludes unavailable rows from select all and shift ranges', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  const checkbox = (label: string) => host.querySelector<HTMLButtonElement>(`[role="checkbox"][aria-label="${label}"]`)!
  const selected = () => host.querySelector('output')?.textContent
  const rows = [
    { id: 'one', label: 'One', cells: { name: 'One' } },
    { id: 'two', label: 'Two', cells: { name: 'Two' }, selectable: false },
    { id: 'three', label: 'Three', cells: { name: 'Three' } },
  ]
  const render = (tableRows = rows) => act(() => root.render(createElement(DataTable, {
    id: 'selection-test',
    columns: [{ key: 'name', label: 'Name' }],
    rows: tableRows,
    selection: { actions: (ids) => createElement('output', null, ids.join(',')) },
  })))
  try {
    await render()
    assert.equal(checkbox('Select Two').disabled, true)
    await act(() => checkbox('Select all').click())
    assert.equal(selected(), 'one,three')
    await act(() => checkbox('Clear selection').click())
    await act(() => checkbox('Select One').click())
    await act(() => {
      checkbox('Select Three').dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }))
    })
    assert.equal(selected(), 'one,three')
    await render(rows.map((row) => ({ ...row, selectable: false })))
    assert.equal(selected(), undefined)
    assert.equal(checkbox('Select all').disabled, true)
    await render(rows.map(({ id, label, cells }) => ({ id, label, cells })))
    await act(() => checkbox('Select all').click())
    assert.equal(selected(), 'one,two,three')
  } finally {
    await act(() => root.unmount())
    host.remove()
    vi.unstubAllGlobals()
  }
})
