import Image from 'next/image'
import { cn, initials } from '@/lib/utils'
import { DEFAULT_EARN_ORGANIZATION_ID } from '../_lib/organizations'

const team1Logo = '/logos/Team1_Symbol_Main.svg'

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
  bounty: { organization: { id: string; name: string; logoUrl: string | null }; category: string; logoUrl: string | null }
  id?: string
}) {
  const logo = bounty.organization.logoUrl ?? bounty.logoUrl ?? (bounty.organization.id === DEFAULT_EARN_ORGANIZATION_ID ? team1Logo : null)

  return (
    <div id={id} className="flex min-w-0 items-center gap-2 text-sm text-fg-muted">
      {logo ? (
        <Image src={imageSrc(logo)} alt="" width={32} height={32} className={cn('size-8 shrink-0 rounded-lg object-contain', logo === team1Logo ? 'bg-[#18171f] p-1' : 'bg-surface-1')} />
      ) : (
        <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-lg border border-line bg-surface-1 text-xs font-medium text-fg-heading">
          {initials(bounty.organization.name)}
        </span>
      )}
      <p className="min-w-0 wrap-anywhere">{bounty.organization.name} · {bounty.category}</p>
    </div>
  )
}
