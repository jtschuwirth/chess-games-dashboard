import ColorDot from '@/components/ColorDot'
import { formatTimeControl } from '@/lib/clocks'
import type { GameResult, PracticeGame } from '@/types/chess'

export const TRY_RESULT: Record<GameResult, { label: string; ink: string }> = {
  win: { label: 'won', ink: 'text-emerald-400' },
  draw: { label: 'drew', ink: 'text-zinc-300' },
  loss: { label: 'lost', ink: 'text-red-400' },
}

/** Your tries at one position against Maia, newest first: who, at what clock, and how it went. */
export default function TryList({ tries }: { tries: PracticeGame[] }) {
  return (
    <ul className="flex flex-col gap-1 text-xs text-zinc-400 max-h-32 overflow-y-auto">
      {tries.map(one => (
        <li key={one.at} className="flex items-center gap-2">
          <span className={`w-9 font-medium ${TRY_RESULT[one.result].ink}`}>{TRY_RESULT[one.result].label}</span>
          <ColorDot color={one.color} />
          <span>
            Maia {one.level} · {one.control ? formatTimeControl(one.control) : 'no clock'}
          </span>
          <span className="text-zinc-600 ml-auto">
            {one.ending}
            {one.tookBack && ' · with take backs'}
          </span>
        </li>
      ))}
    </ul>
  )
}
