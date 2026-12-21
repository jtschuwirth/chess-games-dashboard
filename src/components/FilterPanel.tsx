'use client'

import { useState } from 'react'
import Link from 'next/link'
import Chip from '@/components/Chip'
import { useFolded, usePhone } from '@/components/Section'
import { controlsByClass, gamePhases, toggleClass, type ControlOption } from '@/lib/clocks'
import {
  ALL_OPENINGS,
  DEFAULT_FILTERS,
  UNCLASSIFIED_OPENING,
  type Filters,
} from '@/lib/dashboard-filters'
import { SINCE_OPTIONS } from '@/lib/game-filters'
import { formatMoves, openingLabel, openingTagsInUse } from '@/lib/opening'
import { orderedStudyTags, studyTagName, type StudyTag } from '@/lib/study-tags'
import { ARC_LABEL, cycleDecider, deciders, BY_CLOCK, gameNames } from '@/lib/shape'
import { tagName } from '@/lib/tags'
import { formatWait, startWait, useSecondsLeft } from '@/lib/wait'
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

/** A refresh asks the server, and the first on a device reads every game, so it rests between presses. */
const REFRESH_WAIT = 2 * 60

export const LABEL = 'text-[11px] font-semibold uppercase tracking-[0.06em] text-zinc-500'

function FilterLabel({ children, title }: { children: React.ReactNode; title?: string }) {
  return (
    <span title={title} className={LABEL}>
      {children}
    </span>
  )
}

/**
 * One row of a filter: its name above, its control under it.
 *
 * Exported because every screen that narrows something draws its rows with this, so the
 * look of a filter is decided here and nowhere else. The name sat in a column to the left
 * until the redesign; stacked, a row is as wide as the panel and a segmented control can
 * take the whole of it.
 */
export function FilterRow({
  label,
  title,
  inline,
  children,
}: {
  label: string
  /** On a phone, the name beside its control: a short yes-or-no does not need two lines. */
  inline?: boolean
  /** What the row means, where the name cannot say it. */
  title?: string
  children: React.ReactNode
}) {
  return (
    <div
      className={`flex flex-col gap-2 min-w-0 ${
        inline ? 'max-sm:flex-row max-sm:items-center max-sm:*:first:w-24 max-sm:*:first:shrink-0 max-sm:*:last:flex-1' : ''
      }`}
    >
      <FilterLabel title={title}>{label}</FilterLabel>
      <div className="flex gap-2 flex-wrap items-center min-w-0">{children}</div>
    </div>
  )
}

