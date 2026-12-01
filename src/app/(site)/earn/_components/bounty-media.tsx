import Image from 'next/image'
import { cn } from '@/lib/utils'

export function BountyCover({ src, sizes, className }: { src: string; sizes: string; className: string }) {
  return (
    <Image src={src} alt="" width={1600} height={900} sizes={sizes} className={cn('aspect-video w-full bg-surface-1 object-cover', className)} />
  )
}

export function BountyAttribution({ bounty, id }: {
  bounty: { organization: { name: string; logoUrl: string | null }; category: string; logoUrl: string | null }
  id?: string
}) {
  const logo = bounty.organization.logoUrl ?? bounty.logoUrl

  return (
    <div id={id} className="flex min-w-0 items-center gap-2 text-sm text-fg-muted">
      {logo && <Image src={logo} alt="" width={32} height={32} className="size-8 shrink-0 rounded-lg bg-surface-1 object-cover" />}
      <p className="min-w-0 wrap-anywhere">{bounty.organization.name} · {bounty.category}</p>
    </div>
  )
}
