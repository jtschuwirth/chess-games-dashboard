'use client'

import { useMemo, useState } from 'react'
import Button from '@/components/Button'
import MoveTreeBoard from '@/components/MoveTreeBoard'
import Panel from '@/components/Section'
import { Notice } from '@/components/ui/States'
import { playLabel, sideToMove } from '@/lib/board'
import { fenAt, mainPath, sansAlong, treeFromMoves, type MoveTree, type Path } from '@/lib/movetree'
import { yoursAt, type LineCard } from '@/lib/pattern-drill'

/**
 * Play the line, which is what an opening pattern is actually for.
 *
 * The boundary question — does the pattern still work here — is the right one for a
 * tactic, where the pattern is a shape you either see or you miss. An opening pattern
 * is not a shape: it is a sequence you are supposed to know, so the useful test is the
 * position in front of you and nothing else, and the moves asked for one at a time.
 *
 * **What it tells you before you start is the whole of the prompt**: the idea's own
 * name and the saved lines it belongs to. Without them a board out of its game is a
 * guess at which of your openings this even is; with them it is the thing you wrote the
 * pattern down to remember. What it withholds is the example's own title and note,
 * which usually say what the line *does* — that is the answer.
 *
 * Their replies come from the example you wrote, and the board says so by playing them
 * for you rather than waiting. A line where they played something else is a different
 * example, which is the honest limit of drilling against a line you recorded.
 */
export default function PatternLineCard({
  card,
  openings,
  onAnswered,
  children,
}: {
  card: LineCard
  /** The names of the saved lines this pattern is filed under, resolved by the page. */
  openings: string[]
  /** Called once, the first time the line is finished or given up on. */
  onAnswered: (correct: boolean) => void
  /** The page's own controls for moving on, shown once it is over. */
  children: (over: boolean) => React.ReactNode
}) {
  /**
   * How much of the line is on the board.
   *
   * An example pointed at the opponent's move opens with their move already played,
   * which is the same thing that happens at every other step. Decided once, in a lazy
   * initialiser, like every other arrival state here.
   */
  const [played, setPlayed] = useState(() => (yoursAt(card, 0) ? 0 : 1))
  const [outcome, setOutcome] = useState<'playing' | 'right' | 'wrong' | 'shown'>('playing')
  /** The move you played that was not the line's, named in the reveal. */
  const [missed, setMissed] = useState<string | null>(null)

  const over = outcome !== 'playing'
  /* while you are playing, only what you have got right; afterwards, the whole line */
  const shown = over ? card.moves : card.moves.slice(0, played)
  const tree = useMemo(() => treeFromMoves(shown, card.fen), [shown, card.fen])
  const path = useMemo(() => mainPath(tree, shown.length), [tree, shown.length])

  function finish(outcome: 'right' | 'wrong' | 'shown', move?: string) {
    setOutcome(outcome)
    if (move) setMissed(move)
    onAnswered(outcome === 'right')
  }

  /**
   * A move played on the board, judged against the line and then thrown away.
   *
   * The board is derived from how far you have got rather than kept, so a wrong move
   * never has to be unwound: the next render draws the line as it stands, or the whole
   * of it once the card is over.
   */
  function onTree(next: MoveTree, at: Path) {
    if (over) return
    const sans = sansAlong(next, at)
    const move = sans[played]
    if (!move) return

    if (move !== card.moves[played]) {
      finish('wrong', move)
      return
    }

    // their reply comes from the example, so it is played rather than waited for
    let ahead = played + 1
    if (ahead < card.moves.length && !yoursAt(card, ahead)) ahead += 1

    setPlayed(ahead)
    if (ahead >= card.moves.length) finish('right')
  }

  const asked = card.moves.filter((_, at) => yoursAt(card, at)).length
  const found = card.moves.slice(0, played).filter((_, at) => yoursAt(card, at)).length

  return (
    <div className="grid nav:grid-cols-2 gap-6 items-start">
      <MoveTreeBoard
        key={card.key}
        tree={tree}
        path={path}
        onPath={() => {}}
        onTree={onTree}
        // the tree is the question: `remove this move` would delete what is being asked
        edits={false}
        orientation={card.orientation}
      />

      <Panel title={card.patternName} meta={`${found} of ${asked}`}>
        {openings.length > 0 && <p className="text-sm text-ink-3">In {openings.join(', ')}</p>}
        {over ? (
          <>
            <Notice tone={outcome === 'right' ? 'good' : outcome === 'shown' ? 'neutral' : 'bad'}>
              {outcome === 'right'
                ? 'Right. That is the line.'
                : missed
                  ? `You played ${missed}. The line goes ${card.moves[played]}.`
                  : 'This is the line, counted as missed.'}
            </Notice>
            {/* kept back until now: they usually say what the line is for */}
            {(card.title || card.note) && (
              <div className="flex flex-col gap-1">
                {card.title && <span className="text-base font-medium text-ink">{card.title}</span>}
                {card.note && <p className="text-base text-ink-2">{card.note}</p>}
              </div>
            )}
            {children(true)}
          </>
        ) : (
          <>
            {/* read off the board, so it keeps telling the truth as the line is played */}
            <p className="text-base text-ink-2">
              {playLabel(sideToMove(fenAt(tree, path)))}. Play the line from here, a move at a time.
            </p>
            <div className="flex items-center gap-2 flex-wrap">
              <Button kind="default" onClick={() => finish('shown')}>
                Show answer
              </Button>
              {children(false)}
            </div>
          </>
        )}
      </Panel>
    </div>
  )
}
