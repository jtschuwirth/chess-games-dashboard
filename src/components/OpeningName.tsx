import OpeningRoute from '@/components/OpeningRoute'
import type { OpeningLine } from '@/types/chess'

/** Saved openings as one name, each inside the one before it. */
export default function OpeningName({
  openings,
  className = '',
  dot = true,
}: {
  openings: OpeningLine[]
  className?: string
  /** Off where the side is already said beside it. */
  dot?: boolean
}) {
  if (openings.length === 0) return <span className={className}>Not in a saved opening</span>
  return (
    <OpeningRoute
      steps={openings.map(({ name, color }) => ({ name, color, transposed: false, under: false }))}
      className={className}
      dot={dot}
    />
  )
}
