'use client'

import { useMemo, useState } from 'react'
import AddLineDialog from '@/components/AddLineDialog'
import TagLinks from '@/components/TagLinks'
import MistakeEntryCard, { blankEntry, entryDraft, entryOf, type EntryDraft } from '@/components/MistakeEntryCard'
import StarToggle from '@/components/StarToggle'
import { parseLine, playMove } from '@/lib/board'
import { saveReviewEntry } from '@/lib/firestore'
import {
  betterMovesOf,
  candidateMoves,
  isBlank,
  lineSteps,
  moveNotesOf,
  proposedText,
  repeatsOf,
  verdictKey,
  withLine,
} from '@/lib/review'
import { tagName, type TagGroup } from '@/lib/tags'
import { useLineVerdicts } from '@/lib/use-line-verdicts'
import type { Color, GameReview, ReviewedMistake, StoredAnalysis } from '@/types/chess'
import Button from '@/components/Button'

/**
 * The same four questions the review form asks, asked where the position is.
 *
 * The drill is the moment a mistake is most worth writing up: you have just been put
 * back in the position, tried something and been told what it was worth — which is the
 * whole of what the form asks you to reconstruct days later, in front of you now. Until
 * this existed the only way to write one was to leave the drill, open the game, find the
 * move and start again, and a write-up that costs a page change is a write-up that does
 * not get made.
 *
 * It is the review form's own card, `MistakeEntryCard`, so it asks everything the game
 * view asks and reads lines the same way; what differs is only how it saves.
 *
 * What it writes is one entry, against the copy of the review the card was handed —
 * `saveReviewEntry` keeps everything else on that review exactly as it was.
 */
