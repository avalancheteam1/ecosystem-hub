import type { ReactNode } from 'react'
import Image from 'next/image'

export default function GrantsLayout({ children }: { children: ReactNode }) {
  return (
    <div className="relative isolate">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[clamp(31rem,56vw,47rem)] overflow-hidden">
        <Image src="/grants/grants-backdrop-light.webp" alt="" fill sizes="100vw" className="object-cover object-[72%_center] opacity-50 sm:object-center sm:opacity-70 dark:hidden" />
        <Image src="/grants/grants-backdrop.webp" alt="" fill sizes="100vw" className="hidden object-cover object-[72%_center] opacity-85 sm:object-center dark:block" />
        <div className="absolute inset-0 bg-linear-to-b from-background/45 via-background/20 to-background" />
      </div>
      <div className="container-page pb-14 sm:pb-20">
        <header className="mx-auto flex min-h-[17rem] max-w-5xl flex-col items-center justify-center gap-5 px-1 py-12 text-center sm:min-h-[26rem] sm:gap-6 sm:py-16">
          {/* The wordmark is white ice: light mode inverts it to dark ice and turns the hue back to blue. */}
          <h1 className="w-full invert hue-rotate-180 dark:invert-0 dark:hue-rotate-0">
            <span className="sr-only">Builder Grants</span>
            <Image src="/grants/builder-grants-title-mobile.webp" alt="" width={1136} height={434} className="mx-auto w-full max-w-xs sm:hidden" />
            <Image src="/grants/builder-grants-title-desktop.webp" alt="" width={2318} height={229} className="mx-auto hidden w-full max-w-4xl sm:block" />
          </h1>
          <p className="max-w-[34ch] text-lg text-fg-heading sm:text-2xl">Funding for your next milestone on Avalanche.</p>
        </header>
        {children}
      </div>
    </div>
  )
}
