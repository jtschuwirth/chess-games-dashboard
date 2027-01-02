'use client'

import { Suspense, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import Button from '@/components/Button'
import Chip from '@/components/Chip'
import FilterBar from '@/components/FilterBar'
import OpeningExits from '@/components/OpeningExits'
import OpeningsTabs from '@/components/OpeningsTabs'
import PageShell, { LoadError, errorText } from '@/components/PageShell'
import Panel from '@/components/Section'
import PageHeader from '@/components/ui/PageHeader'
import { EmptyState, Skeleton } from '@/components/ui/States'
import { withFrom } from '@/lib/nav'
import { countMoves, openExits } from '@/lib/repertoire'
import { useBookReadings, useRepertoire } from '@/lib/use-repertoire'
import { useSlice } from '@/lib/use-slice'

const PAGE = 40

const SHOWS = [
  { value: 'all', label: 'All' },
  { value: 'you', label: 'Wrong move' },
  { value: 'them', label: 'No answer' },
] as const
type Show = (typeof SHOWS)[number]['value']

/** Every place your games left the repertoire and nothing was done about it, under the filters. */
function OpeningMistakes({ userId }: { userId: string }) {
  const asked = useSearchParams().get('show')
  const [show, setShow] = useState<Show>(SHOWS.find(entry => entry.value === asked)?.value ?? 'all')
  const [limit, setLimit] = useState(PAGE)
  const slice = useSlice(userId, show === 'all' ? {} : { show })
  const { games, scoped, error, bar, search, query, routeOf, positionKeys } = slice
  const [failed, setFailed] = useState<unknown>(null)
  const repertoire = useRepertoire(userId, setFailed)
  const readings = useBookReadings(repertoire, scoped, positionKeys)
  const exits = useMemo(
    () => (repertoire ? openExits(repertoire, scoped, readings) : []),
    [repertoire, scoped, readings],
  )
  const list = show === 'all' ? exits : exits.filter(one => one.exit === show)

  const here = `/openings/mistakes${query ? `?${query}` : ''}`
  const asks = new URLSearchParams(search)
  asks.set('drill', 'openings')
  asks.set('slips', 'open')
  const practise = `/learn?${asks}`

  if (error || failed) {
    return (
      <LoadError
        message={error ?? errorText(failed, 'Could not load your repertoire.')}
        onRetry={() => window.location.reload()}
      />
    )
  }
  if (!games || !repertoire) return <Skeleton rows={8} />
  if (countMoves(repertoire.white) + countMoves(repertoire.black) === 0) {
    return (
      <Panel>
        <EmptyState title="Nothing prepared yet" action={<Button href="/openings/repertoire">Open your repertoire</Button>}>
          Save the moves you play, and the games that left them are listed here.
        </EmptyState>
      </Panel>
    )
  }

  return (
    <>
      <FilterBar {...bar} />
      <Panel flush>
        <div className="flex items-center gap-2 flex-wrap px-4 nav:px-5 py-3.5 border-b border-line">
          {SHOWS.map(entry => (
            <Chip
              key={entry.value}
              active={show === entry.value}
              count={entry.value === 'all' ? exits.length : exits.filter(one => one.exit === entry.value).length}
              onClick={() => {
                setShow(entry.value)
                setLimit(PAGE)
              }}
            >
              {entry.label}
            </Chip>
          ))}
          <span className="ml-auto text-sm text-ink-3 max-nav:hidden">Newest first</span>
          <Button kind="default" size="sm" icon="target" href={withFrom(practise, here)}>
            Practise my wrong moves
          </Button>
        </div>
        {list.length === 0 ? (
          <EmptyState title="Nothing left to review">
            {scoped.length === 0
              ? 'No games match these filters.'
              : 'Every move here that left your repertoire has been answered or written about.'}
          </EmptyState>
        ) : (
          <OpeningExits
            exits={list.slice(0, limit)}
            routeOf={routeOf}
            from={here}
            search={search}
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
  )
}

export default function OpeningMistakesPage() {
  return (
    <PageShell title="Opening mistakes" header={false}>
      {user => (
        <Suspense fallback={<Skeleton rows={8} />}>
          <PageHeader title="Openings" sub="Where your games left the repertoire, until you answer the move or write about it." />
          <OpeningsTabs value="/openings/mistakes" />
          <OpeningMistakes userId={user.uid} />
        </Suspense>
      )}
    </PageShell>
  )
}
