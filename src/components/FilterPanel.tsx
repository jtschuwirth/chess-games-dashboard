'use client'

import Link from 'next/link'
import Chip from '@/components/Chip'
import Panel, { useFolded } from '@/components/Section'
import { controlsByClass, gamePhases, toggleClass, type ControlOption } from '@/lib/clocks'
import {
  ALL_OPENINGS,
  DEFAULT_FILTERS,
  UNCLASSIFIED_OPENING,
  type Filters,
} from '@/lib/dashboard-filters'
import { SINCE_OPTIONS } from '@/lib/game-filters'
import { openingLabel } from '@/lib/opening'
import { ARC_LABEL, gameNames } from '@/lib/shape'
import { tagName } from '@/lib/tags'
import {
  COLOR_LABEL,
  SOURCE_LABEL,
  type Color,
  type GameRecord,
  type OpeningLine,
  type Source,
} from '@/types/chess'
import type { OpeningNode } from '@/lib/opening'

/** Toggling one value in an array of them, which is every multi-select row here. */
function toggle<T>(values: T[], value: T): T[] {
  return values.includes(value) ? values.filter(item => item !== value) : [...values, value]
}

const SHAPE_OPTIONS = gameNames()

/*
  `any` rather than `both`, because there are three of them. The word was right when a
  game came from one of two sites and stopped being right the day a pasted PGN became an
  ordinary game — and `any` is what the Review row has always called the same state, so
  this is the panel agreeing with itself rather than a new word. The stored value is
  still `both`: it is in the query string of every link already written, and what a chip
  is called is not what it is.
*/
const SOURCE_OPTIONS: { value: Source | 'both'; label: string }[] = [
  { value: 'both', label: 'any' },
  { value: 'chesscom', label: SOURCE_LABEL.chesscom },
  { value: 'lichess', label: SOURCE_LABEL.lichess },
  { value: 'upload', label: SOURCE_LABEL.upload },
]

const REVIEW_OPTIONS: { value: Filters['reviewed']; label: string; title: string }[] = [
  { value: null, label: 'any', title: 'Reviewed or not' },
  { value: 'yes', label: 'reviewed', title: 'Games you have taken apart' },
  { value: 'no', label: 'not reviewed', title: 'Games still waiting' },
]

const ARRIVAL_OPTIONS: { value: 'played' | 'transposed'; label: string }[] = [
  { value: 'played', label: 'played into' },
  { value: 'transposed', label: 'transposed in' },
]

const COLOR_OPTIONS: { value: Color | 'both'; label: string }[] = [
  { value: 'both', label: 'any' },
  { value: 'white', label: COLOR_LABEL.white },
  { value: 'black', label: COLOR_LABEL.black },
]

function FilterLabel({ children, title }: { children: React.ReactNode; title?: string }) {
  return (
    <span
      title={title}
      className="text-xs uppercase tracking-wide text-zinc-500 sm:pt-1.5 sm:text-right"
    >
      {children}
    </span>
  )
}

/**
 * One row of the filter: its name on the left, its control on the right.
 *
 * Exported because the rows a page adds have to be rows of the *same* grid, not a second
 * stack underneath it. They were their own `flex flex-col` with their own labels, which
 * is how a panel of ten tidy rows came to end in seven that lined up with nothing — the
 * complaint was that it read as a pile of buttons, and that is why.
 */
export function FilterRow({
  label,
  title,
  children,
}: {
  label: string
  /** What the row means, where the name cannot say it. */
  title?: string
  children: React.ReactNode
}) {
  return (
    <>
      <FilterLabel title={title}>{label}</FilterLabel>
      <div className="flex gap-1.5 flex-wrap items-center min-w-0">{children}</div>
    </>
  )
}

/**
 * A heading over a run of rows, spanning both columns.
 *
 * Seventeen rows is a wall whatever you do to them; two groups of eight with a name over
 * each is a thing you can look through. The split is real rather than decorative: the
 * first group narrows which **games** are in the slice, the second narrows which **moves**
 * of those games you are reading.
 */
