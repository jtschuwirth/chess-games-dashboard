'use client'

import { useMemo, useState } from 'react'
import Button from '@/components/Button'
import Panel from '@/components/Section'
import { ResultBar } from '@/components/ui/Figures'
import Icon from '@/components/ui/Icon'
import { EmptyState } from '@/components/ui/States'
import Tabs from '@/components/ui/Tabs'
import { formatMoves } from '@/lib/opening'
import {
  exitShare,
  exitsBy,
  listedAt,
  runsOf,
  tallyBook,
  type Book,
  type BookReading,
  type ExitGroup,
  type Run,
} from '@/lib/repertoire'
import { computeStats } from '@/lib/stats'
import type { GameRecord } from '@/types/chess'

type Part = 'lines' | 'you' | 'them' | 'ended'

const SHOWN = 10

const EMPTY = {
  you: 'In every game you played what you had prepared, for as long as it lasted.',
  them: 'Nobody has played a move you have no answer to.',
  ended: 'No game has reached the end of a line yet.',
}

/** The whole repertoire as lines to unfold, and the places your games leave it. */
export default function RepertoireLines({
  book,
  names,
  games,
  reached,
  readings,
  at,
  onOpen,
}: {
  book: Book
  /** What a position is called, from your saved openings. */
  names: Map<string, string>
  games: GameRecord[]
  /** The games that stood in each position of the book. */
  reached: Map<string, GameRecord[]>
  readings: Map<string, BookReading>
  /** The moves on the board, so the line they are in is marked. */
  at: string[]
  onOpen: (line: string[]) => void
}) {
  const [part, setPart] = useState<Part>('lines')
  const [all, setAll] = useState(false)
  const runs = useMemo(() => runsOf(book), [book])
  const { exits } = useMemo(() => tallyBook(readings.values()), [readings])
  const groups = useMemo(() => (part === 'lines' ? [] : exitsBy(book, games, readings, part)), [part, book, games, readings])
  const listed = useMemo(() => listedAt(runs, at), [runs, at])

  return (
    <Panel flush>
      <div className="px-4 nav:px-5 pt-4">
        <Tabs
          label="Repertoire"
          value={part}
          onChange={next => {
            setPart(next)
            setAll(false)
          }}
          tabs={[
            { value: 'lines', label: 'All lines' },
            { value: 'you', label: 'You left', count: exits.you },
            { value: 'them', label: 'No answer', count: exits.them },
            { value: 'ended', label: 'Line ended', count: exits.ended },
          ]}
        />
      </div>
      {part === 'lines' ? (
        <div className="py-2">
          <div aria-hidden="true" className="flex justify-end gap-3 px-5 py-1 text-sm text-ink-3 max-nav:hidden">
            <span className="w-24 text-right">Book moves</span>
            <span className="w-16 text-right">You left</span>
            <span className="w-40 text-right">Games</span>
          </div>
          {runs.map(run => (
            <RunRow key={run.line.join()} run={run} depth={0} names={names} reached={reached} readings={readings} at={listed} onOpen={onOpen} />
          ))}
        </div>
      ) : groups.length === 0 ? (
        <EmptyState title="Nothing here">{readings.size === 0 ? 'None of these games entered your repertoire.' : EMPTY[part]}</EmptyState>
      ) : (
        <div className="divide-y divide-line">
          {(all ? groups : groups.slice(0, SHOWN)).map(group => (
            <ExitRow key={group.line.join()} part={part} group={group} onOpen={onOpen} />
          ))}
          {!all && groups.length > SHOWN && (
            <div className="px-4 nav:px-5 py-3">
              <Button kind="quiet" size="sm" onClick={() => setAll(true)}>
                Show {groups.length - SHOWN} more
              </Button>
            </div>
          )}
        </div>
      )}
    </Panel>
  )
}

function GamesCell({ games, readings }: { games: GameRecord[]; readings?: Map<string, BookReading> }) {
  const stats = computeStats(games)
  const tally = readings && tallyBook(games.map(game => readings.get(game.id)))
  return (
    <span className="flex items-center gap-3 shrink-0 text-sm">
      {tally && tally.games > 0 && (
        <>
          <span className="w-24 text-right text-ink max-nav:hidden" title="Your own book moves a game, from move 1">
            {tally.average}
          </span>
          <span className="w-16 text-right max-nav:hidden" title={`${tally.exits.you} of ${tally.games} games`}>
            {exitShare(tally, 'you')}%
          </span>
        </>
      )}
      {stats.total > 0 && (
        <span className="w-20 max-nav:hidden">
          <ResultBar wins={stats.wins} draws={stats.draws} losses={stats.losses} />
        </span>
      )}
      <span className={`nav:w-[68px] text-right whitespace-nowrap ${stats.total === 0 ? 'text-ink-3' : ''}`}>
        {stats.total === 0 ? 'No games' : `${stats.total} game${stats.total === 1 ? '' : 's'}`}
        {tally && tally.games > 0 && (
          <span className="block text-ink-3 nav:hidden">
            {tally.average} moves, left {exitShare(tally, 'you')}%
          </span>
        )}
      </span>
    </span>
  )
}

