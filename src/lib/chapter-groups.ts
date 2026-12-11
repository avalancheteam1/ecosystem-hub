// Chapter groups: one hub group per member-portal chapter. No server-only import on purpose:
// the worker (chapter-groups-sync job) uses this module outside Next.
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { prisma } from '@/lib/db'
import { chapterGroupSlug } from '@/lib/groups'
import { logger } from '@/lib/logger'
import { PORTAL_URL } from '@/lib/portal-url'

/** Create/rename the automatic group of each chapter (live, pre, planned). Never deletes (keeps stats history). */
export async function ensureChapterGroups(chapters: { slug: string; name: string }[]): Promise<void> {
  if (!chapters.length) return
  const existing = await prisma.group.findMany({ select: { id: true, slug: true, name: true, portalChapterSlug: true } })
  const bySlug = new Map(existing.filter((g) => g.portalChapterSlug).map((g) => [g.portalChapterSlug!, g]))
  const manualSlugs = new Set(existing.filter((g) => !g.portalChapterSlug).map((g) => g.slug))
  for (const c of chapters) {
    const group = bySlug.get(c.slug)
    if (group && group.name !== c.name) await prisma.group.update({ where: { id: group.id }, data: { name: c.name } })
    if (!group) {
      try {
        await prisma.group.create({ data: { name: c.name, slug: chapterGroupSlug(c.slug, manualSlugs), portalChapterSlug: c.slug } })
      } catch (err) {
        if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')) throw err
        // A concurrent create of the same chapter is fine; otherwise a manual group holds the slug (or `<slug>-chapter`).
        if (!(await prisma.group.findFirst({ where: { portalChapterSlug: c.slug }, select: { id: true } }))) logger.warn({ slug: c.slug }, '[member-portal] chapter group slug collision')
      }
    }
  }
}

/**
 * Portal chapter directory for chapter groups (chapter-groups-sync job). With MEMBER_PORTAL_API_KEY
 * (needs scope `chapters:read:all`) it holds live, pre and planned chapters, so a member whose primary
 * chapter isn't live yet still has a group; without the key, live only. Never archived. Throws on failure.
 */
export async function listPortalChapters(): Promise<{ slug: string; name: string }[]> {
  const key = process.env.MEMBER_PORTAL_API_KEY
  const res = await fetch(`${PORTAL_URL}/api/v1/chapters`, {
    headers: key ? { authorization: `Bearer ${key}` } : {},
    cache: 'no-store',
    signal: AbortSignal.timeout(10_000),
  })
  if (!res.ok) throw new Error(`Member portal answered ${res.status}`)
  const body = z.object({ data: z.array(z.object({ slug: z.string(), name: z.string() })) }).parse(await res.json())
  return body.data
}

/** Mirror the portal chapter directory into chapter groups. Throws on failure. */
export async function syncChapterGroups(): Promise<{ chapters: number }> {
  const chapters = await listPortalChapters()
  await ensureChapterGroups(chapters)
  return { chapters: chapters.length }
}
