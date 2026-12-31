# team1 Ecosystem Hub

`hub.team1.network` - the home for builders in the team1 / Avalanche ecosystem: hackathons, workshops, bounties, education, builder projects, grants and a university program. It holds real participants' personal data. Large parts of [builders-hub](https://github.com/ava-labs/builders-hub) (notably hackathons) will move here.

Several developers work here in parallel, mostly each on one area. The structure below keeps an area's PR inside its own folders.

## Stack
- Next.js 16 (App Router), Prisma 7 + PostgreSQL, Zod 4, Tailwind v4, shadcn/ui, pg-boss 12.
- Better Auth with Google, GitHub and email codes. No passwords; optional second factor (passkeys, authenticator app).
- Railway runs two services from one Docker image: web and worker.

## Commands
Use `pnpm` (never npm or yarn).
- `pnpm typecheck && pnpm lint && pnpm test` - verify every change. CI also fails on lint warnings.
- `pnpm test tests/<name>.test.ts` - a single test file. Tests need no database; extend the matching file when you touch pure logic.
- DOM tests (`// @vitest-environment jsdom`, e.g. `tests/search-select.test.ts`) are only for regressions in shared components; areas test their pure rules in `_lib`.
- `docker compose up -d` - local Postgres on port 5432. `pnpm dev` - web on :3000. `pnpm worker` - background jobs. `pnpm dev:all` - both.
- `pnpm db:migrate --name <change>` - create and apply a migration.
- Local sign-in without SMTP: request an email code, it is printed in the `pnpm dev` console. Put your email in `SUPER_ADMIN_EMAILS` to get admin.
- Shared agent skills live in `.agents/skills/` (`.claude/skills` links to it); personal ones stay out of the repo. `team1-hub-review` reviews a branch or PR against [REVIEW.md](REVIEW.md); on your own branch, "review and fix" repeats review and fix up to 3 times.

## Code structure
An **area** (events, projects, grants, ...) lives next to its routes in Next.js private folders; there is no "module" layer:

```
src/app/(site)/<area>/         public pages (signed-in builder areas: src/app/(app)/<area>/)
  _components/                 the area's UI
  _lib/                        permissions, actions (writes), queries (reads), schemas, rules, nav, overview, jobs/
src/app/admin/<area>/          admin pages; import logic from the area's _lib
prisma/schema/<area>.prisma    the area's models
```
- **Shared core** = `src/lib/` and `src/components/`. Areas import from the core; the core imports from an area only through the registries (`PERMISSIONS`, `JOBS`; for admin pages `ADMIN_NAV`, `ADMIN_OVERVIEW`).
- **Reads** are Server Components calling `queries.ts`. **Writes** are Server Actions in `actions.ts`. `src/app/api/` is only for Better Auth, health, the external `/api/v1` and future webhooks - no internal JSON endpoints for the UI.
- **Never import another area's internals** (`_components`, `_lib/queries`, ...). If two areas need the same thing, move it to the core in its own PR. Exceptions:
  - Pages that bring areas together (`/`, `/ecosystem`, `/dashboard`, `/llms.txt`) may show an area's public building blocks (its card component, its public list query).
  - Program pages (hackathons, tooling, grants) may use `ProjectForm` and `InviteForm` from the projects area.
- **Adding an area**: follow the checklist in `docs/new-area.md` (permissions, nav, overview, flag, jobs, sitemap, tests).