/** The rows, one under another. */
export function FilterGrid({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-col gap-5">{children}</div>
}

/**
 * A one-choice row: a dark track with the picked value raised in it.
 *
 * The many-choice rows are `Chip`s; one that can only ever hold one value is this, so the
 * difference between the two kinds of row is visible before anything is pressed.
 */
export function Segmented<T>({
  label,
  options,
  value,
  onChange,
}: {
  /** For screen readers: what the group is choosing. */
  label: string
  options: { value: T; label: React.ReactNode; title?: string; disabled?: boolean }[]
  value: T
  onChange: (value: T) => void
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex flex-wrap w-full gap-0.5 p-[3px] bg-zinc-950 border border-zinc-800 rounded-[10px]"
    >
      {options.map(option => {
        const on = option.value === value
        return (
          <button
            key={String(option.value)}
            type="button"
            onClick={() => onChange(option.value)}
            disabled={option.disabled && !on}
            aria-pressed={on}
            title={option.title}
            className={`flex-auto inline-flex items-center justify-center gap-1.5 h-9 px-1 sm:h-[30px] sm:px-2 rounded-[7px] text-[13px] font-medium whitespace-nowrap transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
              on
                ? 'bg-zinc-800 text-zinc-50 shadow-[0_1px_2px_rgba(0,0,0,0.45)] ring-1 ring-inset ring-zinc-700'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}

/**
 * The less used rows of a panel, behind one full-width press at the foot of it.
 *
 * It opens by itself while any of them is set — `active` says how many — and cannot be
 * folded then, so nothing narrowing the slice is ever out of sight. Folded is remembered
 * per `id`, like every panel's fold.
 */
export function MoreFilters({
  id,
  hint,
  active,
  children,
}: {
  id: string
  /** What is behind it, in a few words. */
  hint: string
  active: number
  children: React.ReactNode
}) {
  const [folded, toggle] = useFolded(id, true)
  const open = !folded || active > 0
  return (
    <>
      <button
        type="button"
        onClick={active > 0 ? undefined : toggle}
        aria-expanded={open}
        className="-mx-4 -mb-4 px-4 sm:-mx-5 sm:-mb-5 sm:px-5 py-3 flex items-center gap-2.5 border-t border-zinc-800/70 text-[13px] font-medium text-zinc-300 hover:text-zinc-100 transition-colors text-left"
      >
        <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
          <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
          <circle cx="15" cy="7" r="2" />
          <circle cx="9" cy="17" r="2" />
        </svg>
        <span className="whitespace-nowrap">More filters</span>
        <span className="text-zinc-500 font-normal truncate">{hint}</span>
        <span className="flex-1" />
        {active === 0 && (
          <svg viewBox="0 0 24 24" className={`w-4 h-4 text-zinc-500 transition-transform ${open ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m6 9 6 6 6-6" />
          </svg>
        )}
      </button>
      {open && <div className="flex flex-col gap-5 pt-6">{children}</div>}
    </>
  )
}

/** One thing narrowing a slice, as the pill that names it and the press that lifts it. */
export interface FilterPill {
  key: string
  label: string
  onRemove: () => void
}

const ICONS = {
  games: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="3" />
      <path d="M3 12h18M12 3v18" />
      <rect x="3" y="3" width="9" height="9" rx="2" fill="currentColor" stroke="none" opacity="0.35" />
      <rect x="12" y="12" width="9" height="9" rx="2" fill="currentColor" stroke="none" opacity="0.35" />
    </>
  ),
  positions: (
    <>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
    </>
  ),
  record: (
    <>
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <path d="M3 3v5h5M12 7v5l3 2" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </>
  ),
}

/**
 * The box every filter sits in: a heading that says what the slice is, the pills naming
 * what narrows it, the rows, and a footer for the page's own button.
 *
 * Every filtering screen draws this, so the look is changed here and nowhere else — the
 * games filter, the positions and moves beside it, the patterns and studies finders.
 */
export function FilterFrame({
  id,
  title,
  subtitle,
  icon = 'games',
  onReset,
  actions,
  pills,
  emptyPills,
  footer,
  startFolded,
  children,
}: {
  /** Stable key for the remembered fold state. */
  id: string
  title: string
  subtitle: React.ReactNode
  icon?: keyof typeof ICONS
  /** Shown only when there is something to reset. */
  onReset?: () => void
  actions?: React.ReactNode
  /** What narrows the slice; the strip is left out when this is not given. */
  pills?: FilterPill[]
  emptyPills?: string
  footer?: React.ReactNode
  /** What it does until someone folds or opens it themselves. */
  startFolded?: boolean
  children: React.ReactNode
}) {
  const [folded, toggle] = useFolded(id, startFolded)
  const fold = folded ? `Open ${title}` : `Fold ${title} away`

  return (
    <section
      aria-label={title}
      className="bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden flex flex-col min-w-0"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3 px-4 sm:py-4 sm:pl-5">
        <span className="w-10 h-10 shrink-0 rounded-[10px] bg-zinc-800/80 text-zinc-300 hidden sm:flex items-center justify-center">
          <svg
            viewBox="0 0 24 24"
            className="w-[18px] h-[18px]"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            {ICONS[icon]}
          </svg>
        </span>
        <div className="flex-1 min-w-[8rem] flex flex-col gap-0.5">
          <h2 className="text-[15px] font-semibold leading-5 text-zinc-100">{title}</h2>
          <p className="text-[13px] leading-[18px] text-zinc-400 tabular-nums">{subtitle}</p>
        </div>
        {actions}
        {onReset && (
          <button
            type="button"
            onClick={onReset}
            className="h-9 sm:h-8 px-2.5 rounded-lg text-[13px] font-medium text-zinc-400 hover:text-zinc-100 transition-colors"
          >
            Reset
          </button>
        )}
        <button
          type="button"
          onClick={toggle}
          aria-expanded={!folded}
          aria-label={fold}
          title={fold}
          className="w-10 h-9 sm:w-8 sm:h-8 shrink-0 flex items-center justify-center rounded-lg border border-zinc-800 text-zinc-300 hover:border-zinc-600 transition-colors"
        >
          <svg
            viewBox="0 0 24 24"
            className={`w-4 h-4 transition-transform ${folded ? '-rotate-90' : ''}`}
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
      </div>

      {pills && (
        <div className={`flex-wrap items-center gap-2 px-4 sm:px-5 py-3 min-h-[50px] border-t border-zinc-800/70 bg-zinc-950/40 ${pills.length === 0 ? 'hidden sm:flex' : 'flex'}`}>
          {pills.length === 0 ? (
            <span className="text-xs text-zinc-500">{emptyPills ?? 'No filters'}</span>
          ) : (
            pills.map(pill => (
              <span
                key={pill.key}
                className="inline-flex items-center gap-1 h-8 sm:h-[26px] pl-2.5 pr-[3px] rounded-full bg-zinc-800 border border-zinc-700 text-xs font-medium text-zinc-200"
              >
                {pill.label}
                <button
                  type="button"
                  onClick={pill.onRemove}
                  aria-label={`Remove ${pill.label}`}
                  title={`Stop narrowing by ${pill.label}`}
                  className="w-7 h-7 sm:w-5 sm:h-5 flex items-center justify-center rounded-full text-zinc-400 hover:text-zinc-100 hover:bg-zinc-700 transition-colors"
                >
                  <svg viewBox="0 0 24 24" className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
                    <path d="M18 6 6 18M6 6l12 12" />
                  </svg>
                </button>
              </span>
            ))
          )}
        </div>
      )}

      {!folded && (
        <>
          <div className="flex flex-col gap-5 p-4 sm:p-5 border-t border-zinc-800/70">{children}</div>
          {footer && (
            // a page can hide its own button on a phone, and the strip goes with it
            <div className="max-lg:has-[>.hidden]:hidden flex flex-col gap-3 px-4 sm:px-5 py-4 border-t border-zinc-800/70">{footer}</div>
          )}
        </>
      )}
    </section>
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

/** The window as a segmented control has room for it; the long form is the tooltip. */
const PERIOD_SHORT: Record<string, string> = {
  all: 'All',
  '1w': '1W',
  '1m': '1M',
  '3m': '3M',
  '6m': '6M',
  '12m': '1Y',
  '24m': '2Y',
  '36m': '3Y',
}

const CLASS_NAME: Record<string, string> = {
  bullet: 'Bullet',
  blitz: 'Blitz',
  rapid: 'Rapid',
  classical: 'Classical',
  daily: 'Daily',
}

const SELECT =
  'h-10 sm:h-[38px] bg-zinc-950 border border-zinc-800 rounded-[10px] px-3 text-[13px] text-zinc-200 outline-none focus:border-zinc-600 min-w-0'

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
  openingTags: StudyTag[],
  games: GameRecord[],
): ActiveFilter[] {
  const active: ActiveFilter[] = []

  if (filters.game) {
    const game = games.find(entry => entry.id === filters.game)
    active.push({ key: 'game', label: game ? `game vs ${game.opponent}` : 'one game', clear: { game: null } })
  }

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
  for (const id of filters.openingTags) {
    active.push({
      key: `otag:${id}`,
      label: `Tag: ${studyTagName(id, openingTags)}`,
      clear: { openingTags: filters.openingTags.filter(tag => tag !== id) },
    })
  }
  if (filters.then.length > 0 && filters.opening !== ALL_OPENINGS) {
    const from = allNodes.find(entry => entry.opening.id === filters.opening)?.opening.ply ?? 0
    active.push({ key: 'then', label: formatMoves(filters.then, from), clear: { then: [] } })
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
  for (const entry of filters.decidedIn) {
    const label = entry.replace(/^-/, '')
    const name = deciders().find(decider => decider.label === label)?.name ?? label
    active.push({
      key: `decided:${entry}`,
      label: `${entry === label ? '' : 'not '}${label === BY_CLOCK ? 'decided by the clock' : `decided in ${name}`}`,
      clear: { decidedIn: filters.decidedIn.filter(other => other !== entry) },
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
  openingTags = [],
  availableControls,
  path,
  refresh,
  refreshing,
  arrivals,
  extra,
  extraActive,
  extraPills,
  onReset,
  scope = true,
  count,
  footer,
  extraTitle = 'Moves',
  extraSubtitle,
  startOpen,
}: {
  filters: Filters
  setFilters: (next: Filters) => void
  patch: (next: Partial<Filters>) => void
  games: GameRecord[]
  scoped: GameRecord[]
  allNodes: OpeningNode[]
  openings: OpeningLine[]
  /** The opening tag vocabulary, to name the tags the Opening row offers. */
  openingTags?: StudyTag[]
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
  /** Pills naming what the page's own rows narrow, drawn like the games panel's. */
  extraPills?: FilterPill[]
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
  /** Drawn under the rows — the Apply button, and what the page reads off its slice. */
  footer?: React.ReactNode
  /**
   * With `extra`, the page's own rows get a panel of their own beside the games one —
   * Positions on the drill, Moves on the mistakes page — and `footer` goes in that one.
   */
  extraTitle?: string
  extraSubtitle?: React.ReactNode
  /**
   * Open on a phone too. Everywhere else the panel starts folded there, since what the
   * page is for is under it; the drill opens on its filters, so there it is the page.
   */
  startOpen?: boolean
}) {
  const startFolded = usePhone() && !startOpen
  /** Which of the two panels is showing where there is room for one: the page's own first. */
  const [tab, setTab] = useState<'games' | 'extra'>('extra')
  const active = scope ? activeFilters(filters, allNodes, availableControls, openingTags, games) : []
  const { endedIn, decidedIn, shape, mistakes, reviewed, opening } = filters
  const { source, timeControls, color, since, minRating, maxRating } = filters
  const unclassifiedView = opening === UNCLASSIFIED_OPENING
  const tagCounts = openingTagsInUse(openings)
  const openingTagIds = orderedStudyTags([...tagCounts.keys()], openingTags)

  const hiddenActive = [
    endedIn !== null,
    decidedIn.length > 0,
    mistakes !== null,
    shape !== null,
    reviewed !== null,
    minRating !== null || maxRating !== null,
  ].filter(Boolean).length

  const classes = controlsByClass(availableControls)
  const reset = () => (onReset ? onReset() : setFilters(DEFAULT_FILTERS))
  const pageActive = extraActive ?? 0
  const gamesCount =
    scoped.length === games.length ? `${games.length} games` : `${scoped.length} of ${games.length} games`

  const refreshWait = useSecondsLeft('refresh')
  const refreshButton = (
    <button
      onClick={() => {
        startWait('refresh', REFRESH_WAIT)
        refresh()
      }}
      disabled={refreshing || refreshWait > 0}
      title="Games load from this device — this picks up what another device saved"
      className="h-9 sm:h-8 px-2.5 rounded-lg text-[13px] font-medium text-zinc-500 hover:text-zinc-200 transition-colors disabled:opacity-40"
    >
      {refreshing ? 'Refreshing…' : refreshWait > 0 ? `Refresh in ${formatWait(refreshWait)}` : 'Refresh'}
    </button>
  )

  const noSavedOpening = openings.length === 0 && (
    <p className="text-xs text-zinc-500">
      <Link href="/openings" className="underline text-zinc-300">
        Save an opening
      </Link>{' '}
      to break these numbers down by line.
    </p>
  )

  const gameRows = (
    <>
      <FilterRow label="Opening">
        <div className="flex flex-col gap-1.5 min-w-0 w-full">
          <select
            value={opening}
            onChange={event => patch({ opening: event.target.value, arrival: null })}
            className={`${SELECT} w-full h-10`}
          >
            <option value={ALL_OPENINGS}>All openings</option>
            {allNodes.map(node => (
              <option key={node.opening.id} value={node.opening.id}>
                {'— '.repeat(node.depth)}
                {openingLabel(node.opening)}
              </option>
            ))}
            <option value={UNCLASSIFIED_OPENING}>Not in a saved opening</option>
          </select>

          {(path.length > 1 || unclassifiedView || (path.length > 0 && filters.then.length > 0)) && (
            <div className="flex items-center gap-1.5 text-xs flex-wrap">
              <button
                onClick={() => patch({ opening: ALL_OPENINGS, arrival: null })}
                className="text-zinc-500 hover:text-zinc-100 transition-colors"
              >
                All openings
              </button>
              {unclassifiedView && (
                <>
                  <span className="text-zinc-700">›</span>
                  <button
                    onClick={() => patch({ opening: UNCLASSIFIED_OPENING })}
                    className="text-zinc-200"
                  >
                    Not in a saved opening
                  </button>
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
              {filters.then.map((san, index) => (
                <span key={index} className="flex items-center gap-1.5">
                  <span className="text-zinc-700">›</span>
                  <button
                    onClick={() => patch({ then: filters.then.slice(0, index + 1) })}
                    className={
                      index === filters.then.length - 1
                        ? 'text-zinc-200'
                        : 'text-zinc-500 hover:text-zinc-100 transition-colors'
                    }
                  >
                    {formatMoves([san], (path.at(-1)?.opening.ply ?? 0) + index)}
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>
      </FilterRow>

      {/*
        Opening tags, a row of their own so a tag and a line can be asked together:
        every line carrying a picked tag, with what is saved under it.
      */}
      {(openingTagIds.length > 0 || filters.openingTags.length > 0) && (
        <FilterRow
          label="Opening tags"
          title="Games reaching any saved line carrying one of these tags"
        >
          <div className="flex gap-1.5 flex-wrap">
            {[...new Set([...openingTagIds, ...filters.openingTags])].map(id => {
              const on = filters.openingTags.includes(id)
              return (
                <Chip
                  key={id}
                  active={on}
                  title={`${tagCounts.get(id) ?? 0} saved line${tagCounts.get(id) === 1 ? '' : 's'}`}
                  onClick={() =>
                    patch({
                      openingTags: on
                        ? filters.openingTags.filter(tag => tag !== id)
                        : [...filters.openingTags, id],
                    })
                  }
                >
                  {studyTagName(id, openingTags)}
                </Chip>
              )
            })}
          </div>
        </FilterRow>
      )}

      {/*
        Only once a line is picked. The question is how you got into *this* opening,
        and over all games there is no "this" to have arrived at.
      */}
      {arrivals && (
        <FilterRow
          label="Arrived"
          title="Whether the game played this line's own move order, or reached it from a move order saved for something else"
        >
          <Segmented
            label="Arrived"
            value={filters.arrival}
            onChange={value => patch({ arrival: value })}
            options={[
              { value: null, label: 'Any' },
              ...ARRIVAL_OPTIONS.map(option => ({
                value: option.value,
                label: option.label,
                title: `${arrivals[option.value]} of them`,
                disabled: arrivals[option.value] === 0,
              })),
            ]}
          />
        </FilterRow>
      )}

      <div className="flex flex-col gap-5">
        <FilterRow label="Site">
          <Segmented
            label="Site"
            value={source}
            onChange={value => patch({ source: value })}
            options={SOURCE_OPTIONS.map(option => ({
              value: option.value,
              label: option.value === 'both' ? 'Any' : option.label,
            }))}
          />
        </FilterRow>
        <FilterRow label="I played" inline>
          <Segmented
            label="Colour"
            value={color}
            onChange={value => patch({ color: value })}
            options={COLOR_OPTIONS.map(option => ({
              value: option.value,
              label:
                option.value === 'both' ? (
                  'Either'
                ) : (
                  <>
                    <span
                      aria-hidden="true"
                      className={`w-2.5 h-2.5 rounded-full ${
                        option.value === 'white' ? 'bg-zinc-100' : 'bg-zinc-950 ring-1 ring-zinc-500'
                      }`}
                    />
                    {option.label}
                  </>
                ),
            }))}
          />
        </FilterRow>
      </div>

      {/*
        Two widths of one question. A class chip stands for every control rated in that
        class, and lights half-way when only some of them are on; a class you have turned
        on shows its controls under it, with *All* for the whole class and each clock on
        its own — pressing one clock of a full class narrows to that clock.
      */}
      <FilterRow
        label="Time control"
        title="A class turns on every control rated in it; a control on its own narrows to that clock"
      >
        <Chip active={timeControls.length === 0} onClick={() => patch({ timeControls: [] })}>
          Any
        </Chip>
        {classes.map(group => {
          const keys = group.controls.map(control => control.key)
          const on = keys.filter(key => timeControls.includes(key)).length
          const single = group.controls.length === 1
          return (
            <Chip
              key={group.timeClass}
              active={on === keys.length}
              partial={on > 0 && on < keys.length}
              onClick={() => patch({ timeControls: toggleClass(timeControls, keys) })}
              title={
                single
                  ? `${group.games} game${group.games === 1 ? '' : 's'}`
                  : `Every ${group.timeClass} control — ${group.games} games`
              }
            >
              {CLASS_NAME[group.timeClass]}
              {single && <span className="opacity-60">{group.controls[0].label}</span>}
            </Chip>
          )
        })}
      </FilterRow>
      {classes
        .filter(
          group =>
            group.controls.length > 1 &&
            group.controls.some(control => timeControls.includes(control.key)),
        )
        .map(group => {
          const keys = group.controls.map(control => control.key)
          const all = keys.every(key => timeControls.includes(key))
          const others = timeControls.filter(key => !keys.includes(key))
          return (
            <div
              key={group.timeClass}
              role="group"
              aria-label={`${CLASS_NAME[group.timeClass]} controls`}
              className="flex gap-1.5 flex-wrap -mt-3"
            >
              <Chip active={all} onClick={() => patch({ timeControls: [...others, ...keys] })}>
                All {group.timeClass}
              </Chip>
              {group.controls.map(control => (
                <Chip
                  key={control.key}
                  active={!all && timeControls.includes(control.key)}
                  onClick={() =>
                    patch({
                      timeControls: all
                        ? [...others, control.key]
                        : toggle(timeControls, control.key),
                    })
                  }
                  title={`${control.games} game${control.games === 1 ? '' : 's'}`}
                >
                  <span className="font-mono tabular-nums">{control.label}</span>
                </Chip>
              ))}
            </div>
          )
        })}

      <FilterRow label="Played within">
        <Segmented
          label="Period"
          value={since}
          onChange={value => patch({ since: value })}
          options={SINCE_OPTIONS.map(option => ({
            value: option.value,
            label: PERIOD_SHORT[option.value] ?? option.label,
            title: option.value === 'all' ? 'All time' : `Last ${option.label}`,
          }))}
        />
      </FilterRow>
    </>
  )

  const moreRows = (
    <MoreFilters id="filters-more" hint="Phase, engine, shape, review, rating" active={hiddenActive}>
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <FilterRow label="Ended in">
              <select
                value={endedIn ?? ''}
                onChange={event => patch({ endedIn: event.target.value || null })}
                className={`${SELECT} w-full`}
              >
                <option value="">Any phase</option>
                {gamePhases().map(phase => (
                  <option key={phase.label} value={phase.label}>
                    {phase.name} ({phase.label})
                  </option>
                ))}
              </select>
            </FilterRow>

            <FilterRow label="Engine">
              <select
                value={mistakes ?? ''}
                onChange={event =>
                  patch({ mistakes: (event.target.value || null) as Filters['mistakes'] })
                }
                className={`${SELECT} w-full`}
              >
                <option value="">Any game</option>
                {MISTAKE_OPTIONS.map(option => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </FilterRow>

            <FilterRow
              label="Shape"
              title="Only analysed games have a shape, so this hides the ones the engine has not seen"
            >
              <select
                value={shape ?? ''}
                onChange={event => patch({ shape: event.target.value || null })}
                className={`${SELECT} w-full`}
              >
                <option value="">Any shape</option>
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
            </FilterRow>
          </div>

          <div className="flex flex-col gap-5">
            <FilterRow
              label="Decided in"
              title="Where the game was won, lost or levelled for good. Press once for games decided there, again for games that were not, again for either"
            >
              {deciders().map(({ label, name }) => {
                const without = decidedIn.includes(`-${label}`)
                return (
                  <Chip
                    key={label}
                    active={decidedIn.includes(label)}
                    excluded={without}
                    onClick={() => patch({ decidedIn: cycleDecider(decidedIn, label) })}
                    title={label === BY_CLOCK ? 'Time changed the result: a won or level game lost on time, or a lost or level one won' : `Moves ${label}`}
                  >
                    <span className={without ? 'line-through' : ''}>{name}</span>
                  </Chip>
                )
              })}
            </FilterRow>

            <FilterRow label="Review">
              <Segmented
                label="Review"
                value={reviewed}
                onChange={value => patch({ reviewed: value })}
                options={REVIEW_OPTIONS.map(option => ({
                  value: option.value,
                  label: option.value === null ? 'Any' : option.value === 'yes' ? 'Reviewed' : 'Not reviewed',
                  title: option.title,
                }))}
              />
            </FilterRow>

            <FilterRow label="My rating" title="Your own rating after the game, not the opponent's">
              <div className="flex items-center gap-2 w-full">
                <input
                  type="number"
                  inputMode="numeric"
                  value={minRating ?? ''}
                  onChange={event =>
                    patch({ minRating: event.target.value ? Number(event.target.value) : null })
                  }
                  placeholder="Min"
                  aria-label="Lowest rating"
                  className={`${SELECT} flex-1 w-0 tabular-nums`}
                />
                <span aria-hidden="true" className="text-zinc-600">
                  –
                </span>
                <input
                  type="number"
                  inputMode="numeric"
                  value={maxRating ?? ''}
                  onChange={event =>
                    patch({ maxRating: event.target.value ? Number(event.target.value) : null })
                  }
                  placeholder="Max"
                  aria-label="Highest rating"
                  className={`${SELECT} flex-1 w-0 tabular-nums`}
                />
              </div>
            </FilterRow>
          </div>
        </>
    </MoreFilters>
  )

  const pills = active.map(item => ({
    key: item.key,
    label: item.label,
    onRemove: () => patch(item.clear),
  }))

  /*
    The page's own rows have a panel of their own beside the games one. Where there is no
    room for beside, they are two tabs: stacked, the second panel began a screen and a half
    down and whatever the filters are for came after both. A tab says how much it narrows,
    so the one out of sight cannot be quietly emptying the slice.
  */
  if (extra) {
    const name = (label: string, count: number) => (
      <>
        {label}
        {count > 0 && <span className="text-emerald-300 tabular-nums">{count}</span>}
      </>
    )
    return (
      <div className="flex flex-col gap-3 lg:gap-4">
        {scope && (
          <div className="lg:hidden sticky top-0 z-20 -mx-4 px-4 py-2 -my-2 bg-zinc-950">
            <Segmented
              label="Which filters"
              value={tab}
              onChange={setTab}
              options={[
                { value: 'games', label: name('Games', active.length) },
                { value: 'extra', label: name(extraTitle, pageActive) },
              ]}
            />
          </div>
        )}
        <div className={`grid gap-4 items-start ${scope ? 'lg:grid-cols-2' : ''}`}>
          {scope && (
            <div className={`min-w-0 ${tab === 'games' ? '' : 'max-lg:hidden'}`}>
              <FilterFrame
                id="filters"
                title="Games"
                subtitle={gamesCount}
                onReset={active.length > 0 ? () => setFilters(DEFAULT_FILTERS) : undefined}
                actions={refreshButton}
                pills={pills}
                emptyPills="No filters — every game is included"
                startFolded={startFolded}
              >
                {gameRows}
                {moreRows}
              </FilterFrame>
            </div>
          )}
          <div className={`min-w-0 ${scope && tab === 'games' ? 'max-lg:hidden' : ''}`}>
            <FilterFrame
              id={`filters-${extraTitle.toLowerCase()}`}
              title={extraTitle}
              icon="positions"
              subtitle={
                extraSubtitle ??
                count ??
                (pageActive > 0 ? `${pageActive} condition${pageActive === 1 ? '' : 's'} set` : 'Nothing narrowed')
              }
              onReset={pageActive > 0 || active.length > 0 ? reset : undefined}
              pills={extraPills}
              emptyPills="Nothing narrowed"
              footer={footer}
              startFolded={startFolded}
            >
              {extra}
            </FilterFrame>
          </div>
        </div>
        {noSavedOpening}
      </div>
    )
  }

  return (
    <FilterFrame
      id="filters"
      title="Games"
      subtitle={count ?? gamesCount}
      onReset={active.length > 0 || pageActive > 0 ? reset : undefined}
      actions={refreshButton}
      pills={scope ? pills : undefined}
      emptyPills="No filters — every game is included"
      startFolded={startFolded}
      footer={
        footer || noSavedOpening ? (
          <>
            {footer}
            {noSavedOpening}
          </>
        ) : undefined
      }
    >
      {scope && gameRows}
      {scope && moreRows}
    </FilterFrame>
  )
}
