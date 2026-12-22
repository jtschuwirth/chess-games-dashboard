'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useParams } from 'next/navigation'
import MoveTreeBoard from '@/components/MoveTreeBoard'
import PageShell, { LoadError, errorText } from '@/components/PageShell'
import Panel from '@/components/Section'
import PageHeader from '@/components/ui/PageHeader'
import { EmptyState, Notice, Skeleton } from '@/components/ui/States'
import { playLabel, sideToMove } from '@/lib/board'
import { getModelGames, saveModelDrill } from '@/lib/firestore'
import { modelGameLabel, plyLabel } from '@/lib/model-game'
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
import Button from '@/components/Button'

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
      <EmptyState title="This game is gone" action={<Button href="/models">Back to model games</Button>}>
        It was deleted, or the link is wrong.
      </EmptyState>
    )
  }
  if (!game) return <Skeleton rows={6} />

  const gameHref = withFrom(`/models/${gameId}`, `/models/${gameId}/drill`)
  const crumb = { href: `/models/${gameId}`, label: modelGameLabel(game) }

  if (!drill) {
    return (
      <>
        <PageHeader title="Guess the move" crumb={crumb} />
        <EmptyState title="Nothing to guess" action={<Button href={gameHref}>Open the game</Button>}>
          The game has no moves after the one it opens on. Make it open earlier, or paste a longer PGN.
        </EmptyState>
      </>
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
  const misses = log.filter(entry => entry.outcome !== 'right')

  return (
    <>
      <PageHeader
        title="Guess the move"
        crumb={crumb}
        sub={`From ${plyLabel(game, game.line.startPly)}. ${found} of ${asked} found.`}
      />

      <div className="grid nav:grid-cols-2 gap-6 items-start">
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

        {over ? (
          <Panel title={`${found} of ${asked} found`}>
            {misses.length > 0 ? (
              <ul className="flex flex-col gap-1.5 text-base text-ink">
                {misses.map(entry => (
                  <li key={entry.index}>
                    {moveNumberAt(start, drill.start + entry.index)}.{drill.moves[entry.index]}
                    {entry.played && <span className="text-sm text-ink-3"> you played {entry.played}</span>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-base text-ink-2">Every move. Nothing to come back to.</p>
            )}
            <div className="flex items-center gap-2 flex-wrap">
              <Button onClick={() => setRound(count => count + 1)}>Go again</Button>
              <Button kind="quiet" href={gameHref}>
                Open the game
              </Button>
            </div>
          </Panel>
        ) : showing ? (
          <Panel title={drill.moves[showing.index]}>
            <Notice tone={showing.outcome === 'right' ? 'good' : showing.outcome === 'shown' ? 'neutral' : 'bad'}>
              {showing.outcome === 'right'
                ? 'Right.'
                : showing.played
                  ? `You played ${showing.played}. The game went ${drill.moves[showing.index]}.`
                  : `The game went ${drill.moves[showing.index]}, counted as missed.`}
            </Notice>
            {drill.comments[showing.index] && (
              <p className="text-base text-ink-2">{drill.comments[showing.index]}</p>
            )}
            <Button onClick={() => advance(drill, showing.index)} autoFocus className="self-start">
              Next move
            </Button>
          </Panel>
        ) : (
          <Panel
            title={`What did ${drill.orientation === 'white' ? 'White' : 'Black'} play?`}
            meta={playLabel(sideToMove(fenAt(tree, path)))}
          >
            <p className="text-base text-ink-2">
              Play it on the board. A move you miss is shown and the game goes on.
            </p>
            <Button kind="default" onClick={show} className="self-start">
              Show answer
            </Button>
          </Panel>
        )}
      </div>
    </>
  )
}

export default function ModelDrillPage() {
  const params = useParams<{ id: string }>()

  return (
    <PageShell title="Guess the move" tab="Recall" header={false}>
      {user => <DrillBody key={params.id} userId={user.uid} gameId={params.id} />}
    </PageShell>
  )
}
