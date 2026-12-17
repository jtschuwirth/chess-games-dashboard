'use client'

import { Chess } from 'chess.js'
import { useEffect, useMemo, useRef, useState } from 'react'
import Button from '@/components/Button'
import { Segmented } from '@/components/FilterPanel'
import { Caption } from '@/components/Label'
import Modal from '@/components/Modal'
import { errorText } from '@/components/PageShell'
import PracticeBoard from '@/components/PracticeBoard'
import TryList from '@/components/TryList'
import { INPUT_SM } from '@/components/ui'
import { STANDING_LABEL, standingOf } from '@/lib/bands'
import { legalMoveCount, playLabel, playLine, sideToMove } from '@/lib/board'
import { formatTimeControl, parseControlInput } from '@/lib/clocks'
import { MAIA_MAX, MAIA_MIN, MAIA_STEP, startMaia, stockfishBot, type Maia } from '@/lib/maia'
import { START_FEN, moveNumberAt } from '@/lib/movetree'
import { triesAt } from '@/lib/practice'
import { formatEval } from '@/lib/review'
import { COLOR_LABEL, type Color, type PracticeGame } from '@/types/chess'

const CONTROLS = ['180+2', '300+3', '600+5', '900+10']
const CUSTOM = 'custom'
/** The last clock you picked, kept on the device. */
const CONTROL_KEY = 'maia-control'

/** The opponent you last picked, kept on the device. */
const BOT_KEY = 'practice-bot'

function storedBot(): string | null {
  try {
    return window.localStorage.getItem(BOT_KEY)
  } catch {
    return null
  }
}

function storedControl(): string {
  try {
    return window.localStorage.getItem(CONTROL_KEY) ?? '600+5'
  } catch {
    return '600+5'
  }
}

/** The position the button was pressed on, kept as it was: the board behind can move on. */
interface From {
  fen: string
  /** The positions that led here, for Maia to read. */
  before: string[]
  cp: number | null
}

interface Setup {
  bot: 'maia' | 'stockfish'
  level: number
  control: string
  color: Color
}

/**
 * The position in front of you, played on against Maia: you had it won and lost it, so
 * win it. The set-up is a dialog, the game covers the page, and the page underneath is
 * still where you left it when you come back.
 */
export default function PlayFromHere({
  practice,
  color,
  opponentRating = null,
  startFen = START_FEN,
  line,
  cp,
  onPlayed,
  className,
}: {
  /** Every try kept on the game or the sheet; the ones from this position are picked out. */
  practice: Record<string, PracticeGame> | undefined
  /** The side you were on, offered first. */
  color: Color
  opponentRating?: number | null
  /** Where the line starts, for a position that came out of no game. */
  startFen?: string
  /** The moves that reach the position, from `startFen`. */
  line: string[]
  /** What the position was worth to you, where the engine has said. */
  cp: number | null
  /** Keeps a finished game. Rejects when it could not be. */
  onPlayed: (played: PracticeGame) => Promise<void>
  className?: string
}) {
  const [from, setFrom] = useState<From | null>(null)
  const [playing, setPlaying] = useState<(Setup & { maia: Maia }) | null>(null)
  /** Null when Maia is not being fetched, else how much of it has arrived. */
  const [share, setShare] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const maia = useRef<ReturnType<typeof startMaia> | null>(null)
  /** Which press of Start is being waited on, so closing the dialog calls it off. */
  const waiting = useRef(0)

  // one Maia per button, let go of with it
  useEffect(
    () => () => {
      maia.current?.maia.close()
      maia.current = null
    },
    [],
  )

  const position = useMemo(() => {
    const { fens } = playLine(startFen, line, line.length)
    // a pasted FEN may leave its counters off, and everything below reads them
    const all = [new Chess(startFen).fen(), ...fens]
    const fen = all[all.length - 1]
    return { fen, before: all.slice(0, -1), over: legalMoveCount(fen) === 0 }
  }, [startFen, line])
  const tries = triesAt(practice, position.fen)
  const won = tries.filter(one => one.result === 'win').length

  async function start(setup: Setup) {
    setError(null)
    if (setup.bot === 'stockfish') {
      setPlaying({ ...setup, maia: stockfishBot })
      return
    }
    setShare(0)
    const asked = ++waiting.current
    try {
      const started = (maia.current ??= startMaia(setShare))
      await started.ready
      if (waiting.current === asked) setPlaying({ ...setup, maia: started.maia })
    } catch (caught) {
      maia.current?.maia.close()
      maia.current = null
      setError(errorText(caught, 'Maia could not be loaded.'))
    } finally {
      setShare(null)
    }
  }

  return (
    <>
      <button
        type="button"
        disabled={position.over}
        title="Play this position on against Maia, a bot that plays like a person"
        onClick={() => {
          setError(null)
          setFrom({ fen: position.fen, before: position.before, cp })
        }}
        className={
          className ??
          'px-2.5 py-1 max-sm:h-11 text-xs rounded-md border border-zinc-700 bg-zinc-800 text-zinc-200 hover:bg-zinc-700 hover:border-zinc-600 transition-colors disabled:opacity-40 disabled:cursor-default'
        }
      >
        Play from here
        {tries.length > 0 && (
          <span className="text-zinc-500">
            {' '}
            · won {won} of {tries.length}
          </span>
        )}
      </button>

      <Modal
        open={from !== null && playing === null}
        onClose={() => {
          if (playing) return
          waiting.current++
          setFrom(null)
        }}
      >
        {from && !playing && (
          <SetupForm
            from={from}
            practice={practice}
            side={color}
            opponentRating={opponentRating}
            share={share}
            error={error}
            onStart={start}
          />
        )}
      </Modal>

      {from && playing && (
        <PracticeBoard
          from={from}
          setup={playing}
          maia={playing.maia}
          tries={triesAt(practice, from.fen)}
          onFinished={onPlayed}
          onLevel={level => setPlaying({ ...playing, level })}
          onLeave={() => {
            setPlaying(null)
            setFrom(null)
          }}
        />
      )}
    </>
  )
}

