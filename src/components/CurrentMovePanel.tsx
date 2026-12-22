'use client'

import { useState } from 'react'
import { placeOf, useAnalysisQueue } from '@/components/AnalyseButton'
import Button from '@/components/Button'
import { Spinner } from '@/components/PageShell'
import Panel from '@/components/Section'
import Tag from '@/components/ui/Tag'
import { ENGINE_DEPTH, giftsFrom, opponentMoves } from '@/lib/analysis'
import { enqueue, queueBusy, stop } from '@/lib/analysis-queue'
import { plyLabel } from '@/lib/board'
import { formatDuration } from '@/lib/clocks'
import { terminateEngine } from '@/lib/engine'
import { dismissVerdict, saveVerdicts } from '@/lib/firestore'
import { formatEval, isFault, markColor } from '@/lib/review'
import {
  STANDING_LABEL,
  VERDICT_LABEL,
  imbalanceAt,
  judgeGame,
  materialLabel,
  pendingPlies,
  standingOf,
  verdictsOf,
} from '@/lib/verdict'
import type { GameRecord } from '@/types/chess'

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/**
 * The move you are standing on: what it cost, what kind of mistake it was, how long it
 * took and what would have been good instead. Under it, what the engine can still do to
 * this game.
 *
 * Analysing goes through the queue, because there is one Stockfish worker: a run started
 * here beside one started from the list would fight it for the worker.
 */
