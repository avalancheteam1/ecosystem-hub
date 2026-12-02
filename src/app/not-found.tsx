import { SiteFooter } from '@/components/layout/site-footer'
import { HubHeader } from '@/app/_components/hub-header'
import { NotFoundView } from '@/components/not-found-view'

// Unmatched URLs and notFound() outside a layout with a header.
export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col">
      <HubHeader />
      <main className="flex-1"><NotFoundView /></main>
      <SiteFooter />
    </div>
  )
}