## Security rules
- **A `'use server'` file exports only `action(...)`-wrapped functions**, because every export becomes a public endpoint. A helper that trusts its arguments (e.g. `assertManage`) lives in a plain `import 'server-only'` module.
- **Every server action goes through `action({ schema, permission }, handler)`** (`src/lib/action.ts`); a page guard does not protect it. `permission` is a registry key, `'superAdmin'`, or `'user'` (any signed-in user - then check access to the object yourself). Validate all other input with Zod at the route.
- **Every admin page or layout calls a guard** from `src/lib/guards.ts`: `requireUser()`, `requirePermission(p)` or `requireSuperAdmin()`. Lacking power answers 404, so admin surfaces are never revealed. `src/proxy.ts` only checks that a cookie exists; it is not authorization.
- **Errors for the user**: throw `ActionError('message')`, without personal data, because the message is logged. Anything else is logged and masked. Error text that leaves the system (`sendSystemAlert`) goes through `safeErrorMessage`.
- **Denials**: a denied or suspicious request calls `securityEvent(type, ...)` (`src/lib/security-events.ts`, types and thresholds in `security-rules.ts`). Someone else's object (hackathon, project, upload) throws `ForbiddenError`, not `ActionError`.
- **Audit**: every state-changing action calls `recordAudit({ actorId, action: 'thing.verb', entityType, entityId, before, after })`. Without `tx`, audit write failures are logged and execution continues. With `tx`, a write failure propagates so the enclosing transaction rolls back. Never put API keys, hashes or tokens in it. The log is complete and the same for every super admin: no separate audit tables, no filtering per viewer.
- **Logging**: `logger` from `src/lib/logger.ts`, never `console` on the server (the dev email code is the one exception). Errors as `logger.error({ err }, 'what failed')`, never inside the message. `warn` = expected and handled.
  - `error` and `fatal` lines reach monitoring (GlitchTip, via the Sentry SDK) by themselves, so don't add `captureError` next to them. If you need the event id, call `captureError` first and log its id as `ref`.
  - Never log secrets or personal data. Plain emails and IPs go only into `securityEvent`'s `email` / `ip` fields, which are hashed in logs.
- **`/api/v1/*` routes** start with `requireApiKey(req, scope)` and answer via `v1Json` / `v1Error` (`src/lib/api-keys.ts`; no-store, no CORS). They take hashed identifiers (sha256 of the trimmed, lowercased email), never plain emails. `API_SCOPES` keys are persisted: only add.
- **Account linking**: never add `trustedProviders` to Better Auth; it would link unverified emails.
- **Redirects after sign-in** go through `safeNext()`, to prevent open redirects.
- **Inline scripts** carry the CSP nonce (`(await headers()).get('x-nonce')`).
- **Rate limits**: `src/lib/rate-limit.ts` is in memory and per process, so it is never the only protection.

## Authorization model
The single source of truth is `src/lib/permissions.ts`. Read `docs/authorization.md` before adding a permission or touching roles, super admins, sessions or the second factor.
- Permissions are global string keys (`hackathons.manage`), persisted: **only add, never rename or remove** without a data migration. Check with `can(user, p)`.
- **Per-object power is not a permission.** "Judge of hackathon X" is data on that object plus a pure predicate in the area's `_lib`, e.g. `canManageHackathon`. There is deliberately no scoped-permission system.
- Roles, grants, super admins, the audit log, flags, jobs and API keys are super admin only and deliberately not grantable.
- Roles and grants are read live on every request in `getCurrentUser()`, so a revoke is immediate. Check against that user.

