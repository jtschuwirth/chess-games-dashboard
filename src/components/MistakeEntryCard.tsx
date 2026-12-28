'use client'

import Button from '@/components/Button'
import Chip from '@/components/Chip'
import RemovableTag from '@/components/ui/RemovableTag'
import { useState } from 'react'
import EntryQuestions from '@/components/EntryQuestions'
import MoveLinks from '@/components/MoveLinks'
import ProposedMoves, { type ProposedRow, type Verdict } from '@/components/ProposedMoves'
import StarToggle from '@/components/StarToggle'
import TagLinks from '@/components/TagLinks'
import TagPicker from '@/components/TagPicker'
import WrittenTag from '@/components/WrittenTag'
import { ENGINE_DEPTH } from '@/lib/analysis'
import { parseLine, plyLabel } from '@/lib/board'
import {
  betterMovesOf,
  formatEval,
  markColor,
  proposedHasContent,
  proposedText,
  repeatsOf,
  verdictKey,
  type MistakeCandidate,
} from '@/lib/review'
import { tagName, type TagGroup } from '@/lib/tags'
import type { Color, MistakeRepeat, ProposedMove, ReviewedMistake } from '@/types/chess'
import { Label } from '@/components/Label'

/** One mistake's write-up, in the shape the card edits. */
export interface EntryDraft {
  ply: number
  san: string
  moveNumber: number
  /** Other moves this entry covers: you made this same mistake there too. */
  repeats: MistakeRepeat[]
  intent: string
  cause: string
  signal: string
  better: ProposedRow[]
  tags: string[]
  unreasonable: boolean
  /** Worth meeting again: `/learn` can drill the starred moves alone. */
  starred: boolean
  patternIds: string[]
  studyIds: string[]
  cpBefore: number | null
  cpAfter: number | null
}

export function entryDraft(mistake: ReviewedMistake): EntryDraft {
  return {
    ply: mistake.ply,
    san: mistake.san,
    moveNumber: mistake.moveNumber,
    repeats: repeatsOf(mistake),
    intent: mistake.intent ?? '',
    cause: mistake.cause,
    signal: mistake.signal,
    better: betterMovesOf(mistake).map(move => ({
      input: proposedText(move),
      why: move.why,
      rejected: move.rejected === true,
    })),
    tags: mistake.tags,
    unreasonable: mistake.unreasonable,
    starred: mistake.starred === true,
    patternIds: mistake.patternIds ?? [],
    studyIds: mistake.studyIds ?? [],
    cpBefore: mistake.cpBefore,
    cpAfter: mistake.cpAfter,
  }
}

/** A fresh card for a move, with one empty line row to write in. */
export function blankEntry(
  move: { ply: number; san: string; moveNumber: number },
  cpBefore: number | null,
  cpAfter: number | null,
): EntryDraft {
  return {
    ply: move.ply,
    san: move.san,
    moveNumber: move.moveNumber,
    repeats: [],
    intent: '',
    cause: '',
    signal: '',
    better: [{ input: '', why: '' }],
    tags: [],
    unreasonable: false,
    starred: false,
    patternIds: [],
    studyIds: [],
    cpBefore,
    cpAfter,
  }
}

/**
 * The rows of a card, in the shape they are stored in.
 *
 * Anything written is kept: the legal prefix as the line, and what you typed beside it
 * where the two differ, so a mistyped move comes back to be fixed rather than retyped.
 * Only a row nobody touched goes.
 */
export function toProposed(fenBefore: string | null, rows: ProposedRow[]): ProposedMove[] {
  return rows
    .map(row => {
      const typed = row.input.trim()
      const parsed = fenBefore ? parseLine(fenBefore, row.input) : null
      const line = parsed?.line ?? []
      const move: ProposedMove = { line, why: row.why.trim() }
      if (typed !== line.join(' ')) move.text = typed
      // set only when true, so a line you would play stores nothing extra
      if (row.rejected) move.rejected = true
      return move
    })
    .filter(proposedHasContent)
}

