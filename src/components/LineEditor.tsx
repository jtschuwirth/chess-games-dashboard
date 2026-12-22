'use client'

import { useState } from 'react'
import MoveTreeBoard from '@/components/MoveTreeBoard'
import {
  START_FEN,
  commentAt as setComment,
  mainLine,
  moveLabel,
  onMainLine,
  type MoveTree,
  type Path,
} from '@/lib/movetree'
import { useLineEditor } from '@/lib/use-line-editor'
import {
  clampStartPly,
  fenIsValid,
  lineOrientation,
  parsePatternPgn,
} from '@/lib/pattern'
import type { PatternLine } from '@/types/chess'
import { INPUT, TEXTAREA } from '@/components/ui'
import Button from '@/components/Button'
import ConfirmDelete from '@/components/ConfirmDelete'
import { Field } from '@/components/Label'



/**
 * Writing one line up on a board: the moves, the position it plays from, and what each
 * move is for.
 *
 * It was `LineFields` inside the pattern form, and it is here because a line is not a
 * pattern's alone — an exercise's solution, a model game and now a study's board are the
 * same thing, a PGN kept whole with a position under it and a comment on any move. The
 * pattern form renders this, so there is one of them rather than two to get wrong, which
 * is the same bargain `useLineEditor` already made with the cursor.
 *
 * The comment field is for whichever move is on the board, so writing a line up is
 * stepping and typing rather than filling in a list of moves you have to name.
 */
export default function LineEditor({
  line,
  titlePlaceholder,
  notePlaceholder = 'Black gets ...c5 in before White can hold the centre',
  onChange,
  onRemove,
}: {
  line: PatternLine
  titlePlaceholder: string
  notePlaceholder?: string
  onChange: (next: PatternLine) => void
  onRemove?: () => void
}) {
  const [error, setError] = useState<string | null>(null)
  /*
   * The cursor lives in `useLineEditor`, which every line editor shares. It is held as
   * the moves leading to it rather than the ids along the way, for the reason documented
   * there — the ids are re-minted on every PGN round trip.
   */
  const { tree, home, path, standing, stepTo, setTree: applyTree, resetCursor } =
    useLineEditor(line, onChange)

  /** An edit on the board becomes the stored line, and clears any parse complaint. */
  function setTree(next: MoveTree, at: Path) {
    setError(null)
    applyTree(next, at)
  }

  /** Whether this is a position with moves on it, or a whole game. */
  const fromPosition = line.startFen !== undefined

  function setPgn(pgn: string) {
    // The PGN is kept whatever happens, so a typo does not throw away what you pasted.
    try {
      const moves = parsePatternPgn(pgn, line.startFen)
      setError(null)
      resetCursor()
      onChange({ ...line, pgn, moves, startPly: clampStartPly(line.startPly, moves) })
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not read that PGN.')
      onChange({ ...line, pgn })
    }
  }

  /**
   * The position is kept whatever happens, the same as the PGN: half a pasted FEN is not
   * a reason to lose the half that arrived. The moves are re-read from the new position,
   * since a line written for one position rarely plays from another.
   */
  function setFen(startFen: string) {
    try {
      const moves = parsePatternPgn(line.pgn, startFen)
      setError(null)
      resetCursor()

      // the orientation is not written here: `lineOrientation` derives it from this
      // position, so the stored field only ever holds a flip you asked for
      onChange({ ...line, startFen, moves, startPly: clampStartPly(line.startPly, moves) })
    } catch {
      // the field being edited is the position, so the complaint has to be about that:
      // "check the move notation" sends you to the box you did not touch — which is why
      // the thrown message is replaced rather than shown
      setError(
        !fenIsValid(startFen)
          ? 'Invalid FEN. Check the position and try again.'
          : 'Those moves do not play from this position.',
      )
      onChange({ ...line, startFen })
    }
  }

  const opens =
    line.startPly === 0
      ? fromPosition
        ? 'Opens on the position'
        : 'Opens before the first move'
      : `Opens on ${moveLabel(tree.startFen, line.startPly - 1, mainLine(tree)[line.startPly - 1] ?? '', true)}`

  return (
    <div className="grid nav:grid-cols-2 gap-5 items-start">
      <div className="min-w-0 flex flex-col gap-3">
        <MoveTreeBoard
          tree={tree}
          path={path}
          onPath={stepTo}
          onTree={setTree}
          orientation={lineOrientation(line)}
          onFlip={() =>
            onChange({
              ...line,
              orientation: lineOrientation(line) === 'white' ? 'black' : 'white',
            })
          }
          home={home}
        />
        <div className="flex items-center gap-3 flex-wrap text-sm text-ink-3">
          {opens}
          <Button
            kind="default"
            size="sm"
            onClick={() => onChange({ ...line, startPly: path.length })}
            disabled={path.length === home.length || !onMainLine(tree, path)}
            title={
              onMainLine(tree, path)
                ? 'Open the line on this move'
                : 'A line opens on its own moves, not inside a variation'
            }
          >
            Open here
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-4 min-w-0">
        <div className="flex items-end gap-2">
          <Field label="Name" className="flex-1">
            <input
              value={line.title}
              onChange={event => onChange({ ...line, title: event.target.value })}
              placeholder={titlePlaceholder}
              className={INPUT}
            />
          </Field>
          {onRemove && (
            <ConfirmDelete
              onConfirm={onRemove}
              label={null}
              title="Remove this board"
              ask="Remove this board?"
              warning="It goes for good once you save."
              confirm="Remove"
            />
          )}
        </div>

        {fromPosition && (
          <Field label="Position" hint="A FEN. The moves are played from here.">
            <textarea
              value={line.startFen ?? ''}
              onChange={event => setFen(event.target.value)}
              rows={2}
              placeholder={START_FEN}
              className={TEXTAREA}
            />
          </Field>
        )}

        <Field
          label={fromPosition ? 'Moves' : 'PGN'}
          error={error}
          hint={
            line.moves.length > 0
              ? `${line.moves.length} half-moves read`
              : fromPosition
                ? 'Optional. A position on its own is enough.'
                : 'Variations in brackets and comments in braces are kept.'
          }
        >
          <textarea
            value={line.pgn}
            onChange={event => setPgn(event.target.value)}
            rows={3}
            placeholder={fromPosition ? 'Qxh7+ Kxh7 Rh3#' : '1. d4 Nf6 2. c4 e6 3. g3 d5 4. Bg2 dxc4'}
            className={TEXTAREA}
          />
        </Field>

        <Field
          label={
            standing
              ? `Comment on ${moveLabel(tree.startFen, path.length - 1, standing.san, true)}`
              : 'Comment on a move'
          }
        >
          <textarea
            value={standing?.comment ?? ''}
            onChange={event => setTree(setComment(tree, path, event.target.value), path)}
            disabled={!standing}
            rows={2}
            placeholder={standing ? 'What this move is for' : 'Step to a move to write on it'}
            className={TEXTAREA}
          />
        </Field>

        <Field label="Note">
          <textarea
            value={line.note}
            onChange={event => onChange({ ...line, note: event.target.value })}
            rows={4}
            placeholder={notePlaceholder}
            className={TEXTAREA}
          />
        </Field>
      </div>
    </div>
  )
}
