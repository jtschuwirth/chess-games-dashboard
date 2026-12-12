'use client'

import { useMemo, useState } from 'react'
import StarToggle from '@/components/StarToggle'
import EntryQuestions, { EntryLabel } from '@/components/EntryQuestions'
import MoveLinks from '@/components/MoveLinks'
import ProposedMoves, { EMPTY_ROW, type ProposedRow } from '@/components/ProposedMoves'
import TagPicker from '@/components/TagPicker'
import { parseLine, playMove } from '@/lib/board'
import RefutationWalk from '@/components/RefutationWalk'
import { lineSteps, verdictKey } from '@/lib/review'
import { useLineVerdicts } from '@/lib/use-line-verdicts'
import { saveReviewEntry } from '@/lib/firestore'
import { betterMovesOf, isStarOnly, missingFrom, proposedHasContent } from '@/lib/review'
import { tagName, type TagGroup } from '@/lib/tags'
import type { GameReview, ProposedMove, ReviewedMistake } from '@/types/chess'


type Row = ProposedRow

interface Draft {
  intent: string
  cause: string
  signal: string
  better: Row[]
  tags: string[]
  unreasonable: boolean
  starred: boolean
  patternIds: string[]
  studyIds: string[]
}

function rowsFrom(entry: ReviewedMistake | null): Row[] {
  const moves = entry ? betterMovesOf(entry) : []
  const rows = moves.map(move => ({
    input: move.text ?? move.line.join(' '),
    why: move.why,
    ...(move.rejected ? { rejected: true } : {}),
  }))
  return rows.length > 0 ? rows : [EMPTY_ROW]
}

