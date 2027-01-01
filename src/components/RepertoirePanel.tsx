import Button from '@/components/Button'
import Panel from '@/components/Section'
import Tag from '@/components/ui/Tag'
import { formatMoves } from '@/lib/opening'
import { keysAlong, repertoireHref, savedLine, type Book, type BookReading } from '@/lib/repertoire'
import { formatEval, isFault, markBadge } from '@/lib/review'
import type { GameRecord } from '@/types/chess'

/**
 * How one game went against the repertoire. Leaving it and the engine marking the move are
 * two findings, each said on its own: a good move can be unprepared and a prepared one bad.
 */
export default function RepertoirePanel({
  game,
  book,
  reading: { moves, exit, ply, prepared },
  onShow,
}: {
  game: GameRecord
  book: Book
  reading: BookReading
  /** Puts the board on the position where it was left. */
  onShow: () => void
}) {
  const at = (index: number) => formatMoves([game.moves[index]], index)
  const plans = prepared.map(san => formatMoves([san], ply)).join(' or ')
  const left = exit === 'you' ? game.analysis?.moves.find(move => move.ply === ply) : undefined
  const keys = keysAlong(game.moves.slice(0, ply))
  const marked = (game.analysis?.moves ?? []).filter(
    move => move.ply < ply && isFault(move.tag) && book[keys[move.ply]]?.moves[move.san],
  )

  return (
    <Panel
      title="Repertoire"
      meta={`${moves} book move${moves === 1 ? '' : 's'}`}
      actions={exit === 'you' ? <Tag tone="warn">You left it</Tag> : <Tag>{exit === 'them' ? 'They left it' : 'Followed to the end'}</Tag>}
    >
      <div className="flex flex-col gap-1.5 text-sm">
        <p className="text-ink">
          {exit === 'you'
            ? `You played ${at(ply)}. You had prepared ${plans}.`
            : exit === 'them'
              ? `They played ${at(ply)}, and you have no answer to it. You had prepared for ${plans}.`
              : exit === 'ended'
                ? `Your line ends after ${at(ply - 1)}.`
                : 'The game was over before your line was.'}
        </p>
        {exit === 'you' && (
          <p>
            {!left
              ? 'Analyse the game to see what the engine makes of that move.'
              : isFault(left.tag)
                ? `The engine marks it a ${markBadge(left.tag)?.label.toLowerCase() ?? 'mistake'}: ${formatEval(left.cpBefore, game.color)} to ${formatEval(left.cpAfter, game.color)}.`
                : `The engine has nothing against it: ${formatEval(left.cpBefore, game.color)} to ${formatEval(left.cpAfter, game.color)}.`}
          </p>
        )}
        {marked.length > 0 && (
          <p className="text-mistake">
            The engine marks {marked.map(move => at(move.ply)).join(' and ')}, which you have prepared. The line may need another look.
          </p>
        )}
      </div>
      <div className="flex gap-2 flex-wrap">
        {exit !== 'whole' && (
          <Button kind="default" size="sm" onClick={onShow}>
            Show on the board
          </Button>
        )}
        <Button
          kind="default"
          size="sm"
          // their move goes with it, so the answer to it is the next thing to play
          href={repertoireHref(game.color, [
            ...savedLine(book, game.moves.slice(0, ply)),
            ...(exit === 'them' ? [game.moves[ply]] : []),
          ])}
        >
          Open in your repertoire
        </Button>
      </div>
    </Panel>
  )
}
