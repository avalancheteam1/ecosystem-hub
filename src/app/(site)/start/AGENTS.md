# Start building (builder kit)

Rules for this area. The root `AGENTS.md` applies too.

- `/start` is the builder kit for hackathon participants and their AI agents. Page order: hero (one-line agent prompt), Setup (the first three `QUICKSTART` steps as a step picker: Builder Hub account, Fuji in the wallet, faucet; a 4th row scrolls to AI agents), AI agents (MCP per coding agent), Build and deploy (networks with live RPC status, deploy and verify with Foundry or Hardhat on Fuji or mainnet, Builder toolkit), Submit (project in the hub with repo and contracts), Resources. `start.md` has all six `QUICKSTART` steps plus what the page leaves out (Foundry project setup, viem chains). No DB, no flag, no permissions: static content only.
- **One source:** `_lib/content.ts` holds every fact and snippet. The page, `/start.md` (`start.md/route.ts`, the page as Markdown for agents), `/start/agent-rules.md` (rules builders add to their repo's AGENTS.md) and `/llms.txt` all render from it. Change a fact there, never in a route or the page.
- **Facts are verified, not remembered.** URLs, chain IDs, RPCs, MCP commands, the MCP server's tool names, faucet rules and contract addresses were checked against official sources and live calls on 2026-12-17 (date in the header comment of `content.ts`). Re-check against the vendor's docs before changing one; update the date.
- `_lib/rules.ts` holds the pure helpers the browser needs (wallet params, latency tone), so `content.ts` stays out of the client bundle. Client components import only types from `content.ts`.
- **RPC hosts are mirrored in the CSP:** the page pings RPCs from the browser (`eth_blockNumber`, `_components/network-panel.tsx`): Avalanche's own on load, third-party hosts only when the visitor presses "Check status" (no visitor IP goes to them unasked). A new or changed RPC host goes into `connect-src` in `src/proxy.ts` too, or its status shows "not reachable".
- The agent route is `agent-rules.md`, not `agents.md`: a route folder `agents.md` would clash with this `AGENTS.md` on case-insensitive filesystems.
- The `.md` routes and `/llms.txt` are `force-static`: their absolute URLs come from `NEXT_PUBLIC_SITE_URL` at build time.
- Tests: `tests/start.test.ts` (every agent setup points at the MCP server, start.md carries the facts and the six quickstart steps, deploy command, agent rules).