export function FilterGroup({ children }: { children: React.ReactNode }) {
  return (
    <span className="sm:col-span-2 text-[10px] uppercase tracking-[0.12em] text-zinc-600 border-t border-zinc-800 pt-3 mt-1 first:border-0 first:pt-0 first:mt-0">
      {children}
    </span>
  )
}

/**
 * The table the rows sit in: one track for the names, one for the controls.
 *
 * Exported for the page that filters something other than a slice of games — the
 * patterns finder narrows write-ups and has no use for a single one of the rows below,
 * but it is the same control doing the same job and must not be a second answer to how
 * wide a label column is.
 */
export function FilterGrid({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid sm:grid-cols-[7rem_1fr] gap-x-4 gap-y-2.5 items-start">{children}</div>
  )
}



const MISTAKE_OPTIONS: { value: NonNullable<Filters['mistakes']>; label: string }[] = [
  { value: 'analysed', label: 'Analysed' },
  { value: 'unanalysed', label: 'Not analysed yet' },
  { value: 'stale', label: 'Analysed by an older build' },
  { value: 'blunder', label: 'Contains a blunder' },
  { value: 'mistake', label: 'Contains a mistake' },
  { value: 'clean', label: 'No blunder or mistake' },
]

const CLASS_NAME: Record<string, string> = {
  bullet: 'Bullet',
  blitz: 'Blitz',
  rapid: 'Rapid',
  classical: 'Classical',
  daily: 'Daily',
}

const SELECT =
  'bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-sm text-zinc-200 outline-none focus:border-zinc-600 min-w-0'

/** One thing narrowing the slice, as the pill that names it and the press that lifts it. */
interface ActiveFilter {
  key: string
  label: string
  clear: Partial<Filters>
}

/**
 * The slice in words, a pill per thing narrowing it.
 *
 * It is what the panel folds down to: the heading said `412 of 1156 games · narrowed`,
 * which tells you that something is on and not what — so finding out meant opening the
 * panel and reading eleven rows for the two that were set. A control picked in a class
 * of its own is written as the class, because that is how it was picked.
 */
function activeFilters(
  filters: Filters,
  allNodes: OpeningNode[],
  availableControls: ControlOption[],
): ActiveFilter[] {
  const active: ActiveFilter[] = []

  if (filters.opening === UNCLASSIFIED_OPENING) {
    active.push({ key: 'opening', label: 'Not in a saved opening', clear: { opening: ALL_OPENINGS } })
  } else if (filters.opening !== ALL_OPENINGS) {
    const node = allNodes.find(entry => entry.opening.id === filters.opening)
    active.push({
      key: 'opening',
      label: node ? openingLabel(node.opening) : 'A deleted opening',
      clear: { opening: ALL_OPENINGS, arrival: null },
    })
  }
  if (filters.arrival) {
    active.push({
      key: 'arrival',
      label: ARRIVAL_OPTIONS.find(option => option.value === filters.arrival)?.label ?? '',
      clear: { arrival: null },
    })
  }
  if (filters.source !== 'both') {
    active.push({ key: 'source', label: SOURCE_LABEL[filters.source], clear: { source: 'both' } })
  }

  if (filters.timeControls.length > 0) {
    let left = [...filters.timeControls]
    for (const group of controlsByClass(availableControls)) {
      const keys = group.controls.map(control => control.key)
      if (keys.length > 1 && keys.every(key => left.includes(key))) {
        left = left.filter(key => !keys.includes(key))
        active.push({
          key: `class:${group.timeClass}`,
          label: CLASS_NAME[group.timeClass],
          clear: { timeControls: filters.timeControls.filter(key => !keys.includes(key)) },
        })
      }
    }
    for (const key of left) {
      active.push({
        key: `tc:${key}`,
        label: availableControls.find(control => control.key === key)?.label ?? key,
        clear: { timeControls: filters.timeControls.filter(other => other !== key) },
      })
    }
  }

  if (filters.color !== 'both') {
    active.push({ key: 'color', label: COLOR_LABEL[filters.color], clear: { color: 'both' } })
  }
  if (filters.since !== 'all') {
    const option = SINCE_OPTIONS.find(entry => entry.value === filters.since)
    active.push({ key: 'since', label: `last ${option?.label ?? filters.since}`, clear: { since: 'all' } })
  }
  if (filters.minRating !== null || filters.maxRating !== null) {
    active.push({
      key: 'rating',
      label: `rated ${filters.minRating ?? '…'}–${filters.maxRating ?? '…'}`,
      clear: { minRating: null, maxRating: null },
    })
  }
  if (filters.endedIn) {
    const phase = gamePhases().find(entry => entry.label === filters.endedIn)
    active.push({
      key: 'endedIn',
      label: `ended in ${phase ? phase.name : filters.endedIn}`,
      clear: { endedIn: null },
    })
  }
  if (filters.mistakes) {
    active.push({
      key: 'mistakes',
      label: MISTAKE_OPTIONS.find(option => option.value === filters.mistakes)?.label ?? '',
      clear: { mistakes: null },
    })
  }
  if (filters.shape) {
    const raw = filters.shape
    const label = raw.startsWith('arc:') ? ARC_LABEL[raw.slice(4) as keyof typeof ARC_LABEL] : raw.slice(5)
    active.push({ key: 'shape', label, clear: { shape: null } })
  }
  if (filters.reviewed) {
    active.push({
      key: 'reviewed',
      label: filters.reviewed === 'yes' ? 'reviewed' : 'not reviewed',
      clear: { reviewed: null },
    })
  }
  if (filters.tag) {
    active.push({ key: 'tag', label: `tag: ${tagName(filters.tag)}`, clear: { tag: null } })
  }

  return active
}

