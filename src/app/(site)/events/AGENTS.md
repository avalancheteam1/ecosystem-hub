# Events & hackathons

Rules for this area. The root `AGENTS.md` applies too.

## Events (`src/app/(site)/events/`, admin `src/app/admin/events/`)
- The hub keeps its own copy of events, with the same `evt-…` ids and Luma CDN covers as the member portal. Edit events on Luma, not here. Two sources (`Event.source`):
  - **luma**: a pasted Luma link, **public data only**, via the unofficial web API without a key (`api.lu.ma/url?url=<slug>`, `_lib/luma.ts`; description ProseMirror → Markdown in `_lib/prosemirror.ts`).
  - **portal**: the admin "team1 events" tab, fetched and refreshed from the portal's key-only `GET /api/v1/events/{id}/full` (`fetchPortalEvent` in `_lib/portal.ts`), never from Luma. `MEMBER_PORTAL_API_KEY` needs scope `events:read:all`.
- The tab lists events from the portal's `GET /api/v1/events` (`listPortalEvents`): with the key and `include=private` public + private events started up to 30 days ago (never hidden ones, no address); without a key the anonymous list (public, not ended). The tab and portal imports are for **team1 members only** (stored `PortalProfile.tier` set; re-checked in `importEvent`).
- Daily `events-refresh` job: failures land in `Event.syncError` and the admin page, never silent. A portal 404 (event deleted there) archives the hub event (`PortalEventGoneError`, `archived` in the job summary, not a failure).
- Hourly `events-portal-import` job: adds every **public** portal event the hub doesn't have yet as **published** (source portal). It uses the anonymous list, so it never imports a private one, and never touches existing rows, so an unpublish or archive sticks.
- `status` is draft | published | unlisted | archived. Published = listed (`/events`, home, sitemap). **Unlisted** = reachable by link only (`noindex`, never listed; `isReachable` in `_lib/status.tsx`), enough to run a hackathon (invite via `?invite=`).
- **A published hackathon decides its own reachability**: its event's status then only decides listing. Draft or archived (manually, or because the portal event was deleted) behaves like unlisted, so a live hackathon is never taken down (`eventVisibility` in `_lib/status.tsx`, used by `getPublicEvent`). `/admin/events/[id]` confirms before hiding such an event; there is no automatic unpublish.
- A **private portal event** (`blocksPublish`) can't be published, only unlisted. The hub never shows its address, description or Luma link (public page, hackathon view); the team1 tab marks it "Private". Exception: "Set up as hackathon" seeds the hackathon's `aboutMd` from the description like for any event (a draft the organiser reviews before publishing).
- `events.manage` imports, publishes and refreshes. `hackathons.manage` implies it (`canManageEvents` in `_lib/access.ts`) and alone sees "Set up as hackathon".
- `_lib/sync.ts` has no `server-only` import on purpose: the worker uses it.

## Hackathons (logic `src/app/(site)/events/_lib/hackathons/`, public page on `/events/[slug]`, organiser console `/manage/hackathons/[id]`, judges `/judge`)

### Setup and access
- An Event becomes a hackathon (1:1). Config is typed tables: tracks, prizes (overall or per track, placement), stages (= rounds: window, review mode, scale, weighted criteria, extra questions), registration questions (`FormField`, `stageId` null), organisers and judges (invited by email, bound to the user on sign-in via the Better Auth `session.create.after` hook, or immediately if a verified user exists).
- **Per-hackathon power is data, not permissions**: `canManageHackathon` = `hackathons.manage` or bound organiser. Organisers work in `/manage`, not `/admin`. Re-check it in every action via `assertManage` (`_lib/hackathons/manage.ts`); deny someone else's object with `ForbiddenError`.
- **Data terms**: organisers (may be external) are independent controllers of registrant data. They and judges must accept `DataTerms` once per hackathon (`termsAcceptedAt` on their row) before seeing any of it. Enforced in `getManagedHackathon` (redirects to `/manage/terms/[id]`), `assertManage`, the judge queue/review pages and `saveReview`; new organiser or judge data surfaces must go through these. `hackathons.manage` holders (team1 staff) are exempt (`needsOrganizerTerms`).
- Pure rules, all unit-tested: `rules.ts` (stage state with exclusive `closesAt`, stage validation, answers schema, join, publish checklist), `submissions.ts` (who may submit), `judging.ts` (COI, weighted total 0-100, ranking + tie-breaks, `assignRandom` balanced/seeded/keeps reviewed pairs, `assignAll`), `stats.ts`. Change a rule → change its test.
- Structural edits (criteria, scale) are locked once judges submit reviews; stages with entries can't be deleted. A scale can start at 0 or 1; weighted totals are normalized to 0-100.
- Organisers can waive single built-in submission requirements under Registration (`Hackathon.optionalProjectFields`; demo video is optional by default). This changes neither what saving a project requires nor how custom questions work.

### Registration and teams
- Registration (`/events/[slug]/join`; rules `canJoin`, `registrationStatus`): `requireApproval` off = instantly `active`; on = `pending` until an organiser approves at `/manage/hackathons/[id]/registration` (approval mailed if switched on, `docs/emails.md`; rejection final).
- `?invite=<Hackathon.inviteToken>` auto-approves: it skips approval only, not window, cap or terms. The token never leaves organiser pages (`omit` in `getPublicHackathon`).
- Team registration is scoped to the current hackathon and joined project members. Show open email invites only to the project owner and mark registration as unconfirmed; never match a pending invite to a participant by email.
- **Forming a team** also happens in the hackathon flow. After registering (also while waiting for approval), the event page's hero shows one quiet line under the next step (`getMyTeamToForm`):
  - the builder's most recently updated team project not yet submitted or shared there, plus a count of their other such projects (team and invite form open in a dialog), or a "create one" link while there is none;
  - only while a new team can still enter (`acceptsNewTeams`: an open or upcoming stage that is the first one or not advanced-only) and the builder may still submit.
