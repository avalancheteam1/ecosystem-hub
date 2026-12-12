'use client'

import { useState } from 'react'
import { FormDialog } from '@/components/form-dialog'
import { SearchSelect, type SearchSelectOption } from '@/components/search-select'
import { SectionCard } from '@/components/section-card'
import { StatusPill } from '@/components/status-pill'
import { Button } from '@/components/ui/button'
import { NativeSelect } from '@/components/ui/native-select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'

export type CommitteeSeat = 'Member' | 'Chair' | 'Alternate'

export type GrantsAccessPerson = {
  id: string
  name: string
  selectable?: boolean
  directReviewer?: boolean
  reviewerRoles?: string[]
  accessHref?: string
  seat?: CommitteeSeat
}

export type GrantsAccessChange =
  | { kind: 'reviewer'; userId: string; grant: boolean }
  | { kind: 'committee'; userId: string; seat: CommitteeSeat | null; expectedSeat?: CommitteeSeat }

type ChangeAccess = (change: GrantsAccessChange) => Promise<{ ok: true } | { ok: false; error: string }>

/** Admin presentation. The server must authorize every change and supply the current roster. */
export function GrantsAccessSelection({ people, votingSeats, changeAccess }: {
  people: GrantsAccessPerson[]
  votingSeats: number
  changeAccess: ChangeAccess
}) {
  const reviewers = people.filter((person) => person.directReviewer || person.reviewerRoles?.length)
  const members = people.filter((person) => person.seat)
  const filled = members.filter((person) => person.seat !== 'Alternate').length
  const availableSeats: CommitteeSeat[] = []
  if (filled < votingSeats) {
    availableSeats.push('Member')
    if (!members.some((person) => person.seat === 'Chair')) availableSeats.push('Chair')
  }
  if (!members.some((person) => person.seat === 'Alternate')) availableSeats.push('Alternate')

  return (
    <Tabs defaultValue="reviewers">
      <TabsList aria-label="Grants access" variant="line" className="min-h-12 max-w-full">
        <TabsTrigger value="reviewers" className="min-h-11 after:bg-brand">Reviewers</TabsTrigger>
        <TabsTrigger value="committee" className="min-h-11 after:bg-brand">Committee roster</TabsTrigger>
      </TabsList>
      <TabsContent value="reviewers">
        <SectionCard title="Grants reviewers" description="Applications → Shortlist. A reviewer can shortlist an eligible application without a vote."
          actions={<StatusPill>{reviewers.length} {reviewers.length === 1 ? 'reviewer' : 'reviewers'}</StatusPill>} className="p-4 sm:p-6">
          <AccessPanel kind="reviewer" people={reviewers} options={people.filter((person) => person.selectable !== false && !person.directReviewer && !person.reviewerRoles?.length)} changeAccess={changeAccess} />
        </SectionCard>
      </TabsContent>
      <TabsContent value="committee">
        <SectionCard title="Committee roster" description="Shortlist → Winners. Eligible committee members vote on assigned proposals. A proposal moves to Winners when it reaches the approval threshold."
          actions={<StatusPill>{filled} / {votingSeats} voting seats</StatusPill>} className="p-4 sm:p-6">
          <AccessPanel kind="committee" people={members} options={people.filter((person) => person.selectable !== false && !person.seat)} seats={availableSeats} changeAccess={changeAccess} />
        </SectionCard>
      </TabsContent>
    </Tabs>
  )
}