/** The card as it is stored. Optional fields are left out rather than undefined. */
export function entryOf(draft: EntryDraft, fenBefore: string | null): ReviewedMistake {
  return {
    ply: draft.ply,
    san: draft.san,
    moveNumber: draft.moveNumber,
    // only when there are any: Firestore rejects a document carrying `undefined`
    ...(draft.repeats.length > 0 ? { repeats: draft.repeats } : {}),
    intent: draft.intent.trim(),
    cause: draft.cause.trim(),
    signal: draft.signal.trim(),
    betterMoves: toProposed(fenBefore, draft.better),
    tags: draft.tags,
    unreasonable: draft.unreasonable,
    ...(draft.starred ? { starred: true } : {}),
    ...(draft.patternIds.length > 0 ? { patternIds: draft.patternIds } : {}),
    ...(draft.studyIds.length > 0 ? { studyIds: draft.studyIds } : {}),
    cpBefore: draft.cpBefore,
    cpAfter: draft.cpAfter,
  }
}


/**
 * One mistake taken apart: the game view's review card, and the write-up form the drill
 * and the mistakes dialog open. One component, so the questions, the lines with their
 * readings, the tags, the links, the repeats
 * and the escape hatch are the same wherever a move is written up. How it saves is the
 * caller's — the game view saves a move or the whole review, the form saves one entry —
 * so the controls for that come in as `actions`.
 */
