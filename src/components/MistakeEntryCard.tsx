'use client'

import { useState } from 'react'
import EntryQuestions from '@/components/EntryQuestions'
import MoveLinks from '@/components/MoveLinks'
import ProposedMoves, { type ProposedRow, type Verdict } from '@/components/ProposedMoves'
import RefutationWalk from '@/components/RefutationWalk'
import StarToggle from '@/components/StarToggle'
import TagPicker from '@/components/TagPicker'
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

function Label({ children, hint }: { children: React.ReactNode; hint?: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-xs font-medium text-zinc-300">{children}</span>
      {hint && <span className="text-xs text-zinc-600">{hint}</span>}
    </div>
  )
}

/**
 * One mistake taken apart: the game view's review card, and the write-up form the drill
 * and the mistakes dialog open. One component, so the questions, the lines with their
 * readings, the engine's choice, the refutation walk, the tags, the links, the repeats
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
  fenAfter,
  verdicts,
  candidates,
  tagGroups,
  patternTags,
  actions,
  folded,
  onToggleFold,
  onShowPly,
  boardLine,
  afterLines,
}: {
  userId: string
  draft: EntryDraft
  onChange: (changes: Partial<EntryDraft>) => void
  /** Your colour, so every evaluation reads from White's side either way. */
  color: Color
  /** The positions either side of the move, or null when they cannot be read. */
  fenBefore: string | null
  fenAfter: string | null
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
  /** The line played out on the caller's board, which the lines can take. */
  boardLine?: string[]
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
      className="border border-zinc-800 rounded-lg p-4 flex flex-col gap-3 bg-zinc-950/40"
    >
      <div className="flex items-center gap-3 flex-wrap">
        {onToggleFold && (
          <button
            type="button"
            onClick={onToggleFold}
            title={folded ? 'Open this move' : 'Fold this move away'}
            aria-label={folded ? 'Open this move' : 'Fold this move away'}
            aria-expanded={!folded}
            className="w-5 h-5 shrink-0 flex items-center justify-center rounded border border-zinc-700 text-zinc-400 hover:border-zinc-500 hover:text-zinc-100 transition-colors leading-none"
          >
            {folded ? '+' : '−'}
          </button>
        )}
        {onShowPly ? (
          <button
            type="button"
            onClick={onShowPly}
            className="font-mono text-sm text-zinc-100 hover:text-white underline decoration-zinc-700 hover:decoration-zinc-400 transition-colors"
            title="Show this position on the board"
          >
            {plyLabel(draft.ply, draft.san)}
          </button>
        ) : (
          <span className="font-mono text-sm text-zinc-100">{plyLabel(draft.ply, draft.san)}</span>
        )}
        {shownBefore !== null && (
          <span
            className="text-xs text-zinc-500 font-mono"
            title={
              live
                ? `Depth ${ENGINE_DEPTH}, from White's side — the same depth as everything below`
                : "From White's side, the way a board shows it"
            }
          >
            {formatEval(shownBefore, color)} → {formatEval(shownAfter, color)}
          </span>
        )}
        <StarToggle
          on={draft.starred}
          onToggle={() => onChange({ starred: !draft.starred })}
          label="Star this move as an exercise"
          title={draft.starred ? 'Starred — drill this one on its own' : 'Star this move as an exercise'}
        />
        {actions && <span className="ml-auto flex items-center gap-3">{actions}</span>}
      </div>

      {folded ? (
        <p className="text-xs text-zinc-500">
          {draft.unreasonable
            ? 'Hard to find'
            : draft.tags.length > 0
              ? draft.tags.map(id => tagName(id, tagGroups)).join(' · ')
              : 'Nothing written down yet.'}
        </p>
      ) : (
        <>
          {!draft.unreasonable && (
            <EntryQuestions
              intent={draft.intent}
              cause={draft.cause}
              signal={draft.signal}
              onChange={changes => onChange(changes)}
              // what they have, a press at a time, so the answer is still yours to find
              afterCause={fenAfter && <RefutationWalk ply={draft.ply} fenAfter={fenAfter} color={color} />}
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
            addLabel="+ another move"
            boardLine={boardLine}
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
            <div className="flex flex-col gap-1.5 border-t border-zinc-800 pt-3">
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
                  <button
                    key={repeat.ply}
                    type="button"
                    onClick={() => onChange({ repeats: draft.repeats.filter(entry => entry.ply !== repeat.ply) })}
                    title="This one is its own mistake after all"
                    className="px-2.5 py-0.5 text-xs rounded-full border border-sky-500/40 bg-sky-500/10 text-sky-300 hover:border-sky-400 transition-colors font-mono"
                  >
                    {plyLabel(repeat.ply, repeat.san)} ×
                  </button>
                ))}
                {candidates.map(move => (
                  <button
                    key={move.ply}
                    type="button"
                    onClick={() =>
                      onChange({
                        repeats: [
                          ...draft.repeats,
                          { ply: move.ply, san: move.san, moveNumber: move.moveNumber },
                        ].sort((a, b) => a.ply - b.ply),
                      })
                    }
                    title="The same mistake as this entry — covered by it, not written up again"
                    className="px-2.5 py-0.5 text-xs rounded-full border border-zinc-800 text-zinc-500 hover:border-zinc-600 hover:text-zinc-300 transition-colors font-mono"
                  >
                    + {plyLabel(move.ply, move.san)}
                    <span className={markColor(move.tag)}> {move.tag}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <label className="flex items-start gap-2 text-xs text-zinc-300 cursor-pointer border-t border-zinc-800 pt-3">
            <input
              type="checkbox"
              checked={draft.unreasonable}
              onChange={event => onChange({ unreasonable: event.target.checked })}
              className="mt-0.5 accent-zinc-400"
            />
            <span>
              Hard to find — no clear way I could have seen it
              <span className="block text-zinc-600">
                Still recorded, but left out of the tag counts: there is no pattern to train
                from a move you had no way of finding.
              </span>
            </span>
          </label>
        </>
      )}
    </div>
  )
}
