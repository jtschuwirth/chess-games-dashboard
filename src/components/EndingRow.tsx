'use client'

import { useMemo, useState } from 'react'
import Chip from '@/components/Chip'
import { FilterRow, Segmented } from '@/components/FilterPanel'
import { PieceIcon } from '@/components/PieceSprites'
import { INPUT_SM } from '@/components/ui'
import { endingOfBoard, endingParts, parseEnding } from '@/lib/endgame'
import { except, matchesMistake, toggleIn, type MistakeFilter, type MoveFacts, type Piece, type Tri } from '@/lib/mistakes'

/** How many of the endings you reach are offered; any other can be typed. */
const OFFERED = 12

type Size = 'exact' | 'shape'

/**
 * Endings by name: rook and pawn against rook, whichever side of it you had.
 *
 * The ones offered come off your own moves, most of them first, and are ordered before
 * any other row is applied so they do not move about as you narrow.
 */
export default function EndingRow({
  facts,
  filter,
  onChange,
  noun,
}: {
  facts: MoveFacts[]
  filter: MistakeFilter
  onChange: (update: (current: MistakeFilter) => MistakeFilter) => void
  noun: string
}) {
  const [size, setSize] = useState<Size>(() => (filter.endings.some(key => key.includes(':')) ? 'shape' : 'exact'))
  const [typed, setTyped] = useState('')

  const offered = useMemo(() => {
    const counts = { exact: new Map<string, number>(), shape: new Map<string, number>() }
    for (const fact of facts) {
      const ending = endingOfBoard(fact.board)
      for (const one of ['exact', 'shape'] as const) {
        if (ending.offered[one]) counts[one].set(ending[one], (counts[one].get(ending[one]) ?? 0) + 1)
      }
    }
    const most = (one: Size) =>
      [...counts[one]]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, OFFERED)
        .map(([key]) => key)
    return { exact: most('exact'), shape: most('shape') }
  }, [facts])

  const counts = useMemo(() => {
    const endings = new Map<string, number>()
    // the stronger side is only read while an ending is picked, so it is asked by hand here
    for (const fact of facts) {
      if (!matchesMistake(fact, except(filter, 'endings'))) continue
      const ending = endingOfBoard(fact.board)
      if (filter.stronger !== 'any' && ending.stronger !== (filter.stronger === 'yes')) continue
      for (const key of [ending.exact, ending.shape]) endings.set(key, (endings.get(key) ?? 0) + 1)
    }
    return endings
  }, [facts, filter])

  const read = parseEnding(typed)
  const keys = [...new Set([...offered[size], ...filter.endings])]

  const toggle = (key: string) =>
    onChange(current => {
      const endings = toggleIn(current.endings, key)
      return { ...current, endings, stronger: endings.length > 0 ? current.stronger : 'any' }
    })

  return (
    <FilterRow
      label="Endgame"
      title="What each side had left besides the kings, stronger side first — whichever of the two was yours"
    >
      <Segmented<Size>
        label="Pawns"
        value={size}
        onChange={setSize}
        options={[
          { value: 'exact', label: 'Exact pawns' },
          { value: 'shape', label: 'Pawn difference', title: 'Every ending with those pieces and that many pawns more or fewer' },
        ]}
      />
      {keys.map(key => {
        const on = filter.endings.includes(key)
        const count = counts.get(key) ?? 0
        return (
          <Chip
            key={key}
            active={on}
            disabled={count === 0 && !on}
            onClick={() => toggle(key)}
            title={`${endingName(key)} — ${count} ${noun}${count === 1 ? '' : 's'}`}
          >
            <EndingIcons ending={key} />
            <span className="text-zinc-500 tabular-nums">{count}</span>
          </Chip>
        )
      })}
      <form
        className="flex gap-2"
        onSubmit={event => {
          event.preventDefault()
          if (!read) return
          const key = read[size]
          if (!filter.endings.includes(key)) toggle(key)
          setTyped('')
        }}
      >
        <input
          value={typed}
          onChange={event => setTyped(event.target.value)}
          placeholder="RP v R"
          aria-label="Another ending, stronger side or weaker side first"
          aria-invalid={typed !== '' && !read}
          autoCapitalize="characters"
          autoComplete="off"
          className={`${INPUT_SM} w-28`}
        />
        <button
          type="submit"
          disabled={!read}
          className="px-3 text-[13px] font-medium rounded-lg border border-zinc-800 text-zinc-300 hover:border-zinc-600 transition-colors disabled:opacity-40"
        >
          Add
        </button>
      </form>
      {filter.endings.length > 0 && (
        <Segmented<Tri>
          label="Which side was yours"
          value={filter.stronger}
          onChange={stronger => onChange(current => ({ ...current, stronger }))}
          options={[
            { value: 'any', label: 'Either side' },
            { value: 'yes', label: 'I was stronger' },
            { value: 'no', label: 'I was weaker' },
          ]}
        />
      )}
    </FilterRow>
  )
}

/** `rp-r` as `K+R+P v K+R`, for the tooltip and a screen reader. */
export function endingName(key: string): string {
  const { strong, weak, pawns } = endingParts(key)
  const side = (men: string) => men.toUpperCase() || 'K'
  const difference =
    pawns === null ? '' : pawns === 0 ? ', same pawns' : `, ${Math.abs(pawns)} pawn${Math.abs(pawns) === 1 ? '' : 's'} ${pawns > 0 ? 'more' : 'fewer'}`
  return `${side(strong)} v ${side(weak)}${difference}`
}

function EndingIcons({ ending }: { ending: string }) {
  const { strong, weak, pawns } = endingParts(ending)
  const side = (men: string) => (
    <span className="inline-flex -space-x-1">
      {[...(men || 'k')].map((piece, index) => (
        <PieceIcon key={index} piece={piece as Piece} color="white" size="w-4 h-4" />
      ))}
    </span>
  )
  return (
    <span className="inline-flex items-center gap-1" aria-hidden="true">
      {side(strong)}
      <span className="text-zinc-500 text-[11px]">v</span>
      {side(weak)}
      {pawns !== null && (
        <span className="inline-flex items-center ml-0.5 tabular-nums">
          {pawns > 0 ? `+${pawns}` : pawns < 0 ? `−${-pawns}` : '='}
          <PieceIcon piece="p" color="white" size="w-3.5 h-3.5" />
        </span>
      )}
    </span>
  )
}
