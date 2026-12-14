import Panel from '@/components/Section'
import type { PhaseBucket } from '@/lib/clocks'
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
  what,
  onPick,
}: {
  stats: StatBlock | undefined
  active: boolean
  /** "ended in Endgame", for the tooltip and the button's name. */
  what: string
  onPick: () => void
}) {
  const total = stats?.total ?? 0

  return (
    <>
      <td className={`px-3 py-3 text-right ${GROUP}`}>
        <button
          onClick={onPick}
          disabled={total === 0 && !active}
          aria-pressed={active}
          aria-label={`${total} games ${what}`}
          title={active ? 'Clear the filter' : `Filter to the games ${what}`}
          className={`rounded px-2 py-0.5 transition-colors disabled:text-zinc-600 ${
            active
              ? 'bg-emerald-500/15 text-emerald-300'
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
  /** Results of the games each phase decided, by the phase's label. */
  decided: Map<string, StatBlock>
  totalGames: number
  /** Labels of the phases the games list is currently pinned to, if any. */
  endedIn: string | null
  decidedIn: string | null
  onPickEnded: (label: string) => void
  onPickDecided: (label: string) => void
}) {
  const read = [...decided.values()].reduce((sum, stats) => sum + stats.total, 0)

  return (
    <Panel
      id="phases"
      title="Game phase analysis"
      meta={`${read} of ${totalGames} games analysed`}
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

                <ResultCells
                  stats={decided.get(phase.label)}
                  active={decidedIn === phase.label}
                  what={`decided in ${phase.name}`}
                  onPick={() => onPickDecided(phase.label)}
                />
                <ResultCells
                  stats={phase.stats}
                  active={endedIn === phase.label}
                  what={`ended in ${phase.name}`}
                  onPick={() => onPickEnded(phase.label)}
                />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  )
}
