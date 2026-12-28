'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { LoadError, errorText } from '@/components/PageShell'
import Panel from '@/components/Section'
import UploadPanel from '@/components/UploadPanel'
import { Result } from '@/components/ui/Figures'
import Icon from '@/components/ui/Icon'
import { EmptyState, Skeleton } from '@/components/ui/States'
import Tag from '@/components/ui/Tag'
import { formatTimeControl } from '@/lib/clocks'
import { formatDate } from '@/lib/days'
import { getGames, getProfile } from '@/lib/firestore'
import { withFrom } from '@/lib/nav'
import { ratingListsIn } from '@/lib/ratings'
import { hasReview } from '@/lib/review'
import { isUnnamed } from '@/lib/upload'
import type { GameRecord, UserProfile } from '@/types/chess'

/** Paste a game in, and everything pasted in so far. */
export default function ImportedGames({ userId }: { userId: string }) {
  const [games, setGames] = useState<GameRecord[] | null>(null)
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)

  const load = useCallback(
    () =>
      Promise.all([getGames(userId), getProfile(userId)])
        .then(([loadedGames, loadedProfile]) => {
          setGames(loadedGames)
          setProfile(loadedProfile)
          setError(null)
        })
        .catch(caught => setError(errorText(caught, 'Could not load your games.'))),
    [userId],
  )

  useEffect(() => {
    load()
  }, [load, reload])

  /** Newest first, the order every other list of games here is in. */
  const uploaded = useMemo(
    () =>
      (games ?? [])
        .filter(game => game.source === 'upload')
        .sort((a, b) => b.playedAt - a.playedAt),
    [games],
  )

  /**
   * How many are still without a clock, which is the one thing you can only fix here.
   *
   * A pasted PGN usually carries no `TimeControl`, and a game with none falls out of
   * every clock reading *and* out of the Control row, which is built from the controls
   * the games actually carry. So the count is the work left rather than a statistic.
   */
  const untimed = uploaded.filter(game => !game.timeControl).length
  const unnamed = uploaded.filter(game => isUnnamed(game.opponent)).length

  if (error && games === null) return <LoadError message={error} onRetry={load} />
  if (games === null || profile === null) return <Skeleton />

  const missing = [
    untimed > 0 && `${untimed} with no clock`,
    unnamed > 0 && `${unnamed} with no opponent`,
  ].filter(Boolean)

  return (
    <>
      <UploadPanel userId={userId} profile={profile} lists={ratingListsIn(games)} onUploaded={() => setReload(n => n + 1)} />

      <Panel
        title="Imported games"
        meta={uploaded.length > 0 && [uploaded.length, ...missing].join(', ')}
        flush
      >
        {uploaded.length === 0 ? (
          <EmptyState title="Nothing imported yet">
            Over-the-board games and games from other sites go here once you paste them in.
          </EmptyState>
        ) : (
          uploaded.map(game => (
            <Link
              key={game.id}
              href={withFrom(`/games/${game.id}?source=upload`, '/settings?tab=import')}
              className="flex items-center gap-3 px-4 nav:px-5 py-3 border-t border-line first:border-t-0 hover:bg-raised transition-colors"
            >
              <Result result={game.result} />
              <span className="min-w-0 flex-1">
                <span className="block text-ink font-medium truncate">
                  {isUnnamed(game.opponent) ? <span className="text-mistake">No name</span> : game.opponent}
                  <span className="font-normal text-sm text-ink-3">
                    {' '}
                    as {game.color === 'white' ? 'White' : 'Black'}
                    {game.round !== undefined && `, round ${game.round}`}
                  </span>
                </span>
                {game.openingName && <span className="block text-sm text-ink-3 truncate">{game.openingName}</span>}
              </span>
              {hasReview(game) && <Tag tone="you">Reviewed</Tag>}
              {game.ratingList && <span className="text-sm text-ink-3 max-nav:hidden">{game.ratingList}</span>}
              <span className={`text-sm max-nav:hidden ${game.timeControl ? 'text-ink-3' : 'text-mistake'}`}>
                {game.timeControl ? formatTimeControl(game.timeControl) : 'No clock'}
              </span>
              <span className="text-sm text-ink-3 w-20 text-right shrink-0">{formatDate(game.playedAt)}</span>
              <Icon name="right" className="text-ink-3 max-nav:hidden" />
            </Link>
          ))
        )}
      </Panel>
      {error && <LoadError message={error} />}
    </>
  )
}