- The owner invites writers from that dialog and from the submit page's Team registration (`TeamRegistration` + `InviteForm` from projects). `InviteForm` is no `<form>` because it sits inside the submission form: Enter and the button run the invite.

### Submissions
- Team = project members (owner + writers), size within limits. Only the submitter must have joined. A teammate whose registration was **rejected** blocks the submission; other teammates without an active registration are only a warning on the submit page and flagged on the organiser's submission pages (`teamIssues` / `unregisteredMembers` in `submissions.ts`).
- Submitting to the open stage pins the current version and snapshots the project team; updatable until close. The submit page picks the project via `?project=`.
- **Submitted team corrections:** organisers can add an active, email-verified participant by email (even a non-member of the project), remove a member, or both, on an active submission within team size limits. This updates only that stage's snapshot, never project access or the pinned version. Resubmitting while the stage is open replaces the snapshot with the current owner and writers.
- **Organiser rosters:** the Submissions list, search and CSV use the latest submitted roster, with Owners and Writers as fallback for submissions without a stage entry. Shared drafts search Owners and Writers. Advancement emails use the advanced stage's submitted roster, including authorised roster corrections. Conflict checks still include all current project members.
- **One submission per person** when `allowMultipleSubmissions` is off (default on): a project's current owner and writers and anyone on any of its submitted stage rosters (incl. former members and builders added by an organiser) occupy a slot while the submission is active. To free a slot for a builder who left, remove them from every submitted stage roster that still lists them.
- **Shared drafts** (`HackathonSharedDraft`): an actively registered owner or writer can share an unsubmitted project in a published hackathon while a stage is open to new teams. Sharing neither seals a version nor creates a submission or stage entry.
  - Organisers see the current version (incl. later edits) and team names as "Not submitted" rows on the Submissions tab (detail `/manage/hackathons/[id]/drafts/[projectId]`; chip `?drafts=1` shows only them), guarded by `getManagedHackathon` and its data terms check. Not in the CSV export, hidden while a track or sponsor filter is set. **Judges never see them.**
  - Archived projects and projects with a stage entry in this hackathon are excluded.
  - Owners and writers can stop sharing on the event or submit page, even after registration or submissions close. This removes live draft access and leaves submissions unchanged.
- **Track selection** is required by default when a hackathon has tracks; organisers can make it optional on Tracks & prizes. "Required" applies to a team's first submission only, so turning it on later never locks out a team that entered without one. Teams without a track still compete for overall prizes. Tracks can be chosen in the first stage, on first submission, or while the team has none.

### Judging and results
- After close, judges are assigned per the stage's "who reviews" (only set on the stage):
  - **all judges**: live, every eligible judge gets every entry on read (`ensureAllJudgesAssigned` in `queries.ts`, no job, no mail).
  - **random**: the organiser previews, then applies the draw on the Judging tab (no mail).
- Judges score blind and only after the window closes; COI is never assigned and is blocked. The organiser closes judging (scores revealed) → ranking → advance teams (mailed if switched on, `docs/emails.md`) → next stage … → awards per prize → publish results.
- The next stage takes only advanced teams unless its `advancedOnly` is off: then any team, which picks its tracks there.
- An award on a submission that is no longer active (disqualified, withdrawn) isn't a result: it stays on the Results tab only to be cleared, and the public view, CSV export and "publish results" ignore it.
- **Sponsor prizes** are single-winner `HackathonPrize` rows of kind `sponsor`, separate from track and overall placement prizes. Teams opt in to at most 20 per submission, independent of track choice. Only opted-in teams can receive one, and an awarded team can't opt out unless the award is cleared. A prize with opt-ins can't be deleted.
- **Prize publication:** each prize is announced independently. Changing a winner hides that prize until it is republished; other published prizes stay public. The public Winners section needs at least one visible winner.
  - Older global announcements (`Hackathon.resultsPublishedAt`) stay visible until the first results edit atomically converts them to per-prize timestamps. Readers that ask "are results out" (dashboard, project delete) check both it and any prize's `publishedAt`.
- CSV export (`/manage/hackathons/[id]/export.csv`) is formula-injection safe, uses the same search and track/sponsor filters as the Submissions tab, and keeps ranks relative to the whole stage. The Stats tab shows counts only (`hackathonStats`), through `getManagedHackathon`.

### Project activity
- These write `recordProjectActivity` rows in the same transaction (target: the hackathon, name `hackathonTargetName`): submitting a new version to a stage (`submitted`, the stage's previous version `replaced`), withdrawing (`withdrawn`), advancing and taking it back (`advanced` / `unadvanced`), disqualifying, reinstating, and correcting a submitted team (`team_corrected`; teams see it as made by "the organisers", without the internal reason).
- Submitting a withdrawn version again while the stage is open reactivates it (`submitted` once more); a disqualified one stays out.
- Sharing and revoking a draft write `draft_shared` / `draft_unshared` with the event name alone, because sharing is not tied to a stage.
- Updating answers on the same version writes none. Awards don't either (results are on the event page once published).
