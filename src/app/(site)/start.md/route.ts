import { startMarkdown } from '../start/_lib/content'

// /start as Markdown for AI agents. Static: built once.
export const dynamic = 'force-static'

export function GET() {
  return new Response(startMarkdown(), { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } })
}
