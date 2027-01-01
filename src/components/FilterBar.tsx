'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import Button from '@/components/Button'
import Chip from '@/components/Chip'
import FilterRow from '@/components/FilterRow'
import Modal from '@/components/Modal'
import { INPUT, LINK } from '@/components/ui'
import Icon from '@/components/ui/Icon'
import Menu from '@/components/ui/Menu'
import Search from '@/components/ui/Search'
import Segmented from '@/components/ui/Segmented'
import Tabs from '@/components/ui/Tabs'
import { controlsByClass, gamePhases, phaseRange, toggleClass, type ControlOption } from '@/lib/clocks'
import {
  ALL_OPENINGS,
  DEFAULT_FILTERS,
  UNCLASSIFIED_OPENING,
  type Filters,
} from '@/lib/dashboard-filters'
import { SINCE_OPTIONS } from '@/lib/game-filters'
import { formatMoves, openingLabel, openingTagsInUse, type OpeningNode } from '@/lib/opening'
import { NO_LIST } from '@/lib/ratings'
import { orderedStudyTags, studyTagName, type StudyTag } from '@/lib/study-tags'
import { ARC_LABEL, cycleDecider, deciders, BY_CLOCK, gameNames } from '@/lib/shape'
import { tagName } from '@/lib/tags'
import {
  COLOR_LABEL,
  SOURCE_LABEL,
  type Color,
  type GameRecord,
  type OpeningLine,
  type Source,
} from '@/types/chess'

/** Toggling one value in an array of them, which is every multi-select row here. */
function toggle<T>(values: T[], value: T): T[] {
  return values.includes(value) ? values.filter(item => item !== value) : [...values, value]
}

const SHAPE_OPTIONS = gameNames()

const SOURCE_OPTIONS: { value: Source | 'both'; label: string }[] = [
  { value: 'both', label: 'Any' },
  { value: 'chesscom', label: SOURCE_LABEL.chesscom },
  { value: 'lichess', label: SOURCE_LABEL.lichess },
  { value: 'upload', label: SOURCE_LABEL.upload },
]

const ARRIVAL_OPTIONS: { value: 'played' | 'transposed'; label: string }[] = [
  { value: 'played', label: 'Played into' },
  { value: 'transposed', label: 'Transposed in' },
]

const Side = ({ color }: { color: Color }) => (
  <>
    <span
      aria-hidden="true"
      className={`w-[11px] h-[11px] rounded-full ${color === 'white' ? 'bg-ink' : 'border-[1.5px] border-ink-2'}`}
    />
    {COLOR_LABEL[color]}
  </>
)

const COLOR_OPTIONS: { value: Color | 'both'; label: React.ReactNode }[] = [
  { value: 'both', label: 'Either' },
  { value: 'white', label: <Side color="white" /> },
  { value: 'black', label: <Side color="black" /> },
]

const MISTAKE_OPTIONS: { value: NonNullable<Filters['mistakes']>; label: string }[] = [
  { value: 'analysed', label: 'Analysed' },
  { value: 'unanalysed', label: 'Not analysed yet' },
  { value: 'stale', label: 'Analysed by an older build' },
  { value: 'blunder', label: 'Has a blunder' },
  { value: 'mistake', label: 'Has a mistake' },
  { value: 'clean', label: 'No blunder or mistake' },
]

const CLASS_NAME: Record<string, string> = {
  bullet: 'Bullet',
  blitz: 'Blitz',
  rapid: 'Rapid',
  classical: 'Classical',
  daily: 'Daily',
}

/** One thing narrowing a slice, as the pill that names it and the press that lifts it. */
export interface FilterPill {
  key: string
  label: string
  onRemove: () => void
}

/** One thing narrowing the slice, as the pill that names it and the press that lifts it. */
interface ActiveFilter {
  key: string
  label: string
  clear: Partial<Filters>
}

