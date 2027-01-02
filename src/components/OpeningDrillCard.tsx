'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import Button from '@/components/Button'
import MoveTreeBoard from '@/components/MoveTreeBoard'
import OpeningName from '@/components/OpeningName'
import Panel from '@/components/Section'
import { LINK } from '@/components/ui'
import { Notice } from '@/components/ui/States'
import Tag from '@/components/ui/Tag'
import { playLabel } from '@/lib/board'
import { formatDate } from '@/lib/days'
import {
  START_FEN,
  addLine,
  drawAt,
  mainPath,
  moveLabel,
  nodeAt,
  treeFromMoves,
  type MoveTree,
  type Path,
} from '@/lib/movetree'
import { withFrom } from '@/lib/nav'
import { positionKey } from '@/lib/opening'
import { staysInBook, toReinforce, type OpeningCard } from '@/lib/opening-drill'
import { repertoireHref, type Book } from '@/lib/repertoire'
import type { OpeningLine } from '@/types/chess'

/** How long each move of the way there stays on the board, in milliseconds. */
const STEP = 600
/** How long a right answer stays on the board when there is nothing to read about it. */
const GLANCE = 700

/**
 * One position of the repertoire. The moves that get there are played out first, so it is
 * never a position out of nowhere, and then the next one is yours.
 */
