import { Children, isValidElement, type ReactElement, type ReactNode } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const hooks = vi.hoisted(() => ({ cursor: 0, slots: [] as unknown[] }))
const submitStage = vi.hoisted(() => vi.fn())
const refresh = vi.hoisted(() => vi.fn())
const reportActionError = vi.hoisted(() => vi.fn())

vi.mock('react', async (original) => {
  function slot<T>(initial: () => T) {
    const index = hooks.cursor++
    if (!(index in hooks.slots)) hooks.slots[index] = initial()
    return index
  }
  return {
    ...await original<typeof import('react')>(),
    useState<T>(initial: T | (() => T)) {
      const index = slot(() => typeof initial === 'function' ? (initial as () => T)() : initial)
      return [hooks.slots[index] as T, (next: T | ((current: T) => T)) => {
        hooks.slots[index] = typeof next === 'function' ? (next as (current: T) => T)(hooks.slots[index] as T) : next
      }] as const
    },
    useRef<T>(initial: T) {
      return hooks.slots[slot(() => ({ current: initial }))] as { current: T }
    },
  }
})
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh }) }))
vi.mock('@/hooks/use-action-toast', () => ({ useActionToast: () => ({
  pending: false,
  run: async (write: () => Promise<{ ok: true } | { ok: false; error: string }>) => {
    const result = await write()
    if (!result.ok) reportActionError(result.error)
    return result.ok
  },
}) }))
vi.mock('@/app/(site)/earn/_lib/workflow-actions', () => ({ submitStage, reviseStage: vi.fn() }))

import { SubmissionForm } from '@/app/(site)/earn/_components/submission-form'

type FixtureEvent = { preventDefault: () => void; currentTarget: object }
type FixtureProps = {
  id?: string
  checked?: boolean
  label?: string
  required?: boolean
  value?: string
  role?: string
  children?: ReactNode
  onCheckedChange?: (checked: boolean) => void
  onSubmit?: (event: FixtureEvent) => Promise<void>
}

function findElement(node: ReactNode, matches: (element: ReactElement<FixtureProps>) => boolean): ReactElement<FixtureProps> | undefined {
  if (Array.isArray(node)) {
    for (const child of node) {
      const match = findElement(child, matches)
      if (match) return match
    }
  }
  if (!isValidElement<FixtureProps>(node)) return
  return matches(node) ? node : findElement(node.props.children, matches)
}

// Call the real component's checkbox and form handlers with persistent hook slots.
// Only DOM inputs, navigation, and the server-action boundary are synthetic.
function visibleForm(termsVersion: number, eligibleParents?: Parameters<typeof SubmissionForm>[0]['eligibleParents'], requiresPullRequest = false) {
  hooks.cursor = 0
  const form = SubmissionForm({
    bountyId: '83a2f90c-8226-400c-8df0-19fe4827db49',
    stageId: '4f1a1aff-0e83-47df-b238-58c04948beac',
    requiresPullRequest,
    githubIssueUrl: requiresPullRequest ? 'https://github.com/example/hub/issues/4' : null,
    terms: `Synthetic existing additional terms, version ${termsVersion}`,
    termsVersion,
    eligibleParents,
  })
  const checkbox = findElement(form, (element) => element.props.id === 'earn-terms')
  const label = findElement(form, (element) => element.props.id === 'earn-bounty-terms-heading')
  const submit = findElement(form, (element) => element.type === 'form')?.props.onSubmit
  if (!checkbox?.props.onCheckedChange || !label || !submit) throw new Error('Submission form consent controls are unavailable')
  expect(Children.toArray(label.props.children).join('')).toContain(`version ${termsVersion}`)
  return {
    form,
    checked: checkbox.props.checked,
    selectedParent: findElement(form, (element) => element.props.id === 'earn-previous-submission' && element.props.value !== undefined)?.props.value,
    alert: findElement(form, (element) => element.props.role === 'alert')?.props.children,
    check: () => checkbox.props.onCheckedChange?.(true),
    submit: () => submit({ preventDefault: vi.fn(), currentTarget: {} }),
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  hooks.slots.length = 0
  const fields = new FormData()
  fields.set('notes', 'Synthetic contributor work')
  fields.set('links', 'https://work.example.test/outline')
  vi.stubGlobal('FormData', class {
    get(name: string) { return fields.get(name) }
  })
  vi.stubGlobal('requestAnimationFrame', vi.fn())
  submitStage.mockResolvedValue({ ok: true, data: { id: 'synthetic-receipt' } })
})

afterEach(() => vi.unstubAllGlobals())

it.each([false, true])('marks work links and reviewer notes required when PRs are required: %s', (requiresPullRequest) => {
  const { form } = visibleForm(3, undefined, requiresPullRequest)
  for (const id of ['earn-links', 'earn-notes', ...(requiresPullRequest ? ['earn-prs'] : [])]) {
    expect(findElement(form, (element) => element.props.id === id && !!element.props.label)?.props.required).toBe(true)
    expect(findElement(form, (element) => element.props.id === id && !element.props.label)?.props.required).toBe(true)
  }
  if (!requiresPullRequest) expect(findElement(form, (element) => element.props.id === 'earn-prs')).toBeUndefined()
})

it('US-09 submits a checked consent on the same visible terms version', async () => {
  visibleForm(3).check()
  const checked = visibleForm(3)
  expect(checked.checked).toBe(true)
  await checked.submit()
  expect(submitStage).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    evidence: expect.objectContaining({ accepted: true, termsVersion: 3 }),
  }))
})

it('US-09 requires a fresh check when the visible terms version advances', async () => {
  visibleForm(3).check()
  expect(visibleForm(3).checked).toBe(true)

  const refreshed = visibleForm(4)
  expect.soft(refreshed.checked, 'version 4 must show an unchecked checkbox').toBe(false)
  await refreshed.submit()
  expect.soft(submitStage.mock.calls, 'residual version 3 consent must never submit version 4').toEqual([])

  submitStage.mockClear()
  visibleForm(4).check()
  const checkedAgain = visibleForm(4)
  expect(checkedAgain.checked).toBe(true)
  await checkedAgain.submit()
  expect(submitStage).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    evidence: expect.objectContaining({ accepted: true, termsVersion: 4 }),
  }))
})

it.each([
  'Work could not be saved.',
  'This previous submission already has an active continuation.',
])('reports "%s" once and updates parent eligibility only from refreshed options', async (error) => {
  const parent = {
    id: 'a7e36391-fe99-46db-af04-c6ef23bf7ee9', revision: 1, createdAt: new Date('2026-11-24T12:00Z'),
    stage: { title: 'Synthetic previous stage', position: 1 },
  }
  submitStage.mockResolvedValueOnce({ ok: false, error })
  visibleForm(3, [parent]).check()
  await visibleForm(3, [parent]).submit()

  expect(reportActionError).toHaveBeenCalledExactlyOnceWith(error)
  expect(refresh).toHaveBeenCalledTimes(1)
  const unchanged = visibleForm(3, [parent])
  expect(unchanged.alert).toBeUndefined()
  expect(unchanged.selectedParent).toBe(parent.id)

  const refreshed = visibleForm(3, [{ ...parent, id: '94652fea-faad-4419-a4c1-172dd0f6c248' }])
  expect(refreshed.selectedParent).toBe('')
  expect(refreshed.alert).toContain('no longer eligible')
})
