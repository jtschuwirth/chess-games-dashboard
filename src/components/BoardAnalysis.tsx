'use client'

import { useEffect, useState, useSyncExternalStore, type ComponentProps } from 'react'
import Board from '@/components/Board'
import { sansFromUcis } from '@/lib/board'
import { ENGINE_DEPTH } from '@/lib/analysis'
import { MATE_SCORE, search, type Candidates } from '@/lib/engine'
import {
  MAX_LINES,
  analysisSettings,
  evalShare,
  serverAnalysis,
  setAnalysis,
  subscribeAnalysis,
  type AnalysisSettings,
} from '@/lib/board-analysis'

/** The setting, live, for a board that wants to know whether to evaluate. */
export function useAnalysisSettings(): AnalysisSettings {
  return useSyncExternalStore(subscribeAnalysis, analysisSettings, serverAnalysis)
}

/** What the engine is saying about the position in front of you, as it says it. */
export interface Reading {
  /** The position this is about, so a stale answer can never be drawn. */
  fen: string
  candidates: Candidates
}

/**
 * The position on the board, read continuously.
 *
 * It streams rather than waiting: `search` reports every depth as it lands, so the
 * panel fills in and the number climbs instead of the board sitting blank for the
 * second and a half a MultiPV search costs. Stepping through a line **cancels** the
 * search you have left — without that, walking five moves queues five searches and the
 * board runs a few seconds behind your finger.
 */
export function useReading(fen: string, enabled: boolean, lines: number): Reading | null {
  const [reading, setReading] = useState<Reading | null>(null)

  useEffect(() => {
    if (!enabled) return

    const running = search(fen, ENGINE_DEPTH, lines, candidates =>
      setReading({ fen, candidates }),
    )
    running.promise
      .then(candidates => setReading({ fen, candidates }))
      // a cancelled search and an engine that could not answer are both "no reading",
      // and the panel says so by showing the depth it had got to
      .catch(() => {})

    return () => running.cancel()
  }, [fen, enabled, lines])

  // never the answer to a position that is no longer on the board
  return reading && reading.fen === fen ? reading : null
}

/** An evaluation written the way a chess site writes one, always from White's side. */
export function writeEval(cpForWhite: number): string {
  if (Math.abs(cpForWhite) >= MATE_SCORE) return cpForWhite > 0 ? 'M' : '-M'
  const pawns = cpForWhite / 100
  return `${pawns > 0 ? '+' : pawns < 0 ? '' : '+'}${pawns.toFixed(1)}`
}

/** Centipawns from the mover's side read as White's, which is how a board shows them. */
export function forWhite(cp: number, fen: string): number {
  return fen.split(' ')[1] === 'b' ? -cp : cp
}

/**
 * The bar beside the board.
 *
 * White from the bottom whichever way the board is turned — it is the one thing on
 * screen that is not about you, the same decision the eval graph makes, so that it
 * agrees with the numbers beside it rather than with the side you happen to be.
 */
export function EvalBar({ cp, flipped }: { cp: number | null; flipped: boolean }) {
  const share = cp === null ? 0.5 : evalShare(cp)
  // the bar is drawn from the top down, so White's share grows from whichever end
  // White is on
  const dark = flipped ? share : 1 - share

  return (
    <div
      className="w-3 shrink-0 rounded bg-[#ebecd0] overflow-hidden relative"
      title={cp === null ? 'not read yet' : writeEval(cp)}
    >
      <div
        className="absolute inset-x-0 top-0 bg-zinc-900 transition-[height] duration-300"
        style={{ height: `${dark * 100}%` }}
      />
    </div>
  )
}

/** A principal variation written out, numbered from the position it starts in. */
function writeLine(fen: string, ucis: string[]): string {
  const [, turn, , , , full] = fen.split(' ')
  const sans = sansFromUcis(fen, ucis)

  let number = Number(full) || 1
  let white = turn !== 'b'
  const parts: string[] = []

  sans.forEach((san, index) => {
    if (white) parts.push(`${number}.`)
    else if (index === 0) parts.push(`${number}...`)
    parts.push(san)
    if (!white) number += 1
    white = !white
  })

  return parts.join(' ')
}

/**
 * The engine's lines, above the board.
 *
 * Text and **no arrows on the board**, which is the whole choice here: an arrow tells
 * you where to look before you have looked, and this app's drills are built on the
 * opposite bargain. A line you have to read is one you have to follow.
 */