function SetupForm({
  from,
  practice,
  side,
  opponentRating,
  share,
  error,
  onStart,
}: {
  from: From
  practice: Record<string, PracticeGame> | undefined
  side: Color
  opponentRating: number | null
  share: number | null
  error: string | null
  onStart: (setup: Setup) => void
}) {
  const [level, setLevel] = useState(() => {
    // with no opponent to go by, the level you last played on this sheet
    const last = Object.values(practice ?? {}).sort((a, b) => b.at - a.at)[0]?.level
    const rating = opponentRating ?? last ?? 1500
    return Math.min(MAIA_MAX, Math.max(MAIA_MIN, Math.round(rating / MAIA_STEP) * MAIA_STEP))
  })
  const [picked, setPicked] = useState(() => {
    const last = storedControl()
    return last === '' || CONTROLS.includes(last) ? last : CUSTOM
  })
  const [typed, setTyped] = useState(() => {
    const last = storedControl()
    return last === '' || CONTROLS.includes(last) ? '' : formatTimeControl(last)
  })
  const [color, setColor] = useState<Color>(side)
  const [bot, setBot] = useState<Setup['bot']>(() => (storedBot() === 'stockfish' ? 'stockfish' : 'maia'))

  const control = picked === CUSTOM ? parseControlInput(typed) : picked
  const tries = triesAt(practice, from.fen)

  return (
    <form
      className="p-5 flex flex-col gap-5"
      onSubmit={event => {
        event.preventDefault()
        if (control === null) return
        try {
          window.localStorage.setItem(CONTROL_KEY, control)
          window.localStorage.setItem(BOT_KEY, bot)
        } catch {
          // a device that refuses storage starts from 10+5 next time
        }
        onStart({ bot, level, control, color })
      }}
    >
      <div className="flex flex-col gap-0.5">
        <h2 className="text-[15px] font-semibold">Play from here</h2>
        <p className="text-[13px] text-zinc-400">
          Move {moveNumberAt(from.fen, 0)}, {playLabel(sideToMove(from.fen))}
          {from.cp !== null && (
            <>
              {' '}
              · you were {STANDING_LABEL[standingOf(from.cp)]}{' '}
              <span className="font-mono">({formatEval(from.cp, side)})</span>
            </>
          )}
        </p>
      </div>

      <div className="flex flex-col gap-1.5">
        <Caption>Opponent</Caption>
        <Segmented
          label="Opponent"
          value={bot}
          onChange={setBot}
          options={[
            { value: 'maia', label: 'Maia' },
            { value: 'stockfish', label: 'Stockfish' },
          ]}
        />
        {bot === 'stockfish' && (
          <span className="text-xs text-zinc-600">Full strength: it plays the best move it finds.</span>
        )}
      </div>

      {bot === 'maia' && (
        <label className="flex flex-col gap-1.5">
          <span className="flex items-baseline justify-between">
            <Caption>Maia&apos;s level</Caption>
            <span className="text-sm font-semibold tabular-nums">{level}</span>
          </span>
          <input
            type="range"
            min={MAIA_MIN}
            max={MAIA_MAX}
            step={MAIA_STEP}
            value={level}
            onChange={event => setLevel(Number(event.target.value))}
            className="w-full h-8 accent-emerald-400"
          />
          <span className="text-xs text-zinc-600">
            A Lichess rating.
            {opponentRating !== null && ` Your opponent was ${opponentRating}.`}
          </span>
        </label>
      )}

      <div className="flex flex-col gap-1.5">
        <Caption>Time</Caption>
        <Segmented
          label="Time"
          value={picked}
          onChange={setPicked}
          options={[
            ...CONTROLS.map(value => ({ value, label: formatTimeControl(value) })),
            { value: '', label: 'No clock' },
            { value: CUSTOM, label: 'Other' },
          ]}
        />
        {picked === CUSTOM && (
          <input
            value={typed}
            onChange={event => setTyped(event.target.value)}
            placeholder="20+10"
            aria-label="Minutes + seconds per move"
            aria-invalid={typed !== '' && control === null}
            autoFocus
            className={`${INPUT_SM} w-28`}
          />
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <Caption>You play</Caption>
        <Segmented
          label="You play"
          value={color}
          onChange={setColor}
          options={(['white', 'black'] as const).map(value => ({ value, label: COLOR_LABEL[value] }))}
        />
      </div>

      {tries.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <Caption>Your tries</Caption>
          <TryList tries={tries} />
        </div>
      )}

      {error && <p className="text-xs text-red-400">{error}</p>}

      <Button
        type="submit"
        size="md"
        disabled={control === null}
        busy={share !== null}
        busyLabel={share ? `Getting Maia… ${Math.min(100, Math.round(share * 100))}%` : 'Starting…'}
      >
        Start
      </Button>
    </form>
  )
}
