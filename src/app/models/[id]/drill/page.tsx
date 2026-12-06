'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import BackLink from '@/components/BackLink'
import MoveTreeBoard from '@/components/MoveTreeBoard'
import PageShell, { LoadError, Spinner, errorText } from '@/components/PageShell'
import { playLabel, sideToMove } from '@/lib/board'
import { getModelGames, saveModelDrill } from '@/lib/firestore'
import { modelGameLabel, modelGameMeta, plyLabel } from '@/lib/model-game'
import {
  modelDrill,
  plyKey,
  recordAttempt,
  yoursAt,
  type ModelDrill,
} from '@/lib/model-drill'
import {
  fenAt,
  mainPath,
  sansAlong,
  START_FEN,
  treeFromMoves,
  type MoveTree,
  type Path,
} from '@/lib/movetree'
import { withFrom } from '@/lib/nav'
import { moveNumberAt } from '@/lib/movetree'
import type { ModelGame } from '@/types/chess'

/** What happened to the move you were just asked for. */
type Outcome = 'right' | 'missed' | 'shown'

interface Answered {
  index: number
  outcome: Outcome
  /** What you played, where it was not the game's move. */
  played?: string
}

/** How far one run has got, and which run it is. */
interface Run {
  /** The game, the round and where the board opens — anything else is another run. */
  key: string
  /** The index of the move being asked for, which is how much is on the board. */
  played: number
  /** Set while the answer to the move just asked is on screen. */
  showing: Answered | null
  /** Every move answered this run, in order. */
  log: Answered[]
}

/**
 * Guess the next move, over a game somebody else played.
 *
 * It starts from **the move the game is marked to start on**, because that is where its
 * author pointed the board and therefore the position the game is kept for — opening at
 * move one would spend the first fifteen questions on an opening you already play.
 *
 * **A miss does not end the run.** The move is shown, it goes down as a miss, and the
 * game carries on — which is the one place this differs from the pattern drill's line
 * card, and the whole reason the record is worth having: a forty-move game stopped at the
 * first wrong guess would measure the first gap and leave everything after it unmeasured
 * for ever. What comes out of it is *where* a game stops being remembered.
 *
 * Each move is written as it is answered rather than at the end, so a run you abandon
 * half way still counts for the moves you did answer. The write is a `merge` on one key
 * of a map, so a failed one costs that move's record and nothing else.
 */
