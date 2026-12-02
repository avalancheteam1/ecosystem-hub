import { SiteFooter } from '@/components/layout/site-footer'
import { HubHeader } from '@/app/_components/hub-header'

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <HubHeader />
      <main className="flex-1">{children}</main>
      <SiteFooter />
    </div>
  )
}