export default function MistakeEntryCard({
  userId,
  draft,
  onChange,
  color,
  fenBefore,
  verdicts,
  candidates,
  tagGroups,
  patternTags,
  actions,
  folded,
  onToggleFold,
  onShowPly,
  afterLines,
}: {
  userId: string
  draft: EntryDraft
  onChange: (changes: Partial<EntryDraft>) => void
  /** Your colour, so every evaluation reads from White's side either way. */
  color: Color
  /** The position before the move, or null when it cannot be read. */
  fenBefore: string | null
  /** The engine's readings, the move played and every ply of every line. */
  verdicts: Record<string, Verdict>
  /** Marked moves nobody has claimed, which this entry can take as repeats. */
  candidates: MistakeCandidate[]
  tagGroups: TagGroup[]
  patternTags: string[]
  /** How this card saves, and how it is taken away. */
  actions?: React.ReactNode
  /** Folded is the caller's to hold, since a review folds its saved entries on load. */
  folded?: boolean
  onToggleFold?: () => void
  /** Puts the move on the caller's board, where there is one. */
  onShowPly?: () => void
  /** Anything the caller adds under the lines. */
  afterLines?: React.ReactNode
}) {
  // derived, picking the first tag would close the picker under you
  const [tagsOpen, setTagsOpen] = useState(true)

  // once the engine has read the move you played, show that rather than whatever the
  // stored analysis said, so the card is comparable with the lines below it
  const judged = fenBefore ? verdicts[verdictKey(fenBefore, draft.san)] : undefined
  const live = judged && judged !== 'failed' ? judged : null
  const shownBefore = live ? live.cpBefore : draft.cpBefore
  const shownAfter = live ? live.cpAfter : draft.cpAfter

  return (
    <div
      data-review-ply={draft.ply}
      className="@container flex flex-col gap-4 min-w-0"
    >
      <div className="flex items-center gap-2 flex-wrap">
        {onToggleFold && (
          <Button
            kind="quiet"
            size="sm"
            icon={folded ? 'right' : 'down'}
            onClick={onToggleFold}
            title={folded ? 'Open this move' : 'Fold this move away'}
            aria-label={folded ? 'Open this move' : 'Fold this move away'}
            aria-expanded={!folded}
            className="-ml-1.5"
          />
        )}
        {onShowPly ? (
          <button
            type="button"
            onClick={onShowPly}
            className="font-semibold text-ink hover:underline"
            title="Show this position on the board"
          >
            {plyLabel(draft.ply, draft.san)}
          </button>
        ) : (
          <span className="font-semibold text-ink">{plyLabel(draft.ply, draft.san)}</span>
        )}
        {shownBefore !== null && (
          <span
            className="text-sm"
            title={
              live
                ? `Depth ${ENGINE_DEPTH}, from White's side, the same depth as everything below`
                : "From White's side, the way a board shows it"
            }
          >
            {formatEval(shownBefore, color)} <span className="text-ink-3">to</span> {formatEval(shownAfter, color)}
          </span>
        )}
        <StarToggle
          on={draft.starred}
          onToggle={() => onChange({ starred: !draft.starred })}
          label="Star for practice"
          title={draft.starred ? 'Starred. Practice can deal these on their own' : 'Star for practice'}
        />
        {folded && !draft.unreasonable && (
          <WrittenTag
            answers={[
              ['Why did I play it?', draft.intent.trim().length > 0],
              ['Why is it a mistake?', draft.cause.trim().length > 0],
              ['What could I have seen?', draft.signal.trim().length > 0],
            ]}
            tags={draft.tags}
            rows={draft.better}
          />
        )}
        {actions && <span className="ml-auto flex items-center gap-2">{actions}</span>}
      </div>

      {folded ? (
        <>
          <p className="text-sm text-ink-3 line-clamp-2">
            {[
              draft.unreasonable && 'Hard to find',
              !draft.unreasonable && draft.tags.map(id => tagName(id, tagGroups)).join(', '),
              // what went wrong says the most about the move in one line
              draft.cause.trim() || draft.intent.trim() || draft.signal.trim(),
            ]
              .filter(Boolean)
              .join(' · ') || 'Nothing written down yet.'}
          </p>
          <TagLinks tags={draft.tags} groups={tagGroups} />
        </>
      ) : (
        <>
          {!draft.unreasonable && (
            <EntryQuestions
              intent={draft.intent}
              cause={draft.cause}
              signal={draft.signal}
              onChange={changes => onChange(changes)}
            />
          )}

          <ProposedMoves
            label="What would I play instead?"
            ply={draft.ply}
            rows={draft.better}
            fenBefore={fenBefore}
            color={color}
            verdicts={verdicts}
            onChange={better => onChange({ better })}
            linePlaceholder="Nd5 Bxe7 Qxe7"
            whyPlaceholder="Holds f6 and keeps the h-file shut, so the queen has nothing to come to."
            addLabel="Add another line"
          />
          {afterLines}

          <div className="flex flex-col gap-2">
            <Label>Tags</Label>
            <TagPicker
              tags={draft.tags}
              open={tagsOpen}
              onToggleOpen={() => setTagsOpen(value => !value)}
              onChange={tags => onChange({ tags })}
              patternTags={patternTags}
              groups={tagGroups}
            />
          </div>

          <MoveLinks
            userId={userId}
            patternIds={draft.patternIds}
            studyIds={draft.studyIds}
            onChange={links => onChange(links)}
          />

          {/*
            The same idea missed for several moves running is one mistake, not four.
            Attaching the later moves here keeps them out of the entry list and out of the
            tag counts, while still recording that it went on.
          */}
          {!draft.unreasonable && (
            <div className="flex flex-col gap-1.5">
              <Label
                hint={
                  candidates.length === 0 && draft.repeats.length === 0
                    ? 'Every other marked move is already spoken for.'
                    : undefined
                }
              >
                Same mistake at
              </Label>
              <div className="flex gap-1.5 flex-wrap">
                {draft.repeats.map(repeat => (
                  <RemovableTag
                    key={repeat.ply}
                    title="This one is its own mistake after all"
                    onRemove={() => onChange({ repeats: draft.repeats.filter(entry => entry.ply !== repeat.ply) })}
                  >
                    {plyLabel(repeat.ply, repeat.san)}
                  </RemovableTag>
                ))}
                {candidates.map(move => (
                  <Chip
                    key={move.ply}
                    active={false}
                    onClick={() =>
                      onChange({
                        repeats: [
                          ...draft.repeats,
                          { ply: move.ply, san: move.san, moveNumber: move.moveNumber },
                        ].sort((a, b) => a.ply - b.ply),
                      })
                    }
                    title="The same mistake as this entry, so it is not written up again"
                  >
                    {plyLabel(move.ply, move.san)}
                    <span className={markColor(move.tag)}>{move.tag}</span>
                  </Chip>
                ))}
              </div>
            </div>
          )}

          <label className="flex items-start gap-2.5 text-sm text-ink cursor-pointer">
            <input
              type="checkbox"
              checked={draft.unreasonable}
              onChange={event => onChange({ unreasonable: event.target.checked })}
              className="mt-[3px] w-4 h-4 accent-you"
            />
            <span>
              Hard to find: I had no clear way to see it
              <span className="block text-ink-3">
                It stays recorded and is left out of the tag counts.
              </span>
            </span>
          </label>
        </>
      )}
    </div>
  )
}
