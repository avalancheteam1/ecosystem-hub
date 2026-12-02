'use client'

import type { ReactNode } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ClipboardCheck, FileText, FolderGit2, LayoutDashboard, LogOut, Shield, Trophy, UserRound } from 'lucide-react'
import { initials } from '@/lib/utils'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

export type UserMenuUser = { name: string; email: string; image: string | null; showAdmin: boolean; showJudging: boolean; showManage: boolean; showApplications: boolean }
export type AccountLink = { href: string; label: string; icon: ReactNode }

export function UserMenu({ user, extraLinks }: { user: UserMenuUser; extraLinks: AccountLink[] }) {
  const router = useRouter()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="rounded-full" aria-label="Account menu">
        <Avatar className="size-9">
          {user.image && <AvatarImage src={user.image} alt="" />}
          <AvatarFallback className="bg-surface-hover text-xs">{initials(user.name)}</AvatarFallback>
        </Avatar>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="font-normal">
          <div className="truncate text-fg-heading">{user.name}</div>
          <div className="truncate text-xs text-fg-muted">{user.email}</div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/dashboard"><LayoutDashboard aria-hidden /> Dashboard</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/profile"><UserRound aria-hidden /> Your profile</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/projects"><FolderGit2 aria-hidden /> Your projects</Link>
        </DropdownMenuItem>
        {user.showApplications && (
          <DropdownMenuItem asChild>
            <Link href="/grants/applications"><FileText aria-hidden /> Your Mini Grant applications</Link>
          </DropdownMenuItem>
        )}
        {extraLinks.map(({ href, label, icon }) => (
          <DropdownMenuItem key={href} asChild className="min-h-11">
            <Link href={href}>{icon} {label}</Link>
          </DropdownMenuItem>
        ))}
        {user.showJudging && (
          <DropdownMenuItem asChild>
            <Link href="/judge"><ClipboardCheck aria-hidden /> Judging</Link>
          </DropdownMenuItem>
        )}
        {user.showManage && (
          <DropdownMenuItem asChild>
            <Link href="/manage"><Trophy aria-hidden /> Hackathons you run</Link>
          </DropdownMenuItem>
        )}
        {user.showAdmin && (
          <DropdownMenuItem asChild>
            <Link href="/admin"><Shield aria-hidden /> Admin</Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={async () => {
            // Lazy: the auth client is only needed here, keep it out of every signed-in page's bundle.
            const { authClient } = await import('@/lib/auth-client')
            await authClient.signOut()
            router.push('/')
            router.refresh()
          }}
        >
          <LogOut aria-hidden /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