export default function DrillReview({
  userId,
  gameId,
  ply,
  san,
  moveNumber,
  fen,
  cpBefore,
  cpAfter,
  review,
  tagGroups,
  patternTags,
  suggested,
  startOpen = false,
  color,
  analysis,
  asked = null,
  onAsked,
  onChange,
}: {
  userId: string
  gameId: string
  ply: number
  san: string
  moveNumber: number
  /** The position before the move, which is what an alternative is parsed against. */
  fen: string
  cpBefore: number | null
  cpAfter: number | null
  /** The game's review as it stands, which is the baseline one entry is written into. */
  review: GameReview | null
  tagGroups: TagGroup[]
  patternTags: string[]
  /**
   * The move you just answered with, offered as the line to write down.
   *
   * It is the one thing this screen knows that the review form does not: you have just
   * produced a move for this position, so the alternative is usually already decided and
   * typing it again is the form asking you to repeat yourself.
   */
  suggested?: string
  /** Opens on the form rather than the summary, for a screen that exists to edit it. */
  startOpen?: boolean
  /** Your colour in the game. */
  color: Color
  /** The game's analysis, so the marked moves can be offered as repeats. */
  analysis?: StoredAnalysis
  /** A line double-clicked under the caller's board, waiting to be told which kind it is. */
  asked?: string[] | null
  onAsked?: (line: string[] | null) => void
  onChange: (review: GameReview | null) => void
}) {
  const entry = review?.mistakes.find(mistake => mistake.ply === ply) ?? null

  const [open, setOpen] = useState(startOpen)
  const fresh = () => (entry ? entryDraft(entry) : blankEntry({ ply, san, moveNumber }, cpBefore, cpAfter))
  const [draft, setDraft] = useState<EntryDraft>(fresh)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const after = useMemo(() => playMove(fen, san)?.fen ?? null, [fen, san])

  /*
   * The move played and every ply of every line, read by the engine the way the game view reads them: the
   * first ply is yours, and the replies alternate. Only while the form is open.
   */
  const checks = useMemo(
    () =>
      open
        ? [
            ...(after ? [{ key: verdictKey(fen, san), fenBefore: fen, fenAfter: after, yours: true }] : []),
            ...draft.better.flatMap(row => {
            const parsed = parseLine(fen, row.input)
            return lineSteps(fen, parsed.line, parsed.fens).map((step, at) => ({
              key: verdictKey(step.before, step.san),
              fenBefore: step.before,
              fenAfter: step.after,
              yours: at % 2 === 0,
            }))
          }),
          ]
        : [],
    [open, draft.better, fen, san, after],
  )
  const verdicts = useLineVerdicts(checks)

  /* marked moves nobody has claimed — not this one, its repeats, another entry, or a note */
  const candidates = useMemo(() => {
    const taken = new Set<number>([ply, ...draft.repeats.map(repeat => repeat.ply)])
    for (const other of review?.mistakes ?? []) {
      if (other.ply === ply) continue
      taken.add(other.ply)
      for (const repeat of repeatsOf(other)) taken.add(repeat.ply)
    }
    for (const note of moveNotesOf(review ?? undefined)) taken.add(note.ply)
    return candidateMoves(analysis).filter(move => !taken.has(move.ply))
  }, [analysis, review, ply, draft.repeats])

  const patch = (changes: Partial<EntryDraft>) => setDraft(current => ({ ...current, ...changes }))

  const toEntry = (from: EntryDraft): ReviewedMistake => entryOf(from, fen)

  async function write(next: ReviewedMistake | null) {
    setSaving(true)
    setError(null)
    try {
      onChange(await saveReviewEntry(userId, gameId, review, ply, next))
      return true
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save that.')
      return false
    } finally {
      setSaving(false)
    }
  }

  async function save() {
    if (saving) return
    if (await write(toEntry(draft))) setOpen(false)
  }

  /**
   * A line off the board. With the form open it is one more row of what you are writing,
   * saved with the rest of it; with it closed there is nothing else to wait for, so it
   * saves on the press like the star.
   */
  async function addLine(line: string, rejected: boolean) {
    if (open) {
      setDraft(current => ({ ...current, better: withLine(current.better, line, rejected) }))
      return
    }
    if (saving) return
    const from = fresh()
    await write(toEntry({ ...from, better: withLine(from.better, line, rejected) }))
  }

  const dialog = (
    <AddLineDialog ply={ply} line={asked} onAdd={addLine} onClose={() => onAsked?.(null)} />
  )

  /**
   * The star writes on the press, like a sheet's, and needs nothing else written.
   *
   * It is a field on an entry, so on a move with none it writes an entry carrying the star
   * alone, and taking the star off such an entry removes it rather than
   * leaving an empty write-up behind.
   */
  async function star() {
    if (saving) return
    if (!entry) {
      await write(toEntry({ ...blankEntry({ ply, san, moveNumber }, cpBefore, cpAfter), starred: true }))
      return
    }
    if (entry.starred && isBlank(entry)) {
      await write(null)
      return
    }
    const next = { ...entry }
    if (entry.starred) delete next.starred
    else next.starred = true
    await write(next)
  }

  async function remove() {
    if (!entry || saving) return
    if (await write(null)) {
      setDraft(blankEntry({ ply, san, moveNumber }, cpBefore, cpAfter))
      setOpen(false)
    }
  }

  if (open) {
    return (
      <div className="flex flex-col gap-3 border-t border-zinc-800 pt-3">
        {dialog}
        <span className="text-xs uppercase tracking-wide text-zinc-500">
          {entry ? 'Edit this write-up' : 'Write this one up'}
        </span>
        <MistakeEntryCard
          userId={userId}
          draft={draft}
          onChange={patch}
          color={color}
          fenBefore={fen}
          verdicts={verdicts}
          candidates={candidates}
          tagGroups={tagGroups}
          patternTags={patternTags}
          afterLines={
            suggested && (
              <button
                type="button"
                onClick={() => patch({ better: withLine(draft.better, suggested) })}
                className="self-start text-xs text-zinc-500 hover:text-zinc-200 transition-colors"
              >
                use <span className="font-mono text-zinc-300">{suggested}</span>, the move you just played
              </button>
            )
          }
        />

        <div className="flex items-center gap-3 flex-wrap">
          <Button
            busy={saving}
            onClick={save}
          >
            Save this move
          </Button>
          <button
            onClick={() => {
              setDraft(fresh())
              setOpen(false)
            }}
            className="text-xs text-zinc-500 hover:text-zinc-200 transition-colors"
          >
            Cancel
          </button>
          {entry && (
            <button
              onClick={remove}
              disabled={saving}
              className="text-xs text-red-400/80 hover:text-red-300 transition-colors ml-auto disabled:opacity-40"
            >
              Remove
            </button>
          )}
        </div>

        {error && <p className="text-xs text-red-400">{error}</p>}
      </div>
    )
  }

  // a blank entry is not a write-up, so the move still offers to be written up
  const written = entry !== null && !isBlank(entry)

  return (
    <div className="flex flex-col gap-2 border-t border-zinc-800 pt-3">
      {dialog}
      {written && (
        <div className="flex flex-col gap-1 text-sm">
          {entry.intent && (
            <p className="text-zinc-400">
              <span className="text-zinc-600">What I was going for:</span> {entry.intent}
            </p>
          )}
          {entry.cause && (
            <p className="text-zinc-400">
              <span className="text-zinc-600">Why it is a mistake:</span> {entry.cause}
            </p>
          )}
          {entry.signal && (
            <p className="text-zinc-400">
              <span className="text-zinc-600">What I could have seen:</span> {entry.signal}
            </p>
          )}
          {betterMovesOf(entry).map((move, at) => (
            <p key={at} className="text-zinc-400">
              <span className="text-zinc-600">{move.rejected ? 'Ruled out:' : 'Would play:'}</span>{' '}
              <span className="font-mono text-zinc-300">{proposedText(move)}</span> {move.why}
            </p>
          ))}
          {entry.tags.length > 0 && (
            <div className="flex gap-1.5 flex-wrap pt-0.5">
              {entry.tags.map(tag => (
                <span
                  key={tag}
                  className="px-2 py-0.5 text-xs rounded-full border border-zinc-700 text-zinc-400"
                >
                  {tagName(tag, tagGroups)}
                </span>
              ))}
            </div>
          )}
          <TagLinks tags={entry.tags} groups={tagGroups} />
        </div>
      )}

      <div className="flex items-center gap-3 flex-wrap text-xs">
        {written ? (
          <>
            <StarToggle
              on={entry.starred === true}
              onToggle={star}
              label="Worth meeting again — drilled on its own under “from my starred moves”"
              size="w-3.5 h-3.5"
            />
            {entry.unreasonable && <span className="text-zinc-600">Marked hard to find</span>}
            <button
              onClick={() => {
                setDraft(fresh())
                setOpen(true)
              }}
              className="text-zinc-500 hover:text-zinc-200 transition-colors ml-auto"
            >
              Edit the write-up
            </button>
          </>
        ) : (
          <>
            <StarToggle
              on={entry?.starred === true}
              onToggle={star}
              label="Worth meeting again — drilled on its own under “from my starred moves”"
              size="w-3.5 h-3.5"
            />
            <button
              onClick={() => {
                setDraft(fresh())
                setOpen(true)
              }}
              className="text-zinc-500 hover:text-zinc-200 transition-colors"
            >
              + Write this one up
            </button>
          </>
        )}
        {saving && <span className="text-zinc-600">saving…</span>}
        {error && <span className="text-red-400">{error}</span>}
      </div>
    </div>
  )
}