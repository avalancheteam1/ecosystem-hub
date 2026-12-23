# Integrations

- **The member portal (`members.team1.network`) is read-only for the hub.** The hub only sends GETs, plus lookup POSTs that carry a hash in the body, and never creates, changes or deletes data there. The portal owns members, chapters and events; the hub keeps read-only copies (`PortalProfile`, portal-sourced `Event`s). Never request a portal API key scope that allows writes.
- Portal lookups by email send `{ emailHash }`, never the email:
  - `POST /api/v1/members/chapters` - tier and chapters, used by `src/lib/member-portal.ts`.
  - `POST /api/v1/members/check` (scope `members:check`) - "is this a team1 member", the intended way to give members extra features. Not called by the hub yet.
  - Single sign-on via Better Auth's `genericOAuth` is planned.
- **Cascade** and others call this hub's `/api/v1` with keys from `/admin/api-keys`. The hub reads Cascade's public stats for `/ecosystem` (`src/lib/cascade.ts`), read-only as well.
- **Luma**: public data only, see `src/app/(site)/events/AGENTS.md`. Don't add Luma API keys or luma-sync dependencies.
