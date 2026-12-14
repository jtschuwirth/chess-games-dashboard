'use client'

import { useState } from 'react'
import Link from 'next/link'
import Chip from '@/components/Chip'
import { Segmented } from '@/components/FilterPanel'
import { Spinner } from '@/components/PageShell'
import Panel from '@/components/Section'
import { formatMoment } from '@/lib/days'
import { saveGames, saveProfile } from '@/lib/firestore'
import { ProviderError } from '@/lib/providers/shared'
import { MAX_GAMES, fetchGames, type SyncMode } from '@/lib/sync'
import { endWait, formatWait, secondsLeft, startWait, useSecondsLeft } from '@/lib/wait'
import { SOURCE_LABEL, TIME_CLASSES } from '@/types/chess'
import type { GameRecord, ProviderSource, TimeClass, UserProfile } from '@/types/chess'
import Button from '@/components/Button'

/** How long the button rests after a sync, and after a site has asked us to slow down. */
const WAIT = 2 * 60
const LONG_WAIT = 10 * 60

const SOURCES: ProviderSource[] = ['chesscom', 'lichess']

function toggle<T>(values: T[], value: T): T[] {
  return values.includes(value) ? values.filter(v => v !== value) : [...values, value]
}

/**
 * Bringing games in, where you notice they are missing.
 *
 * It lived on the profile page, which meant leaving the dashboard, syncing, and coming
 * back — for the one thing you do most often. It starts folded because it is a control
 * you reach for rather than something to read, and the line it folds down to is the one
 * question you actually have: when did this last run.
 */
export default function SyncPanel({
  userId,
  profile,
  games,
  startFolded,
  onSynced,
}: {
  userId: string
  profile: UserProfile
  /** What is stored, which is where a sync from before its reach was recorded left off. */
  games: GameRecord[]
  startFolded?: boolean
  onSynced: (added: GameRecord[]) => void
}) {
  const usernames: Record<ProviderSource, string | null> = {
    chesscom: profile.chesscomUsername,
    lichess: profile.lichessUsername,
  }

  const [sources, setSources] = useState<ProviderSource[]>(['chesscom', 'lichess'])
  const [timeClasses, setTimeClasses] = useState<TimeClass[]>(['blitz', 'rapid'])
  const [mode, setMode] = useState<SyncMode>('new')
  const [running, setRunning] = useState(false)
  const [messages, setMessages] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const wait = useSecondsLeft('sync')

  const active = sources.filter(source => usernames[source])
  const canSync = active.length > 0 && timeClasses.length > 0 && !running && wait === 0

  async function handleSync() {
    // read again, since another tab may have started one since this was drawn
    if (secondsLeft('sync') > 0) return
    // from the start rather than the end, so reloading half way is not a way round it
    startWait('sync', WAIT)
    setRunning(true)
    setError(null)
    setMessages([])

    const notes: string[] = []
    const problems: string[] = []
    const added: GameRecord[] = []
    let misspelt = 0

    // one site at a time, each saved before the next is asked, so one failing keeps the other
    for (const source of active) {
      const name = SOURCE_LABEL[source]
      try {
        const found = await fetchGames(
          source,
          usernames[source] as string,
          timeClasses,
          mode,
          profile.syncReach,
          games,
        )
        const saved = await saveGames(userId, found.games)
        // after the games, or a failed save would be skipped over next time
        await saveProfile(userId, { lastSyncAt: Date.now(), syncReach: found.reach })

        added.push(...saved.added)
        notes.push(`${name}: ${saved.added.length} new game(s).`, ...found.warnings)
        if (found.more) notes.push(`${name}: there are more. Sync again to carry on.`)
      } catch (caught) {
        problems.push(caught instanceof Error ? caught.message : `${name}: sync failed.`)
        const status = caught instanceof ProviderError ? caught.status : 0
        if (status === 429) startWait('sync', LONG_WAIT)
        if (status === 404 || status === 400) misspelt++
      }
    }

    // a wrong username is fixed and tried again, not waited out
    if (misspelt === active.length) endWait('sync')
    setMessages(notes)
    setError(problems.length > 0 ? problems.join(' ') : null)
    setRunning(false)
    if (notes.length > 0) onSynced(added)
  }

  return (
    <Panel
      id="sync"
      title="Sync games"
      startFolded={startFolded}
      meta={profile.lastSyncAt ? `last run ${formatMoment(profile.lastSyncAt)}` : 'never run'}
    >
      <div className="flex flex-col gap-2">
        <span className="text-xs uppercase tracking-wide text-zinc-500">Accounts</span>
        <div className="flex gap-2 flex-wrap">
          {SOURCES.map(source => (
            <Chip
              key={source}
              active={sources.includes(source)}
              disabled={!usernames[source]}
              onClick={() => setSources(prev => toggle(prev, source))}
              title={usernames[source] ? `${usernames[source]}` : 'Add a username first'}
            >
              {SOURCE_LABEL[source]}
              {usernames[source] ? ` · ${usernames[source]}` : ' · not linked'}
            </Chip>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-xs uppercase tracking-wide text-zinc-500">Time formats</span>
        <div className="flex gap-2 flex-wrap">
          {TIME_CLASSES.map(timeClass => (
            <Chip
              key={timeClass}
              active={timeClasses.includes(timeClass)}
              onClick={() => setTimeClasses(prev => toggle(prev, timeClass))}
            >
              {timeClass}
            </Chip>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-2 max-w-sm">
        <span className="text-xs uppercase tracking-wide text-zinc-500">Which games</span>
        <Segmented<SyncMode>
          label="Which games"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'new', label: 'New games', title: `From where the last sync stopped, up to ${MAX_GAMES} a site` },
            { value: 'older', label: 'Older games', title: `Further back than you have, ${MAX_GAMES} a site at a time` },
          ]}
        />
      </div>

      <div className="flex items-center gap-3">
        <Button
          onClick={handleSync}
          disabled={!canSync}
          size="md"
        >
          {running ? 'Syncing…' : wait > 0 ? `Sync again in ${formatWait(wait)}` : 'Sync games'}
        </Button>
        {running && <Spinner size="w-4 h-4" />}
        {!running && active.length === 0 && (
          <span className="text-xs text-zinc-500">
            <Link href="/profile" className="underline text-zinc-300">
              Link an account
            </Link>{' '}
            first.
          </span>
        )}
      </div>

      {error && <p className="text-sm text-red-400">{error}</p>}

      {messages.length > 0 && (
        <ul className="text-xs text-zinc-400 flex flex-col gap-1">
          {messages.map((message, i) => (
            <li key={i}>· {message}</li>
          ))}
        </ul>
      )}

    </Panel>
  )
}
