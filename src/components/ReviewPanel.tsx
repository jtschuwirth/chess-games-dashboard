'use client'

import { useState } from 'react'
import Button from '@/components/Button'
import Panel from '@/components/Section'
import { Meter, Stat, StatRow } from '@/components/ui/Figures'
import { EmptyState } from '@/components/ui/States'
import { aggregateTags, reviewQueue, reviewSummary } from '@/lib/review'
import type { GameRecord } from '@/types/chess'

const TOP = 12

/**
 * The tags your reviews carry, added up: which ideas keep costing you games. An entry you
 * marked hard to find is left out, the rule the tag filter uses, so a row and the games
 * behind it are the same set.
 */
export default function ReviewPanel({
  games,
  activeTag,
  onPickTag,
  hrefFor,
  patternTags = [],
}: {
  games: GameRecord[]
  activeTag: string | null
  onPickTag: (tag: string | null) => void
  /** The game view for one game, with the current filters carried along. */
  hrefFor: (game: GameRecord) => string
  /** Your patterns' names, so a tag that is one reads as a Pattern rather than your own. */
  patternTags?: string[]
}) {
  const [all, setAll] = useState(false)
  const summary = reviewSummary(games)
  const tags = aggregateTags(games, new Set(patternTags))
  const queue = reviewQueue(games)
  const shown = all ? tags : tags.slice(0, TOP)
  const worst = tags[0]?.count ?? 1
  const next = queue.length > 0 && (
    <Button kind="default" href={hrefFor(queue[0])}>
      Review the next game
    </Button>
  )

  return (
    <>
      <StatRow>
        <Stat value={summary.reviewed} label="games reviewed" />
        <Stat
          value={summary.waiting}
          label="waiting for a review"
          title="Analysed games with a blunder or mistake and no review yet"
        />
        <Stat value={summary.mistakes} label="mistakes written up" />
        <Stat value={summary.untagged} label="of those carry no tag" />
        <Stat
          value={summary.unreasonable}
          label="hard to find"
          title="You had no clear way to see them, so they are left out of the counts"
        />
      </StatRow>
      <Panel flush title="By tag" actions={next}>
        {tags.length === 0 ? (
          <EmptyState title="No tagged mistakes yet">
            Open a game, write up a move that went wrong and tag it. The tags add up here.
          </EmptyState>
        ) : (
          <>
            <table className="tbl">
              <thead>
                <tr>
                  <th className="nav:w-[32%]">Tag</th>
                  <th className="hide-m w-[16%]">Group</th>
                  <th className="hide-m">
                    <span className="sr-only">Share</span>
                  </th>
                  <th className="r w-[10%]">Times</th>
                  <th className="r w-[10%]">Games</th>
                  <th className="r w-[10%]">Lost</th>
                </tr>
              </thead>
              <tbody>
                {shown.map(entry => {
                  const on = activeTag === entry.tag
                  return (
                    <tr key={entry.tag} className={on ? 'on' : ''}>
                      <th scope="row">
                        <button
                          type="button"
                          aria-pressed={on}
                          onClick={() => onPickTag(on ? null : entry.tag)}
                          title={on ? 'Clear the tag filter' : `Show only games tagged "${entry.name}"`}
                          className="text-left hover:underline"
                        >
                          {entry.name}
                        </button>
                      </th>
                      <td className="hide-m text-ink-3">{entry.group}</td>
                      <td className="hide-m">
                        <Meter share={entry.count / worst} tone="mistake" />
                      </td>
                      <td className="r text-ink">{entry.count}</td>
                      <td className="r">{entry.games}</td>
                      <td className="r">{entry.losses}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {tags.length > TOP && (
              <div className="px-4 nav:px-5 py-3 border-t border-line">
                <Button kind="quiet" onClick={() => setAll(current => !current)}>
                  {all ? 'Show fewer' : `Show ${tags.length - TOP} more tags`}
                </Button>
              </div>
            )}
          </>
        )}
      </Panel>
    </>
  )
}