function AccessPanel({ kind, people, options, seats, changeAccess }: {
  kind: GrantsAccessChange['kind']
  people: GrantsAccessPerson[]
  options: GrantsAccessPerson[]
  seats?: CommitteeSeat[]
  changeAccess: ChangeAccess
}) {
  const committee = kind === 'committee'
  const [userId, setUserId] = useState('')
  const [seat, setSeat] = useState<CommitteeSeat>('Member')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<{ text: string; dialog: boolean }>()
  const [message, setMessage] = useState('')
  const selected = options.find((person) => person.id === userId)
  const selectedSeat = seats?.includes(seat) ? seat : seats?.[0]
  const peopleOptions: SearchSelectOption[] = options.map((person) => ({ value: person.id, label: person.name }))

  async function save(change: GrantsAccessChange, confirmation: string, dialog = false) {
    setPending(true)
    setError(undefined)
    setMessage('')
    try {
      const result = await changeAccess(change)
      if (!result.ok) {
        setError({ text: result.error, dialog })
        return false
      }
      setMessage(confirmation)
      return true
    } finally {
      setPending(false)
    }
  }

  return (
    <>
      {(!committee || selectedSeat) && <form className="mb-4 flex flex-wrap items-end gap-2" onSubmit={async (event) => {
        event.preventDefault()
        if (!selected || pending || (committee && !selectedSeat)) return
        const change: GrantsAccessChange = committee && selectedSeat
          ? { kind: 'committee', userId, seat: selectedSeat }
          : { kind: 'reviewer', userId, grant: true }
        if (await save(change, committee ? `Added ${selected.name} to the committee.` : `Granted reviewer access to ${selected.name}.`)) setUserId('')
      }}>
        <div className="min-w-40 grow basis-full sm:basis-0">
          <label htmlFor={`${kind}-person`} className="mb-1 block text-sm">Hub user</label>
          <SearchSelect id={`${kind}-person`} value={selected?.id} onChange={setUserId} options={peopleOptions}
            placeholder="Find a Hub user" searchPlaceholder="Search name" emptyText="No matching users."
            popoverClassName="[&_[data-slot=command-input-wrapper]]:min-h-12 [&_[data-slot=command-input]]:min-h-11 [&_[role=option]]:min-h-11" />
        </div>
        {committee && seats && seats.length > 0 && (
          <div>
            <label htmlFor="committee-seat" className="mb-1 block text-sm">Seat</label>
            <NativeSelect id="committee-seat" value={selectedSeat} onChange={(event) => setSeat(event.target.value as CommitteeSeat)}>
              {seats.map((option) => <option key={option}>{option}</option>)}
            </NativeSelect>
          </div>
        )}
        <Button type="submit" className="grow sm:grow-0" disabled={pending || !selected || (committee && !selectedSeat)}>{committee ? 'Add to committee' : 'Grant reviewer access'}</Button>
      </form>}
      {committee && !selectedSeat && <p className="mb-3 text-sm text-fg-muted">All committee positions are filled.</p>}
      {message && <p role="status" className="mb-3 text-sm text-success">{message}</p>}
      {error && !error.dialog && <p role="alert" className="mb-3 text-sm text-destructive">{error.text}</p>}
      <ul className="divide-y divide-line border-t border-line">
        {people.map((person) => {
          const inherited = person.reviewerRoles ?? []
          return (
            <li key={person.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-3">
              <div>
                <p className="break-words font-medium text-fg-heading">{person.name}</p>
                <div className="mt-1 flex flex-wrap gap-1">
                  {committee && <StatusPill>{person.seat}</StatusPill>}
                  {!committee && person.directReviewer && <StatusPill>Direct access</StatusPill>}
                  {!committee && inherited.map((role) => <StatusPill key={role} className="h-auto whitespace-normal break-words">Via {role}</StatusPill>)}
                  {committee && (person.directReviewer || inherited.length > 0) && <StatusPill>Also a reviewer</StatusPill>}
                  {!committee && person.seat && <StatusPill>Committee · {person.seat}</StatusPill>}
                </div>
              </div>
              <div className="flex flex-col items-end gap-2 sm:flex-row">
                {!committee && inherited.length > 0 && person.accessHref && (
                  <Button asChild variant="outline"><a href={person.accessHref}>Manage role access</a></Button>
                )}
                {(committee || person.directReviewer) && (
                  <FormDialog trigger={<Button type="button" variant="outline" disabled={pending} aria-label={`Remove ${person.name}`}>Remove</Button>}
                    title={`Remove ${person.name}?`}
                    description={committee ? 'Remove this person from the committee roster.' : inherited.length > 0
                      ? 'Remove the direct grant. Reviewer access through their roles will stay in effect.' : 'Remove this person’s direct reviewer access.'}
                    submitLabel="Confirm removal" cancelLabel="Cancel" pending={pending} onOpenChange={() => setError(undefined)}
                    onSubmit={() => save(committee ? { kind: 'committee', userId: person.id, seat: null, expectedSeat: person.seat } : { kind: 'reviewer', userId: person.id, grant: false }, `Removed ${person.name} ${committee ? 'from the committee' : 'from direct reviewer access'}.`, true)}>
                    {error?.dialog && <p role="alert" className="text-sm text-destructive">{error.text}</p>}
                  </FormDialog>
                )}
              </div>
            </li>
          )
        })}
        {people.length === 0 && <li className="py-3 text-sm text-fg-muted">{committee ? 'No committee members yet.' : 'No reviewers assigned.'}</li>}
      </ul>
    </>
  )
}
