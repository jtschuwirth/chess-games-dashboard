'use client'

import { useMemo, useState } from 'react'
import Panel from '@/components/Section'
import { Delta, Meter, ResultBar, Stat, StatRow } from '@/components/ui/Figures'
import Info from '@/components/ui/Info'
import Segmented from '@/components/ui/Segmented'
import { MIN_TREND_WINDOW, accuracyTrend, faultRate, isComparable, mistakesByThinkTime, thinkWords } from '@/lib/accuracy'
import { OPENING_MOVES, computeClockStats, computePhases, formatClock, formatDuration, gamePhases, phaseRange } from '@/lib/clocks'
import type { Filters } from '@/lib/dashboard-filters'
import { faultsByPhase } from '@/lib/mistakes'
import { ARCS, ARC_LABEL, BY_CLOCK, GAME_NAMES, TEXTURES, TEXTURE_LABEL, cycleDecider, decidedByPhase, tellingOf } from '@/lib/shape'
import type { GameRecord } from '@/types/chess'

/** Where in the game things happen: the clock, the phases, the thinking and the shape. */
export default function PhasesView({
  games,
  filters,
  patch,
}: {
  games: GameRecord[]
  filters: Filters
  patch: (changes: Partial<Filters>) => void
}) {
  const clock = useMemo(() => computeClockStats(games), [games])
  const lost = games.filter(game => game.result === 'loss').length
  const untimed = games.length - clock.games

  return (
    <>
      <StatRow>
        <Stat value={`${clock.timeouts} of ${lost}`} label="losses on time" />
        <Stat value={clock.medianTimeLeft === null ? '–' : formatClock(clock.medianTimeLeft)} label="left at the end, median" />
        <Stat
          value={
            clock.medianPerMove === null
              ? '–'
              : clock.medianPerMove < 60
                ? `${Math.round(clock.medianPerMove * 10) / 10}s`
                : formatDuration(clock.medianPerMove)
          }
          label="per move, median"
          title={untimed > 0 ? `${untimed} of these games have no move times` : undefined}
        />
        <Stat
          value={clock.medianOpeningShare === null ? '–' : `${clock.medianOpeningShare}%`}
          label={`of your time on moves 1 to ${OPENING_MOVES}`}
        />
      </StatRow>
      <PhaseTable games={games} filters={filters} patch={patch} />
      <div className="grid gap-4 min-[1100px]:grid-cols-2">
        <ThinkTime games={games} />
        <ShapeTable games={games} active={filters.shape} onPick={shape => patch({ shape })} />
      </div>
      <Accuracy games={games} />
    </>
  )
}

