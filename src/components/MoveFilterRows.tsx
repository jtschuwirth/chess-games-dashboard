'use client'

import { useMemo } from 'react'
import Chip from '@/components/Chip'
import EndingRow from '@/components/EndingRow'
import { FilterRow, MoreFilters, Segmented } from '@/components/FilterPanel'
import PieceSprites, { PieceIcon } from '@/components/PieceSprites'
import { THINK_BANDS } from '@/lib/accuracy'
import { gamePhases } from '@/lib/clocks'
import {
  BOARD_PIECES,
  BREADTHS_IN,
  PIECES,
  PIECE_LABEL,
  NO_TAG,
  STOOD_IN,
  activeMarks,
  countBy,
  except,
  matchesMistake,
  toggleIn,
  type MistakeFilter,
  type MoveFacts,
  type Tri,
} from '@/lib/mistakes'
import { ARCS, ARC_LABEL } from '@/lib/shape'
import { groupTags } from '@/lib/tags'
import { BREADTH_LABEL, STANDING_INK, STANDING_LABEL } from '@/lib/verdict'

/**
 * The moves filter: every question this app can ask of one move, as rows.
 *
 * The mistakes page and the drill both narrow a set of moves, and they used to do it
 * with two different sets of rows — one had the piece and the clock, the other how the
 * game went — so "the same question" depended on which page you were on. This is the one
 * set, and each page hands it the moves it is narrowing.
 *
 * Every chip is counted with the *other* rows in force and not its own, so it says what
 * pressing it would give you. The counts are not drawn; they decide which chips are dead
 * and what the tooltip says. A chip that is on stays pressable even at zero, or a saved
 * slice could light a filter with no way off it.
 */
function countTags(facts: MoveFacts[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const fact of facts) {
    for (const tag of fact.tags.length > 0 ? fact.tags : [NO_TAG]) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1)
    }
  }
  return counts
}

