import Link from 'next/link'
import { MarkCount, RatingDelta, ReviewCell, gameLine } from '@/components/GameTable'
import ColorDot from '@/components/ColorDot'
import OpeningRoute from '@/components/OpeningRoute'
import { Result } from '@/components/ui/Figures'
import type { RouteStep } from '@/lib/opening'
import type { RatingChange } from '@/lib/rating-change'
import type { GameRecord } from '@/types/chess'

/** One game in a list that is about something else: a plan's day, a study's section. */
export default function GameRow({
  userId,
  game,
  route,
  href,
  change,
}: {
  userId: string
  game: GameRecord
  route: RouteStep[]
  href: string
  change?: RatingChange
}) {
  return (
    <div className="flex items-center gap-3 flex-wrap px-4 nav:px-5 py-3 border-t border-line first:border-t-0">
      <Result result={game.result} />
      <div className="flex-1 min-w-0">
        <div className="text-sm truncate">
          <ColorDot color={game.color} className="mr-1.5 -mt-px" />
          <Link href={href} className="font-semibold text-ink hover:underline">
            {game.opponent}
          </Link>{' '}
          <span className="text-ink-3">{game.opponentRating}</span>
        </div>
        <div className="text-xs text-ink-3 truncate">
          {route.length > 0 ? <OpeningRoute steps={route} dot={false} className="text-ink-2" /> : game.openingName}
          {(route.length > 0 || game.openingName) && ', '}
          {gameLine(game)}
        </div>
      </div>
      <div className="flex items-center gap-3 text-sm shrink-0">
        <RatingDelta change={change} />
        {game.analysis && game.analysis.blunders > 0 && <MarkCount mark="??" count={game.analysis.blunders} />}
        {game.analysis && game.analysis.mistakes > 0 && <MarkCount mark="?" count={game.analysis.mistakes} />}
        <ReviewCell userId={userId} game={game} href={href} />
      </div>
    </div>
  )
}
