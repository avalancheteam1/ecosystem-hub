import { SiteFooter } from '@/components/layout/site-footer'
import { HubHeader } from '@/app/_components/hub-header'
import { requireUser } from '@/lib/guards'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await requireUser()
  return (
    <div className="flex min-h-dvh flex-col">
      <HubHeader />
      <main className="flex-1"><div className="container-page py-10">{children}</div></main>
      <SiteFooter />
    </div>
  )
}
