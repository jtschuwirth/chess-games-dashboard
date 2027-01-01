'use client'

import { Suspense, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import Button from '@/components/Button'
import Chip from '@/components/Chip'
import FilterBar from '@/components/FilterBar'
import GameTable from '@/components/GameTable'
import PageShell, { LoadError } from '@/components/PageShell'
import QueueNotice from '@/components/QueueNotice'
import Panel from '@/components/Section'
import PageHeader from '@/components/ui/PageHeader'
import { EmptyState, Skeleton } from '@/components/ui/States'
import { withFrom } from '@/lib/nav'
import { reviewQueue } from '@/lib/review'
import { openSync } from '@/lib/synced'
import { useBookReadings, useRepertoire } from '@/lib/use-repertoire'
import { useSlice } from '@/lib/use-slice'
import type { GameRecord } from '@/types/chess'

const PAGE = 40

const SHOWS = [
  { value: 'all', label: 'All' },
  { value: 'review', label: 'To review' },
  { value: 'lost', label: 'Lost' },
  { value: 'won', label: 'Won' },
  { value: 'prep', label: 'I left my repertoire' },
] as const
type Show = (typeof SHOWS)[number]['value']

function GamesBody({ userId }: { userId: string }) {
  const asked = useSearchParams().get('show')
  const [show, setShow] = useState<Show>(SHOWS.find(entry => entry.value === asked)?.value ?? 'all')
  const slice = useSlice(userId, show === 'all' ? {} : { show })
  const { games, scoped, error, reload, bar, search, crumb, routeOf, changes, positionKeys } = slice
  const readings = useBookReadings(useRepertoire(userId), scoped, positionKeys)
  const [limit, setLimit] = useState(PAGE)

  const lists = useMemo<Record<Show, GameRecord[]>>(() => {
    // worst first is the queue's own order; this list is newest first like the others
    const waiting = new Set(reviewQueue(scoped).map(game => game.id))
    return {
      all: scoped,
      review: scoped.filter(game => waiting.has(game.id)),
      lost: scoped.filter(game => game.result === 'loss'),
      won: scoped.filter(game => game.result === 'win'),
      prep: scoped.filter(game => readings.get(game.id)?.exit === 'you'),
    }
  }, [scoped, readings])
  const list = lists[show]

  return (
    <>
      <PageHeader
        title="Games"
        crumb={crumb}
        actions={
          <>
            <Button kind="default" icon="import" href="/settings?tab=import">
              Import a game
            </Button>
            <Button icon="sync" onClick={openSync}>
              Sync games
            </Button>
          </>
        }
      />
      {error ? (
        <LoadError message={error} onRetry={reload} />
      ) : games === null ? (
        <Skeleton rows={8} />
      ) : (
        <>
          <FilterBar {...bar} />
          <QueueNotice />
          <Panel flush>
            <div className="flex items-center gap-2 flex-wrap px-4 nav:px-5 py-3.5 border-b border-line">
              {SHOWS.filter(({ value }) => value !== 'prep' || readings.size > 0 || show === 'prep').map(entry => (
                <Chip
                  key={entry.value}
                  active={show === entry.value}
                  count={lists[entry.value].length}
                  onClick={() => {
                    setShow(entry.value)
                    setLimit(PAGE)
                  }}
                >
                  {entry.label}
                </Chip>
              ))}
              <span className="ml-auto text-sm text-ink-3 max-nav:hidden">Newest first</span>
            </div>
            {list.length === 0 ? (
              <EmptyState title={games.length === 0 ? 'No games yet' : 'Nothing here'}>
                {games.length === 0
                  ? 'Sync your games, or import one you played over the board.'
                  : show === 'review' && scoped.length > 0
                    ? 'Every analysed game with a marked move has been reviewed.'
                    : 'No games match these filters.'}
              </EmptyState>
            ) : (
              <GameTable
                userId={userId}
                games={list.slice(0, limit)}
                routeOf={routeOf}
                changes={changes}
                readings={readings}
                hrefFor={game => withFrom(`/games/${game.id}${search}`, '/games')}
              />
            )}
            {list.length > limit && (
              <div className="flex items-center justify-between px-4 nav:px-5 py-4 border-t border-line">
                <span className="text-sm text-ink-3">
                  Showing {limit} of {list.length}
                </span>
                <Button kind="default" onClick={() => setLimit(current => current + PAGE)}>
                  Show {Math.min(PAGE, list.length - limit)} more
                </Button>
              </div>
            )}
          </Panel>
        </>
      )}
    </>
  )
}

export default function GamesPage() {
  return (
    <PageShell title="Games" header={false}>
      {user => (
        <Suspense fallback={<Skeleton rows={8} />}>
          <GamesBody userId={user.uid} />
        </Suspense>
      )}
    </PageShell>
  )
}
