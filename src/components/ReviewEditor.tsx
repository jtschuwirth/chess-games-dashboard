'use client'

import { useEffect, useMemo, useState } from 'react'
import MoveNoteCard, { type NoteDraft } from '@/components/MoveNoteCard'
import { EMPTY_ROW, type ProposedRow } from '@/components/ProposedMoves'
import AddLineDialog from '@/components/AddLineDialog'
import MistakeEntryCard, { blankEntry, entryDraft, entryOf, toProposed, type EntryDraft } from '@/components/MistakeEntryCard'
import { parseLine, plyLabel, type Ply } from '@/lib/board'
import { formatDuration, longestThinks, type LongThink } from '@/lib/clocks'
import { terminateEngine } from '@/lib/engine'
import { queueBusy } from '@/lib/analysis-queue'
import { deleteReview, saveReview } from '@/lib/firestore'
import {
  candidateMoves,
  formatEval,
  isBlank,
  markColor,
  lineSteps,
  moveNotesOf,
  noteHasContent,
  proposedText,
  verdictKey,
  withLine,
  withoutMove,
} from '@/lib/review'
import { type TagGroup } from '@/lib/tags'
import { useLineVerdicts } from '@/lib/use-line-verdicts'
import type {
  GameRecord,
  GameReview,
  MoveNote,
  ReviewedMistake,
} from '@/types/chess'
import { DIALOG_CHOICE, INPUT, TEXTAREA } from '@/components/ui'
import ConfirmDelete from '@/components/ConfirmDelete'
import Panel from '@/components/Section'
import Tag from '@/components/ui/Tag'
import { formatDate } from '@/lib/days'
import { VERDICT_LABEL, verdictsOf } from '@/lib/verdict'
import Button from '@/components/Button'
import { Label } from '@/components/Label'
import { SaveOne, UnsavedDot } from '@/components/Unsaved'
import Modal from '@/components/Modal'

/** A note loaded from a saved review, in the shape the form edits. */
function noteDraftFrom(note: MoveNote): NoteDraft {
  return {
    ply: note.ply,
    san: note.san,
    moveNumber: note.moveNumber,
    note: note.note,
    outcome: note.outcome,
    hindsight: note.hindsight ?? '',
    tags: note.tags,
    lines: (note.alternatives ?? []).map(move => ({
      input: proposedText(move),
      rejected: move.rejected === true,
      why: move.why,
    })),
    cpBefore: note.cpBefore,
    cpAfter: note.cpAfter,
  }
}

/** A fresh note on a move, with one empty line row to write in. */
function blankNote(
  move: { ply: number; san: string; moveNumber: number },
  cpBefore: number | null,
  cpAfter: number | null,
): NoteDraft {
  return { ...move, note: '', hindsight: '', tags: [], lines: [EMPTY_ROW], cpBefore, cpAfter }
}

type Draft = EntryDraft
const draftFrom = entryDraft

/** One move of the review, divided from the next by a hairline. */
const ROW = 'px-4 nav:px-5 py-4'


/**
 * The review of one game: the moves that decided it, four questions each, and notes on
 * any move worth remembering. The moves the engine marked and nobody has written up are
 * rows of the same list, so what is left is read off it.
 */
