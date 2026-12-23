'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import Button from '@/components/Button'
import Modal from '@/components/Modal'
import SyncPanel from '@/components/SyncPanel'
import Icon from '@/components/ui/Icon'
import { isYourMove } from '@/lib/daily'
import { getDailyGames, getPatterns, getProfile } from '@/lib/firestore'
import { NAV_GROUPS, NAV_SECTIONS, PHONE_TABS, sectionOf } from '@/lib/nav'
import { drillSummary } from '@/lib/pattern-drill'
import { OPEN_SYNC, useSyncCount } from '@/lib/synced'
import { useSectionHref } from '@/lib/use-section-href'

/** The board-green knight. */
export function Brand() {
  return (
    <span className="flex items-center gap-2.5 text-md font-semibold text-ink">
      <svg viewBox="0 0 32 32" className="w-7 h-7 rounded-control" aria-hidden="true">
        <rect width="32" height="32" className="fill-board-dark" />
        <path
          className="fill-board-light"
          d="M16.6 6.400c-.5-.6-1.400-.6-1.900 0l-1.300 1.600-2.600 1c-1.200.5-1.900 1.600-1.900 2.800v2.900c0 .6.5 1.100 1.100 1.100.5 0 .9-.3 1-.7l.6-1.500 1.800-.9-.8 2.200c-.2.6-.6 1.100-1.100 1.400l-2.300 1.700c-1.200.9-1.800 2.200-1.800 3.700v3.100c0 .7.5 1.200 1.200 1.200h12.600c.7 0 1.200-.5 1.200-1.200v-5.600c0-3.400-1.500-6.600-4.100-8.800l-1-.9z"
        />
      </svg>
      Chess Games
    </span>
  )
}

function ago(ms: number, now: number): string {
  const minutes = Math.max(0, Math.floor((now - ms) / 60000))
  if (minutes < 1) return 'just now'
  const [n, unit] =
    minutes < 60 ? [minutes, 'minute'] : minutes < 1440 ? [Math.floor(minutes / 60), 'hour'] : [Math.floor(minutes / 1440), 'day']
  return `${n} ${unit}${n === 1 ? '' : 's'} ago`
}

interface Waiting {
  /** By section: only what is waiting for you is worth a number. */
  counts: Record<string, number>
  synced: string | null
}

/** Kept between pages, so the numbers do not blink out on every navigation. */
let last: Waiting = { counts: {}, synced: null }

function useWaiting(userId: string): Waiting {
  const [waiting, setWaiting] = useState(last)
  const synced = useSyncCount()
  useEffect(() => {
    let live = true
    // this device's copy: a number in a menu is not worth a billed read on every page
    Promise.all([
      getPatterns(userId, { fresh: false }),
      getDailyGames(userId, { fresh: false }),
      getProfile(userId),
    ])
      .then(([patterns, daily, profile]) => {
        const now = Date.now()
        last = {
          counts: {
            '/patterns': drillSummary(patterns, now).due,
            '/daily': daily.filter(game => !game.finished && isYourMove(game.color, game.moves.length)).length,
          },
          synced: profile.lastSyncAt ? `Last synced ${ago(profile.lastSyncAt, now)}` : 'Not synced yet',
        }
        if (live) setWaiting(last)
      })
      // the menu works without its numbers, and the page beside it reports its own failure
      .catch(() => {})
    return () => {
      live = false
    }
  }, [userId, synced])
  return waiting
}

/** The way around: a sidebar, and on a phone a bar at the top and five tabs at the foot. */
export default function Sidebar({ userId, children }: { userId: string; children: React.ReactNode }) {
  const pathname = usePathname() ?? '/'
  const here = sectionOf(pathname)
  const { counts, synced } = useWaiting(userId)
  const hrefOf = useSectionHref()
  const [syncing, setSyncing] = useState(false)
  useEffect(() => {
    const open = () => setSyncing(true)
    window.addEventListener(OPEN_SYNC, open)
    return () => window.removeEventListener(OPEN_SYNC, open)
  }, [])

  return (
    <div className="flex max-nav:flex-col h-dvh bg-page text-ink-2">
      <aside className="max-nav:hidden w-[220px] shrink-0 bg-inset border-r border-line flex flex-col gap-5 px-3 py-4 overflow-y-auto">
        <Link href="/" className="px-2">
          <Brand />
        </Link>
        {NAV_GROUPS.filter(group => group !== 'Account').map(group => (
          <nav key={group} aria-label={group} className="flex flex-col gap-px">
            {group !== 'Start' && <div className="text-xs text-ink-3 px-2 pb-1">{group}</div>}
            {NAV_SECTIONS.filter(section => section.group === group).map(section => (
              <NavItem
                key={section.href}
                section={section}
                current={here?.href === section.href}
                count={counts[section.href]}
              />
            ))}
          </nav>
        ))}
        <div className="mt-auto flex flex-col gap-3 pt-4 border-t border-line">
          <div className="flex flex-col gap-2">
            <Button kind="default" icon="sync" onClick={() => setSyncing(true)}>
              Sync games
            </Button>
            {synced && <span className="text-xs text-ink-3 text-center">{synced}</span>}
          </div>
          <nav aria-label="Account">
            {NAV_SECTIONS.filter(section => section.group === 'Account').map(section => (
              <NavItem key={section.href} section={section} current={here?.href === section.href} />
            ))}
          </nav>
        </div>
      </aside>

      <div className="nav:hidden shrink-0 flex items-center justify-between h-14 px-4 bg-inset border-b border-line">
        <Link href="/">
          <Brand />
        </Link>
        <Button kind="quiet" icon="sync" aria-label="Sync games" onClick={() => setSyncing(true)} />
      </div>

      <main className="flex-1 min-w-0 min-h-0 overflow-y-auto">{children}</main>

      <nav
        aria-label="Sections"
        className="nav:hidden shrink-0 grid grid-cols-5 bg-inset border-t border-line px-1 pt-1 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
      >
        {PHONE_TABS.map(tab => {
          const on = tab.href === '/menu' ? !here || here.group === 'Account' : here?.group === tab.group
          return (
            <Link
              key={tab.href}
              href={hrefOf(tab.href)}
              aria-current={on ? 'page' : undefined}
              className={`flex flex-col items-center justify-center gap-[3px] min-h-12 text-xs ${on ? 'text-ink' : 'text-ink-3'}`}
            >
              <Icon name={tab.icon} size="w-[21px] h-[21px]" className={on ? 'text-action' : ''} />
              {tab.title}
            </Link>
          )
        })}
      </nav>

      <Modal open={syncing} onClose={() => setSyncing(false)} title="Sync games" width="34rem">
        {/* mounted while it is open, so it reads where the last sync got to each time */}
        {syncing && <SyncPanel userId={userId} />}
      </Modal>
    </div>
  )
}

function NavItem({
  section,
  current,
  count,
}: {
  section: (typeof NAV_SECTIONS)[number]
  current: boolean
  count?: number
}) {
  const hrefOf = useSectionHref()
  return (
    <Link
      href={hrefOf(section.href)}
      aria-current={current ? 'page' : undefined}
      className={`flex items-center gap-2.5 h-[34px] px-2 rounded-control text-base transition-colors ${
        current ? 'bg-raised text-ink font-medium' : 'hover:bg-surface hover:text-ink'
      }`}
    >
      <Icon name={section.icon} size="w-[18px] h-[18px]" className={current ? 'text-action' : 'text-ink-3'} />
      {section.title}
      {count ? (
        <span className="ml-auto text-xs" title={`${count} waiting`}>
          {count}
        </span>
      ) : null}
    </Link>
  )
}
