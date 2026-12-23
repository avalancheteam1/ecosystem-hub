# Adding an area - checklist

The folder layout and import rules are in the root `AGENTS.md`, "Code structure".

1. Routes and private folders: `src/app/(site)/<area>/` for public pages, `src/app/(app)/<area>/` for signed-in builder pages. Admin pages go under `src/app/admin/<area>/`.
2. Models in `prisma/schema/<area>.prisma` (`@@map` snake_case table names), then `pnpm db:migrate --name <area>-init`.
3. Permission keys in the area's `_lib/permissions.ts`, spread into `PERMISSIONS` in `src/lib/permissions.ts` (one line). See [authorization.md](authorization.md).
4. Admin nav entries in `_lib/nav.ts`, spread into a group of `ADMIN_NAV` in `src/app/admin/_lib/nav.ts` (one line). Groups: Programs, Campus, People, System; an area with several entries may get its own group. Each entry's `show` must mirror its page guard.
5. Numbers and open to-dos for `/admin` (Overview) in `_lib/overview.ts` (`OverviewSource[]`), spread into `ADMIN_OVERVIEW` in `src/app/admin/_lib/overview.ts`. `show` is the permission of the page they link to; `load` returns counts only, no personal data.
6. Launching later? Add a feature flag, see [feature-flags.md](feature-flags.md).
7. Jobs (if any) in `_lib/jobs/`, added to `JOBS` in `src/lib/jobs/index.ts` (one line).
8. Public pages into `src/app/sitemap.ts`.
9. Tests for the area's pure rules in `tests/<area>*.test.ts`.
10. The area's rules in an `AGENTS.md` in its folder, linked from "Areas" in the root `AGENTS.md`. No `CLAUDE.md` next to it: Claude Code reads `AGENTS.md` directly.
