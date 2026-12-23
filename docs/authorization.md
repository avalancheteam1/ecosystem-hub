# Authorization

Details behind "Authorization model" in the root `AGENTS.md`. The registry is `src/lib/permissions.ts`.

## Permissions and roles
- `PERMISSIONS` maps a key to `{ group, label, sensitive?, requires? }`. Keys are persisted: only add, never rename or remove without a data migration. Unknown keys found in the database are ignored, never granted.
- A user's effective permissions are the permissions of their roles (`Role` / `UserRole`) plus their direct grants (`UserPermission`). Super admins define roles at `/admin/access`.
- They are read live from the database on every request in `getCurrentUser()` (`src/lib/session.ts`, cached per request with React `cache`), never stored in the session or cookie, so a revoke is immediate. Run checks against that user.
- Checks are pure and isomorphic: `can(user, p)`, `holdsAny(user)` (the `/admin` gate), `isPermission(key)`.

## Adding a permission
1. Pick a key `<area>.<verb>`, or reuse one if it is the same power. Power over one object is not a permission: store it as data on that object plus a pure predicate in the area's `_lib`, e.g. `canJudge(user, hackathon) = can(user, 'hackathons.manage') || isAssignedJudge(user, hackathon)`.
2. Add it to the area's `_lib/permissions.ts` with a clear `label`, plus `sensitive` if it exposes personal data.
3. Guard pages with `requirePermission`, actions with `action({ permission })`, and gate nav and buttons with `can()`.
4. `tests/permissions.test.ts` checks the registry.

## Super admins
- A super admin has `User.isSuperAdmin` or a *verified* email in `SUPER_ADMIN_EMAILS` (bootstrap and break-glass; `isSuperAdminUser` in `src/lib/access.ts`). They hold every permission.
- Only super admins manage roles, grants, other super admins, the audit log, feature flags, jobs and API keys. Those are deliberately not grantable: use `'superAdmin'` in `action()` and `requireSuperAdmin()` on pages.
- A super admin can't remove their own flag.

## Second factor
Rules and rationale: `src/lib/second-factor.ts`. Hooks: `src/lib/auth-security.ts`.
- The hub enforces it itself, through `Session.secondFactorAt`. A session that hasn't proven its user's factor is **pending**: `getCurrentUser()` returns null and every Better Auth route except verify and sign-out answers 403 (fail closed).
- Super admin powers need a proven factor (`superAdminNeedsSecondFactor`), except under `pnpm dev` - never in a build.
- Passkeys must keep `userVerification: 'required'`.

## Guards
- Not signed in goes to `/sign-in?next=...`, a pending second factor to `/sign-in/verify`, lacking power answers 404.
- `src/proxy.ts` redirects signed-out visitors away from its `PROTECTED` prefixes by cookie presence only. It is not authorization.

## Abuse protection for email codes
- Cloudflare Turnstile (Better Auth `captcha`, on only when both `TURNSTILE_*` keys are set) plus a per-email cooldown.
- `src/lib/rate-limit.ts` is in memory and per process: it resets on deploy and is not shared between instances. It is a first-line throttle on top of those, never the only protection. Revisit it before running more than one web instance.

## API keys (`/api/v1`)
- Keys are hashed, scoped by `API_SCOPES` (`src/lib/api-scopes.ts`, only ever add) and managed by super admins at `/admin/api-keys`.
- Responses have the shape `{ success, data | error }`.