export function EngineLines({
  reading,
  fen,
  lines,
}: {
  reading: Reading | null
  fen: string
  lines: number
}) {
  const candidates = reading?.candidates
  const depth = candidates?.depth ?? 0

  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 px-2.5 py-1.5 text-xs">
      <div className="flex items-center gap-2 text-zinc-500">
        <span className="uppercase tracking-wide">Engine</span>
        <span className="font-mono tabular-nums text-zinc-400">
          depth {depth}
          {depth > 0 && depth < ENGINE_DEPTH ? '…' : ''}
        </span>
        {depth === 0 && <span className="text-zinc-600">reading…</span>}
      </div>

      {/* room for every line asked for, so a new search does not shrink the box and move the page */}
      <div
        className="flex flex-col gap-0.5 mt-1"
        style={{ minHeight: `calc(${lines}rem + ${lines - 1} * 0.125rem)` }}
      >
        {(candidates?.moves ?? []).slice(0, lines).map(move => (
          <p key={move.rank} className="flex gap-2 min-w-0">
            <span className="font-mono tabular-nums text-zinc-300 w-12 shrink-0 text-right">
              {writeEval(forWhite(move.cp, fen))}
            </span>
            <span className="font-mono text-zinc-400 truncate" title={writeLine(fen, move.line ?? [move.uci])}>
              {writeLine(fen, move.line ?? [move.uci])}
            </span>
          </p>
        ))}
        {!candidates && <p className="text-zinc-600">nothing yet</p>}
      </div>
    </div>
  )
}

/**
 * The gear on a board: whether it is read, and how many lines.
 *
 * Every board in the app carries it, because the question it answers — do I want the
 * engine over my shoulder here — is one you change as you work rather than one a screen
 * can answer for you.
 */
export function AnalysisSettingsButton() {
  const settings = useAnalysisSettings()
  const [open, setOpen] = useState(false)

  return (
    <div className="relative flex">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        title="Engine on this board"
        aria-label="Engine on this board"
        className={`h-11 min-w-12 sm:h-7 sm:min-w-9 rounded border transition-colors ${
          settings.on
            ? 'border-violet-500/40 text-violet-300'
            : 'border-zinc-700 text-zinc-500 hover:border-zinc-500'
        }`}
      >
        {/* drawn rather than set as a glyph, the board's own lesson about characters */}
        <svg viewBox="0 0 16 16" className="w-4 h-4 sm:w-3.5 sm:h-3.5 mx-auto" aria-hidden>
          <circle cx="8" cy="8" r="2.4" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <circle cx="8" cy="8" r="5.6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="2.2 1.8" />
        </svg>
      </button>

      {open && (
        <>
          <button
            type="button"
            aria-label="Close"
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-10 cursor-default"
          />
          <div className="absolute right-0 top-full mt-1 z-20 w-56 rounded-lg border border-zinc-700 bg-zinc-900 p-3 flex flex-col gap-2 text-xs shadow-xl">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.on}
                onChange={event => setAnalysis({ on: event.target.checked })}
                className="accent-violet-500"
              />
              <span className="text-zinc-200">Evaluate this position</span>
            </label>
            <label className="flex items-center gap-2">
              <span className="text-zinc-500">Lines</span>
              <input
                type="range"
                min={1}
                max={MAX_LINES}
                value={settings.lines}
                onChange={event => setAnalysis({ lines: Number(event.target.value) })}
                className="flex-1 accent-violet-500"
              />
              <span className="font-mono tabular-nums text-zinc-300 w-3">{settings.lines}</span>
            </label>
            <p className="text-zinc-600">
              On every board, on this device.
            </p>
          </div>
        </>
      )}
    </div>
  )
}

/**
 * A board with the engine over its shoulder: the lines above it and the bar beside it,
 * when the setting is on. The one way a board you step through is drawn, so the game
 * view and every `MoveTreeBoard` read the position alike.
 */
export function AnalysedBoard({
  engine = true,
  ...board
}: ComponentProps<typeof Board> & {
  /** Off where the position is not one the engine may read, whatever the setting says. */
  engine?: boolean
}) {
  const settings = useAnalysisSettings()
  const on = settings.on && engine
  const reading = useReading(board.fen, on, settings.lines)
  const cp = reading ? forWhite(reading.candidates.moves[0].cp, board.fen) : null

  return (
    <div className="flex flex-col gap-2">
      {on && <EngineLines reading={reading} fen={board.fen} lines={settings.lines} />}

      {/*
        The bar is a sibling of the board rather than something inside it, and the row
        is `items-stretch` — so the board sets the height and the bar takes it, at every
        width, with nothing measured.
      */}
      <div className={on ? 'flex items-stretch gap-2' : undefined}>
        {on && <EvalBar cp={cp} flipped={board.orientation === 'black'} />}
        <div className={on ? 'flex-1 min-w-0' : undefined}>
          <Board {...board} />
        </div>
      </div>
    </div>
  )
}
