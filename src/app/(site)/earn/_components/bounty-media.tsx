import Image from 'next/image'
import { cn } from '@/lib/utils'

function imageSrc(url: string) {
  if (process.env.NODE_ENV === 'production') return url
  const origin = (process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(/\/$/, '')
  return url.startsWith(`${origin}/uploads/`) ? url.slice(origin.length) : url
}

export function BountyCover({ src, sizes, className }: { src: string; sizes: string; className: string }) {
  return (
    <Image src={imageSrc(src)} alt="" width={1600} height={900} sizes={sizes} className={cn('aspect-video w-full bg-surface-1 object-cover', className)} />
  )
}

export function BountyAttribution({ bounty, id }: {
  bounty: { organization: { name: string; logoUrl: string | null }; category: string; logoUrl: string | null }
  id?: string
}) {
  const logo = bounty.organization.logoUrl ?? bounty.logoUrl

  return (
    <div id={id} className="flex min-w-0 items-center gap-2 text-sm text-fg-muted">
      {logo && <Image src={imageSrc(logo)} alt="" width={32} height={32} className="size-8 shrink-0 rounded-lg bg-surface-1 object-cover" />}
      <p className="min-w-0 wrap-anywhere">{bounty.organization.name} · {bounty.category}</p>
    </div>
  )
}
