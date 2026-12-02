import { Check, Circle, CornerDownRight } from 'lucide-react'
import { completeGrantSchema, type GrantAnswers } from '../_lib/schemas'

const answerSchema = completeGrantSchema.shape.answers.shape
const milestoneSchema = completeGrantSchema.shape.milestones.element

type ChecklistProps = {
  projectChosen: boolean
  projectLocked: boolean
  answers: GrantAnswers
  milestones: { title: string; description: string }[]
}

export function ApplicationChecklist({ projectChosen, projectLocked, answers, milestones }: ChecklistProps) {
  const valid = (field: keyof GrantAnswers) => answerSchema[field].safeParse(answers[field].trim()).success
  const firstIncomplete = milestones.findIndex((milestone) => !milestoneSchema.safeParse(milestone).success)
  const milestoneIndex = Math.max(0, firstIncomplete)
  const milestoneField = milestones[milestoneIndex]?.title.trim() ? 'description' : 'title'
  const amountValid = valid('requestedAmount')
  const checks = [
    { label: 'Choose a Hub project', target: projectLocked ? undefined : 'grant-project', done: projectChosen, hint: 'Use a project you own or can edit.' },
    { label: 'Link a working demo', target: 'demoUrl', done: valid('demoUrl'), hint: 'Share an HTTP or HTTPS link reviewers can open.' },
    { label: 'Explain what you’ll fund', target: amountValid ? 'fundingUse' : 'requestedAmount', done: amountValid && valid('fundingUse'), hint: 'Ask for $1 to $10,000 and say what the money will help you deliver.' },
    { label: 'Show why your project fits', target: 'fit', done: valid('fit'), hint: 'Explain who benefits and why this work matters to Avalanche.' },
    { label: 'Add your X contact', target: 'xContact', done: valid('xContact'), hint: 'Enter an X handle or profile URL so reviewers can reach you.' },
    { label: 'Describe your milestones', target: `milestone-${milestoneField}-${milestoneIndex}`, done: milestones.length > 0 && firstIncomplete === -1, hint: 'Give each of your 1–3 milestones a title and a deliverable a reviewer can verify.' },
  ]
  const done = checks.filter((step) => step.done).length
  const next = checks.find((step) => !step.done)
  const extraLinkValid = valid('extraUrl')
  const pendingLink = !extraLinkValid && !next

  return (
    <aside aria-labelledby="application-checklist-title" className="min-w-0 rounded-xl border border-line bg-surface-2 p-4 sm:p-5 lg:sticky lg:top-24 lg:col-start-2 lg:row-start-1">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 id="application-checklist-title" className="text-lg">Application checklist</h2>
        <p role="status" className="text-xs tabular-nums text-fg-muted">{done} of {checks.length} complete</p>
      </div>
      <div aria-hidden className="mt-3 flex gap-1.5">
        {checks.map(({ label }, index) => <span key={label} className={`h-1 flex-1 rounded-full ${index < done ? 'bg-primary' : 'bg-line'}`} />)}
      </div>
      <ul className="mt-3 space-y-0.5">
        {checks.map(({ label, target, done }) => {
          const Icon = done ? Check : Circle
          return (
            <li key={label} className="flex min-h-8 items-center gap-2 text-sm">
              <Icon aria-hidden className={`size-4 shrink-0 ${done ? 'text-green-600 dark:text-green-400' : 'text-fg-faint'}`} />
              <span className="sr-only">{done ? 'Complete: ' : 'Incomplete: '}</span>
              {target ? <a href={`#${target}`} className="flex-1 py-1 underline-offset-4 hover:underline focus-visible:underline">{label}</a> : <span>{label}</span>}
            </li>
          )
        })}
      </ul>
      <div className="mt-3 flex items-start gap-2 border-t border-line pt-3 text-sm text-fg-muted">
        <CornerDownRight aria-hidden className="mt-0.5 size-4 shrink-0" />
        {pendingLink ? <p>Check your <a href="#extraUrl" className="underline underline-offset-2">additional link</a> or leave it blank.</p> : <p>{next ? next.hint : 'All checklist items are complete. Review your answers before submitting.'}</p>}
      </div>
    </aside>
  )
}
