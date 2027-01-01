'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import Chip from '@/components/Chip'
import { LoadError, Spinner, errorText } from '@/components/PageShell'
import { SettingRow } from '@/components/Section'
import Segmented from '@/components/ui/Segmented'
import { Notice } from '@/components/ui/States'
import { LINK } from '@/components/ui'
import { formatMoment } from '@/lib/days'
import { getGames, getOpenings, getProfile, saveGames, saveProfile } from '@/lib/firestore'
import { gamesSynced } from '@/lib/synced'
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
 * Bringing games in: the rows of a card, drawn in the sidebar's dialog and on Settings.
 * It reads the account and the stored games itself, because where a sync from before its
 * reach was recorded left off is read off the games.
 */
export default function SyncPanel({ userId, onSynced }: { userId: string; onSynced?: () => void }) {
  const [account, setAccount] = useState<{ profile: UserProfile; games: GameRecord[] } | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const load = useCallback(
    () =>
      Promise.all([getProfile(userId), getGames(userId)])
        .then(([profile, games]) => {
          setAccount({ profile, games })
          setFailed(null)
        })
        .catch(caught => setFailed(errorText(caught, 'Could not read your account.'))),
    [userId],
  )
  useEffect(() => {
    load()
  }, [load])

  if (failed) {
    return (
      <div className="p-5">
        <LoadError message={failed} onRetry={load} />
      </div>
    )
  }
  if (!account) {
    return (
      <div className="p-8 flex justify-center">
        <Spinner size="w-6 h-6" />
      </div>
    )
  }
  return (
    <SyncForm
      userId={userId}
      {...account}
      onSynced={() => {
        gamesSynced()
        load()
        onSynced?.()
      }}
    />
  )
}

function SyncForm({
  userId,
  profile,
  games,
  onSynced,
}: {
  userId: string
  profile: UserProfile
  games: GameRecord[]
  onSynced: () => void
}) {
  const usernames: Record<ProviderSource, string | null> = {
    chesscom: profile.chesscomUsername,
    lichess: profile.lichessUsername,
  }

  const [sources, setSources] = useState<ProviderSource[]>(['chesscom', 'lichess'])
  const [timeClasses, setTimeClasses] = useState<TimeClass[]>(['blitz', 'rapid', 'classical'])
  const [mode, setMode] = useState<SyncMode>('new')
  const [running, setRunning] = useState(false)
  const [messages, setMessages] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const wait = useSecondsLeft('sync')
  const [reading, setReading] = useState(false)
  const rest = useSecondsLeft('refresh')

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
    if (notes.length > 0) onSynced()
  }

  return (
    <div>
      <SettingRow label="Accounts">
        {SOURCES.map(source => (
          <Chip
            key={source}
            active={sources.includes(source) && Boolean(usernames[source])}
            disabled={!usernames[source]}
            onClick={() => setSources(prev => toggle(prev, source))}
            title={usernames[source] ?? 'Add a username first'}
          >
            {SOURCE_LABEL[source]}
          </Chip>
        ))}
      </SettingRow>
      <SettingRow label="Which games" hint="New games since the last sync, or further back">
        <Segmented<SyncMode>
          label="Which games"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'new', label: 'New games', title: 'From where the last sync stopped' },
            { value: 'older', label: 'Older games', title: 'Further back than you have' },
          ]}
        />
      </SettingRow>
      <SettingRow label="Time controls" hint={`Up to ${MAX_GAMES} games a site at a time`}>
        {TIME_CLASSES.map(timeClass => (
          <Chip
            key={timeClass}
            active={timeClasses.includes(timeClass)}
            onClick={() => setTimeClasses(prev => toggle(prev, timeClass))}
          >
            <span className="first-letter:uppercase">{timeClass}</span>
          </Chip>
        ))}
      </SettingRow>
      <SettingRow>
        <Button kind="default" icon="sync" onClick={handleSync} disabled={!canSync}>
          {running ? 'Syncing…' : wait > 0 ? `Sync again in ${formatWait(wait)}` : 'Sync games'}
        </Button>
        <span className="text-sm text-ink-3">
          {active.length === 0 && !running ? (
            <>
              <Link href="/settings" className={LINK}>
                Link an account
              </Link>{' '}
              first.
            </>
          ) : profile.lastSyncAt ? (
            `Last synced ${formatMoment(profile.lastSyncAt)}`
          ) : (
            'Not synced yet'
          )}
        </span>
      </SettingRow>
      <SettingRow label="Changed on another device" hint="Read what another device has written since this one last looked">
        <Button
          kind="default"
          disabled={reading || rest > 0}
          onClick={async () => {
            startWait('refresh', WAIT)
            setReading(true)
            try {
              await Promise.all([getGames(userId, { fresh: true }), getOpenings(userId, { fresh: true })])
              onSynced()
            } catch (caught) {
              setError(errorText(caught, 'Could not read your games.'))
            } finally {
              setReading(false)
            }
          }}
        >
          {reading ? 'Reading…' : rest > 0 ? `Read again in ${formatWait(rest)}` : 'Read again'}
        </Button>
      </SettingRow>
      {(error || messages.length > 0) && (
        <div className="px-4 nav:px-5 pb-5 flex flex-col gap-2">
          {error && <Notice tone="bad">{error}</Notice>}
          {messages.length > 0 && (
            <Notice tone="good">
              {messages.map((message, i) => (
                <div key={i}>{message}</div>
              ))}
            </Notice>
          )}
        </div>
      )}
    </div>
  )
}