function DrillBody({ userId, gameId }: { userId: string; gameId: string }) {
  const [game, setGame] = useState<ModelGame | null>(null)
  const [missing, setMissing] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)

  /** Bumped to deal the same game again without reloading it. */
  const [round, setRound] = useState(0)
  /**
   * Where this run has got to, carrying the run it belongs to.
   *
   * Matched to the run **by key** rather than cleared when the run changes, which is the
   * rule the pattern drill's board already follows: the drill is not known until the game
   * has been read, so an initial value cannot be computed at mount, and resetting it in an
   * effect would be a synchronous `setState` in one. A state whose key is not the current
   * run's is never read, so there is nothing to synchronise and nothing of the last run's
   * can survive into the next.
   */
  const [active, setActive] = useState<Run | null>(null)

  useEffect(() => {
    let live = true

    getModelGames(userId)
      .then(loaded => {
        if (!live) return
        const found = loaded.find(entry => entry.id === gameId) ?? null
        if (!found) {
          setMissing(true)
          return
        }
        setGame(found)
        setLoadError(null)
      })
      .catch(caught => {
        if (!live) return
        setLoadError(errorText(caught, 'Could not load this game.'))
      })

    return () => {
      live = false
    }
  }, [userId, gameId, reload])

  const drill = useMemo(() => (game ? modelDrill(game) : null), [game])

  /*
    Where a run opens: a game marked to start on the opponent's move opens with their
    move already played, which is the same thing that happens at every other step. The
    key carries `drill.start`, so re-pasting the PGN starts a fresh run rather than
    leaving the board half way through a game whose moves have changed.
  */
  const runKey = `${gameId}:${round}:${drill ? drill.start : 'none'}`
  const run: Run =
    active && active.key === runKey
      ? active
      : { key: runKey, played: drill && !yoursAt(drill, 0) ? 1 : 0, showing: null, log: [] }
  const { played, showing, log } = run

  const record = useCallback(
    (at: ModelDrill, index: number, correct: boolean) => {
      const stat = game?.drills?.[plyKey(at, index)] ?? null
      const next = recordAttempt(stat, correct, Date.now())

      // the screen has the answer either way; a failed write costs this move's record
      saveModelDrill(userId, gameId, at.start + index, next).catch(() => {})
      setGame(current =>
        current
          ? { ...current, drills: { ...(current.drills ?? {}), [plyKey(at, index)]: next } }
          : current,
      )
    },
    [game, userId, gameId],
  )

  /**
   * A move played on the board, judged against the game.
   *
   * The board is derived from how far you have got rather than kept, so a wrong move
   * never has to be unwound: the next render draws what has been shown.
   */
  function onTree(next: MoveTree, at: Path) {
    if (!drill || showing) return
    const move = sansAlong(next, at)[played]
    if (!move) return

    const correct = move === drill.moves[played]
    record(drill, played, correct)
    const answered: Answered = correct
      ? { index: played, outcome: 'right' }
      : { index: played, outcome: 'missed', played: move }

    /*
      A right answer with nothing written on the move simply moves on: the pause exists
      to show you something, and pausing on every move of a forty-move game to say
      "right" is forty presses for nothing. A miss always pauses, because the move you
      did not have is the thing you came for.
    */
    if (correct && !drill.comments[played]) {
      advance(drill, played, [...log, answered])
      return
    }
    setActive({ ...run, showing: answered, log: [...log, answered] })
  }

  /** Give this one up: the move is shown and it goes down as a miss, which it is. */
  function show() {
    if (!drill || showing) return
    record(drill, played, false)
    const answered: Answered = { index: played, outcome: 'shown' }
    setActive({ ...run, showing: answered, log: [...log, answered] })
  }

  /** Past the move just answered, and past their reply, which comes from the game. */
  function advance(at: ModelDrill, from: number, entries: Answered[] = log) {
    let ahead = from + 1
    if (ahead < at.moves.length && !yoursAt(at, ahead)) ahead += 1
    setActive({ ...run, played: ahead, showing: null, log: entries })
  }

  if (loadError) {
    return <LoadError message={loadError} onRetry={() => setReload(count => count + 1)} />
  }

  if (missing) {
    return (
      <div className="py-16 flex flex-col items-center gap-3">
        <p className="text-sm text-zinc-500">That game is not there any more.</p>
        <Link href="/models" className="text-sm text-zinc-300 underline">
          Back to model games
        </Link>
      </div>
    )
  }

  if (!game) {
    return (
      <div className="py-16 flex justify-center">
        <Spinner size="w-6 h-6" />
      </div>
    )
  }

  const here = `/models/${gameId}/drill`

  if (!drill) {
    return (
      <div className="flex flex-col gap-4">
        <BackLink fallback={{ href: `/models/${gameId}`, label: modelGameLabel(game) }} />
        <p className="py-12 text-center text-sm text-zinc-500 max-w-md mx-auto">
          There is nothing to guess: the game has no moves after the one it is marked to
          start on. Point the board earlier on{' '}
          <Link href={withFrom(`/models/${gameId}`, here)} className="text-zinc-300 underline">
            the game itself
          </Link>
          , or paste a longer PGN.
        </p>
      </div>
    )
  }

  const over = played >= drill.moves.length
  /* while you are playing, only what has been shown; afterwards, the whole game */
  const shown = over ? drill.moves : drill.moves.slice(0, showing ? played + 1 : played)
  const tree = treeFromMoves(shown, drill.fen)
  const path = mainPath(tree, shown.length)

  const asked = drill.moves.filter((_, at) => yoursAt(drill, at)).length
  const found = log.filter(entry => entry.outcome === 'right').length
  const start = (game.line.startFen ?? '').trim() || START_FEN
  /*
    Every move the drill asks for is one of yours — a game marked to start on their move
    opens with their move already played — so the side asked is the one the board is
    turned to, whatever is to move in the opening position.
  */
  const youPlay = drill.orientation

  return (
    <div className="flex flex-col gap-4">
      <BackLink fallback={{ href: `/models/${gameId}`, label: modelGameLabel(game) }} />

      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="min-w-0 flex flex-col gap-0.5">
          <h2 className="text-xl font-semibold text-zinc-100">{modelGameLabel(game)}</h2>
          <p className="text-xs text-zinc-600">
            {[modelGameMeta(game), `from ${plyLabel(game, game.line.startPly)}`]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        <span className="text-sm text-zinc-500 tabular-nums shrink-0">
          {found} of {asked}
        </span>
      </div>

      <div className="grid lg:grid-cols-[28rem_minmax(0,1fr)] gap-5 items-start">
        <div className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between gap-2">
            {/* a position out of its game is unreadable without this, and it is read off
                the board so it keeps telling the truth as the game is played out */}
            <span className="text-xs text-zinc-400">
              {over ? 'The game as it was played.' : playLabel(sideToMove(fenAt(tree, path)))}
            </span>
            <span className="text-xs text-zinc-600 tabular-nums">
              {Math.min(played, drill.moves.length)} of {drill.moves.length} moves
            </span>
          </div>

          <MoveTreeBoard
            key={`${gameId}:${round}`}
            tree={tree}
            path={path}
            onPath={() => {}}
            onTree={onTree}
            // the tree is the question: `remove this move` would delete what is being asked
            edits={false}
            orientation={drill.orientation}
          />
        </div>

        <div className="flex flex-col gap-4">
          {over ? (
            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 flex flex-col gap-3">
              <h3 className="text-sm font-semibold text-zinc-100">
                {found} of {asked} found
              </h3>
              {/*
                The misses, named, because that is the run's whole output — and they are
                already on disk, so the game's own page says the same thing about every run
                rather than only this one.
              */}
              {log.some(entry => entry.outcome !== 'right') ? (
                <div className="flex flex-col gap-1">
                  <span className="text-[11px] uppercase tracking-wide text-zinc-600">
                    Missed
                  </span>
                  {log
                    .filter(entry => entry.outcome !== 'right')
                    .map(entry => (
                      <span key={entry.index} className="text-sm text-zinc-300">
                        <span className="text-zinc-500">
                          {moveNumberAt(start, drill.start + entry.index)}.
                        </span>{' '}
                        {drill.moves[entry.index]}
                        {entry.played && (
                          <span className="text-zinc-600"> — you played {entry.played}</span>
                        )}
                      </span>
                    ))}
                </div>
              ) : (
                <p className="text-sm text-zinc-500">Every move. Nothing to come back to.</p>
              )}

              <div className="flex items-center gap-3 flex-wrap">
                <button
                  onClick={() => setRound(count => count + 1)}
                  className="px-3 py-1.5 text-xs font-medium bg-zinc-100 text-zinc-900 rounded-lg hover:bg-white transition-colors"
                >
                  Again
                </button>
                <Link
                  href={withFrom(`/models/${gameId}`, here)}
                  className="text-xs text-zinc-500 hover:text-zinc-200 transition-colors"
                >
                  The game, with the commentary →
                </Link>
              </div>
            </div>
          ) : showing ? (
            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 flex flex-col gap-3">
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className={`text-sm font-medium ${
                    showing.outcome === 'right' ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {showing.outcome === 'right' ? 'Right' : showing.outcome === 'shown' ? 'Shown' : 'No'}
                </span>
                <span className="text-sm text-zinc-400">
                  {showing.played
                    ? `you played ${showing.played}, the game went ${drill.moves[showing.index]}`
                    : drill.moves[showing.index]}
                </span>
              </div>

              {/*
                What is written on the move, which is the reason the game is kept — and the
                moment it is worth reading is the one right after you have been asked for
                that move.
              */}
              {drill.comments[showing.index] && (
                <p className="text-[15px] leading-relaxed text-zinc-300">
                  {drill.comments[showing.index]}
                </p>
              )}

              <button
                onClick={() => advance(drill, showing.index)}
                autoFocus
                className="self-start px-3 py-1.5 text-xs font-medium bg-zinc-100 text-zinc-900 rounded-lg hover:bg-white transition-colors"
              >
                Carry on
              </button>
            </div>
          ) : (
            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 flex flex-col gap-3">
              <h3 className="text-sm font-semibold text-zinc-100">
                What did {youPlay === 'white' ? 'White' : 'Black'} play?
              </h3>
              <p className="text-sm text-zinc-500">
                Play it on the board. A move you cannot find is shown and goes down as a
                miss — the game carries on either way.
              </p>
              <button
                onClick={show}
                className="self-start px-4 py-2 text-sm rounded-lg border border-zinc-700 text-zinc-300 hover:border-zinc-500 hover:text-zinc-100 transition-colors"
              >
                Show me
              </button>
            </div>
          )}

          {game.description.trim().length > 0 && (
            <p className="text-sm text-zinc-500 max-w-prose">{game.description}</p>
          )}
        </div>
      </div>
    </div>
  )
}

export default function ModelDrillPage() {
  const params = useParams<{ id: string }>()

  return (
    <PageShell title="Guess the move" tab="Recall" wide>
      {user => <DrillBody key={params.id} userId={user.uid} gameId={params.id} />}
    </PageShell>
  )
}