/** What narrows the slice and has no menu of its own on the bar, a pill each. */
function activeFilters(
  filters: Filters,
  allNodes: OpeningNode[],
  openingTags: StudyTag[],
  games: GameRecord[],
): ActiveFilter[] {
  const active: ActiveFilter[] = []

  if (filters.game) {
    const game = games.find(entry => entry.id === filters.game)
    active.push({ key: 'game', label: game ? `Game against ${game.opponent}` : 'One game', clear: { game: null } })
  }

  for (const id of filters.openingTags) {
    active.push({
      key: `otag:${id}`,
      label: `Opening tag ${studyTagName(id, openingTags)}`,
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
  if (filters.minRating !== null || filters.maxRating !== null) {
    active.push({
      key: 'rating',
      label: filters.maxRating === null ? `Rated ${filters.minRating} or more` : filters.minRating === null ? `Rated ${filters.maxRating} or less` : `Rated ${filters.minRating} to ${filters.maxRating}`,
      clear: { minRating: null, maxRating: null },
    })
  }
  if (filters.ratingList) {
    active.push({
      key: 'ratingList',
      label: filters.ratingList === NO_LIST ? 'No rating list' : `${filters.ratingList} rated`,
      clear: { ratingList: null },
    })
  }
  if (filters.endedIn) {
    const phase = gamePhases().find(entry => entry.label === filters.endedIn)
    active.push({
      key: 'endedIn',
      label: `Ended in ${phase ? phase.name : filters.endedIn}`,
      clear: { endedIn: null },
    })
  }
  for (const entry of filters.decidedIn) {
    const label = entry.replace(/^-/, '')
    const name = deciders().find(decider => decider.label === label)?.name ?? label
    active.push({
      key: `decided:${entry}`,
      label: `${entry === label ? 'D' : 'Not d'}ecided ${label === BY_CLOCK ? 'by the clock' : `in ${name}`}`,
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
      label: filters.reviewed === 'yes' ? 'Reviewed' : 'Not reviewed',
      clear: { reviewed: null },
    })
  }
  if (filters.tag) {
    active.push({ key: 'tag', label: `Mistake tag ${tagName(filters.tag)}`, clear: { tag: null } })
  }

  return active
}


/** The picked controls in a word: a class where all of it is on, the clocks where not. */
function controlsInWords(picked: string[], available: ControlOption[]): string {
  if (picked.length === 0) return 'Any'
  let left = picked
  const words: string[] = []
  for (const group of controlsByClass(available)) {
    const keys = group.controls.map(control => control.key)
    if (keys.every(key => left.includes(key))) {
      left = left.filter(key => !keys.includes(key))
      words.push(CLASS_NAME[group.timeClass])
    }
  }
  words.push(...left.map(key => available.find(control => control.key === key)?.label ?? key))
  return words.length > 2 ? `${words.length} picked` : words.join(', ')
}

/** What the page adds to the bar: the filter of the moves out of those games. */
export interface MovesFilter {
  rows: React.ReactNode
  active: number
  pills: FilterPill[]
  onReset: () => void
  /** What the sheet's button says it will show. */
  count: string
}

/**
 * The one scope control, on every page that reads a slice of your games: the five filters
 * used on every visit, each showing its value, and a sheet holding all of them. Whatever
 * else is set is a blue pill after them, so nothing narrowing the slice is out of sight.
 */
export default function FilterBar({
  filters,
  setFilters,
  patch,
  games,
  scoped,
  allNodes,
  openings,
  openingTags = [],
  availableControls,
  arrivals,
  moves,
  colorPicked = false,
}: {
  filters: Filters
  setFilters: (next: Filters) => void
  patch: (next: Partial<Filters>) => void
  games: GameRecord[]
  scoped: GameRecord[]
  allNodes: OpeningNode[]
  openings: OpeningLine[]
  openingTags?: StudyTag[]
  availableControls: ControlOption[]
  /** How the slice splits by move order, or null when no one line is picked. */
  arrivals?: { played: number; transposed: number } | null
  moves?: MovesFilter
  /** The page picks the colour itself, so it is not asked for again here. */
  colorPicked?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<'games' | 'moves'>('games')
  const { opening, source, color, timeControls, since } = filters

  const pills: FilterPill[] = [
    ...activeFilters(filters, allNodes, openingTags, games).map(item => ({
      key: item.key,
      label: item.label,
      onRemove: () => patch(item.clear),
    })),
    ...(moves?.pills ?? []),
  ]
  const onBar = [
    opening !== ALL_OPENINGS,
    source !== 'both',
    color !== 'both',
    timeControls.length > 0,
    since !== 'all',
  ].filter(Boolean).length
  const gamesActive = onBar + pills.length - (moves?.pills.length ?? 0)
  const active = gamesActive + (moves?.active ?? 0)

  function reset() {
    setFilters(DEFAULT_FILTERS)
    moves?.onReset()
  }

  const node = allNodes.find(entry => entry.opening.id === opening)
  const openingName =
    opening === ALL_OPENINGS ? 'All' : opening === UNCLASSIFIED_OPENING ? 'Not saved' : (node?.opening.name ?? 'Deleted')
  const picker = (close?: () => void) => (
    <OpeningPicker
      value={opening}
      nodes={allNodes}
      onPick={id => {
        patch({ opening: id, arrival: null })
        close?.()
      }}
    />
  )
  const siteRow = (
    <Segmented label="Site" value={source} onChange={value => patch({ source: value })} options={SOURCE_OPTIONS} />
  )
  const colorRow = (
    <Segmented label="Colour" value={color} onChange={value => patch({ color: value })} options={COLOR_OPTIONS} />
  )
  const controls = (
    <ControlRows picked={timeControls} available={availableControls} onChange={next => patch({ timeControls: next })} />
  )

  return (
    <div className="flex items-center gap-2 max-nav:-mx-4 max-nav:px-4 max-nav:overflow-x-auto max-nav:[scrollbar-width:none] nav:flex-wrap">
      <Menu label="Opening" value={openingName} set={opening !== ALL_OPENINGS} width="24rem">
        {picker}
      </Menu>
      <Menu label="Site" value={SOURCE_OPTIONS.find(option => option.value === source)?.label} set={source !== 'both'} width="21rem">
        {() => siteRow}
      </Menu>
      {!colorPicked && (
        <Menu label="Colour" value={color === 'both' ? 'Either' : COLOR_LABEL[color]} set={color !== 'both'}>
          {() => colorRow}
        </Menu>
      )}
      <Menu label="Time control" value={controlsInWords(timeControls, availableControls)} set={timeControls.length > 0} width="24rem">
        {() => <div className="flex flex-col gap-4">{controls}</div>}
      </Menu>
      <Menu
        label="Period"
        value={since === 'all' ? 'All time' : SINCE_OPTIONS.find(option => option.value === since)?.label}
        set={since !== 'all'}
        width="12rem"
      >
        {close => (
          <div className="flex flex-col -m-2">
            {SINCE_OPTIONS.map(option => (
              <PickRow
                key={option.value}
                on={since === option.value}
                onClick={() => {
                  patch({ since: option.value })
                  close()
                }}
              >
                {option.value === 'all' ? 'All time' : `Last ${option.label}`}
              </PickRow>
            ))}
          </div>
        )}
      </Menu>
      <Button kind="default" icon="sliders" onClick={() => setOpen(true)} className="shrink-0">
        All filters
      </Button>
      {pills.map(pill => (
        <button
          key={pill.key}
          type="button"
          onClick={pill.onRemove}
          aria-label={`Remove ${pill.label}`}
          className="inline-flex items-center gap-2 h-[34px] max-nav:h-10 px-3 shrink-0 rounded-control border border-you bg-fill-you text-you text-sm whitespace-nowrap"
        >
          {pill.label}
          <Icon name="close" size="w-3.5 h-3.5" />
        </button>
      ))}
      {active > 0 && (
        <Button kind="quiet" onClick={reset} className="shrink-0">
          Reset
        </Button>
      )}
      <span className="nav:ml-auto text-sm shrink-0">
        <span className="font-semibold text-ink">{scoped.length}</span> game{scoped.length === 1 ? '' : 's'}
      </span>

      <Modal open={open} onClose={() => setOpen(false)} title="All filters" width="35rem">
        {open && (
          <>
            <div className="p-5 flex flex-col gap-5">
              {moves && (
                <Tabs
                  label="What to filter"
                  tabs={[
                    { value: 'games', label: 'Games', count: gamesActive },
                    { value: 'moves', label: 'Moves', count: moves.active },
                  ]}
                  value={tab}
                  onChange={setTab}
                />
              )}
              {moves && tab === 'moves' ? (
                moves.rows
              ) : (
                <>
                  <FilterRow label="Opening">{picker()}</FilterRow>
                  {openings.length === 0 && (
                    <p className="text-sm">
                      <Link href="/openings" className={LINK}>
                        Save an opening
                      </Link>{' '}
                      to break these numbers down by line.
                    </p>
                  )}
                  <OpeningTagRow filters={filters} patch={patch} openings={openings} openingTags={openingTags} />
                  {arrivals && (
                    <FilterRow
                      label="Arrived"
                      title="Whether the game played this line's own move order, or reached it from another one"
                    >
                      <Segmented
                        label="Arrived"
                        value={filters.arrival}
                        onChange={value => patch({ arrival: value })}
                        options={[
                          { value: null, label: 'Any' },
                          ...ARRIVAL_OPTIONS.map(option => ({
                            ...option,
                            disabled: arrivals[option.value] === 0,
                          })),
                        ]}
                      />
                    </FilterRow>
                  )}
                  <FilterRow label="Site">{siteRow}</FilterRow>
                  <RatingListRow filters={filters} patch={patch} games={games} />
                  {!colorPicked && <FilterRow label="I played">{colorRow}</FilterRow>}
                  {controls}
                  <MoreGameRows filters={filters} patch={patch} />
                </>
              )}
            </div>
            <div className="sticky bottom-0 flex items-center gap-2 px-5 py-3.5 bg-surface border-t border-line">
              <Button onClick={() => setOpen(false)}>
                {moves && tab === 'moves' ? moves.count : `Show ${scoped.length} game${scoped.length === 1 ? '' : 's'}`}
              </Button>
              {active > 0 && (
                <Button kind="quiet" onClick={reset}>
                  Reset
                </Button>
              )}
            </div>
          </>
        )}
      </Modal>
    </div>
  )
}

function PickRow({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={`flex items-center gap-2 px-2.5 py-1.5 rounded-control text-left text-sm ${
        on ? 'bg-fill-you text-you' : 'text-ink-2 hover:bg-raised hover:text-ink'
      }`}
    >
      {children}
    </button>
  )
}

/** A saved line, found by its name or its moves rather than scrolled to. */
function OpeningPicker({
  value,
  nodes,
  onPick,
}: {
  value: string
  nodes: OpeningNode[]
  onPick: (id: string) => void
}) {
  const [text, setText] = useState('')
  const wanted = text.trim().toLowerCase().replaceAll('. ', '.')
  const found = useMemo(
    () =>
      wanted === ''
        ? nodes
        : nodes.filter(node =>
            `${openingLabel(node.opening)} ${formatMoves(node.opening.moves)}`.toLowerCase().replaceAll('. ', '.').includes(wanted),
          ),
    [nodes, wanted],
  )
  return (
    <div className="w-full flex flex-col gap-2">
      <Search value={text} onChange={setText} placeholder={`Search your ${nodes.length} saved lines`} />
      <div className="flex flex-col max-h-64 overflow-y-auto">
        {wanted === '' && (
          <>
            <PickRow on={value === ALL_OPENINGS} onClick={() => onPick(ALL_OPENINGS)}>
              All openings
            </PickRow>
            <PickRow on={value === UNCLASSIFIED_OPENING} onClick={() => onPick(UNCLASSIFIED_OPENING)}>
              Not in a saved opening
            </PickRow>
          </>
        )}
        {found.map(node => (
          <PickRow key={node.opening.id} on={value === node.opening.id} onClick={() => onPick(node.opening.id)}>
            <span style={{ paddingLeft: wanted === '' ? `${node.depth}rem` : 0 }}>{openingLabel(node.opening)}</span>
          </PickRow>
        ))}
        {found.length === 0 && <p className="px-2.5 py-1.5 text-sm text-ink-3">No saved line matches.</p>}
      </div>
    </div>
  )
}

function OpeningTagRow({
  filters,
  patch,
  openings,
  openingTags,
}: {
  filters: Filters
  patch: (next: Partial<Filters>) => void
  openings: OpeningLine[]
  openingTags: StudyTag[]
}) {
  const ids = [
    ...new Set([...orderedStudyTags([...openingTagsInUse(openings).keys()], openingTags), ...filters.openingTags]),
  ]
  if (ids.length === 0) return null
  return (
    <FilterRow label="Opening tags" title="Games reaching any saved line carrying one of these tags">
      {ids.map(id => (
        <Chip
          key={id}
          active={filters.openingTags.includes(id)}
          onClick={() => patch({ openingTags: toggle(filters.openingTags, id) })}
        >
          {studyTagName(id, openingTags)}
        </Chip>
      ))}
    </FilterRow>
  )
}

/** The ratings your over-the-board games count towards. Only there once a game names one. */
function RatingListRow({
  filters: { ratingList },
  patch,
  games,
}: {
  filters: Filters
  patch: (next: Partial<Filters>) => void
  games: GameRecord[]
}) {
  const lists = [...new Set(games.flatMap(game => game.ratingList ?? []))].sort()
  if (lists.length === 0) return null
  return (
    <FilterRow label="OTB rating" title="The list an over-the-board game was rated on">
      {[...lists, NO_LIST].map(list => (
        <Chip key={list} active={ratingList === list} onClick={() => patch({ ratingList: ratingList === list ? null : list })}>
          {list === NO_LIST ? 'No list set' : list}
        </Chip>
      ))}
    </FilterRow>
  )
}

/**
 * Two widths of one question. A class stands for every control rated in it, and is half on
 * when only some of them are; a class that is on shows its clocks, where pressing one clock
 * of a full class narrows to that clock.
 */
function ControlRows({
  picked,
  available,
  onChange,
}: {
  picked: string[]
  available: ControlOption[]
  onChange: (next: string[]) => void
}) {
  const classes = controlsByClass(available)
  return (
    <>
      <FilterRow label="Time control">
        {classes.map(group => {
          const keys = group.controls.map(control => control.key)
          const on = keys.filter(key => picked.includes(key)).length
          return (
            <Chip
              key={group.timeClass}
              active={on === keys.length}
              partial={on > 0 && on < keys.length}
              onClick={() => onChange(toggleClass(picked, keys))}
            >
              {CLASS_NAME[group.timeClass]}
              {keys.length === 1 && ` ${group.controls[0].label}`}
            </Chip>
          )
        })}
      </FilterRow>
      {classes
        .filter(group => group.controls.length > 1 && group.controls.some(control => picked.includes(control.key)))
        .map(group => {
          const keys = group.controls.map(control => control.key)
          const all = keys.every(key => picked.includes(key))
          const others = picked.filter(key => !keys.includes(key))
          return (
            <FilterRow key={group.timeClass} label={`${CLASS_NAME[group.timeClass]} clocks`}>
              {group.controls.map(control => (
                <Chip
                  key={control.key}
                  active={picked.includes(control.key)}
                  onClick={() => onChange(all ? [...others, control.key] : toggle(picked, control.key))}
                >
                  {control.label}
                </Chip>
              ))}
            </FilterRow>
          )
        })}
    </>
  )
}

/** The rows that live only in the sheet. */
function MoreGameRows({ filters, patch }: { filters: Filters; patch: (next: Partial<Filters>) => void }) {
  const { endedIn, decidedIn, shape, mistakes, reviewed, minRating, maxRating, since } = filters
  const select = `${INPUT} w-full`
  return (
    <>
      <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2 *:*:last:w-full">
        <FilterRow label="Played within">
          <select
            aria-label="Played within"
            value={since}
            onChange={event => patch({ since: event.target.value as Filters['since'] })}
            className={select}
          >
            {SINCE_OPTIONS.map(option => (
              <option key={option.value} value={option.value}>
                {option.value === 'all' ? 'All time' : option.label}
              </option>
            ))}
          </select>
        </FilterRow>
        <FilterRow label="Ended in">
          <select
            aria-label="Ended in"
            value={endedIn ?? ''}
            onChange={event => patch({ endedIn: event.target.value || null })}
            className={select}
          >
            <option value="">Any phase</option>
            {gamePhases().map(phase => (
              <option key={phase.label} value={phase.label}>
                {phase.name}, {phaseRange(phase)}
              </option>
            ))}
          </select>
        </FilterRow>
        <FilterRow label="How the game went" title="Only analysed games have this, so it hides the others">
          <select
            aria-label="How the game went"
            value={shape ?? ''}
            onChange={event => patch({ shape: event.target.value || null })}
            className={select}
          >
            <option value="">Any</option>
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
        <FilterRow label="Engine">
          <select
            aria-label="Engine"
            value={mistakes ?? ''}
            onChange={event => patch({ mistakes: (event.target.value || null) as Filters['mistakes'] })}
            className={select}
          >
            <option value="">Any game</option>
            {MISTAKE_OPTIONS.map(option => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </FilterRow>
      </div>

      <FilterRow
        label="Decided in"
        title="Where the game was won, lost or levelled for good. Press again for games that were not, and again for either"
      >
        {deciders().map(({ label, name }, index) => {
          const phase = gamePhases().find(one => one.label === label)
          const words = phase ? phaseRange(phase, index === 0) : 'The clock'
          const without = decidedIn.includes(`-${label}`)
          return (
            <Chip
              key={label}
              active={decidedIn.includes(label)}
              excluded={without}
              onClick={() => patch({ decidedIn: cycleDecider(decidedIn, label) })}
              title={
                label === BY_CLOCK
                  ? 'Time changed the result: a won or level game lost on time, or a lost or level one won'
                  : name
              }
            >
              {without ? `Not ${words.toLowerCase()}` : words}
            </Chip>
          )
        })}
      </FilterRow>

      <FilterRow label="Review">
        <Segmented<Filters['reviewed']>
          label="Review"
          value={reviewed}
          onChange={value => patch({ reviewed: value })}
          options={[
            { value: null, label: 'Any' },
            { value: 'yes', label: 'Reviewed' },
            { value: 'no', label: 'Not reviewed' },
          ]}
        />
      </FilterRow>

      <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2 *:*:last:w-full">
        {(['minRating', 'maxRating'] as const).map(key => (
          <FilterRow
            key={key}
            label={key === 'minRating' ? 'My rating from' : 'To'}
            title="Your own rating after the game, not the opponent's"
          >
            <input
              type="number"
              inputMode="numeric"
              value={(key === 'minRating' ? minRating : maxRating) ?? ''}
              onChange={event => patch({ [key]: event.target.value ? Number(event.target.value) : null })}
              placeholder={key === 'minRating' ? 'Lowest' : 'Highest'}
              aria-label={key === 'minRating' ? 'Lowest rating' : 'Highest rating'}
              className={select}
            />
          </FilterRow>
        ))}
      </div>
    </>
  )
}