export default function OpeningDrillCard({
  card,
  book,
  openings,
  counted,
  startAt,
  from,
  onAnswered,
  onNext,
}: {
  card: OpeningCard
  book: Book
  /** The saved openings the line goes through. */
  openings: OpeningLine[]
  /** Already answered this round, so another go is only practice. */
  counted: boolean
  /** How many moves of the line are on the board to begin with. */
  startAt: number
  /** The practice this is part of, for the pages it links to to come back to. */
  from: string
  onAnswered: (correct: boolean, played: string | null) => void
  /** Keeps its identity, since a right answer moves on by a timer. */
  onNext: () => void
}) {
  const { line, color, position, slips } = card
  const start = useMemo(() => treeFromMoves(line), [line])
  const prepared = Object.keys(book[position]?.moves ?? {})

  const [shown, setShown] = useState(startAt)
  /** What you put on the board yourself. Until then it follows the moves being shown. */
  const [board, setBoard] = useState<{ tree: MoveTree; path: Path } | null>(null)
  const [played, setPlayed] = useState<string | null>(null)
  const [over, setOver] = useState<'right' | 'wrong' | 'shown' | null>(null)
  const [answer, setAnswer] = useState(false)
  const [recorded, setRecorded] = useState(counted)
  /** Nothing to stop for, so the next one comes by itself. */
  const [passing, setPassing] = useState(false)

  const leading = shown < line.length
  useEffect(() => {
    if (!leading) return
    const timer = setTimeout(() => setShown(count => count + 1), STEP)
    return () => clearTimeout(timer)
  }, [leading, shown])

  useEffect(() => {
    if (!passing) return
    const timer = setTimeout(onNext, GLANCE)
    return () => clearTimeout(timer)
  }, [passing, onNext])

  const tree = board?.tree ?? start
  const path = board?.path ?? mainPath(start, shown)
  const label = (san: string) => moveLabel(START_FEN, line.length, san, true)

  /** The moves saved here put on the board beside yours, with what you drew on each. */
  function reveal(yours: string | null, stand: string) {
    const at = mainPath(start, line.length)
    const shapes = book[position]?.shapes
    let next = shapes ? drawAt(start, at, shapes) : start
    let path = at
    for (const san of new Set([...prepared, ...(yours ? [yours] : [])])) {
      const added = addLine(next, at, [san])
      const drawn = book[book[position]?.moves[san]]?.shapes
      next = drawn ? drawAt(added.tree, added.path, drawn) : added.tree
      if (san === stand) path = added.path
    }
    setBoard({ tree: next, path })
    setAnswer(true)
  }

  function finish(outcome: 'right' | 'wrong' | 'shown', san: string | null = null) {
    setOver(outcome)
    if (!recorded) onAnswered(outcome === 'right', san)
    setRecorded(true)
  }

  function onTree(next: MoveTree, at: Path) {
    if (over) {
      setPassing(false)
      return setBoard({ tree: next, path: at })
    }
    const move = nodeAt(next, at)!
    setPlayed(move.san)
    if (!staysInBook(book, position, move.san, positionKey(move.fen))) {
      setBoard({ tree: next, path: at })
      return finish('wrong')
    }
    reveal(move.san, move.san)
    const saved = book[position]?.moves[move.san]
    const told = [book[position], book[saved]].some(one => one?.comment || one?.shapes)
    setPassing(Boolean(saved) && !told && !recorded && slips.length === 0)
    finish('right', move.san)
  }

  function again(from: number) {
    setBoard(null)
    setPlayed(null)
    setOver(null)
    setAnswer(false)
    setShown(from)
  }

  const comments = [
    { key: position, label: 'On the position', text: book[position]?.comment },
    ...prepared.map(san => ({ key: san, label: `On ${label(san)}`, text: book[book[position].moves[san]]?.comment })),
  ].filter(one => one.text)

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-x-3 gap-y-1.5 flex-wrap">
        <OpeningName openings={openings} className="text-base font-semibold text-ink" />
        {toReinforce(card) && (
          <Tag tone="warn">
            Missed in {slips.length} game{slips.length === 1 ? '' : 's'}
          </Tag>
        )}
      </div>

      <div className="flex flex-col nav:grid nav:grid-cols-[minmax(0,30rem)_minmax(0,1fr)] gap-4 nav:gap-6 nav:items-start">
        <MoveTreeBoard
          tree={tree}
          path={path}
          onPath={to => {
            setPassing(false)
            // stepping about during the moves being shown would fight with them
            if (!leading) setBoard({ tree, path: to })
          }}
          onTree={!leading && (over || path.length === line.length) ? onTree : undefined}
          edits={false}
          // the engine would name the move
          engine={answer}
          orientation={color}
        />

        <Panel
          // on a phone the verdict stays in sight of the board, unless there is something to read
          className={answer && (comments.length > 0 || slips.length > 0) ? '' : 'max-nav:sticky max-nav:bottom-0 max-nav:z-20'}
          title={`Move ${Math.floor(line.length / 2) + 1}`}
          meta={over ? undefined : leading ? 'Getting there' : playLabel(color)}
          actions={recorded && !over && <Tag>Not counted</Tag>}
        >
          {!over && (
            <>
              <p className="text-base text-ink-2">Play the move you prepared here.</p>
              <div className="flex items-center gap-2 flex-wrap">
                <Button
                  kind="default"
                  disabled={leading}
                  onClick={() => {
                    reveal(null, prepared[0])
                    finish('shown')
                  }}
                >
                  Show answer
                </Button>
                {line.length > 0 && (
                  <Button kind="quiet" onClick={() => (leading ? setShown(line.length) : again(0))}>
                    {leading ? 'Skip to my move' : 'Play the moves again'}
                  </Button>
                )}
              </div>
            </>
          )}

          {over === 'right' && (
            <Notice tone="good">
              {book[position]?.moves[played!]
                ? `Right, ${label(played!)}.`
                : `Right. ${label(played!)} is not saved here, and it reaches a position that is.`}
            </Notice>
          )}
          {over === 'wrong' && <Notice tone="bad">{label(played!)} is not what you prepared.</Notice>}

          {over && answer && (
            <>
              {(over !== 'right' || prepared.length > 1) && (
                <p className="text-base text-ink">
                  {over === 'right' ? 'Saved here: ' : 'You prepared '}
                  <span className="font-semibold">{new Intl.ListFormat('en-GB', { type: 'disjunction' }).format(prepared.map(label))}</span>.
                </p>
              )}
              {comments.map(one => (
                <div key={one.key}>
                  <div className="text-sm text-ink-3">{one.label}</div>
                  <p className="text-base text-ink-2 whitespace-pre-line">{one.text}</p>
                </div>
              ))}
              {slips.length > 0 && (
                <div className="flex flex-col gap-1 text-sm">
                  <div className="text-ink-3">In your games you played</div>
                  {slips.slice(0, 3).map(slip => (
                    <Link
                      key={slip.gameId}
                      href={withFrom(`/games/${slip.gameId}?ply=${slip.ply}`, from)}
                      className={`${LINK} self-start`}
                    >
                      {label(slip.san)} against {slip.opponent}, {formatDate(slip.playedAt)}
                    </Link>
                  ))}
                  {slips.length > 3 && <span className="text-ink-3">And {slips.length - 3} more</span>}
                </div>
              )}
            </>
          )}

          {over && (
            <div className="flex items-center gap-2 flex-wrap">
              {over === 'wrong' && !answer ? (
                <>
                  <Button onClick={() => reveal(played, prepared[0])}>Show answer</Button>
                  <Button kind="default" onClick={() => again(line.length)}>
                    Try again
                  </Button>
                </>
              ) : (
                <>
                  <Button onClick={onNext}>Next</Button>
                  {over !== 'right' && (
                    <Button kind="default" onClick={() => again(line.length)}>
                      Try again
                    </Button>
                  )}
                  <Button kind="quiet" href={withFrom(repertoireHref(color, line), from)}>
                    Open in your repertoire
                  </Button>
                </>
              )}
            </div>
          )}
        </Panel>
      </div>
    </div>
  )
}
