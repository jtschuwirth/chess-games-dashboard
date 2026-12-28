import Tag from '@/components/ui/Tag'
import { gameWritten, trainableMistakes } from '@/lib/review'
import { tagName } from '@/lib/tags'
import type { GameRecord } from '@/types/chess'

/** How much is written about a game: blue once a move is written up, its moves and tags on hover. */
export default function GameWrittenTag({ game }: { game: GameRecord }) {
  const written = gameWritten(game)
  if (!written) return null
  const tags = [...new Set(trainableMistakes(game.review).flatMap(mistake => mistake.tags.map(id => tagName(id))))]
  return (
    <Tag
      tone={written.full ? 'you' : 'neutral'}
      icon={written.full ? 'check' : undefined}
      title={`Reviewed: ${[written.detail, tags.join(', ')].filter(Boolean).join('. ')}`}
    >
      {written.label}
    </Tag>
  )
}
