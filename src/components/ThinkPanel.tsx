import Panel from '@/components/Section'
import type { PhaseBucket } from '@/lib/clocks'
import { BY_CLOCK } from '@/lib/shape'
import type { StatBlock } from '@/lib/stats'

const GROUP = 'border-l border-zinc-800'

/** A count, swapping to its percentage while the row is hovered. */
function Tally({ count, pct, empty }: { count: number; pct: number; empty: boolean }) {
  if (empty) return <span className="text-zinc-600">–</span>

  return (
    <>
      <span className="group-hover:hidden">{count}</span>
      <span className="hidden group-hover:inline">{pct}%</span>
    </>
  )
}

function ResultBar({ stats }: { stats: StatBlock | undefined }) {
  if (!stats || stats.total === 0) {
    return <div className="h-1.5 w-20 rounded-full bg-zinc-800" />
  }

  return (
    <div
      className="flex h-1.5 w-20 rounded-full overflow-hidden bg-zinc-800"
      title={`${stats.wins}W ${stats.draws}D ${stats.losses}L`}
    >
      <div className="bg-emerald-500" style={{ width: `${stats.winPct}%` }} />
      <div className="bg-zinc-500" style={{ width: `${stats.drawPct}%` }} />
      <div className="bg-red-500" style={{ width: `${stats.lossPct}%` }} />
    </div>
  )
}

/** How many games, which is the filter for them, and how those games went. */
function ResultCells({
  stats,
  active,
  excluded,
  what,
  again,
  onPick,
}: {
  stats: StatBlock | undefined
  active: boolean
  /** Filtered the other way: these games are the ones left out. */
  excluded?: boolean
  /** "ended in Endgame", for the tooltip and the button's name. */
  what: string
  /** What a second press does. */
  again: string
  onPick: () => void
}) {
  const total = stats?.total ?? 0

  return (
    <>
      <td className={`px-3 py-3 text-right ${GROUP}`}>
        <button
          onClick={onPick}
          disabled={total === 0 && !active && !excluded}
          aria-pressed={active}
          aria-label={excluded ? `Without games ${what}` : `${total} games ${what}`}
          title={
            excluded
              ? 'Clear the filter'
              : active
                ? again
                : `Filter to the games ${what}`
          }
          className={`rounded px-2 py-0.5 transition-colors disabled:text-zinc-600 ${
            active
              ? 'bg-emerald-500/15 text-emerald-300'
              : excluded
                ? 'bg-rose-400/10 text-rose-200 line-through'
                : 'text-zinc-300 underline decoration-zinc-600 underline-offset-4 hover:text-white disabled:no-underline'
          }`}
        >
          {total}
        </button>
      </td>
      <td className="px-3 py-3 text-right text-emerald-400">
        <Tally count={stats?.wins ?? 0} pct={stats?.winPct ?? 0} empty={total === 0} />
      </td>
      <td className="px-3 py-3 text-right text-zinc-400">
        <Tally count={stats?.draws ?? 0} pct={stats?.drawPct ?? 0} empty={total === 0} />
      </td>
      <td className="px-3 py-3 text-right text-red-400">
        <Tally count={stats?.losses ?? 0} pct={stats?.lossPct ?? 0} empty={total === 0} />
      </td>
      <td className="px-3 py-3">
        <ResultBar stats={stats} />
      </td>
    </>
  )
}

/**
 * Results by the phase a game was decided in and the phase it ended in, scoped by the
 * active filters. Only analysed games can say where they were decided, which is why the
 * heading carries how many that is.
 */
export default function ThinkPanel({
  phases,
  decided,
  totalGames,
  endedIn,
  decidedIn,
  onPickEnded,
  onPickDecided,
}: {
  phases: PhaseBucket[]
  /** Results of the games each phase decided, by the phase's label, and the clock. */
  decided: Map<string, StatBlock>
  totalGames: number
  /** Label of the phase the games list is currently pinned to, if any. */
  endedIn: string | null
  /** Each a phase's label or `clock`, or the same after a `-` when left out. */
  decidedIn: string[]
  onPickEnded: (label: string) => void
  onPickDecided: (label: string) => void
}) {
  const read = [...decided.values()].reduce((sum, stats) => sum + stats.total, 0)

  const decidedCells = (label: string, what: string) => (
    <ResultCells
      stats={decided.get(label)}
      active={decidedIn.includes(label)}
      excluded={decidedIn.includes(`-${label}`)}
      what={what}
      again="Leave these games out instead"
      onPick={() => onPickDecided(label)}
    />
  )

  return (
    <Panel
      id="phases"
      title="Game phase analysis"
      meta={read < totalGames ? `${totalGames - read} not analysed, so not placed` : undefined}
    >
      {/* flush in the panel rather than a bordered box inside a bordered box */}
      <div className="-mx-5 overflow-x-auto">
        <table className="w-full text-sm min-w-[56rem] tabular-nums">
          <thead className="bg-zinc-900 text-zinc-500">
            <tr className="text-xs uppercase tracking-wide">
              <th className="px-5 pt-3 pb-1 text-left font-medium" rowSpan={2}>
                Phase
              </th>
              <th className={`px-3 pt-3 pb-1 text-right font-medium ${GROUP}`} rowSpan={2}>
                Reached
              </th>
              <th
                className={`px-3 pt-3 pb-1 text-center font-medium ${GROUP}`}
                colSpan={5}
                title="Where the game was won, lost or levelled for good"
              >
                Decided in this phase
              </th>
              <th className={`px-3 pt-3 pb-1 text-center font-medium ${GROUP}`} colSpan={5}>
                Ended in this phase
              </th>
            </tr>
            <tr className="text-xs text-zinc-600">
              {['decided', 'ended'].map(group => [
                <th key={group} className={`px-3 pb-2 text-right font-normal ${GROUP}`}>
                  games
                </th>,
                ...['won', 'drew', 'lost'].map(result => (
                  <th key={group + result} className="px-3 pb-2 text-right font-normal">
                    {result}
                  </th>
                )),
                <th key={group + 'bar'} className="px-3 pb-2" />,
              ])}
            </tr>
          </thead>

          <tbody className="divide-y divide-zinc-800 border-t border-zinc-800">
            {phases.map(phase => (
              <tr key={phase.label} className="group bg-zinc-900 hover:bg-zinc-800/60">
                <td className="px-5 py-3 whitespace-nowrap">
                  <div className="text-zinc-100">{phase.name}</div>
                  <div className="text-xs text-zinc-600 mt-0.5">moves {phase.label}</div>
                </td>

                <td className={`px-3 py-3 text-right whitespace-nowrap ${GROUP}`}>
                  <span className="text-zinc-300">{phase.gamesReaching}</span>
                  <span className="text-zinc-600 text-xs"> {phase.reachShare}%</span>
                </td>

                {decidedCells(phase.label, `decided in ${phase.name}`)}
                <ResultCells
                  stats={phase.stats}
                  active={endedIn === phase.label}
                  what={`ended in ${phase.name}`}
                  again="Clear the filter"
                  onPick={() => onPickEnded(phase.label)}
                />
              </tr>
            ))}
            <tr className="group bg-zinc-900 hover:bg-zinc-800/60">
              <td className="px-5 py-3 whitespace-nowrap">
                <div className="text-zinc-100">Decided by clock</div>
                <div className="text-xs text-zinc-600 mt-0.5">time changed the result</div>
              </td>
              <td className={GROUP} />
              {decidedCells(BY_CLOCK, 'decided by the clock')}
              <td className={GROUP} colSpan={5} />
            </tr>
          </tbody>
        </table>
      </div>
    </Panel>
  )
}
