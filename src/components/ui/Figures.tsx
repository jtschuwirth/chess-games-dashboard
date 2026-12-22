import type { GameResult } from '@/types/chess'

const RESULT = {
  win: { letter: 'W', word: 'Won', look: 'bg-fill-win-soft text-win' },
  draw: { letter: 'D', word: 'Drawn', look: 'bg-raised text-ink-2' },
  loss: { letter: 'L', word: 'Lost', look: 'bg-fill-loss-soft text-loss' },
}

/** W, D or L in a square. */
export function Result({ result }: { result: GameResult }) {
  const { letter, word, look } = RESULT[result]
  return (
    <span
      title={word}
      aria-label={word}
      role="img"
      className={`inline-flex items-center justify-center w-6 h-6 rounded-tag text-sm font-semibold shrink-0 ${look}`}
    >
      {letter}
    </span>
  )
}

/** A gain or a loss, with its sign and its colour. */
export function Delta({ value, className = '' }: { value: number; className?: string }) {
  const tone = value > 0 ? 'text-win' : value < 0 ? 'text-loss' : 'text-ink-3'
  return (
    <span className={`${tone} ${className}`}>
      {value > 0 ? '+' : value < 0 ? '−' : ''}
      {Math.abs(value)}
    </span>
  )
}

/** Won, drawn and lost as one bar. */
export function ResultBar({
  wins,
  draws,
  losses,
  large = false,
}: {
  wins: number
  draws: number
  losses: number
  large?: boolean
}) {
  const total = wins + draws + losses
  return (
    <span
      role="img"
      aria-label={`${wins} won, ${draws} drawn, ${losses} lost`}
      className={`flex gap-px rounded-[2px] overflow-hidden bg-raised min-w-[60px] ${large ? 'h-3.5' : 'h-2'}`}
    >
      {total > 0 && (
        <>
          <span className="bg-fill-win" style={{ width: `${(100 * wins) / total}%` }} />
          <span className="bg-fill-draw" style={{ width: `${(100 * draws) / total}%` }} />
          <span className="bg-fill-loss" style={{ width: `${(100 * losses) / total}%` }} />
        </>
      )}
    </span>
  )
}

const METER = { neutral: 'bg-ink-2', you: 'bg-you', mistake: 'bg-mistake', win: 'bg-fill-win' }

/** How much of something, from 0 to 1. */
export function Meter({ share, tone = 'neutral' }: { share: number; tone?: keyof typeof METER }) {
  return (
    <span className="block w-full h-1.5 rounded-[2px] bg-raised overflow-hidden">
      <span
        className={`block h-full ${METER[tone]}`}
        style={{ width: `${Math.min(100, Math.max(0, share * 100))}%` }}
      />
    </span>
  )
}

/** How far through: a bar and the count, at the end of a list row. The bar goes on a phone. */
export function Progress({ done, total }: { done: number; total: number }) {
  return (
    <span className="flex items-center gap-3 shrink-0">
      <span className="w-[106px] max-nav:hidden">
        <Meter share={total === 0 ? 0 : done / total} tone="win" />
      </span>
      <span className="nav:min-w-[92px] text-right text-sm whitespace-nowrap">
        <span className="font-semibold text-ink">{done}</span> of {total}
      </span>
    </span>
  )
}

/** Gain to the right of a centre line, loss to the left; `share` runs from -1 to 1. */
export function DivergingBar({ share }: { share: number }) {
  const width = `${Math.min(50, Math.abs(share) * 50)}%`
  return (
    <span className="relative block h-2 min-w-[90px]">
      <span className="absolute left-1/2 -top-[7px] -bottom-[7px] w-px bg-line-strong" />
      <span
        className={`absolute inset-y-0 rounded-[1px] ${share >= 0 ? 'left-1/2 bg-fill-win' : 'right-1/2 bg-fill-loss'}`}
        style={{ width }}
      />
    </span>
  )
}

/** A value above its label. */
export function Stat({ value, label, title }: { value: React.ReactNode; label: React.ReactNode; title?: string }) {
  return (
    <div title={title} className="min-w-0">
      <div className="text-lg font-semibold text-ink">{value}</div>
      <div className="text-sm text-ink-3">{label}</div>
    </div>
  )
}

/** Stats side by side in one card, divided by hairlines. */
export function StatRow({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-surface border border-line rounded-card px-4 nav:px-0 py-5 grid grid-cols-2 gap-y-4 nav:grid-cols-none nav:grid-flow-col nav:auto-cols-fr nav:*:px-5 nav:*:border-l nav:*:border-line nav:*:first:border-l-0">
      {children}
    </div>
  )
}
