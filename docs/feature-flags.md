# Feature flags

A flag switches a whole feature on or off without a deploy.

- Registry: `FLAGS` in `src/lib/flags.ts` (`{ label, description, default, paths }`, pure). Values are in `FeatureFlag` (`prisma/schema/flags.prisma`, no row = default). Super admins toggle them at `/admin/flags`; a toggle is audited (`flag.set`) and sends a `sendSystemAlert` without names. Keys are persisted: only ever add.
- **Off = off for everyone**, super admins too. Every URL under the flag's `paths` answers 404, enforced centrally in `src/proxy.ts`. Pages need no check of their own, and a check in `layout.tsx` wouldn't work: it doesn't stop a page from rendering.
- Keep an area's public pages under one prefix. Never put `/admin/...` in `paths`: admin pages stay behind their permission, so reviewers can prepare a launch.
- **What the proxy can't see needs its own check:**
  - Server actions of the area start with `await requireFlag(key)`, which refuses with an `ActionError` while off. A hidden page doesn't protect them: action IDs work from any URL.
  - Links to the feature (nav, other pages like `/ecosystem`) and the sitemap read `isFlagOn(key)`.
- Both helpers are in `src/lib/flag-store.ts`, cached in memory for 30s and cleared on toggle, so there is no query per request.
- A flag is not a permission: who may do what stays in `src/lib/permissions.ts`.