function draftFrom(entry: ReviewedMistake | null): Draft {
  return {
    intent: entry?.intent ?? '',
    cause: entry?.cause ?? '',
    signal: entry?.signal ?? '',
    better: rowsFrom(entry),
    tags: entry?.tags ?? [],
    unreasonable: entry?.unreasonable ?? false,
    starred: entry?.starred === true,
    patternIds: entry?.patternIds ?? [],
    studyIds: entry?.studyIds ?? [],
  }
}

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
 * It is deliberately **not** the review form. No repeats, no refutation walk, no engine
 * readings under each line — those belong to a screen where you are going over a whole
 * game and picking which moves decided it. Here there is one move and it has already
 * been picked for you.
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
  onChange: (review: GameReview | null) => void
}) {
  const entry = review?.mistakes.find(mistake => mistake.ply === ply) ?? null

  const [open, setOpen] = useState(startOpen)
  const [draft, setDraft] = useState<Draft>(() => draftFrom(entry))
  const [tagsOpen, setTagsOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  /*
   * Every ply of every line, read by the engine the way the game view reads them: the
   * first ply is yours, and the replies alternate. Only while the form is open.
   */
  const checks = useMemo(
    () =>
      open
        ? draft.better.flatMap(row => {
            const parsed = parseLine(fen, row.input)
            return lineSteps(fen, parsed.line, parsed.fens).map((step, at) => ({
              key: verdictKey(step.before, step.san),
              fenBefore: step.before,
              fenAfter: step.after,
              yours: at % 2 === 0,
            }))
          })
        : [],
    [open, draft.better, fen],
  )
  const verdicts = useLineVerdicts(checks)
  /* you are the side to move in the position before your move */
  const mover = fen.split(' ')[1] === 'b' ? 'black' : 'white'
  const after = useMemo(() => playMove(fen, san)?.fen ?? null, [fen, san])

  const patch = (changes: Partial<Draft>) => setDraft(current => ({ ...current, ...changes }))

  /** The same shape `toMistake` builds one screen along, minus what this form cannot ask. */
  function toEntry(from: Draft): ReviewedMistake {
    const better: ProposedMove[] = from.better
      .map(row => {
        const typed = row.input.trim()
        const line = parseLine(fen, row.input).line
        const move: ProposedMove = { line, why: row.why.trim() }
        // what you typed is kept where it did not all parse, so a slip comes back to be
        // fixed rather than being thrown away with the reason written beside it
        if (typed !== line.join(' ')) move.text = typed
        // set only when true, so a line you would play stores nothing extra
        if (row.rejected) move.rejected = true
        return move
      })
      .filter(proposedHasContent)

    return {
      ply,
      san,
      moveNumber,
      // the repeats an entry may already carry are not this form's to drop
      ...(entry?.repeats && entry.repeats.length > 0 ? { repeats: entry.repeats } : {}),
      intent: from.intent.trim(),
      cause: from.cause.trim(),
      signal: from.signal.trim(),
      betterMoves: better,
      tags: from.tags,
      unreasonable: from.unreasonable,
      // set only when true: an undefined field rejects the whole document, and an entry
      // nobody starred is not wrong for carrying nothing
      ...(from.starred ? { starred: true } : {}),
      ...(from.patternIds.length > 0 ? { patternIds: from.patternIds } : {}),
      ...(from.studyIds.length > 0 ? { studyIds: from.studyIds } : {}),
      cpBefore: entry?.cpBefore ?? cpBefore,
      cpAfter: entry?.cpAfter ?? cpAfter,
    }
  }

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

  const blocked = missingFrom(toEntry(draft))

  async function save() {
    if (blocked || saving) return
    if (await write(toEntry(draft))) setOpen(false)
  }

  /**
   * The star writes on the press, like a sheet's, and needs nothing else written.
   *
   * It is a field on an entry, so on a move with none it writes an entry carrying the star
   * alone (`isStarOnly`), and taking the star off such an entry removes it rather than
   * leaving an empty write-up behind.
   */
  async function star() {
    if (saving) return
    if (!entry) {
      await write(toEntry({ ...draftFrom(null), starred: true }))
      return
    }
    if (isStarOnly(entry)) {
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
      setDraft(draftFrom(null))
      setOpen(false)
    }
  }

  if (open) {
    return (
      <div className="flex flex-col gap-4 border-t border-zinc-800 pt-3">
        <div className="flex items-center gap-2">
          <span className="text-xs uppercase tracking-wide text-zinc-500">
            {entry ? 'Edit this write-up' : 'Write this one up'}
          </span>
          <StarToggle
            on={draft.starred}
            onToggle={() => patch({ starred: !draft.starred })}
            label="Worth meeting again — drilled on its own under “from my starred moves”"
            size="w-3.5 h-3.5"
          />
        </div>

        {!draft.unreasonable && (
          <EntryQuestions
            intent={draft.intent}
            cause={draft.cause}
            signal={draft.signal}
            onChange={changes => patch(changes)}
            afterCause={after && <RefutationWalk ply={ply} fenAfter={after} color={mover} />}
          />
        )}

        <ProposedMoves
          label="What would I play instead?"
          ply={ply}
          rows={draft.better}
          fenBefore={fen}
          color={mover}
          verdicts={verdicts}
          onChange={better => patch({ better })}
          linePlaceholder="Nd5 Bxe7 Qxe7"
          whyPlaceholder="Holds f6 and keeps the h-file shut, so the queen has nothing to come to."
          addLabel="+ another move"
        />
        {suggested && (
          <button
            type="button"
            onClick={() => {
              const empty = draft.better.findIndex(row => row.input.trim().length === 0)
              patch({
                better:
                  empty === -1
                    ? [...draft.better, { input: suggested, why: '' }]
                    : draft.better.map((row, at) => (at === empty ? { ...row, input: suggested } : row)),
              })
            }}
            className="self-start text-xs text-zinc-500 hover:text-zinc-200 transition-colors"
          >
            use <span className="font-mono text-zinc-300">{suggested}</span>, the move you just played
          </button>
        )}

        <div className="flex flex-col gap-2">
          <EntryLabel>Tags</EntryLabel>
        <TagPicker
          tags={draft.tags}
          open={tagsOpen}
          onToggleOpen={() => setTagsOpen(value => !value)}
          onChange={tags => patch({ tags })}
          patternTags={patternTags}
          groups={tagGroups}
        />
        </div>

        <MoveLinks
          userId={userId}
          patternIds={draft.patternIds}
          studyIds={draft.studyIds}
          onChange={links => patch(links)}
        />

        <label className="flex items-center gap-2 text-xs text-zinc-400">
          <input
            type="checkbox"
            checked={draft.unreasonable}
            onChange={event => patch({ unreasonable: event.target.checked })}
            className="accent-zinc-400"
          />
          Hard to find — no clear way I could have seen it
        </label>

        <div className="flex items-center gap-3 flex-wrap">
          <button
            onClick={save}
            disabled={saving || blocked !== null}
            title={blocked ?? undefined}
            className="px-3 py-1.5 text-xs font-medium bg-zinc-100 text-zinc-900 rounded-lg hover:bg-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {saving ? 'Saving…' : 'Save this move'}
          </button>
          {/* the refusal is said rather than hidden, so the button is not merely dead */}
          {blocked && <span className="text-xs text-zinc-600">{blocked}</span>}
          <button
            onClick={() => {
              setDraft(draftFrom(entry))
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

  // a star alone is not a write-up, so the move still offers to be written up
  const written = entry !== null && !isStarOnly(entry)

  return (
    <div className="flex flex-col gap-2 border-t border-zinc-800 pt-3">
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
                setDraft(draftFrom(entry))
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
                setDraft(draftFrom(entry))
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