'use client'

import ProposedMoves, { type ProposedRow, type Verdict } from '@/components/ProposedMoves'
import TagLinks from '@/components/TagLinks'
import TagPicker from '@/components/TagPicker'
import { ENGINE_DEPTH } from '@/lib/analysis'
import { plyLabel } from '@/lib/board'
import { formatEval } from '@/lib/review'
import { tagName, type TagGroup } from '@/lib/tags'
import type { Color } from '@/types/chess'
import Button from '@/components/Button'
import { Label } from '@/components/Label'
import { TEXTAREA } from '@/components/ui'
import Tag from '@/components/ui/Tag'

/** A note being written. The editor's working shape, parsed into a `MoveNote` on save. */
export interface NoteDraft {
  ply: number
  san: string
  moveNumber: number
  note: string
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
  onRemove,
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
  onRemove: () => void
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
        <span className="ml-auto flex items-center gap-2">
          {/* the page's own control, so a note saves by itself like an entry does */}
          {save}
          <Button kind="quiet" size="sm" onClick={onRemove}>
            Remove
          </Button>
        </span>
      </div>

      {folded ? (
        <>
          <p className="text-sm text-ink-3 truncate">
            {draft.tags.length > 0
              ? draft.tags.map(id => tagName(id, tagGroups)).join(', ')
              : draft.note.trim() || 'Nothing written yet.'}
          </p>
          <TagLinks tags={draft.tags} groups={tagGroups} />
        </>
      ) : (
        <>
          <label className="flex flex-col gap-1.5">
            <Label>{yours ? 'What is worth saying?' : 'What did they do here?'}</Label>
            <textarea
              value={draft.note}
              onChange={event => onChange({ note: event.target.value })}
              rows={3}
              placeholder={
                yours
                  ? 'The knight is going to f5 via e2 and there is nothing they can do about it.'
                  : 'They gave up the outpost to win a pawn. This is the move I should have been hoping for.'
              }
              className={TEXTAREA}
            />
          </label>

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
