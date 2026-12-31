import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { Field } from '@/components/field'
import { MarkdownField } from '@/components/markdown-field'

it('marks a Markdown field required and exposes native validation', () => {
  const html = renderToStaticMarkup(createElement(MarkdownField, { id: 'markdown', label: 'Brief', value: '', onChange: () => {}, required: true }))
  expect(html).toMatch(/<label[^>]*>Brief<span aria-hidden="true"[^>]*>\*<\/span>/)
  expect(html).toMatch(/<textarea[^>]* required=""/)
})

it('announces publication requirements without blocking a draft', () => {
  const markdown = renderToStaticMarkup(createElement(MarkdownField, { id: 'markdown', label: 'Brief', value: '', onChange: () => {}, requiredForPublication: true }))
  const field = renderToStaticMarkup(Field({ id: 'title', label: 'Title', requiredForPublication: true, children: createElement('input', { id: 'title' }) }))
  for (const html of [markdown, field]) {
    expect(html).toContain('<span class="sr-only"> (required to publish)</span>')
    expect(html).not.toMatch(/<(?:textarea|input)[^>]* required=""/)
  }
})