export default function CurrentMovePanel({
  userId,
  game,
  ply,
  line,
  seconds,
  onDone,
  onTry,
  playFromHere,
}: {
  userId: string
  game: GameRecord
  /** The half-move of the game on the board, or -1 off the game and at the start. */
  ply: number
  /** The move on the board when it is on a line of your own. */
  line: string | null
  /** What the move took, where the game carries clock readings. */
  seconds: number | undefined
  onDone: (game: GameRecord) => void
  /** Puts one of the engine's good moves on the board, from before the move. */
  onTry: (san: string) => void
  playFromHere: React.ReactNode
}) {
  const [error, setError] = useState<string | null>(null)
  const [judging, setJudging] = useState<{ done: number; total: number } | null>(null)
  const [copied, setCopied] = useState(false)
  const queue = useAnalysisQueue()
  const place = placeOf(queue, game.id)

  const analysed = game.analysis
  const san = ply >= 0 ? game.moves[ply] : null
  const move = analysed?.moves.find(entry => entry.ply === ply)
  const theirs = move ? undefined : opponentMoves(game).find(entry => entry.ply === ply)
  const reading = move ?? theirs
  const verdict = verdictsOf(game)[String(ply)]
  const dismissed = verdict?.dismissed === true
  const gifts = giftsFrom(game)
  const marked = (analysed?.moves ?? []).filter(entry => isFault(entry.tag))
  const pending = pendingPlies(game)
  const fault = move && isFault(move.tag) ? move : null

  /** The second pass: one search per marked move, for what kind of mistake it was. */
  async function judge(force: boolean) {
    setError(null)
    setJudging({ done: 0, total: force ? marked.length : pending.length })
    try {
      const judged = await judgeGame(game, {
        force,
        onProgress: (done, total) => setJudging({ done, total }),
      })
      await saveVerdicts(userId, game.id, judged)
      onDone({ ...game, verdicts: { ...verdictsOf(game), ...judged } })
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The marked moves could not be read.')
    } finally {
      // the queue owns the worker while it runs: ending it would fail the game it is on
      if (!queueBusy()) terminateEngine()
      setJudging(null)
    }
  }

  async function setDismissed(next: boolean) {
    if (!verdict) return
    // on screen first, then the write
    onDone({ ...game, verdicts: { ...verdictsOf(game), [String(ply)]: { ...verdict, dismissed: next } } })
    try {
      await dismissVerdict(userId, game.id, ply, next)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'That did not save.')
    }
  }

  const failed = error ?? queue.failed[game.id]
  const busy = judging !== null || queue.active !== null
  const old = analysed && analysed.depth < ENGINE_DEPTH
  const left =
    place.kind === 'running' && place.done > 0 ? ((place.total - place.done) * place.elapsedMs) / place.done : 0

  const good = verdict?.candidates?.filter(candidate => candidate.holds && candidate.san) ?? []
  const took =
    seconds === undefined ? null : `${move || ply % 2 === (game.color === 'white' ? 0 : 1) ? 'You' : 'They'} took ${formatDuration(seconds)}.`

  return (
    <Panel flush>
      <div className="px-4 nav:px-5 py-4 flex flex-col gap-3">
        <div className="flex items-center gap-x-3 gap-y-1 flex-wrap min-h-[21px]">
          <h2 className="text-md font-semibold text-ink">
            {san ? plyLabel(ply, san) : line ? line : 'Starting position'}
            {fault && <span className={markColor(fault.tag)}>{fault.tag}</span>}
          </h2>
          {reading && (
            <span className="text-sm font-medium text-ink" title="From White's side, the way a board shows it">
              {formatEval(reading.cpBefore, game.color)} to {formatEval(reading.cpAfter, game.color)}
            </span>
          )}
          {fault && verdict && !dismissed && (
            <span className="ml-auto">
              <Tag tone="engine">{sentence(VERDICT_LABEL[verdict.verdict])}</Tag>
            </span>
          )}
        </div>

        <p>
          {line ? (
            'A line off the game. Double-click one of its moves to keep it in your review.'
          ) : !san ? (
            'Step through the game, or play a move on the board to try a line of your own.'
          ) : (
            <>
              {fault && verdict && !dismissed && (
                <>
                  The position was {STANDING_LABEL[standingOf(fault.cpBefore)]}, with material{' '}
                  {materialLabel(imbalanceAt(verdict))}, and the engine found {verdict.holds} good{' '}
                  {verdict.holds === 1 ? 'move' : 'moves'} out of {verdict.looked}.{' '}
                </>
              )}
              {fault && dismissed && 'You marked the reading of this move as wrong. '}
              {fault && !verdict && 'The engine has not read what kind of mistake this was. '}
              {gifts.some(gift => gift.ply === ply) && 'This handed you a won position. '}
              {took && <span className="text-ink">{took}</span>}
              {!fault && !took && !reading && 'Nothing has been measured for this move.'}
            </>
          )}
        </p>

        {fault && !dismissed && good.length > 0 && (
          <div className="grid gap-2 grid-cols-2">
            {good.map(candidate => (
              <Button
                key={candidate.san}
                kind="default"
                className="justify-between!"
                title="Play it on the board"
                onClick={() => onTry(candidate.san!)}
              >
                {plyLabel(ply, candidate.san!)}
                <span className="text-engine">{formatEval(candidate.cp, game.color)}</span>
              </Button>
            ))}
          </div>
        )}

        <div className="flex items-center gap-2 flex-wrap">
          {playFromHere}
          {fault && verdict && (
            <Button kind="quiet" onClick={() => setDismissed(!dismissed)}>
              {dismissed ? 'Use this reading again' : 'This reading is wrong'}
            </Button>
          )}
        </div>
      </div>

      <div className="border-t border-line px-4 nav:px-5 py-3 flex flex-col gap-2 text-sm">
        {failed && <p className="text-loss">{failed}</p>}
        {old && place.kind === 'idle' && (
          <p className="text-mistake">
            An older analysis, at depth {analysed.depth}. Analysing it again takes it to {ENGINE_DEPTH}.
          </p>
        )}
        {gifts.length > 0 && (
          <p className="text-ink-3">
            Your opponent handed you a won position with{' '}
            {gifts.map(gift => plyLabel(gift.ply, gift.san)).join(', ')}.
          </p>
        )}
        {place.kind === 'running' && (
          <p role="status" className="flex items-center gap-2">
            <Spinner size="w-3 h-3" />
            {place.done} of {place.total} positions
            {left > 0 && `, about ${formatDuration(left / 1000)} left`}
          </p>
        )}
        <div className="flex items-center gap-1 flex-wrap -ml-2.5">
          {marked.length > 0 && pending.length > 0 && (
            <Button
              kind="default"
              size="sm"
              className="ml-2.5 mr-1"
              disabled={busy}
              title={queue.active !== null ? 'The engine is analysing games' : 'Says what kind of mistake each was'}
              onClick={() => judge(false)}
            >
              {judging ? `Reading ${judging.done} of ${judging.total}` : `Read ${pending.length} marked ${pending.length === 1 ? 'move' : 'moves'}`}
            </Button>
          )}
          {marked.length > 0 && pending.length === 0 && (
            <Button kind="quiet" size="sm" disabled={busy} onClick={() => judge(true)}>
              {judging ? `Reading ${judging.done} of ${judging.total}` : 'Read the marked moves again'}
            </Button>
          )}
          <Button
            kind={analysed ? 'quiet' : 'default'}
            size="sm"
            className={analysed ? '' : 'ml-2.5'}
            title={place.kind === 'idle' ? `At depth ${ENGINE_DEPTH}` : 'Nothing is written until a game is finished'}
            onClick={() => (place.kind === 'idle' ? enqueue(userId, game) : stop(game.id))}
          >
            {place.kind === 'running'
              ? 'Stop analysing'
              : place.kind === 'waiting'
                ? `Queued, ${place.ahead} ahead`
                : analysed
                  ? 'Analyse again'
                  : 'Analyse this game'}
          </Button>
          {game.annotatedPgn && (
            <Button
              kind="quiet"
              size="sm"
              onClick={() => {
                navigator.clipboard.writeText(game.annotatedPgn!)
                setCopied(true)
              }}
            >
              {copied ? 'PGN copied' : 'Copy PGN'}
            </Button>
          )}
        </div>
      </div>
    </Panel>
  )
}