export default function ReviewEditor({
  userId,
  game,
  plies,
  tagGroups,
  patternTags,
  onShowPly,
  onSaved,
  asked = null,
  onAsked,
  askedLine = null,
  onAskedLine,
  removing = null,
  onRemoving,
}: {
  userId: string
  game: GameRecord
  plies: Ply[]
  /** Tags you have invented in other reviews, offered back for consistency. */
  tagGroups: TagGroup[]
  /**
   * Your written-up patterns, offered as tags. A pattern's name is its tag, so picking
   * one here is what connects "I should have played this" to the thing you wrote.
   */
  patternTags: string[]
  /** Puts the board on a move, so an entry and the position stay together. */
  onShowPly: (ply: number) => void
  onSaved: (review: GameReview | null) => void
  /** A move double-clicked in the move list: what to write about it is asked in a dialog. */
  asked?: number | null
  onAsked?: (ply: number | null) => void
  /** A variation double-clicked there, and the move of the game it is an alternative to. */
  askedLine?: { ply: number; line: string[] } | null
  onAskedLine?: (line: { ply: number; line: string[] } | null) => void
  /** A saved move off the game to be removed, as the moves that reach it from the start. */
  removing?: string[] | null
  /** Closes the question; `removed` once it is off the review and the page can drop its own copy. */
  onRemoving?: (removed: string[] | null) => void
}) {
  const [drafts, setDrafts] = useState<Draft[]>(() =>
    (game.review?.mistakes ?? []).map(draftFrom),
  )
  const [noteDrafts, setNoteDrafts] = useState<NoteDraft[]>(() =>
    moveNotesOf(game.review).map(noteDraftFrom),
  )
  const [notes, setNotes] = useState(game.review?.notes ?? '')
  const [saving, setSaving] = useState(false)
  /**
   * The review as Firestore last confirmed it, which is what one move is saved against.
   *
   * The same baseline a plan day and a sheet's exercise keep, for the same reason: a
   * review is written one move at a time, and being made to commit all three to keep
   * the one you have just finished is the wrong unit. The whole document still goes
   * over the wire — a review is a field on the game — so what makes a save *partial*
   * is what is in it: the server's own copy with this one move put into it, leaving
   * every other edit on the device alone.
   *
   * It also replaces the hand-held "saved" flag, which could only say that something
   * had been touched: typing a word and deleting it again left the form claiming
   * unsaved work with nothing to save, and once one move can go by itself, "is there
   * anything left" is a question only a comparison can answer. The sheet of exercises
   * found exactly this when its own `dirty` became derived.
   */
  const [stored, setStored] = useState<GameReview | null>(game.review ?? null)
  /** Which move is being written, so two saves cannot run and each knows its spinner. */
  const [savingPly, setSavingPly] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  /** Keyed by `ply:san`, so a move retyped or proposed twice is only judged once. */

  /**
   * Whether each entry's tag picker is open, held per entry rather than derived from
   * whether it has tags yet: derived, picking the first tag closed the picker under
   * you, and tagging a move usually takes more than one.
   */
  const [tagsOpen, setTagsOpen] = useState<Record<number, boolean>>(() =>
    Object.fromEntries(
      [...(game.review?.mistakes ?? []), ...moveNotesOf(game.review)].map(entry => [
        entry.ply,
        entry.tags.length === 0,
      ]),
    ),
  )

  /**
   * Which entries are folded away. Three moves of questions, lines and tags is a long
   * form; collapsing the ones you have finished keeps the one you are working on in
   * view. Entries loaded from a saved review start folded, since they are already
   * written — a new one never does.
   */
  const [folded, setFolded] = useState<Record<number, boolean>>(() =>
    Object.fromEntries(
      [...(game.review?.mistakes ?? []), ...moveNotesOf(game.review)].map(entry => [
        entry.ply,
        true,
      ]),
    ),
  )

  /**
   * The worker holds a few megabytes of wasm; nothing needs it once you leave — unless
   * the queue is mid-game, which is the whole point of the queue living in a module.
   *
   * Unguarded, this did not merely stop the run: `terminateEngine` rejects the position
   * in flight with a plain error, so the queue recorded the game as **failed** and moved
   * on to kill the next one. Reading a game while its neighbours are analysing is the
   * normal thing to do while waiting, and in development it never even got that far —
   * StrictMode fires this cleanup on mount, so merely opening a game was enough.
   */
  useEffect(() => {
    return () => {
      if (!queueBusy()) terminateEngine()
    }
  }, [])

  const plyByIndex = useMemo(() => new Map(plies.map(ply => [ply.index, ply])), [plies])
  const yourPlies = useMemo(
    () => plies.filter(ply => ply.color === game.color),
    [plies, game.color],
  )

  /**
   * Each legal alternative on screen, plus the move you actually played, with the two
   * positions needed to judge each. The move you played is in here so its evaluation
   * comes from the same depth as everything beside it: the stored one was written by
   * whatever depth the batch run used, and two depths in one card cannot be compared.
   */
  const alternatives = useMemo(() => {
    /*
      One entry's worth: the move played, plus every legal line proposed under it. The
      two kinds of entry go through the same function because they are the same
      question — a note's lines are judged exactly as a mistake's are, and the verdict
      cache is keyed by `ply:san`, which cannot tell them apart and should not.
    */
    const forEntry = (ply: number, rows: ProposedRow[]) => {
      const move = plyByIndex.get(ply)
      if (!move) return []

      // whose move it is decides both the sign and whether there is a judgement to make
      const yours = move.color === game.color

      /*
        Every ply of every line, not only the move it opens with.

        The old rule judged the first move alone, because the rest depends on the
        opponent playing along. That is true of what the line *commits* you to and was
        the wrong thing to hang a reading on: a plan that goes wrong at move four is
        wrong, and the form had nothing to say about move four.

        Whose ply it is alternates down the line, which decides both the sign and
        whether there is a judgement to make — a move of theirs inside your line is
        read and not graded, exactly as their move in the game is.
      */
      const lines = rows.flatMap(row => {
        const parsed = parseLine(move.fenBefore, row.input)
        return lineSteps(move.fenBefore, parsed.line, parsed.fens).map((step, at) => ({
          key: verdictKey(step.before, step.san),
          fenBefore: step.before,
          fenAfter: step.after,
          yours: at % 2 === 0 ? yours : !yours,
        }))
      })

      // the before position is shared with every alternative, so this costs one lookup
      return [
        {
          key: verdictKey(move.fenBefore, move.san),
          fenBefore: move.fenBefore,
          fenAfter: move.fenAfter,
          yours,
        },
        ...lines,
      ]
    }

    return [
      ...drafts.flatMap(draft => forEntry(draft.ply, draft.better)),
      ...noteDrafts.flatMap(draft => forEntry(draft.ply, draft.lines)),
    ]
  }, [drafts, noteDrafts, plyByIndex, game.color])

  const verdicts = useLineVerdicts(alternatives)

  /**
   * Every ply already spoken for: an entry of its own, somebody's repeat, or a note.
   * One move gets one entry, whichever kind — otherwise the same move could be both
   * taken apart and noted, and the two would disagree on the page.
   */
  const taken = new Set([
    ...drafts.flatMap(draft => [draft.ply, ...draft.repeats.map(repeat => repeat.ply)]),
    ...noteDrafts.map(draft => draft.ply),
  ])
  /** Marked moves nobody has claimed: what you can take apart, and what a repeat can be. */
  const candidates = candidateMoves(game.analysis).filter(move => !taken.has(move.ply))

  /**
   * The moves you spent longest on, offered beside the engine's objections.
   *
   * A blunder is what the engine can see and the clock is what it cannot: a good move
   * that took 39 seconds and left you with 10 is a bigger problem than the blunder it
   * causes eight moves later, and the form had no way to point at it.
   *
   * A move the engine already marked keeps its own chip and carries the think on it —
   * one chip per move, saying everything known about it, rather than the same move
   * offered twice under two headings.
   */
  const thinks = useMemo(() => {
    const map = new Map<number, LongThink>()
    for (const think of longestThinks(game)) map.set(think.ply, think)
    return map
  }, [game])

  const slowMoves = [...thinks.values()]
    .filter(think => !taken.has(think.ply) && !candidates.some(move => move.ply === think.ply))
    .sort((a, b) => a.rank - b.rank)


  function add(ply: number, cpBefore: number | null = null, cpAfter: number | null = null) {
    const move = plyByIndex.get(ply)
    if (!move || taken.has(ply)) return

    setDrafts(prev =>
      [
        ...prev,
        blankEntry({ ply, san: move.san, moveNumber: move.moveNumber }, cpBefore, cpAfter),
      ].sort((a, b) => a.ply - b.ply),
    )
    setTagsOpen(prev => ({ ...prev, [ply]: true }))
    setFolded(prev => ({ ...prev, [ply]: false }))
    onShowPly(ply)
  }

  /**
   * A move worth noting. No cap and no candidate list: the engine has no opinion about
   * which moves are worth remembering, which is rather the point of the other list.
   */
  function addNote(ply: number, cpBefore: number | null = null, cpAfter: number | null = null) {
    const move = plyByIndex.get(ply)
    if (!move || taken.has(ply)) return

    setNoteDrafts(prev =>
      [
        ...prev,
        blankNote({ ply, san: move.san, moveNumber: move.moveNumber }, cpBefore, cpAfter),
      ].sort((a, b) => a.ply - b.ply),
    )
    setTagsOpen(prev => ({ ...prev, [ply]: false }))
    setFolded(prev => ({ ...prev, [ply]: false }))
    onShowPly(ply)
  }

  function patchNote(ply: number, changes: Partial<NoteDraft>) {
    setNoteDrafts(prev =>
      prev.map(draft => (draft.ply === ply ? { ...draft, ...changes } : draft)),
    )
  }

  function patch(ply: number, changes: Partial<Draft>) {
    setDrafts(prev => prev.map(draft => (draft.ply === ply ? { ...draft, ...changes } : draft)))
  }

  /**
   * The rows of a card, in the shape they are stored in.
   *
   * A row used to be dropped unless its moves parsed, which threw away the reason
   * written beside them — having flagged the problem in the form and then said nothing
   * about discarding it. Anything written is kept now: the legal prefix as the line,
   * and what you typed beside it where the two differ, so a mistyped move comes back
   * to be fixed rather than retyped. Only a row nobody touched goes.
   */
  function toMistake(draft: Draft): ReviewedMistake {
    return entryOf(draft, plyByIndex.get(draft.ply)?.fenBefore ?? null)
  }

  function toMoveNote(draft: NoteDraft): MoveNote {
    const move = plyByIndex.get(draft.ply)
    const alternatives = toProposed(move?.fenBefore ?? null, draft.lines)

    return {
      ply: draft.ply,
      san: draft.san,
      moveNumber: draft.moveNumber,
      note: draft.note.trim(),
      // left out rather than undefined, which would reject the whole document
      ...(draft.outcome ? { outcome: draft.outcome } : {}),
      ...(draft.hindsight.trim() ? { hindsight: draft.hindsight.trim() } : {}),
      tags: draft.tags,
      alternatives,
      cpBefore: draft.cpBefore,
      cpAfter: draft.cpAfter,
    }
  }

  /**
   * A note you opened and left blank is dropped: it is just a note you decided against.
   */
  const writtenNotes = noteDrafts.map(toMoveNote).filter(noteHasContent)

  /* --------------------------------------------------- what is still unsaved */

  const storedMistakes = stored?.mistakes ?? []
  const storedNotes = stored?.moveNotes ?? []

  /** By value, because that is the only thing that can answer "is there anything left". */
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

  const mistakeChanged = (draft: Draft) =>
    !same(toMistake(draft), storedMistakes.find(entry => entry.ply === draft.ply))

  /**
   * A note with nothing in it is dropped on save, so it counts as unsaved only when
   * the server is holding one — otherwise an empty card would ask to be written for
   * ever and the write would do nothing.
   */
  const noteChanged = (draft: NoteDraft) => {
    const written = toMoveNote(draft)
    const before = storedNotes.find(entry => entry.ply === draft.ply)
    if (!noteHasContent(written)) return before !== undefined
    return !same(written, before)
  }

  const dirty =
    notes.trim() !== (stored?.notes ?? '').trim() ||
    drafts.length !== storedMistakes.length ||
    writtenNotes.length !== storedNotes.length ||
    drafts.some(mistakeChanged) ||
    noteDrafts.some(noteChanged)

  /* ------------------------------------------------------------ writing it */

  /** One writer, so the two paths cannot disagree about what a review document holds. */
  async function write(
    body: { mistakes: ReviewedMistake[]; notes: string; moveNotes: MoveNote[] },
  ) {
    // an empty review is deleted, or the game would still read as reviewed
    const empty =
      body.mistakes.length === 0 && body.moveNotes.length === 0 && body.notes.trim().length === 0
    if (empty) await deleteReview(userId, game.id)
    const review = empty ? null : await saveReview(userId, game.id, body)
    setStored(review)
    onSaved(review)
  }

  async function save() {
    setSaving(true)
    setError(null)
    try {
      await write({
        mistakes: drafts.map(toMistake),
        notes: notes.trim(),
        /*
          Always written, even empty — the one place this codebase's habit of omitting
          empties would be a bug. `saveReview` merges, and a merge deep-merges nested
          maps, so a `moveNotes` left out would leave the previous save's notes in the
          document and they would come back on the next read. Same trap as the pattern
          `main` field, reached from the other direction.
        */
        moveNotes: writtenNotes,
      })
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save the review.')
    } finally {
      setSaving(false)
    }
  }


  /**
   * The dot and the button a card carries when it alone is unsaved.
   *
   * A dot rather than the word, because on a review of three moves plus notes this is
   * something you scan for and "unsaved" five times over is a column of noise — the
   * rule the exercise sheet's folded header already follows.
   */
  function moveSave(ply: number, kind: 'mistake' | 'note', changed: boolean) {
    if (!changed) return null

    return (
      <span className="flex items-center gap-2">
        <UnsavedDot title="This move has changes that are only on this device" />
        <SaveOne
          onSave={() => saveMove(ply, kind)}
          saving={savingPly === ply}
          disabled={savingPly !== null || saving}
          title="Save this move, and leave the rest of the review as it is"
        />
      </span>
    )
  }

  /** The baseline's own list with one move's entry put into it, in ply order. */
  function withEntry<T extends { ply: number }>(list: T[], entry: T | null, ply: number): T[] {
    const rest = list.filter(other => other.ply !== ply)
    return (entry ? [...rest, entry] : rest).sort((a, b) => a.ply - b.ply)
  }

  /**
   * One move, written against the server's copy.
   *
   * Everything else — the other moves, the game note, the plan of the whole review —
   * is taken from the baseline and left alone, so the rest of what is on screen stays
   * a draft. Nothing on the move is required: it saves as much or as little as is there.
   */
  async function saveMove(ply: number, kind: 'mistake' | 'note') {
    if (savingPly !== null || saving) return

    const draft = kind === 'mistake' ? drafts.find(entry => entry.ply === ply) : null
    const note = kind === 'note' ? noteDrafts.find(entry => entry.ply === ply) : null
    if (draft || note) await writeMove(ply, draft ?? null, note ?? null)
  }

  async function writeMove(ply: number, draft: Draft | null, note: NoteDraft | null) {
    setSavingPly(ply)
    setError(null)
    try {
      const written = note ? toMoveNote(note) : null
      await write({
        mistakes: draft
          ? withEntry(storedMistakes, toMistake(draft), ply)
          : storedMistakes,
        notes: stored?.notes ?? '',
        moveNotes: written
          ? withEntry(storedNotes, noteHasContent(written) ? written : null, ply)
          : storedNotes,
      })
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save that move.')
    } finally {
      setSavingPly(null)
    }
  }

  /**
   * Takes one move off the review, on the server too. Only off the screen, it came back on
   * the next visit, and a review of one move could not be saved without it at all.
   */
  async function removeMove(ply: number) {
    const drop = () => {
      setDrafts(prev => prev.filter(entry => entry.ply !== ply))
      setNoteDrafts(prev => prev.filter(entry => entry.ply !== ply))
    }
    if (![...storedMistakes, ...storedNotes].some(entry => entry.ply === ply)) return drop()

    setSavingPly(ply)
    setError(null)
    try {
      await write({
        mistakes: withEntry(storedMistakes, null, ply),
        notes: stored?.notes ?? '',
        moveNotes: withEntry(storedNotes, null, ply),
      })
      drop()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not remove that move.')
    } finally {
      setSavingPly(null)
    }
  }

  /** The rows of a card without the move being removed, or null where they do not hold it. */
  function rowsWithout(ply: number, rows: ProposedRow[]): ProposedRow[] | null {
    const move = plyByIndex.get(ply)
    if (!removing || !move || !removing.slice(0, ply).every((san, at) => game.moves[at] === san)) return null
    const left = withoutMove(rows, removing.slice(ply), input => parseLine(move.fenBefore, input).line)
    return left.length === rows.length && left.every((row, at) => row === rows[at]) ? null : left
  }

  /**
   * Takes a move off the lines of the review, and says so to the page, which holds the lines
   * you played out. A card that held only that line goes with it.
   */
  async function removeFromLines() {
    if (!removing) return
    const cards = new Map(
      drafts.flatMap(draft => {
        const better = rowsWithout(draft.ply, draft.better)
        return better ? [[draft.ply, { ...draft, better }] as const] : []
      }),
    )
    const cut = new Map(
      noteDrafts.flatMap(draft => {
        const lines = rowsWithout(draft.ply, draft.lines)
        return lines ? [[draft.ply, { ...draft, lines }] as const] : []
      }),
    )
    const keptCard = (draft: Draft) => !cards.has(draft.ply) || draft.starred || !isBlank(toMistake(draft))
    const keptNote = (draft: NoteDraft) => !cut.has(draft.ply) || noteHasContent(toMoveNote(draft))

    if (cards.size + cut.size > 0) {
      const nextDrafts = drafts.map(draft => cards.get(draft.ply) ?? draft).filter(keptCard)
      const nextNotes = noteDrafts.map(draft => cut.get(draft.ply) ?? draft).filter(keptNote)
      // only the cards it was on: every other unsaved edit stays unsaved
      const saved = <T extends { ply: number }>(list: T[], touched: { has: (ply: number) => boolean }, next: T[]) =>
        list.flatMap(entry => (touched.has(entry.ply) ? next.filter(other => other.ply === entry.ply) : [entry]))

      setSavingPly(removing.length)
      setError(null)
      try {
        await write({
          mistakes: saved(storedMistakes, cards, nextDrafts.map(toMistake)),
          notes: stored?.notes ?? '',
          moveNotes: saved(storedNotes, cut, nextNotes.map(toMoveNote)),
        })
        setDrafts(nextDrafts)
        setNoteDrafts(nextNotes)
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : 'Could not remove that move.')
        onRemoving?.(null)
        return
      } finally {
        setSavingPly(null)
      }
    }
    onRemoving?.(removing)
  }

  const inReview =
    drafts.some(draft => rowsWithout(draft.ply, draft.better)) ||
    noteDrafts.some(draft => rowsWithout(draft.ply, draft.lines))

  const removeButton = (ply: number, kind: 'write-up' | 'note') => (
    <ConfirmDelete
      label={null}
      title={`Remove this ${kind}`}
      ask={`Remove this ${kind}?`}
      warning="What you wrote on this move goes with it. The rest of the review stays."
      confirm="Remove"
      disabled={savingPly !== null || saving}
      onConfirm={() => removeMove(ply)}
    />
  )

  /**
   * A line off the board, written on the move it replaces and saved with that move.
   *
   * Your move with nothing on it starts a write-up and theirs starts a note, since only
   * your own moves are taken apart. It neither scrolls nor moves the board: you are out
   * on a variation, and the next thing is usually another line. So it saves on the press,
   * as the card that would say it is unsaved is off the screen.
   */
  async function addLine(line: string, rejected: boolean) {
    const move = askedLine && plyByIndex.get(askedLine.ply)
    if (!move) return
    const ply = move.index
    const at = { ply, san: move.san, moveNumber: move.moveNumber }
    const analysed = game.analysis?.moves.find(entry => entry.ply === ply)
    const before = analysed?.cpBefore ?? null
    const after = analysed?.cpAfter ?? null

    const note = noteDrafts.find(entry => entry.ply === ply)
    const draft = drafts.find(entry => entry.ply === ply)
    let nextDraft: Draft | null = null
    let nextNote: NoteDraft | null = null
    if (draft || (!note && move.color === game.color)) {
      const from = draft ?? blankEntry(at, before, after)
      nextDraft = { ...from, better: withLine(from.better, line, rejected) }
      setDrafts(withEntry(drafts, nextDraft, ply))
    } else {
      const from = note ?? blankNote(at, before, after)
      nextNote = { ...from, lines: withLine(from.lines, line, rejected) }
      setNoteDrafts(withEntry(noteDrafts, nextNote, ply))
    }
    // another save is running: the row is on the card, which says it is unsaved
    if (savingPly !== null || saving) return
    await writeMove(ply, nextDraft, nextNote)
  }

  async function clear() {
    setSaving(true)
    setError(null)
    try {
      await deleteReview(userId, game.id)
      setDrafts([])
      setNoteDrafts([])
      setNotes('')
      setStored(null)
      onSaved(null)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not clear the review.')
    } finally {
      setSaving(false)
    }
  }

  const askedMove = asked === null ? undefined : plyByIndex.get(asked)
  const askedEntry = asked !== null && drafts.some(draft => draft.ply === asked)
  const askedNote = asked !== null && noteDrafts.some(draft => draft.ply === asked)
  // claimed as a repeat of another entry, which is the one way to be taken with no card
  const askedRepeat = asked !== null && taken.has(asked) && !askedEntry && !askedNote

  const lineMove = askedLine && plyByIndex.get(askedLine.ply)
  const lineHasCard =
    lineMove && [...drafts, ...noteDrafts].some(draft => draft.ply === lineMove.index)

  /** Opens the card for a move and puts it in view, first box focused. */
  function reveal(ply: number) {
    setFolded(prev => ({ ...prev, [ply]: false }))
    onShowPly(ply)
    // after the render that draws the card
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const card = document.querySelector<HTMLElement>(`[data-review-ply="${ply}"]`)
        card?.scrollIntoView({ block: 'center', behavior: 'smooth' })
        card?.querySelector<HTMLElement>('textarea, input')?.focus({ preventScroll: true })
      }),
    )
  }

  function choosePly(ply: number, kind: 'entry' | 'note' | 'open') {
    const analysed = game.analysis?.moves.find(entry => entry.ply === ply)
    if (kind === 'entry') add(ply, analysed?.cpBefore ?? null, analysed?.cpAfter ?? null)
    if (kind === 'note') addNote(ply, analysed?.cpBefore ?? null, analysed?.cpAfter ?? null)
    reveal(ply)
  }

  function choose(kind: 'entry' | 'note' | 'open') {
    if (asked === null) return
    choosePly(asked, kind)
    onAsked?.(null)
  }

  const moveName = (ply: number, san: string, tag?: string) => (
    <button
      type="button"
      onClick={() => onShowPly(ply)}
      title="Show this position on the board"
      className="font-semibold text-ink hover:underline"
    >
      {plyLabel(ply, san)}
      {tag && <span className={markColor(tag)}>{tag}</span>}
    </button>
  )

  return (
    <Panel
      flush
      title="Your review"
      meta={
        candidates.length + drafts.length === 0
          ? stored?.reviewedAt && `Reviewed ${formatDate(stored.reviewedAt)}`
          : `${drafts.length} of ${candidates.length + drafts.length} moves written up`
      }
      actions={
        <Button
          onClick={save}
          busy={saving}
          disabled={savingPly !== null || !dirty}
        >
          {dirty || !stored ? 'Save review' : 'Saved'}
        </Button>
      }
    >
      <Modal
        open={asked !== null}
        onClose={() => onAsked?.(null)}
        title={askedMove && plyLabel(askedMove.index, askedMove.san)}
      >
        {askedMove && (
          <div className="flex flex-col gap-3 p-5">
            <p>{askedMove.color === game.color ? 'Your move.' : 'Their move.'}</p>
            {askedEntry && (
              <button type="button" onClick={() => choose('open')} className={DIALOG_CHOICE}>
                Open the write-up
              </button>
            )}
            {askedNote && (
              <button type="button" onClick={() => choose('open')} className={DIALOG_CHOICE}>
                Open the note
              </button>
            )}
            {askedRepeat && <p>It is already covered as a repeat of another write-up.</p>}
            {!taken.has(askedMove.index) && askedMove.color === game.color && (
              <button type="button" onClick={() => choose('entry')} className={DIALOG_CHOICE}>
                Write it up
                <span className="block text-sm font-normal text-ink-2">
                  Why you played it, why it is a mistake, what you would play instead
                </span>
              </button>
            )}
            {!taken.has(askedMove.index) && (
              <button type="button" onClick={() => choose('note')} className={DIALOG_CHOICE}>
                Add a note
                <span className="block text-sm font-normal text-ink-2">
                  {askedMove.color === game.color
                    ? 'It was not a mistake: your plan, and whether it was the right one'
                    : 'A move of theirs worth remembering'}
                </span>
              </button>
            )}
          </div>
        )}
      </Modal>

      <AddLineDialog
        ply={askedLine?.ply ?? 0}
        line={askedLine?.line ?? null}
        target={lineMove ? `Instead of ${plyLabel(lineMove.index, lineMove.san)}` : undefined}
        blocked={
          lineMove && taken.has(lineMove.index) && !lineHasCard
            ? 'That move is covered as a repeat of another write-up, so it has no lines of its own.'
            : undefined
        }
        onAdd={addLine}
        onClose={() => onAskedLine?.(null)}
      />

      <Modal open={removing !== null} onClose={() => onRemoving?.(null)}>
        {removing && (
          <div className="p-5 flex flex-col gap-3">
            <h2 className="text-md font-semibold text-ink">
              Remove {plyLabel(removing.length - 1, removing[removing.length - 1])}?
            </h2>
            <p>
              The moves after it go too
              {inReview && ', and so does the line in your review, with the reason if it starts here'}.
            </p>
            <div className="mt-2 flex justify-end gap-2">
              <Button kind="default" onClick={() => onRemoving?.(null)}>
                Cancel
              </Button>
              <Button kind="danger" disabled={savingPly !== null || saving} onClick={removeFromLines}>
                Remove
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <div className="divide-y divide-line">
        {drafts.map(draft => {
          const move = plyByIndex.get(draft.ply)
          return (
            <div key={draft.ply} className={ROW}>
            <MistakeEntryCard
              userId={userId}
              draft={draft}
              onChange={changes => patch(draft.ply, changes)}
              color={game.color}
              fenBefore={move?.fenBefore ?? null}
              verdicts={verdicts}
              candidates={candidates}
              tagGroups={tagGroups}
              patternTags={patternTags}
              folded={folded[draft.ply] ?? false}
              onToggleFold={() => setFolded(prev => ({ ...prev, [draft.ply]: !(prev[draft.ply] ?? false) }))}
              onShowPly={() => onShowPly(draft.ply)}
              actions={
                <>
                  {moveSave(draft.ply, 'mistake', mistakeChanged(draft))}
                  {removeButton(draft.ply, 'write-up')}
                </>
              }
            />
            </div>
          )
        })}

        {/* what the engine marked, then what the clock did, and nobody has written up */}
        {candidates.map(move => {
          const verdict = verdictsOf(game)[String(move.ply)]
          return (
            <div key={move.ply} className={`${ROW} flex items-center gap-x-3 gap-y-2 flex-wrap`}>
              {moveName(move.ply, move.san, move.tag)}
              {/* both ends: where a move left you means nothing without where it started */}
              <span className="text-sm">
                {formatEval(move.cpBefore, game.color)} <span className="text-ink-3">to</span>{' '}
                {formatEval(move.cpAfter, game.color)}
              </span>
              {verdict && !verdict.dismissed && (
                <Tag tone="engine">
                  <span className="first-letter:uppercase">{VERDICT_LABEL[verdict.verdict]}</span>
                </Tag>
              )}
              {thinks.has(move.ply) && (
                <span className="text-sm text-ink-3">{formatDuration(thinks.get(move.ply)!.seconds)}</span>
              )}
              <Button
                kind="default"
                size="sm"
                className="ml-auto"
                onClick={() => {
                  add(move.ply, move.cpBefore, move.cpAfter)
                  reveal(move.ply)
                }}
              >
                Write it up
              </Button>
            </div>
          )
        })}
        {slowMoves.map(think => {
          const move = plyByIndex.get(think.ply)
          const analysed = game.analysis?.moves.find(entry => entry.ply === think.ply)
          if (!move) return null
          return (
            <div key={`think-${think.ply}`} className={`${ROW} flex items-center gap-x-3 gap-y-2 flex-wrap`}>
              {moveName(think.ply, move.san)}
              <span className="text-sm text-ink-3">
                Your {think.rank === 1 ? '' : think.rank === 2 ? 'second ' : 'third '}longest think,{' '}
                {formatDuration(think.seconds)}
              </span>
              <Button
                kind="default"
                size="sm"
                className="ml-auto"
                onClick={() => choosePly(think.ply, 'note')}
              >
                Add a note
              </Button>
              <Button
                kind="quiet"
                size="sm"
                onClick={() => {
                  add(think.ply, analysed?.cpBefore ?? null, analysed?.cpAfter ?? null)
                  reveal(think.ply)
                }}
              >
                Write it up
              </Button>
            </div>
          )
        })}

        {noteDrafts.map(draft => {
          const move = plyByIndex.get(draft.ply)
          const judged = move ? verdicts[verdictKey(move.fenBefore, move.san)] : undefined
          const live = judged && judged !== 'failed' ? judged : null

          return (
            <div key={draft.ply} data-review-ply={draft.ply} className={ROW}>
            <MoveNoteCard
              draft={draft}
              yours={move ? move.color === game.color : true}
              color={game.color}
              fenBefore={move?.fenBefore ?? null}
              folded={folded[draft.ply] ?? false}
              onToggleFold={() =>
                setFolded(prev => ({ ...prev, [draft.ply]: !(prev[draft.ply] ?? false) }))
              }
              tagsOpen={tagsOpen[draft.ply] ?? false}
              onToggleTags={() =>
                setTagsOpen(prev => ({ ...prev, [draft.ply]: !(prev[draft.ply] ?? false) }))
              }
              save={moveSave(draft.ply, 'note', noteChanged(draft))}
              onChange={changes => patchNote(draft.ply, changes)}
              remove={removeButton(draft.ply, 'note')}
              onShowPly={() => onShowPly(draft.ply)}
              verdicts={verdicts}
              patternTags={patternTags}
              tagGroups={tagGroups}
              live={live}
            />
            </div>
          )
        })}

        <div className={`${ROW} flex flex-col gap-4`}>
          <div className="flex items-center gap-2 flex-wrap">
            <select
              value=""
              aria-label="Write up another move"
              onChange={event => {
                if (event.target.value) choosePly(Number(event.target.value), 'entry')
              }}
              className={`${INPUT} w-auto!`}
            >
              <option value="">Write up another move</option>
              {yourPlies
                .filter(ply => !taken.has(ply.index))
                .map(ply => (
                  <option key={ply.index} value={ply.index}>
                    {plyLabel(ply.index, ply.san)}
                  </option>
                ))}
            </select>
            {/* any move of either side: most moves worth a note are ones the engine let be */}
            <select
              value=""
              aria-label="Add a note on a move"
              onChange={event => {
                if (event.target.value) choosePly(Number(event.target.value), 'note')
              }}
              className={`${INPUT} w-auto!`}
            >
              <option value="">Add a note on a move</option>
              {plies
                .filter(ply => !taken.has(ply.index))
                .map(ply => (
                  <option key={ply.index} value={ply.index}>
                    {plyLabel(ply.index, ply.san)}
                    {ply.color === game.color ? '' : ' (them)'}
                  </option>
                ))}
            </select>
            <span className="text-sm text-ink-3 max-nav:hidden">Or double-click a move in the list above.</span>
          </div>

          <label className="flex flex-col gap-1.5">
            <Label
              hint={
                drafts.length === 0
                  ? 'On its own this marks the game as reviewed.'
                  : undefined
              }
            >
              Notes on the whole game
            </Label>
            <textarea
              value={notes}
              onChange={event => setNotes(event.target.value)}
              rows={2}
              placeholder="Comfortable until the time scramble, then I stopped looking at their threats."
              className={TEXTAREA}
            />
          </label>

          {error && <p className="text-sm text-loss">{error}</p>}
          {game.review && (
            <ConfirmDelete
              label="Delete review"
              ask="Delete this review?"
              warning="Every write-up and note on this game goes with it."
              onConfirm={clear}
              disabled={saving}
              className="self-start"
            />
          )}
        </div>
      </div>
    </Panel>
  )
}