/** One run of moves with no choice in it, and what branches off its end. */
function RunRow({
  run,
  depth,
  names,
  reached,
  readings,
  at,
  onOpen,
}: {
  run: Run
  depth: number
  names: Map<string, string>
  reached: Map<string, GameRecord[]>
  readings: Map<string, BookReading>
  at: string[]
  onOpen: (line: string[]) => void
}) {
  const inside = at.length > run.from && run.line.slice(0, at.length).every((san, ply) => san === at[ply])
  const on = inside && at.length <= run.line.length
  const [flipped, setFlipped] = useState<boolean | null>(null)
  const open = flipped ?? (depth === 0 || inside)
  const name = run.keys.map(key => names.get(key)).findLast(Boolean)
  const moves = formatMoves(run.line.slice(run.from), run.from)

  return (
    <>
      <div
        // past the sixth level the indent stops, or a phone has no room left for the moves
        style={{ paddingLeft: 8 + Math.min(depth, 6) * 16 }}
        className={`flex items-center gap-1.5 pr-4 nav:pr-5 transition-colors ${on ? 'bg-fill-you' : 'hover:bg-raised'}`}
      >
        {run.under.length > 0 ? (
          <button
            type="button"
            onClick={() => setFlipped(!open)}
            aria-expanded={open}
            aria-label={`${open ? 'Close' : 'Open'} the lines after ${moves}`}
            className="w-7 h-9 shrink-0 inline-flex items-center justify-center rounded-tag text-ink-3 hover:text-ink"
          >
            <Icon name={open ? 'down' : 'right'} size="w-3.5 h-3.5" />
          </button>
        ) : (
          <span className="w-7 shrink-0" />
        )}
        <button
          type="button"
          onClick={() => onOpen(run.line)}
          aria-current={on || undefined}
          className="min-w-0 flex-1 text-left text-sm py-2"
        >
          {name && <span className="block font-medium text-ink">{name}</span>}
          <span className={`block break-words ${name ? 'text-ink-3' : 'text-ink'}`}>
            {moves}
            {run.transposes && <span className="text-ink-3">, which is a position listed above</span>}
          </span>
        </button>
        {!open && run.under.length > 0 && (
          <span className="text-sm text-ink-3 whitespace-nowrap mr-3 max-nav:hidden">{run.size} moves</span>
        )}
        <GamesCell games={reached.get(run.keys[0]) ?? []} readings={readings} />
      </div>
      {open &&
        run.under.map(below => (
          <RunRow
            key={below.line.join()}
            run={below}
            depth={depth + 1}
            names={names}
            reached={reached}
            readings={readings}
            at={at}
            onOpen={onOpen}
          />
        ))}
    </>
  )
}

/** One place the book is left: what was played, what was prepared, and how often. */
function ExitRow({
  part,
  group: { line, prepared, games },
  onOpen,
}: {
  part: 'you' | 'them' | 'ended'
  group: ExitGroup
  onOpen: (line: string[]) => void
}) {
  const before = line.slice(0, -1)
  const played = formatMoves(line.slice(-1), before.length)
  const answers = prepared.map(san => formatMoves([san], before.length)).join(' or ')
  return (
    <button
      type="button"
      // your own slip opens on the position it was played in, which is the one to learn
      onClick={() => onOpen(part === 'you' ? before : line)}
      className="w-full text-left flex items-center gap-3 px-4 nav:px-5 py-3 hover:bg-raised transition-colors"
    >
      <span className="min-w-0 flex-1 text-sm">
        <span className="block font-medium text-ink">
          {part === 'you'
            ? `You played ${played}, prepared is ${answers}`
            : part === 'them'
              ? `They played ${played}`
              : `Ends after ${played}`}
        </span>
        <span className="block text-ink-3 break-words">{formatMoves(before)}</span>
      </span>
      <GamesCell games={games} />
    </button>
  )
}
