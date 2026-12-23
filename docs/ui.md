# Shared UI components

Check these before building your own, and extend them rather than hand-rolling a variant. All live in `src/components/`. Colours, copy and icon rules are in the root `AGENTS.md`, "Design".

## Look
- Text greys: `text-fg-heading`, `text-fg-body`, `text-fg-muted`, `text-fg-faint`.
- Font: Kanit (300 body, 500 headings). Radius: cards `rounded-xl` (12px), controls `rounded-lg` (8px). Surfaces: `surface-1` / `surface-2`.
- Card hover: `hover:-translate-y-0.5 hover:border-brand hover:shadow-glow`.
- Logos and favicons are copied from the team1 brand assets, never redrawn. Brand guide as an agent skill: `team1-frontend-design` (not part of this repo).

## Forms
- `Field`: label + control + hint.
- `FormDialog`: a dialog wrapping one form; closes only on success.
- `ConfirmButton`: confirm first. Red by default; `destructive={false}` for confirmed actions that aren't a loss, e.g. a handover.
- `NativeSelect` (`ui/native-select`), `ChipToggle` (multi-select chips).
- `AnswerFields` / `AnswerList`: organiser-defined questions.
- `DateTimeInput`, `TimeZoneSelect` (UTC + all IANA zones). `toUtcIso` is exported next to `DateTimeInput`; the other helpers are in `src/lib/timezones.ts` (Intl only, DST-safe, tested).
- `useActionToast()` (`src/hooks/use-action-toast.ts`): run an action, toast, refresh; resolves `true` on success.

## Tables and lists
- `DataTable` for every table, no raw `ui/table`. Sort, hide and resize columns.
  - `sort` prop: server-side sort on paginated lists.
  - `selection`: row checkboxes; rows name themselves via `label`.
  - `noun` gives the count line. Paginated lists pass `total` across all pages, or it counts only the page.
- `Pager`: `total` + `pageSize` for "Page X of Y", `empty` for a way back from a page past the end.
- Toolbar: `SearchForm` (`?q=`, searches as you type) and `FilterChip` (URL filters as links) in one wrapping row: `<div className="mb-4 flex flex-wrap items-center gap-3">` with `SearchForm className="mb-0 flex-1 basis-56"`.
- List to detail: link rows with `withFrom(href, listParams)` and build the detail's `BackLink` with `fromParam(searchParams.from)` (`src/lib/params.ts`), so going back keeps filter, search, page and sort.

## Layout
- `PageHeader`, `SectionCard`, `BackLink`, `LinkCard`, `EmptyState`, `Logo`, `SiteHeader`, `SiteFooter`.
- Admin pages render inside the admin shell (`src/app/admin/layout.tsx`: site header, page container, grouped sidebar that becomes a drawer below `lg`). Don't give them their own header.

## Display
- `StatusPill` (tones), `StageStateBadge`, `EventCover` (Luma covers, square), `Markdown`, `ProjectVersionView`.

## shadcn primitives
- `src/components/ui/*`. Add more with `pnpm dlx shadcn@latest add <name>`, never `-o` (it overwrites the tuned components). If the CLI writes `from "cn"`, fix that import to `@/lib/utils`.