## Database
- **Never `prisma db push`**, always `pnpm db:migrate`. The history is one linear sequence shared by everyone: if `main` gained a migration while your branch had one, rebase, delete your migration folder and re-run `pnpm db:migrate --name ...` so yours comes last.
- Railway applies migrations on every web deploy while the previous version still serves: add columns nullable or with defaults, drop in a later release. Application logic doesn't need to defend against the previous version during a rollout, unless data loss or a security boundary is at stake.
- **No business logic in the database** (triggers, plpgsql): it is invisible to Prisma and the tests. Write it in the area's `_lib`, inside the transaction.
- One Postgres schema (`public`), organised by the multi-file Prisma schema. Table names are `@@map` snake_case.
- **`User` stays small**: identity, sign-in and the hub-wide profile. Data only one area uses goes into that area's own table, 1:1 with the user (`userId String @id`, e.g. `CampusProfile`) or per object. This keeps area PRs out of `auth.prisma` and area data out of `getCurrentUser()`.
- Better Auth models in `auth.prisma` keep Better Auth's field names.
- **Project activity**: an action that changes a submission, listing or application calls `recordProjectActivity(tx, ...)` inside the same transaction. Rows are append-only (details in the projects area's `AGENTS.md`).

## Background jobs
- Jobs are registered in `JOBS` (`src/lib/jobs/index.ts`) and run in the worker, which is plain Node: job code must not import `server-only`.
- `name` is the queue name: never rename. `cron` is UTC. A non-empty `failed` array in the returned summary marks the run as partial.

## Design
- Tokens live in `src/app/globals.css`; the team1 brand guide is the source of truth. **Dark is the default.**
- Greys come from `text-fg-*`, `border-line` and `surface-*`, which switch theme by themselves: no raw `zinc-*` / `gray-*`, no `dark:`.
- Ava Red (`brand-*`) is brand only; errors use `destructive`.
- Touch targets are at least 44px. Keep the global `:focus-visible` ring and `prefers-reduced-motion` rules.
- Copy is English only, no i18n library. Always "team1" lowercase ("Team1" only at the start of a sentence, never "TEAM1", also not via `uppercase`).
- Icons: `lucide-react` only. Logos are never redrawn; use `<Logo />`.
- **Reuse before building**: check `src/components/` and the list in `docs/ui.md` before writing any form, dialog, table, list toolbar, date input or card.
- Every table is a `DataTable`, not raw `ui/table`. Add shadcn primitives with `pnpm dlx shadcn@latest add <name>`, never `-o`: it overwrites the tuned components.

## Conventions
- **Local working files**: temporary files, notes, generated plans, specs and review reports go in `.local/` (gitignored). `docs/` is for maintained, shared documentation.
- **Dates** are stored in UTC, never in the browser's zone. Enter them with `<DateTimeInput timeZone>` and `toUtcIso(wall, tz)`, initialise with `utcToZoned(date, tz)`, display with `formatEventRange` / `formatShortDate` and the zone. Admin tables print UTC. A hackathon has one `timezone` for all its inputs and public deadlines.
- Server action results are `{ ok: true, data } | { ok: false, error }`; run them with `useActionToast()` or show `error` with `toast.error`.
- **Env vars**: a new one goes into `.env.example` and the zod schema in `src/lib/env.ts`.
- Privacy policy: one for all team1 sites, `https://go.team1.network/privacy-policy`. Analytics: self-hosted Plausible, no cookies, so no banner.

## Areas
Read the area's `AGENTS.md` first, also when you touch the area from elsewhere (`/manage`, `/judge`, admin pages, another area's flow):
- **Events + hackathons** (`/manage`, `/judge`, `/admin/events`): `src/app/(site)/events/AGENTS.md`
- **Projects** (roles, draft and sealed versions, hackathon teams, project activity): `src/app/(app)/projects/AGENTS.md`
- **Referrals + groups** (`/groups/[slug]`, `/admin/groups`): `src/app/(app)/referrals/AGENTS.md`
- **Earn** (public bounties, central publishing at `/admin/earn`): `src/app/(site)/earn/AGENTS.md`
- **Education**: `src/app/(site)/education/AGENTS.md`
- **Campus** (universities, clubs, student data, `/admin/campus`): `src/app/(app)/campus/AGENTS.md`
- **Tooling** (`/admin/tooling`): `src/app/(site)/tooling/AGENTS.md`
- **Profile** (`hasCompleteBasicProfile`, `/profile/security`): `src/app/(app)/profile/AGENTS.md`
- **Grants** (Mini Grants, milestones, `/admin/grants`): `src/app/(site)/grants/AGENTS.md`
- **Start building** (`/start`, `/start.md`, `/llms.txt`): `src/app/(site)/start/AGENTS.md`

Across areas:
- Hiding or launching a feature, or adding an action, link or sitemap entry to a flagged one (grants, tooling): `docs/feature-flags.md`
- Sending an email (every one is registered and can be switched off at `/admin/emails`): `docs/emails.md`
- Image uploads, or saving an image URL: `docs/uploads.md`
- Calling the member portal, Cascade or Luma: `docs/integrations.md`. The hub only ever reads from them.

## How to work
- **Decide small things yourself.** Pick the sensible option for anything small and reversible, and list those decisions at the end. Ask first about database schema, auth, privacy, money, new dependencies and anything that cannot be undone. Say so when a simpler approach exists.
- **Simplicity.** Minimum code that solves the problem: no features, abstractions, configurability or error handling for cases that weren't asked for or can't happen.
- **Surgical changes.** Every changed line traces to the request. Match the existing style. Remove what your change made unused; list other problems you notice at the end and leave them alone.
- **Verify.** Turn the task into a check (a bug fix starts with a failing test) and loop until it passes. Test what you changed, then run the full check once at the end and report its result.
- No em dashes (U+2014): use a hyphen, comma, colon or parentheses. No filler or pleasantries.
- No git commands or commits unless explicitly asked. The user handles git.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