function PhaseTable({
  games,
  filters,
  patch,
}: {
  games: GameRecord[]
  filters: Filters
  patch: (changes: Partial<Filters>) => void
}) {
  const [by, setBy] = useState<'decided' | 'ended'>(filters.endedIn && filters.decidedIn.length === 0 ? 'ended' : 'decided')
  const phases = useMemo(() => computePhases(games), [games])
  const decided = useMemo(() => decidedByPhase(games), [games])
  const faults = useMemo(() => faultsByPhase(games), [games])
  const ranges = gamePhases()

  const placed = [...decided.values()].reduce((sum, stats) => sum + stats.total, 0)
  const rate = (label: string) => {
    const found = faults.get(label)
    return found && found.moves > 0 ? (100 * found.marked) / found.moves : null
  }
  const worst = Math.max(1, ...phases.map(phase => rate(phase.label) ?? 0))
  const rows = phases.map((phase, index) => ({
    label: phase.label,
    name: phase.name,
    sub: phaseRange(ranges[index], true),
    reached: phase.gamesReaching as number | null,
    stats: by === 'decided' ? decided.get(phase.label) : phase.stats,
    rate: rate(phase.label),
    clock: phase.medianPerMove === null ? null : phase.clockShare,
  }))
  if (by === 'decided') {
    rows.push({
      label: BY_CLOCK,
      name: 'Decided by clock',
      sub: 'Time changed the result',
      reached: null,
      stats: decided.get(BY_CLOCK),
      rate: null,
      clock: null,
    })
  }

  return (
    <Panel
      flush
      title="Results by phase"
      meta={by === 'decided' && placed < games.length ? `${games.length - placed} not analysed, so not placed` : undefined}
      actions={
        <Segmented
          label="Group games by"
          value={by}
          onChange={setBy}
          options={[
            { value: 'decided', label: 'Decided in', title: 'Where the game was won, lost or levelled for good' },
            { value: 'ended', label: 'Ended in' },
          ]}
        />
      }
    >
      <table className="tbl">
        <thead>
          <tr>
            <th className="nav:w-[23%]">Phase</th>
            <th className="r hide-m">Reached</th>
            <th className="r">{by === 'decided' ? 'Decided' : 'Ended'}</th>
            <th className="hide-m w-[18%]">Result</th>
            <th className="r">Score</th>
            <th className="r">Moves marked</th>
            <th className="r hide-m">Clock used</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(row => {
            const total = row.stats?.total ?? 0
            const on = by === 'decided' ? filters.decidedIn.includes(row.label) : filters.endedIn === row.label
            const without = by === 'decided' && filters.decidedIn.includes(`-${row.label}`)
            const pick = () =>
              by === 'decided'
                ? patch({ decidedIn: cycleDecider(filters.decidedIn, row.label) })
                : patch({ endedIn: on ? null : row.label })
            return (
              <tr key={row.label} className={on ? 'on' : ''}>
                <th scope="row">
                  {row.name}
                  <span className="block text-xs font-normal text-ink-3">{row.sub}</span>
                </th>
                <td className="r hide-m">{row.reached}</td>
                <td className="r">
                  {total === 0 && !on && !without ? (
                    <span className="text-ink-3">0</span>
                  ) : (
                    <button
                      type="button"
                      onClick={pick}
                      aria-pressed={on || without}
                      title={
                        without
                          ? 'Left out. Press to clear'
                          : on
                            ? by === 'decided'
                              ? 'Press again to leave these games out instead'
                              : 'Press to clear'
                            : 'Show only these games'
                      }
                      className={`px-1 -mx-1 min-h-7 underline underline-offset-3 decoration-line-strong hover:decoration-ink ${
                        without ? 'text-loss' : on ? 'text-you' : 'text-ink'
                      }`}
                    >
                      {without ? 'Left out' : total}
                    </button>
                  )}
                </td>
                <td className="hide-m">
                  {total > 0 && row.stats ? (
                    <ResultBar wins={row.stats.wins} draws={row.stats.draws} losses={row.stats.losses} />
                  ) : (
                    <span className="text-ink-3">No games</span>
                  )}
                </td>
                <td className="r font-semibold text-ink">{total > 0 && `${row.stats?.score}%`}</td>
                <td className="r">
                  {row.rate !== null && (
                    <span className="flex items-center justify-end gap-2">
                      <span className="w-[70px] max-nav:hidden">
                        <Meter share={row.rate / worst} tone="mistake" />
                      </span>
                      <span className="w-10 font-semibold text-ink">{row.rate.toFixed(1)}%</span>
                    </span>
                  )}
                </td>
                <td className="r hide-m">{row.clock !== null && `${row.clock}%`}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </Panel>
  )
}

function ThinkTime({ games }: { games: GameRecord[] }) {
  const buckets = useMemo(() => mistakesByThinkTime(games).filter(bucket => bucket.moves > 0), [games])
  const worst = Math.max(1, ...buckets.map(bucket => faultRate(bucket) ?? 0))
  return (
    <Panel
      title={
        <>
          Mistakes by time spent
          <Info label="How to read this">
            The share of the moves in each band that were marked, so the bands do not add up to 100%. Hard positions take
            longer and go wrong more often, so a slow band reading worse is not all the clock&apos;s doing.
          </Info>
        </>
      }
    >
      {buckets.length === 0 ? (
        <p className="text-sm text-ink-3">None of these games have both move times and an analysis.</p>
      ) : (
        <div className="flex flex-col gap-3">
          {buckets.map(bucket => {
            const rate = faultRate(bucket) ?? 0
            return (
              <div key={bucket.label} className="flex items-center gap-3 text-sm">
                <span className="w-[78px] shrink-0 whitespace-nowrap">{thinkWords(bucket.label)}</span>
                <span className="flex-1 h-2.5 rounded-[2px] bg-raised overflow-hidden">
                  <span className="block h-full bg-mistake" style={{ width: `${(100 * rate) / worst}%` }} />
                </span>
                <span className="w-[46px] text-right font-semibold text-ink">{rate.toFixed(1)}%</span>
                <span className="w-[72px] text-right text-xs text-ink-3 whitespace-nowrap">{bucket.moves} moves</span>
              </div>
            )
          })}
        </div>
      )}
    </Panel>
  )
}

function ShapeTable({
  games,
  active,
  onPick,
}: {
  games: GameRecord[]
  active: string | null
  onPick: (shape: string | null) => void
}) {
  const { grid, total } = useMemo(() => {
    const grid = new Map<string, number>()
    let total = 0
    for (const game of games) {
      const telling = game.analysis && isComparable(game) ? tellingOf(game) : null
      if (!telling) continue
      total++
      const key = `${telling.arc}|${telling.texture}`
      grid.set(key, (grid.get(key) ?? 0) + 1)
    }
    return { grid, total }
  }, [games])

  return (
    <Panel flush title="How the games went" meta={total < games.length ? `${total} of ${games.length} analysed` : undefined}>
      <table className="tbl">
        <thead>
          <tr>
            <th className="w-[30%]">Your lead</th>
            {TEXTURES.map(texture => (
              <th key={texture} className="r">
                <span className="inline-block first-letter:uppercase">{TEXTURE_LABEL[texture]}</span>
              </th>
            ))}
            <th className="r">All</th>
          </tr>
        </thead>
        <tbody>
          {ARCS.map(arc => {
            const cells = TEXTURES.map(texture => grid.get(`${arc}|${texture}`) ?? 0)
            const all = cells.reduce((sum, count) => sum + count, 0)
            const on = active === `arc:${arc}`
            return (
              <tr key={arc} className={on ? 'on' : ''}>
                <th scope="row">
                  <button
                    type="button"
                    aria-pressed={on}
                    disabled={all === 0 && !on}
                    onClick={() => onPick(on ? null : `arc:${arc}`)}
                    className="inline-block first-letter:uppercase enabled:hover:underline disabled:text-ink-3"
                  >
                    {ARC_LABEL[arc]}
                  </button>
                </th>
                {cells.map((count, i) => (
                  <td key={TEXTURES[i]} className={`r ${count === 0 ? 'text-ink-3' : ''}`} title={GAME_NAMES[arc][TEXTURES[i]]}>
                    {count}
                  </td>
                ))}
                <td className="r font-semibold text-ink">{all}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </Panel>
  )
}

/** Centipawn loss a move, game by game, lower being better. */
function Accuracy({ games }: { games: GameRecord[] }) {
  const trend = useMemo(() => accuracyTrend(games), [games])
  if (trend.points.length === 0) return null
  const average = trend.points.reduce((sum, point) => sum + point.acpl, 0) / trend.points.length
  const change = trend.recent !== null && trend.previous !== null ? Math.round(trend.recent - trend.previous) : null
  const top = Math.max(1, ...trend.points.map(point => point.acpl))
  const line = trend.points
    .map(
      (point, i) =>
        `${i === 0 ? 'M' : 'L'}${((100 * i) / Math.max(1, trend.points.length - 1)).toFixed(2)},${(100 - (95 * point.acpl) / top).toFixed(2)}`,
    )
    .join(' ')

  return (
    <Panel
      title={
        <>
          What each move gives away
          <Info label="How this is measured">
            Average centipawn loss a move, where 100 is a pawn and lower is better. Over {trend.points.length} analysed games.
            {change === null && ` A comparison needs ${MIN_TREND_WINDOW * 2}.`}
          </Info>
        </>
      }
    >
      <div className="flex items-baseline gap-2.5 flex-wrap">
        <span className="text-2xl font-semibold text-ink">{(trend.recent ?? average).toFixed(0)}</span>
        {change !== null && (
          <span className={change < 0 ? 'text-win' : change > 0 ? 'text-loss' : 'text-ink-3'}>
            <Delta value={change} className="font-semibold text-inherit!" />
          </span>
        )}
        <span className="text-sm text-ink-3">
          {trend.window > 0
            ? `centipawns a move over your last ${trend.window} games, against the ${trend.window} before`
            : 'centipawns a move'}
        </span>
      </div>
      {trend.points.length > 1 && (
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="w-full h-20"
          role="img"
          aria-label={`Centipawn loss across ${trend.points.length} analysed games, oldest first`}
        >
          <path d={line} fill="none" className="stroke-ink-2" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
        </svg>
      )}
    </Panel>
  )
}
