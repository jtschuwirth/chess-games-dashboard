'use client'

import ProposedMoves, { type ProposedRow, type Verdict } from '@/components/ProposedMoves'
import TagLinks from '@/components/TagLinks'
import TagPicker from '@/components/TagPicker'
import WrittenTag from '@/components/WrittenTag'
import { ENGINE_DEPTH } from '@/lib/analysis'
import { plyLabel } from '@/lib/board'
import { formatEval, PLAN_OUTCOMES } from '@/lib/review'
import { tagName, type TagGroup } from '@/lib/tags'
import type { Color, PlanOutcome } from '@/types/chess'
import Button from '@/components/Button'
import { Label } from '@/components/Label'
import { TEXTAREA } from '@/components/ui'
import Segmented from '@/components/ui/Segmented'
import Tag from '@/components/ui/Tag'

/** A note being written. The editor's working shape, parsed into a `MoveNote` on save. */
export interface NoteDraft {
  ply: number
  san: string
  moveNumber: number
  note: string
  outcome?: PlanOutcome
  hindsight: string
  tags: string[]
  lines: ProposedRow[]
  cpBefore: number | null
  cpAfter: number | null
}


/**
 * One move worth remembering, written up without the root-cause questions.
 *
 * It is the same card as a mistake minus the three questions that presume something
 * went wrong — so it keeps the parts that are about the move rather than about the
 * fault: what you want to say, what to file it under, and the lines you were weighing.
 * It says it is a note beside the move, since the two kinds of entry sit in one form.
 */
export default function MoveNoteCard({
  draft,
  yours,
  color,
  fenBefore,
  folded,
  onToggleFold,
  tagsOpen,
  onToggleTags,
  onChange,
  remove,
  save,
  onShowPly,
  verdicts,
  patternTags,
  tagGroups,
  live,
}: {
  draft: NoteDraft
  /** Whether this is your move. Theirs reads differently and is judged differently. */
  yours: boolean
  color: Color
  fenBefore: string | null
  folded: boolean
  onToggleFold: () => void
  tagsOpen: boolean
  onToggleTags: () => void
  onChange: (changes: Partial<NoteDraft>) => void
  /** Taking it off the review, which the form owns because it writes. */
  remove: React.ReactNode
  /** Saving this note on its own, rendered by the form that knows what is unsaved. */
  save?: React.ReactNode
  onShowPly: () => void
  verdicts: Record<string, Verdict>
  patternTags: string[]
  tagGroups: TagGroup[]
  /** The engine's reading of the move you played, once it has one. */
  live: { cpBefore: number; cpAfter: number } | null
}) {
  const shownBefore = live ? live.cpBefore : draft.cpBefore
  const shownAfter = live ? live.cpAfter : draft.cpAfter

  return (
    <div className="flex flex-col gap-4 min-w-0">
      <div className="flex items-center gap-2 flex-wrap">
        <Button
          kind="quiet"
          size="sm"
          icon={folded ? 'right' : 'down'}
          onClick={onToggleFold}
          title={folded ? 'Open this note' : 'Fold this note away'}
          aria-label={folded ? 'Open this note' : 'Fold this note away'}
          aria-expanded={!folded}
          className="-ml-1.5"
        />
        <button
          type="button"
          onClick={onShowPly}
          className="font-semibold text-ink hover:underline"
          title="Show this position on the board"
        >
          {plyLabel(draft.ply, draft.san)}
        </button>
        <Tag>{yours ? 'Note' : 'Note on their move'}</Tag>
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
        {folded && (
          <WrittenTag
            answers={
              yours
                ? [
                    ['What was my plan?', draft.note.trim().length > 0],
                    ['Was it the right plan?', draft.outcome !== undefined],
                    // a right plan needs no reason; a better one does
                    ...(draft.outcome === 'other'
                      ? [['Why, looking back?', draft.hindsight.trim().length > 0] as [string, boolean]]
                      : []),
                  ]
                : [['What did they do here?', draft.note.trim().length > 0]]
            }
            tags={draft.tags}
            rows={draft.lines}
          />
        )}
        <span className="ml-auto flex items-center gap-2">
          {/* the page's own control, so a note saves by itself like an entry does */}
          {save}
          {remove}
        </span>
      </div>

      {folded ? (
        <>
          <p className="text-sm text-ink-3 line-clamp-2">
            {[
              PLAN_OUTCOMES.find(option => option.value === draft.outcome)?.label,
              draft.note.trim(),
              draft.tags.map(id => tagName(id, tagGroups)).join(', '),
            ]
              .filter(Boolean)
              .join(' · ') || 'Nothing written yet.'}
          </p>
          <TagLinks tags={draft.tags} groups={tagGroups} />
        </>
      ) : (
        <>
          <label className="flex flex-col gap-1.5">
            <Label>{yours ? 'What was my plan, and why this move?' : 'What did they do here?'}</Label>
            <textarea
              value={draft.note}
              onChange={event => onChange({ note: event.target.value })}
              rows={3}
              placeholder={
                yours
                  ? 'Attack on the kingside: the rook goes to g3 and the queen to h5.'
                  : 'They gave up the outpost to win a pawn. This is the move I should have been hoping for.'
              }
              className={TEXTAREA}
            />
          </label>

          {yours && (
            <div className="flex flex-col gap-1.5">
              <Label>Looking back, was it the right plan?</Label>
              <Segmented<PlanOutcome | undefined>
                label="Was it the right plan?"
                options={PLAN_OUTCOMES}
                value={draft.outcome}
                // pressing the picked one again takes it back
                onChange={outcome => onChange({ outcome: outcome === draft.outcome ? undefined : outcome })}
              />
              <textarea
                value={draft.hindsight}
                onChange={event => onChange({ hindsight: event.target.value })}
                rows={2}
                aria-label="Why, looking back"
                placeholder="The attack had run out. Trading rooks left me with the queenside majority."
                className={TEXTAREA}
              />
            </div>
          )}

          <ProposedMoves
            label={yours ? 'What else was I choosing between?' : 'What else could they have played?'}
            hint={
              yours
                ? 'The move you did not play, and why'
                : 'What you were expecting instead'
            }
            ply={draft.ply}
            rows={draft.lines}
            fenBefore={fenBefore}
            color={color}
            verdicts={verdicts}
            onChange={lines => onChange({ lines })}
            linePlaceholder="Nd5 Bxe7 Qxe7"
            whyPlaceholder="Wins the bishop pair but gives up the outpost. I went the other way."
            addLabel="Add another line"
          />

          <div className="flex flex-col gap-2">
            <Label>Tags</Label>
            <TagPicker
              tags={draft.tags}
              open={tagsOpen}
              onToggleOpen={onToggleTags}
              onChange={tags => onChange({ tags })}
              patternTags={patternTags}
              groups={tagGroups}
            />
          </div>
        </>
      )}
    </div>
  )
}
