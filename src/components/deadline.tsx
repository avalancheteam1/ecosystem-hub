'use client'

import { useSyncExternalStore } from 'react'
import { formatUtc } from '@/lib/dates'

const subscribe = () => () => {}

export function Deadline({ dateTime }: { dateTime: string }) {
  const date = new Date(dateTime)
  const utc = formatUtc(date)
  // Keep the server and hydration snapshots in UTC until the browser format is available.
  const local = useSyncExternalStore(subscribe, () => {
    try {
      const formatter = new Intl.DateTimeFormat(undefined, {
        year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
      })
      const { timeZone } = formatter.resolvedOptions()
      return timeZone && timeZone !== 'UTC' ? formatter.format(date) : null
    } catch {
      return null
    }
  }, () => null)

  return <time dateTime={dateTime}>{local ? `${local} (${utc})` : utc}</time>
}