export default function MoveFilterRows({
  facts,
  filter,
  onChange,
  noun = 'move',
}: {
  /** The moves before this filter is applied. */
  facts: MoveFacts[]
  filter: MistakeFilter
  onChange: (update: (current: MistakeFilter) => MistakeFilter) => void
  /** What one of them is called on this page, for the tooltips. */
  noun?: string
}) {
  const counted = (row: keyof MistakeFilter) =>
    facts.filter(fact => matchesMistake(fact, except(filter, row)))
  const counts = useMemo(() => {
    const by = <T extends string>(row: keyof MistakeFilter, of: (fact: MoveFacts) => T) =>
      countBy(counted(row), of)
    return {
      marks: by('marks', fact => fact.tag ?? ''),
      pieces: by('pieces', fact => fact.piece ?? ''),
      phases: by('phases', fact => fact.phase ?? ''),
      think: by('think', fact => fact.thinkBand ?? ''),
      stood: by('stood', fact => fact.stood ?? ''),
      breadth: by('breadth', fact => fact.breadth ?? ''),
      arcs: by('arcs', fact => fact.arc ?? ''),
      reviewed: by('reviewed', fact => (fact.reviewed ? 'yes' : 'no')),
      starred: by('starred', fact => (fact.starred ? 'yes' : 'no')),
      hard: by('hard', fact => (fact.hard ? 'yes' : 'no')),
      // a move counts once under each tag it carries, and once under "no tag" if it has none
      tags: countTags(counted('tags')),
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [facts, filter])
  const marks = useMemo(() => activeMarks(), [])
  const read = facts.filter(fact => fact.breadth !== null).length
  const tagIds = new Set([...counts.tags.keys(), ...filter.tags])
  tagIds.delete(NO_TAG)

  const plural = (count: number) => `${count} ${noun}${count === 1 ? '' : 's'}`
  const list = <K extends keyof MistakeFilter>(row: K, value: string) => {
    const on = (filter[row] as string[]).includes(value)
    const count = (counts[row as keyof typeof counts] as Map<string, number>).get(value) ?? 0
    return {
      count,
      on,
      props: {
        active: on,
        disabled: count === 0 && !on,
        onClick: () =>
          onChange(current => ({ ...current, [row]: toggleIn(current[row] as string[], value) })),
      },
    }
  }
  const tagChip = (name: string, ids: string[]) => {
    const on = ids.some(id => filter.tags.includes(id))
    const count = ids.reduce((sum, id) => sum + (counts.tags.get(id) ?? 0), 0)
    return (
      <Chip
        key={ids[0]}
        active={on}
        disabled={count === 0 && !on}
        title={plural(count)}
        onClick={() =>
          onChange(current => ({
            ...current,
            tags: on ? current.tags.filter(tag => !ids.includes(tag)) : [...current.tags, ...ids],
          }))
        }
      >
        {name}
      </Chip>
    )
  }
  const tri = (row: 'reviewed' | 'starred' | 'hard', label: string, yes: string, no: string) => {
    const by = counts[row]
    const options: { value: Tri; label: string; title: string }[] = [
      { value: 'any', label: 'Any', title: plural((by.get('yes') ?? 0) + (by.get('no') ?? 0)) },
      { value: 'yes', label: yes, title: plural(by.get('yes') ?? 0) },
      { value: 'no', label: no, title: plural(by.get('no') ?? 0) },
    ]
    return (
      <FilterRow label={label} inline>
        <Segmented
          label={label}
          options={options}
          value={filter[row]}
          onChange={value => onChange(current => ({ ...current, [row]: value }))}
        />
      </FilterRow>
    )
  }

  return (
    <>
      {/* defines the symbols the piece chips point at; draws nothing itself */}
      <PieceSprites />

      <div className="flex flex-col gap-5">
        {tri('reviewed', 'Reviewed', 'Yes', 'No')}
        {tri('starred', 'Starred', 'Yes', 'No')}
        {tri('hard', 'Hard to find', 'Yes', 'No')}
      </div>

      <FilterRow label="Mark">
        {marks.map(mark => {
          const chip = list('marks', mark)
          return (
            <Chip key={mark} {...chip.props} title={plural(chip.count)}>
              <span className="font-mono">{mark}</span>
            </Chip>
          )
        })}
      </FilterRow>

      <FilterRow
        label="Where I stood"
        title="The band you were in before you played it — the axis the verdict is named from. A narrow band is left more easily than a wide one, and winning and losing have no ceiling or floor to fall through."
      >
        {STOOD_IN.map(stood => {
          const chip = list('stood', stood)
          return (
            <Chip key={stood} {...chip.props} title={`${plural(chip.count)} played from ${STANDING_LABEL[stood]}`}>
              <span className={chip.on ? '' : STANDING_INK[stood]}>{STANDING_LABEL[stood]}</span>
            </Chip>
          )
        })}
      </FilterRow>

      <FilterRow
        label="Played in"
        title="When the move was played, in your own move numbers — not how long the game lasted"
      >
        {gamePhases().map(phase => {
          const chip = list('phases', phase.label)
          return (
            <Chip key={phase.label} {...chip.props} title={`Moves ${phase.label} — ${plural(chip.count)}`}>
              {phase.name}
            </Chip>
          )
        })}
      </FilterRow>

      <FilterRow
        label="On the board"
        title="What either side still had. Press once for positions with the piece, again for positions without it, again for either"
      >
        {BOARD_PIECES.map(piece => {
          const without = `-${piece}`
          const others = filter.board.filter(want => want !== piece && want !== without)
          const rest = facts.filter(fact => matchesMistake(fact, { ...filter, board: others }))
          const has = rest.filter(fact => fact.board.includes(piece)).length
          const lacks = rest.length - has
          const state = filter.board.includes(piece) ? 'with' : filter.board.includes(without) ? 'without' : 'either'
          // any, with, without and round again, stepping over one that would leave nothing
          const next =
            state === 'either' && has > 0 ? [piece] : state !== 'without' && lacks > 0 ? [without] : []
          const name = PIECE_LABEL[piece].toLowerCase()
          return (
            <Chip
              key={piece}
              active={state === 'with'}
              excluded={state === 'without'}
              disabled={state === 'either' && rest.length === 0}
              onClick={() => onChange(current => ({ ...current, board: [...others, ...next] }))}
              title={`${
                state === 'with' ? `With a ${name}` : state === 'without' ? `No ${name}s` : `With or without a ${name}`
              } — ${plural(has)} with, ${lacks} without`}
            >
              <span className="relative inline-flex">
                <span className={state === 'without' ? 'opacity-70' : ''}>
                  <PieceIcon piece={piece} color="white" size="w-4 h-4" />
                </span>
                {state === 'without' && (
                  <svg viewBox="0 0 16 16" className="absolute inset-0 w-4 h-4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                    <path d="M2 14L14 2" />
                  </svg>
                )}
              </span>
            </Chip>
          )
        })}
      </FilterRow>

      <EndingRow facts={facts} filter={filter} onChange={onChange} noun={noun} />

      <FilterRow label="Piece moved" title="The piece you played, not what was on the board">
        {PIECES.map(piece => {
          const chip = list('pieces', piece)
          return (
            <Chip key={piece} {...chip.props} title={`${PIECE_LABEL[piece]} — ${plural(chip.count)}`}>
              <PieceIcon piece={piece} color="white" size="w-4 h-4" />
            </Chip>
          )
        })}
      </FilterRow>

      <FilterRow
        label="Thought for"
        title="Seconds you spent on the move itself, read off the game's own clock readings"
      >
        {THINK_BANDS.map(band => {
          const chip = list('think', band.label)
          return (
            <Chip key={band.label} {...chip.props} title={plural(chip.count)}>
              {band.label}
            </Chip>
          )
        })}
      </FilterRow>

      <FilterRow
        label="Position was"
        title="What the position asked for: sharp is a line to find, tight a few playable moves, stable one that forgave anything. Only the moves the second pass has read carry this."
      >
        {BREADTHS_IN.map(breadth => {
          const chip = list('breadth', breadth)
          return (
            <Chip key={breadth} {...chip.props} title={`${BREADTH_LABEL[breadth]} — ${plural(chip.count)}`}>
              {breadth}
            </Chip>
          )
        })}
        {read < facts.length && (
          <span className="text-[11px] text-zinc-600">
            {read} of {facts.length} read
          </span>
        )}
      </FilterRow>

      <FilterRow
        label="How the game went"
        title="What became of the game the move came out of, read off its own eval graph"
      >
        {ARCS.map(arc => {
          const chip = list('arcs', arc)
          return (
            <Chip key={arc} {...chip.props} title={`${plural(chip.count)} from a game you ${ARC_LABEL[arc]}`}>
              {ARC_LABEL[arc]}
            </Chip>
          )
        })}
      </FilterRow>

      {/*
        Only once a square is picked: sixty-four chips would be a board drawn badly. The
        mistakes page's heatmap is what sets it, and this is the record of what it chose.
      */}
      {filter.squares.length > 0 && (
        <FilterRow label="Square" title="Picked off the board">
          {filter.squares.map(square => (
            <Chip
              key={square}
              active
              onClick={() =>
                onChange(current => ({ ...current, squares: toggleIn(current.squares, square) }))
              }
              title={`Stop showing only ${square}`}
            >
              <span className="font-mono">{square}</span>
              <span className="text-zinc-500"> ✕</span>
            </Chip>
          ))}
        </FilterRow>
      )}

      {/*
        The tags its write-up carries, behind More filters: most moves have none, and a
        row of twenty chips would push the rows used every visit down the panel.
      */}
      <MoreFilters id="moves-more" hint="Tags" active={filter.tags.length > 0 ? 1 : 0}>
        {groupTags(tagIds).map(group => (
          <FilterRow
            key={group.tags[0].ids[0]}
            label={group.name}
            title="The tags on the move's write-up — any of the ones picked, in any group"
          >
            {group.tags.map(tag => tagChip(tag.name, tag.ids))}
          </FilterRow>
        ))}
        <FilterRow label="Untagged">{tagChip('no tag', [NO_TAG])}</FilterRow>
      </MoreFilters>
    </>
  )
}
