import { agentsMarkdown } from '../_lib/content'

// Rules for coding agents, to add to AGENTS.md in a builder's repo. Static: built once.
export const dynamic = 'force-static'

export function GET() {
  return new Response(agentsMarkdown(), { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } })
}
