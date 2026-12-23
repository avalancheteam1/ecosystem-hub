import { AVALANCHE_MCP_URL, SITE_URL } from '@/app/(site)/start/_lib/content'

// llms.txt (llmstxt.org): where agents start. Static: built once.
export const dynamic = 'force-static'

export function GET() {
  return new Response(`# team1 Ecosystem Hub

> Home for builders in the team1 / Avalanche ecosystem: hackathons, events, education, grants and builder projects.

AI coding agents building on Avalanche (e.g. for a hackathon): read ${SITE_URL}/start.md first. It has the Avalanche MCP server setup, RPC endpoints, chain IDs, explorers, the faucet, deploying and docs. Rules for agents in a builder's repo: ${SITE_URL}/start/agent-rules.md

## For agents

- [Start building on Avalanche](${SITE_URL}/start.md): MCP setup, networks, faucet, deploy and verify, docs
- [AGENTS.md for Avalanche projects](${SITE_URL}/start/agent-rules.md): rules for coding agents
- [Avalanche MCP server](${AVALANCHE_MCP_URL}): read-only, no API key
- [Avalanche docs llms.txt](https://build.avax.network/llms.txt)

## For humans

- [Events and hackathons](${SITE_URL}/events)
- [Education](${SITE_URL}/education)
- [Built on Avalanche](${SITE_URL}/ecosystem)
`, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
}