/** A small labelled control, for the rows that hold three of them side by side. */
function Inline({ label, title, children }: { label: string; title?: string; children: React.ReactNode }) {
  return (
    <label className="flex items-center gap-2 min-w-0" title={title}>
      <span className="text-[11px] uppercase tracking-wide text-zinc-500 shrink-0">{label}</span>
      {children}
    </label>
  )
}

/**
 * The one scope control, shared by every dashboard that reads a slice of your games.
 *
 * **What you reach for is out; what you reach for monthly is one press away.** It grew a
 * row at a time to eleven, all equally loud, and the ones used on every visit — the
 * opening, the site, the clock, the colour, the window — sat among the ones used when
 * hunting for something particular. Those four are under **More**, which opens itself
 * whenever one of them is set, so nothing narrowing the slice can ever be out of sight.
 *
 * **The heading says what the slice is**, a pill per filter, each one a press to lift —
 * which is the line the panel folds down to, and the reason folding it costs nothing.
 */
export default function FilterPanel({
  filters,
  setFilters,
  patch,
  games,
  scoped,
  allNodes,
  openings,
  availableControls,
  path,
  refresh,
  refreshing,
  arrivals,
  extra,
  extraActive,
  onReset,
  scope = true,
  count,
  footer,
}: {
  filters: Filters
  setFilters: (next: Filters) => void
  patch: (next: Partial<Filters>) => void
  games: GameRecord[]
  scoped: GameRecord[]
  allNodes: OpeningNode[]
  openings: OpeningLine[]
  availableControls: ControlOption[]
  /** The saved-opening breadcrumb, root first, for the line currently picked. */
  path: OpeningNode[]
  refresh: () => void
  refreshing: boolean
  /**
   * How the slice splits between lines you played into and lines you transposed into,
   * or null when no particular line is picked — which is also when the row is hidden,
   * since "played it" says nothing about every game you have ever played.
   */
  arrivals?: { played: number; transposed: number } | null
  /** Rows a particular dashboard adds, such as the mark and piece a mistake was. */
  extra?: React.ReactNode
  /**
   * How many of the page's own rows are narrowing, and how to clear them — so there is
   * one Reset rather than one per set of rows.
   */
  extraActive?: number
  onReset?: () => void
  /**
   * Whether the rows that narrow a slice of **games** are drawn at all.
   *
   * The drill's exercise sources come off a coach's sheet, which has no site, no clock,
   * no colour and no date — so every one of those rows would be a control that could
   * only empty the list. The panel is still the panel, because the source chips and the
   * engine are rows of it: dropping the rows that cannot apply is not the same as
   * sending the page off to invent a second box of its own.
   */
  scope?: boolean
  /** What the slice amounts to, where a page counts it in something other than games. */
  count?: React.ReactNode
  /** Drawn under the table — the presets, and what the page reads off its slice. */
  footer?: React.ReactNode
}) {
  const active = scope ? activeFilters(filters, allNodes, availableControls) : []
  const isFiltered = active.length > 0 || (extraActive ?? 0) > 0
  const { endedIn, shape, mistakes, reviewed, opening } = filters
  const { source, timeControls, color, since, minRating, maxRating } = filters
  const unclassifiedView = opening === UNCLASSIFIED_OPENING

  const hiddenActive = [
    endedIn !== null,
    mistakes !== null,
    shape !== null,
    reviewed !== null,
    minRating !== null || maxRating !== null,
  ].filter(Boolean).length
  const [moreFolded, toggleMore] = useFolded('filters-more', true)
  const showMore = !moreFolded || hiddenActive > 0

  const classes = controlsByClass(availableControls)

  return (
    <Panel
      id="filters"
      title="Filters"
      meta={
        <span className="flex items-center gap-1.5 flex-wrap">
          <span className="tabular-nums">
            {count ??
              (scoped.length === games.length
                ? `${games.length} games`
                : `${scoped.length} of ${games.length} games`)}
          </span>
          {active.map(item => (
            <button
              key={item.key}
              type="button"
              onClick={() => patch(item.clear)}
              title={`Stop narrowing by ${item.label}`}
              className="inline-flex items-center gap-1 rounded-full bg-zinc-800 border border-zinc-700 px-2 py-0.5 text-[11px] text-zinc-200 hover:border-zinc-500 hover:bg-zinc-700 transition-colors"
            >
              {item.label}
              <span aria-hidden="true" className="text-zinc-500">
                ✕
              </span>
            </button>
          ))}
        </span>
      }
      actions={
        <>
          {isFiltered && (
            <button
              onClick={() => (onReset ? onReset() : setFilters(DEFAULT_FILTERS))}
              className="text-xs text-zinc-400 hover:text-zinc-100 transition-colors"
            >
              Reset
            </button>
          )}
          <button
            onClick={refresh}
            disabled={refreshing}
            title="Games load from a local cache — this re-reads them from Firestore"
            className="text-xs text-zinc-500 hover:text-zinc-200 transition-colors disabled:opacity-40"
          >
            {refreshing ? 'Refreshing…' : 'Refresh'}
          </button>
        </>
      }
    >
      <FilterGrid>
        {/* a heading over the only group is a line that separates nothing */}
        {extra && scope && <FilterGroup>Which games</FilterGroup>}

        {/* Only where there are games to narrow — see `scope`. */}
        {scope && (
          <>
          <FilterLabel>Opening</FilterLabel>
          <div className="flex flex-col gap-1.5 min-w-0">
            <select
              value={opening}
              onChange={event => patch({ opening: event.target.value, arrival: null })}
              className={`${SELECT} sm:max-w-md`}
            >
              <option value={ALL_OPENINGS}>All games</option>
              {allNodes.map(node => (
                <option key={node.opening.id} value={node.opening.id}>
                  {'— '.repeat(node.depth)}
                  {openingLabel(node.opening)}
                </option>
              ))}
              <option value={UNCLASSIFIED_OPENING}>Not in a saved opening</option>
            </select>

            {(path.length > 1 || unclassifiedView) && (
              <div className="flex items-center gap-1.5 text-xs flex-wrap">
                <button
                  onClick={() => patch({ opening: ALL_OPENINGS, arrival: null })}
                  className="text-zinc-500 hover:text-zinc-100 transition-colors"
                >
                  All games
                </button>
                {unclassifiedView && (
                  <>
                    <span className="text-zinc-700">›</span>
                    <span className="text-zinc-200">Not in a saved opening</span>
                  </>
                )}
                {path.map((node, index) => (
                  <span key={node.opening.id} className="flex items-center gap-1.5">
                    <span className="text-zinc-700">›</span>
                    <button
                      onClick={() => patch({ opening: node.opening.id, arrival: null })}
                      className={
                        index === path.length - 1
                          ? 'text-zinc-200'
                          : 'text-zinc-500 hover:text-zinc-100 transition-colors'
                      }
                    >
                      {openingLabel(node.opening)}
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/*
            Only once a line is picked. The question is how you got into *this* opening,
            and over all games there is no "this" to have arrived at.
          */}
          {arrivals && (
            <FilterRow
              label="Arrived"
              title="Whether the game played this line's own move order, or reached it from a move order saved for something else"
            >
              <Chip active={filters.arrival === null} onClick={() => patch({ arrival: null })}>
                any
              </Chip>
              {ARRIVAL_OPTIONS.map(option => (
                <Chip
                  key={option.value}
                  active={filters.arrival === option.value}
                  disabled={filters.arrival !== option.value && arrivals[option.value] === 0}
                  onClick={() => patch({ arrival: option.value })}
                  title={`${arrivals[option.value]} of them`}
                >
                  {option.label}
                </Chip>
              ))}
            </FilterRow>
          )}

          <FilterRow label="Site">
            {SOURCE_OPTIONS.map(option => (
              <Chip
                key={option.value}
                active={source === option.value}
                onClick={() => patch({ source: option.value })}
              >
                {option.label}
              </Chip>
            ))}
          </FilterRow>

          {/*
            Two widths of one question. A class chip stands for every control rated in that
            class, and lights half-way when only some of them are on; the controls beside it
            stay, because 10+0 and 15+10 are both rapid and play nothing alike. A class with
            one control is one chip — two chips meaning the same press would be furniture.
          */}
          <FilterRow
            label="Control"
            title="A class turns on every control rated in it; a control on its own narrows to that clock"
          >
            <Chip active={timeControls.length === 0} onClick={() => patch({ timeControls: [] })}>
              any
            </Chip>
            {classes.map(group => {
              const keys = group.controls.map(control => control.key)
              const on = keys.filter(key => timeControls.includes(key)).length
              const single = group.controls.length === 1

              return (
                <span
                  key={group.timeClass}
                  className="inline-flex items-center gap-1 flex-wrap pl-2 ml-0.5 border-l border-zinc-800"
                >
                  <Chip
                    active={on === keys.length}
                    partial={on > 0 && on < keys.length}
                    onClick={() => patch({ timeControls: toggleClass(timeControls, keys) })}
                    title={
                      single
                        ? `${group.games} game${group.games === 1 ? '' : 's'}`
                        : `Every ${group.timeClass} control — ${group.games} games`
                    }
                  >
                    <span className="font-medium">{CLASS_NAME[group.timeClass]}</span>
                    {single && <span className="opacity-60"> {group.controls[0].label}</span>}
                  </Chip>
                  {!single &&
                    group.controls.map(control => (
                      <Chip
                        key={control.key}
                        active={timeControls.includes(control.key)}
                        onClick={() => patch({ timeControls: toggle(timeControls, control.key) })}
                        title={`${control.games} game${control.games === 1 ? '' : 's'}`}
                      >
                        {control.label}
                      </Chip>
                    ))}
                </span>
              )
            })}
          </FilterRow>

          <FilterRow label="Colour">
            {COLOR_OPTIONS.map(option => (
              <Chip
                key={option.value}
                active={color === option.value}
                onClick={() => patch({ color: option.value })}
              >
                {option.label}
              </Chip>
            ))}
          </FilterRow>

          <FilterRow label="Period">
            {SINCE_OPTIONS.map(option => (
              <Chip
                key={option.value}
                active={since === option.value}
                onClick={() => patch({ since: option.value })}
              >
                {option.label}
              </Chip>
            ))}
          </FilterRow>

          <span className="sm:col-span-2">
            {hiddenActive > 0 ? (
              <span className="text-[10px] uppercase tracking-[0.12em] text-zinc-600">More</span>
            ) : (
              <button
                type="button"
                onClick={toggleMore}
                aria-expanded={showMore}
                className="text-xs text-zinc-500 hover:text-zinc-200 transition-colors"
              >
                {showMore ? '− Fewer filters' : '+ More filters'}
                <span className="text-zinc-700"> · phase, engine, shape, review, rating</span>
              </button>
            )}
          </span>

          {showMore && (
            <>
              <FilterLabel>Game</FilterLabel>
              <div className="flex gap-x-4 gap-y-2 flex-wrap items-center min-w-0">
                <Inline label="Ended in">
                  <select
                    value={endedIn ?? ''}
                    onChange={event => patch({ endedIn: event.target.value || null })}
                    className={SELECT}
                  >
                    <option value="">any phase</option>
                    {gamePhases().map(phase => (
                      <option key={phase.label} value={phase.label}>
                        {phase.name} ({phase.label})
                      </option>
                    ))}
                  </select>
                </Inline>

                <Inline label="Engine">
                  <select
                    value={mistakes ?? ''}
                    onChange={event =>
                      patch({ mistakes: (event.target.value || null) as Filters['mistakes'] })
                    }
                    className={SELECT}
                  >
                    <option value="">any game</option>
                    {MISTAKE_OPTIONS.map(option => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </Inline>

                <Inline
                  label="Shape"
                  title="Only analysed games have a shape, so this hides the ones the engine has not seen"
                >
                  <select
                    value={shape ?? ''}
                    onChange={event => patch({ shape: event.target.value || null })}
                    className={SELECT}
                  >
                    <option value="">any shape</option>
                    <optgroup label="What became of the lead">
                      {SHAPE_OPTIONS.grouped.map(group => (
                        <option key={group.arc} value={`arc:${group.arc}`}>
                          {ARC_LABEL[group.arc]}
                        </option>
                      ))}
                    </optgroup>
                    {SHAPE_OPTIONS.grouped.map(group => (
                      <optgroup key={group.arc} label={ARC_LABEL[group.arc]}>
                        {group.names.map(name => (
                          <option key={name} value={`name:${name}`}>
                            {name}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                    <optgroup label="Decided off the board">
                      {SHAPE_OPTIONS.offBoard.map(name => (
                        <option key={name} value={`name:${name}`}>
                          {name}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </Inline>
              </div>

              <FilterRow label="Review">
                {REVIEW_OPTIONS.map(option => (
                  <Chip
                    key={option.label}
                    active={reviewed === option.value}
                    onClick={() => patch({ reviewed: option.value })}
                    title={option.title}
                  >
                    {option.label}
                  </Chip>
                ))}
              </FilterRow>

              <FilterRow label="My rating" title="Your own rating after the game, not the opponent's">
                <div className="flex items-center gap-2 text-xs text-zinc-500">
                  <input
                    type="number"
                    inputMode="numeric"
                    value={minRating ?? ''}
                    onChange={event =>
                      patch({ minRating: event.target.value ? Number(event.target.value) : null })
                    }
                    placeholder="any"
                    aria-label="Lowest rating"
                    className="w-20 bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1.5 text-sm text-zinc-200 outline-none focus:border-zinc-600"
                  />
                  <span>to</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    value={maxRating ?? ''}
                    onChange={event =>
                      patch({ maxRating: event.target.value ? Number(event.target.value) : null })
                    }
                    placeholder="any"
                    aria-label="Highest rating"
                    className="w-20 bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1.5 text-sm text-zinc-200 outline-none focus:border-zinc-600"
                  />
                </div>
              </FilterRow>
            </>
          )}
          </>
        )}

        {/*
          Rows a particular dashboard adds — the mark a mistake carried, the piece that
          moved. Inside the grid, so they are rows of the same table.
        */}
        {extra}
      </FilterGrid>

      {footer}

      {openings.length === 0 && (
        <p className="text-xs text-zinc-500">
          <Link href="/openings" className="underline text-zinc-300">
            Save an opening
          </Link>{' '}
          to break these numbers down by line.
        </p>
      )}
    </Panel>
  )
}
