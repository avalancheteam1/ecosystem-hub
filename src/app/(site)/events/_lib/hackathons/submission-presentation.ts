const participantLabels: Record<string, string> = {
  active: 'Registered', pending: 'Awaiting approval', rejected: 'Rejected', withdrawn: 'Withdrawn',
}
const submissionLabels: Record<string, string> = {
  active: 'Submitted', withdrawn: 'Withdrawn', disqualified: 'Disqualified',
}

export const registrationStatusLabel = (status: string | null | undefined) => status == null
  ? 'Not registered'
  : Object.hasOwn(participantLabels, status) ? participantLabels[status] : 'Unknown status'

export const managedSubmissionStatusLabel = (status: string) => Object.hasOwn(submissionLabels, status)
  ? submissionLabels[status] : 'Unknown status'

/**
 * The submit page's state of the selected project in this hackathon: one pill and one sentence on what judges get.
 * `status` = the Submission's status (null = none), `submittedVersion` = the version this stage's active entry pins.
 */
export function submissionState(project: { versionNumber: number; sealed: boolean }, status: string | null, submittedVersion: number | null, draftShared: boolean): { tone: 'neutral' | 'success' | 'warning' | 'danger' | 'info'; label: string; note: string } {
  const v = project.versionNumber
  if (status === 'disqualified') return { tone: 'danger', label: 'Disqualified', note: 'The organisers disqualified this submission. It can’t be submitted again.' }
  if (status === 'withdrawn') return { tone: 'neutral', label: 'Withdrawn', note: `You withdrew this submission. Submit again to re-enter with version ${v}.` }
  if (submittedVersion) {
    return submittedVersion === v && project.sealed
      ? { tone: 'success', label: `Submitted · v${v}`, note: `Judges see version ${v}. You haven’t changed the project since.` }
      : { tone: 'warning', label: `Submitted v${submittedVersion} · changed since`, note: `Judges see version ${submittedVersion}. Update the submission to send version ${v}.` }
  }
  return {
    tone: draftShared ? 'info' : 'neutral',
    label: draftShared ? 'Draft shared' : 'Not submitted',
    note: project.sealed ? `Submitting sends version ${v} as it is.` : `Submitting seals version ${v}: judges see exactly that. Later edits need an update here.`,
  }
}
