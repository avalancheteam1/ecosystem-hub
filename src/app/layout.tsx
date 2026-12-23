import type { Metadata, Viewport } from 'next'
import { Kanit } from 'next/font/google'
import localFont from 'next/font/local'
import { headers } from 'next/headers'
import Script from 'next/script'
import { StaleDeployReload } from '@/components/layout/stale-deploy-reload'
import { ThemeProvider } from '@/components/layout/theme-provider'
import { EmailConfirmDialog } from '@/components/email-confirm-dialog'
import { Toaster } from '@/components/ui/sonner'
import { OPEN_GRAPH } from '@/lib/metadata'
import './globals.css'

const kanit = Kanit({ subsets: ['latin', 'latin-ext'], weight: ['300', '400', '500', '600'], variable: '--font-kanit' })
// Metadata layer only (dates, counts, numbering) - Kanit stays the brand face.
// Self-hosted (variable latin woff2, wght 400–500): next/font/google failed for it in the Railway build.
const mono = localFont({ src: './_fonts/jetbrains-mono-latin.woff2', weight: '400 500', variable: '--font-jetbrains' })

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://hub.team1.network'
const plausibleDomain = process.env.NEXT_PUBLIC_PLAUSIBLE_DOMAIN

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: 'Team1 Ecosystem Hub', template: '%s · team1 Ecosystem Hub' },
  description: 'Hackathons, workshops, bounties and education for builders in the Avalanche ecosystem - by team1.',
  openGraph: OPEN_GRAPH,
  twitter: { card: 'summary_large_image' },
}

export const viewport: Viewport = {
  themeColor: '#0b0a0f',
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const nonce = (await headers()).get('x-nonce') ?? undefined
  return (
    <html lang="en" className={`${kanit.variable} ${mono.variable}`} data-scroll-behavior="smooth" suppressHydrationWarning>
      <body className="min-h-dvh antialiased">
        <ThemeProvider nonce={nonce}>
          {children}
          <Toaster position="bottom-right" />
          <EmailConfirmDialog />
          <StaleDeployReload />
        </ThemeProvider>
        {plausibleDomain && (
          <Script
            defer
            data-domain={plausibleDomain}
            src="https://wal.team1.network/js/script.js"
            strategy="afterInteractive"
            nonce={nonce}
          />
        )}
      </body>
    </html>
  )
}
