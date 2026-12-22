'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Board from '@/components/Board'
import Button from '@/components/Button'
import ColorDot from '@/components/ColorDot'
import ConfirmDelete from '@/components/ConfirmDelete'
import { errorText } from '@/components/PageShell'
import TryList, { TRY_RESULT } from '@/components/TryList'
import { ENGINE_DEPTH } from '@/lib/analysis'
import { STANDING_LABEL, standingOf, type Standing } from '@/lib/bands'
import { formatLine, sideToMove } from '@/lib/board'
import { formatClock, formatTimeControl } from '@/lib/clocks'
import { analyzePosition, search } from '@/lib/engine'
import { MAIA_MAX, MAIA_STEP, type Maia } from '@/lib/maia'
import { moveNumberAt } from '@/lib/movetree'
import {
  botLabel,
  checkFlag,
  claimDraw,
  claimWin,
  clockAt,
  makeMove,
  matesLoneKing,
  practiceVerdict,
  priorFens,
  resign,
  startGame,
  takeBack,
  takeBackPlies,
  type LiveGame,
} from '@/lib/practice'
import { formatEval } from '@/lib/review'
import type { Color, PracticeGame } from '@/types/chess'

const OUTCOME = { win: 'You won', draw: 'Draw', loss: 'You lost' }

/** Under ten seconds a clock shows tenths, which is when they start to matter. */
function clockText(seconds: number): string {
  // rounded up, so a clock still running never reads as nothing left
  return seconds < 10 ? (Math.ceil(seconds * 10) / 10).toFixed(1) : formatClock(Math.ceil(seconds))
}

/**
 * One game against Maia, over the whole page. The board is the plain one, with no gear and
 * no lines: the engine only reads behind it, to say when the game has stopped being what it
 * was — a win turned to a draw, anything turned to a loss — and offer to end it there.
 */
