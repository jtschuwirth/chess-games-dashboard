import Link from 'next/link'
import AnalyseButton, { placeOf, useAnalysisQueue } from '@/components/AnalyseButton'
import Button from '@/components/Button'
import ColorDot from '@/components/ColorDot'
import GameWrittenTag from '@/components/GameWrittenTag'
import OpeningRoute from '@/components/OpeningRoute'
import { Delta, Result } from '@/components/ui/Figures'
import Tag from '@/components/ui/Tag'
import { isStale } from '@/lib/analysis'
import { formatTimeControl, userMoveCount } from '@/lib/clocks'
import { formatDate } from '@/lib/days'
import type { RouteStep } from '@/lib/opening'
import type { RatingChange } from '@/lib/rating-change'
import { readingLine, type BookReading } from '@/lib/repertoire'
import { hasReview } from '@/lib/review'
import { tellingOf } from '@/lib/shape'
import { endingWord } from '@/lib/termination'
import { SOURCE_LABEL, type GameRecord } from '@/types/chess'

/** How it ended, when, and the clock it was played at: `rapid 15+10, resigned, move 41`. */
export function gameLine(game: GameRecord): string {
  const control = game.timeControl ? formatTimeControl(game.timeControl) : ''
  return [
    [game.source === 'upload' && 'OTB', game.timeClass, control].filter(Boolean).join(' '),
    game.ratingList && `${game.ratingList} rated`,
    endingWord(game),
    `move ${userMoveCount(game)}`,
  ]
    .filter(Boolean)
    .join(', ')
}

export function RatingDelta({ change }: { change?: RatingChange }) {
  if (!change) return null
  const origin = {
    derived: 'Worked out from the game before it in the same pool',
    entered: 'The change you entered',
    reported: 'As the site reported it',
  }[change.origin]
  return (
    <span title={origin}>
      <Delta value={Math.round(change.delta * 100) / 100} />
    </span>
  )
}

export function MarkCount({ mark, count }: { mark: '??' | '?'; count: number }) {
  if (count === 0) return <span className="text-ink-3">0</span>
  return (
    <span className="text-ink-2 whitespace-nowrap">
      <span className={`font-semibold ${mark === '??' ? 'text-blunder' : 'text-mistake'}`}>{mark}</span> {count}
    </span>
  )
}

/** Where a game stands: waiting for the engine, waiting for you, or done. */
export function ReviewCell({ userId, game, href }: { userId: string; game: GameRecord; href: string }) {
  const place = placeOf(useAnalysisQueue(), game.id)
  if (hasReview(game)) return <GameWrittenTag game={game} />
  if (!game.analysis || place.kind !== 'idle') return <AnalyseButton userId={userId} game={game} />
  if (isStale(game)) {
    return (
      <Tag tone="warn" title={`Analysed at depth ${game.analysis.depth} by an older build, so it is left out of the figures`}>
        Old analysis
      </Tag>
    )
  }
  return (
    <Button kind="default" href={href}>
      Review
    </Button>
  )
}

/** Games as a table, the same one wherever games are listed. */
export default function GameTable({
  userId,
  games,
  routeOf,
  changes,
  hrefFor,
  readings,
}: {
  userId: string
  games: GameRecord[]
  /** How a game reached the saved lines it reached. */
  routeOf: (game: GameRecord) => RouteStep[]
  changes: Map<string, RatingChange>
  hrefFor: (game: GameRecord) => string
  /** How each game went against the repertoire, where it entered it. */
  readings?: Map<string, BookReading>
}) {
  return (
    <table className="tbl">
      <thead>
        <tr>
          <th className="nav:w-[22%]">Opponent</th>
          <th className="c hide-m w-[5%]">Side</th>
          <th className="hide-m w-[36%]">Opening and how it went</th>
          <th className="r w-[8%]">Rating</th>
          <th className="r hide-m w-[8%]">Blunders</th>
          <th className="r hide-m w-[8%]">Mistakes</th>
          <th className="w-[10%]">Review</th>
          <th className="r hide-m w-[8%]">Played</th>
        </tr>
      </thead>
      <tbody>
        {games.map(game => {
          const route = routeOf(game)
          const telling = tellingOf(game)
          const reading = readings?.get(game.id)
          const book = reading && (
            <span className={`block text-xs font-normal ${reading.exit === 'you' ? 'text-mistake' : 'text-ink-3'}`}>
              {readingLine(reading, game)}
            </span>
          )
          const opening = route.length > 0 ? <OpeningRoute steps={route} dot={false} className="" /> : game.openingName
          return (
            <tr key={game.id}>
              <th scope="row">
                <span className="flex items-center gap-3">
                  <Result result={game.result} />
                  <span className="min-w-0">
                    <Link href={hrefFor(game)} className="font-semibold hover:underline [overflow-wrap:anywhere]">
                      {game.opponent}
                    </Link>{' '}
                    <span className="font-normal text-ink-3">{game.opponentRating}</span>
                    <span className="block text-xs font-normal text-ink-3">
                      <span className="max-nav:hidden">{gameLine(game)}</span>
                      <span className="nav:hidden">
                        {[route.at(-1)?.name ?? game.openingName, telling?.name ?? endingWord(game), formatDate(game.playedAt)]
                          .filter(Boolean)
                          .join(', ')}
                        {book}
                      </span>
                    </span>
                  </span>
                </span>
              </th>
              <td className="c hide-m">
                <ColorDot color={game.color} size="w-[11px] h-[11px]" />
              </td>
              <td className="hide-m">
                <span
                  className="text-ink"
                  title={route.length === 0 && game.openingName ? `Not in a saved opening. Name from ${SOURCE_LABEL[game.source]}` : undefined}
                >
                  {opening}
                </span>
                {telling && <span className="block text-xs text-ink-3">{telling.name}</span>}
                {book}
              </td>
              <td className="r">
                <RatingDelta change={changes.get(game.id)} />
              </td>
              <td className="r hide-m">{game.analysis && <MarkCount mark="??" count={game.analysis.blunders} />}</td>
              <td className="r hide-m">{game.analysis && <MarkCount mark="?" count={game.analysis.mistakes} />}</td>
              <td>
                <ReviewCell userId={userId} game={game} href={hrefFor(game)} />
              </td>
              <td className="r hide-m text-ink-3 whitespace-nowrap">{formatDate(game.playedAt)}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