export default function PracticeBoard({
  from,
  setup,
  maia,
  tries,
  onFinished,
  onLevel,
  onLeave,
}: {
  from: { fen: string; before: string[] }
  setup: { bot: 'maia' | 'stockfish'; level: number; control: string; color: Color }
  maia: Maia
  tries: PracticeGame[]
  /** Called once, when the game ends. Rejects when it could not be kept. */
  onFinished: (played: PracticeGame) => Promise<void>
  onLevel: (level: number) => void
  onLeave: () => void
}) {
  const { color, control, level } = setup
  const stockfish = setup.bot === 'stockfish'
  const name = botLabel({ level, bot: stockfish ? 'stockfish' : undefined })
  // the position's own numbering, which a pasted one brings with it
  const startPly = (moveNumberAt(from.fen, 0) - 1) * 2 + (sideToMove(from.fen) === 'black' ? 1 : 0)
  const [startedAt, setStartedAt] = useState(() => Date.now())
  const [game, setGame] = useState<LiveGame>(() => startGame(from.fen, color, control, startedAt))
  const [now, setNow] = useState(startedAt)
  const [error, setError] = useState<string | null>(null)
  /** Asked again after Maia failed to answer. */
  const [asks, setAsks] = useState(0)

  const dialog = useRef<HTMLDialogElement>(null)
  const kept = useRef(0)

  useEffect(() => {
    const node = dialog.current
    if (node && !node.open) node.showModal()
  }, [])

  const turn = sideToMove(game.fen)
  const maiaToMove = !game.over && turn !== color

  /** The clocks, and the flag: the same game comes back until one falls. */
  useEffect(() => {
    if (game.over || !game.clocks) return
    const timer = setInterval(() => {
      const at = Date.now()
      setNow(at)
      setGame(current => checkFlag(current, at))
    }, 100)
    return () => clearInterval(timer)
  }, [game.over, game.clocks])

  /** Maia's move. Taking one back, or the game ending, drops whatever it was thinking. */
  useEffect(() => {
    if (!maiaToMove) return
    let dropped = false

    maia
      .move({ fen: game.fen, priorFens: priorFens(from.before, game), level })
      .then(uci => {
        if (dropped) return
        const at = Date.now()
        setGame(current =>
          makeMove(current, { from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci.slice(4) || undefined }, at),
        )
        setNow(at)
      })
      .catch(caught => {
        if (!dropped) setError(errorText(caught, 'Maia did not answer.'))
      })

    return () => {
      dropped = true
    }
  }, [maiaToMove, game, from.before, level, maia, asks])

  /** Where you stood at the start, at depth: what a verdict is measured against. */
  const [start, setStart] = useState<{ fen: string; band: Standing } | null>(null)
  useEffect(() => {
    let live = true
    analyzePosition(from.fen, ENGINE_DEPTH)
      .then(reading => {
        const yours = sideToMove(from.fen) === color ? reading.cp : -reading.cp
        if (live) setStart({ fen: from.fen, band: standingOf(yours) })
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [from.fen, color])
  const startBand = start?.fen === from.fen ? start.band : null

  /**
   * The engine's word once the game has stopped being what it was. Read on your turn, after
   * their reply, at full depth so a passing spike in a sharp line does not trip it; kept,
   * the worse of what it has said, until the game is started again.
   */
  const [verdict, setVerdict] = useState<{ at: number; kind: 'draw' | 'loss'; cp: number } | null>(null)
  const called = verdict?.at === startedAt ? verdict : null
  useEffect(() => {
    if (game.over || !startBand || game.sans.length === 0 || sideToMove(game.fen) !== color) return
    const job = search(game.fen, ENGINE_DEPTH)
    job.promise
      .then(found => {
        const cp = found.moves[0].cp
        const kind = practiceVerdict(startBand, standingOf(cp))
        if (!kind) return
        setVerdict(current =>
          current?.at === startedAt && (current.kind === 'loss' || kind === 'draw')
            ? current
            : { at: startedAt, kind, cp },
        )
      })
      .catch(() => {})
    return () => job.cancel()
  }, [game.fen, game.over, game.sans.length, startBand, color, startedAt])

  const keep = useCallback(
    (ended: LiveGame) =>
      onFinished({
        at: startedAt,
        fen: ended.startFen,
        color,
        level,
        ...(stockfish ? { bot: 'stockfish' as const } : {}),
        control,
        result: ended.over!.result,
        ending: ended.over!.ending,
        ...(ended.tookBack ? { tookBack: true } : {}),
        moves: ended.sans,
      }).catch(caught => setError(errorText(caught, 'This game could not be saved.'))),
    [onFinished, startedAt, color, level, stockfish, control],
  )

  useEffect(() => {
    if (!game.over || kept.current === startedAt) return
    kept.current = startedAt
    void keep(game)
  }, [game, keep, startedAt])

  /** Closing the tab mid-game loses it, so the browser asks first. */
  const underway = !game.over && game.sans.length > 0
  useEffect(() => {
    if (!underway) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [underway])

  function again(nextLevel: number) {
    const at = Date.now()
    setError(null)
    setStartedAt(at)
    setNow(at)
    setGame(startGame(from.fen, color, control, at))
    if (nextLevel !== level) onLevel(nextLevel)
  }

  const side = (who: Color) => {
    const left = clockAt(game, who, now)
    const moving = !game.over && turn === who
    return (
      <div className="flex items-center justify-between gap-3 h-9">
        <span className="flex items-center gap-2 text-sm font-medium">
          <ColorDot color={who} size="w-2.5 h-2.5" />
          {who === color ? 'You' : name}
          {who !== color && moving && <span className="text-sm font-normal text-ink-3">thinking…</span>}
        </span>
        {left !== null && (
          <span
            role="timer"
            className={`px-2.5 py-1 rounded-control text-lg leading-none tabular-nums ${
              left < 20 && moving
                ? 'bg-fill-loss-soft text-loss'
                : moving
                  ? 'bg-action text-action-ink'
                  : 'bg-surface text-ink-2'
            }`}
          >
            {clockText(left)}
          </span>
        )}
      </div>
    )
  }

  return (
    <dialog
      ref={dialog}
      aria-label={`A game against ${name}`}
      // Escape and a phone's back gesture leave a finished game, not one being played
      onCancel={event => {
        if (underway) event.preventDefault()
      }}
      onClose={onLeave}
      className="m-0 w-screen h-dvh max-w-none max-h-none bg-page p-0 text-ink overflow-y-auto"
    >
      <div className="flex flex-col gap-2 px-2 py-3 mx-auto w-full sm:max-w-[max(18rem,min(40rem,calc(100dvh-15rem)))]">
        <div className="flex items-center gap-3 text-sm text-ink-3 px-1">
          {underway ? (
            // leaving mid-game keeps nothing: only a finished game is a try
            <ConfirmDelete
              label="Back"
              ask="Leave this game?"
              warning="A game you leave is not kept as a try."
              confirm="Leave"
              onConfirm={onLeave}
            />
          ) : (
            <Button kind="quiet" icon="back" onClick={onLeave}>
              Back
            </Button>
          )}
          <span>
            From move {moveNumberAt(from.fen, 0)}, {control ? formatTimeControl(control) : 'no clock'}
          </span>
        </div>

        {side(color === 'white' ? 'black' : 'white')}
        <Board
          fen={game.fen}
          orientation={color}
          highlight={game.last}
          onPlay={
            game.over || maiaToMove
              ? undefined
              : move => {
                  const at = Date.now()
                  setNow(at)
                  setGame(current => makeMove(current, move, at))
                }
          }
        />
        {side(color)}

        {game.over ? (
          <div className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4">
            <p className="text-sm">
              <span className={`text-base font-semibold ${TRY_RESULT[game.over.result].ink}`}>
                {OUTCOME[game.over.result]}
              </span>{' '}
              <span className="text-ink-2">
                {game.over.ending === 'time' ? 'on time' : `by ${game.over.ending}`}
              </span>
            </p>
            <div className="flex flex-wrap gap-2">
              <Button size="md" onClick={() => again(level)}>
                Play again
              </Button>
              {game.over.result === 'win' && !stockfish && level < MAIA_MAX && (
                <Button kind="default" size="md" onClick={() => again(level + MAIA_STEP)}>
                  Try Maia {level + MAIA_STEP}
                </Button>
              )}
              <Button kind="default" size="md" onClick={onLeave}>
                Back
              </Button>
            </div>
            {tries.length > 0 && <TryList tries={tries} />}
          </div>
        ) : (
          <>
          {called && startBand && (
            <div className="flex flex-wrap items-center gap-3 rounded-card border border-mistake/40 bg-fill-mistake p-3 text-sm">
              <p className="text-mistake">
                {called.kind === 'draw' ? 'This is a draw now' : 'This is lost now'}{' '}
                <span className="text-mistake">({formatEval(called.cp, color)})</span>
                <span>. You started {STANDING_LABEL[startBand]}.</span>
              </p>
              <Button kind="default" size="md"
                onClick={() => {
                  const at = Date.now()
                  setNow(at)
                  setGame(current => (called.kind === 'draw' ? claimDraw(current, at) : resign(current, at)))
                }}
              >
                {called.kind === 'draw' ? 'Claim draw' : 'Resign'}
              </Button>
            </div>
          )}
          <div className="flex items-center gap-3">
            {matesLoneKing(game.fen, color) && (
              <Button
                size="md"
                disabled={maiaToMove}
                title="Maia has only its king: count this as won without playing the mate out"
                onClick={() => {
                  const at = Date.now()
                  setNow(at)
                  setGame(current => claimWin(current, at))
                }}
              >
                Claim win
              </Button>
            )}
            <Button kind="default" size="md"
              disabled={takeBackPlies(game) === 0}
              onClick={() => {
                const at = Date.now()
                setNow(at)
                setGame(current => takeBack(current, at))
              }}
            >
              Take back
            </Button>
            {underway ? (
              <ConfirmDelete
                label="Resign"
                ask="Resign this game?"
                confirm="Resign"
                onConfirm={() => {
                  const at = Date.now()
                  setNow(at)
                  setGame(current => resign(current, at))
                }}
              />
            ) : (
              <Button kind="default" size="md" onClick={onLeave}>
                Leave
              </Button>
            )}
          </div>
          </>
        )}

        {error && (
          <p className="text-sm text-loss flex items-center gap-2">
            {error}
            <button
              type="button"
              className="underline"
              onClick={() => {
                setError(null)
                if (game.over) void keep(game)
                else setAsks(count => count + 1)
              }}
            >
              Try again
            </button>
          </p>
        )}

        {game.sans.length > 0 && (
          <p className="text-sm text-ink-3 px-1">{formatLine(startPly, game.sans)}</p>
        )}
      </div>
    </dialog>
  )
}
